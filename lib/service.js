// 页面和 AI 工具共用的操作。写操作串行，总览有缓存，读不到时退回上次的数据。
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute } from 'node:path';
import { buildOverview } from './board.js';
import { nextBrief, parseInput, refKey } from './brief.js';
import { dateIn, isTimeZone, systemTimeZone } from './dates.js';
import { AppError, badRequest, need } from './errors.js';
import { DEFAULT_TYPE, describeSources, sourceName, sourceOf } from './providers/index.js';
import { LABELS } from './providers/labels.js';
import { newId } from './settings.js';
import { createTasks } from './tasks.js';

const CACHE_MS = 30_000;
const PARALLEL = 4;
const UNDO_MS = 10 * 60_000;
// 已提醒的记录保留时间；页面只补发 24 小时内的。
const REMINDED_MS = 48 * 3_600_000;
export const COLORS = ['#3b82f6', '#22c55e', '#a855f7', '#f97316', '#ec4899', '#14b8a6', '#eab308', '#6366f1'];
export const INBOX = 'inbox';

const isDetailWidth = (value) => Number.isInteger(value) && value >= 400 && value <= 960;

function text(value, label, max) {
  need(typeof value === 'string' && value.trim() !== '', `${label}不能为空`);
  need(value.trim().length <= max, `${label}太长`);
  return value.trim();
}

export function normalizeUrl(value) {
  const raw = text(value, '服务器地址', 300);
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw badRequest('服务器地址应以 https:// 或 http:// 开头');
  }
  need(url.protocol === 'https:' || url.protocol === 'http:', '服务器地址应以 https:// 或 http:// 开头');
  need(!url.username && !url.password, '地址里不要带账号或密码');
  return `${url.origin}${url.pathname.replace(/\/+$/, '').replace(/\/api\/v1$/, '')}`;
}

async function mapLimit(items, limit, work) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  }));
  return results;
}

export function createService({
  settings, tokens, cacheFile = null, layoutFile = null, remindedFile = null, workspaces = null, daily = null, fetchImpl, now = Date.now,
}) {
  let cache = null; // { revision, data, at }
  let inflight = null;
  let generation = 0; // 写操作后递增，丢弃写之前发出的读取结果
  const writes = new Map();
  let queue = Promise.resolve();
  // 重复待办的撤销信息只留在内存里。
  const undos = new Map();
  // 各来源自用的内存（缓存、限流），换了地址或令牌就重来。
  const memories = new Map();

  const rememberUndo = (projectId, number, restore) => {
    for (const [key, entry] of undos) if (entry.expires < now()) undos.delete(key);
    const token = newId('u');
    undos.set(token, { projectId, number, restore, expires: now() + UNDO_MS });
    return token;
  };

  const invalidate = () => {
    generation += 1;
    cache = null;
    inflight = null;
  };

  const zoneOf = (s) => s.preferences.timeZone || systemTimeZone();
  const serverOf = (s, id) => {
    const server = s.servers.find((x) => x.id === id);
    need(server, '服务器不存在');
    return server;
  };
  const hostOf = (s, project) => new URL(serverOf(s, project.serverId).url).host;
  const projectOf = (s, id) => {
    const project = s.projects.find((p) => p.id === id);
    need(project && project.enabled !== false, '项目不存在或已停用');
    return project;
  };

  async function providerFor(s, serverId) {
    const server = serverOf(s, serverId);
    const token = await tokens.get(serverId);
    if (!token) throw new AppError(`「${server.name}」还没有设置令牌`, 'auth');
    let entry = memories.get(serverId);
    if (entry?.url !== server.url || entry.token !== token) {
      entry = { url: server.url, token, memory: {} };
      memories.set(serverId, entry);
    }
    return connect(s, { type: server.type, url: server.url, user: server.user, token, memory: entry.memory });
  }

  const connect = (s, { type, ...options }) => {
    const timeZone = zoneOf(s);
    return createTasks(sourceOf(type).create({ ...options, timeZone, fetchImpl, now }), { timeZone, now });
  };

  // ---------------------------------------------------------------- 总览
  async function loadDisk() {
    if (!cacheFile) return null;
    try {
      return JSON.parse(await readFile(cacheFile, 'utf8'));
    } catch {
      return null;
    }
  }

  async function saveDisk(entry) {
    if (!cacheFile) return;
    try {
      await mkdir(dirname(cacheFile), { recursive: true });
      await writeFile(`${cacheFile}.tmp`, JSON.stringify(entry), { mode: 0o600 });
      await rename(`${cacheFile}.tmp`, cacheFile);
    } catch {
      // 缓存写不进去不影响使用。
    }
  }

  async function fetchOverview(s) {
    const projects = s.projects.filter((p) => p.enabled !== false).map((p) => ({ ...p, host: hostOf(s, p) }));
    const results = await mapLimit(projects, PARALLEL, async (project) => {
      try {
        const provider = await providerFor(s, project.serverId);
        return { data: await provider.readRepo(project.repo) };
      } catch (error) {
        return { error };
      }
    });
    if (results.length && results.every((r) => r.error)) throw results[0].error;
    const zone = zoneOf(s);
    return {
      ...buildOverview(projects, results, dateIn(zone, now()), now()),
      configured: s.projects.length > 0,
      revision: s.revision,
      timeZone: zone,
      servers: s.servers.map(({ id, type, name, url }) => ({ id, type, name, url, source: sourceName(type) })),
    };
  }

  /** 读取期间发生过写操作，结果就是旧的，重读一次。 */
  async function fetchCurrent() {
    for (let attempt = 1; ; attempt += 1) {
      const started = generation;
      const s = await settings.read();
      const entry = { revision: s.revision, data: await fetchOverview(s), at: now() };
      if (started === generation) {
        cache = entry;
        void saveDisk(entry);
        return entry;
      }
      if (attempt >= 3) return entry;
    }
  }

  function read() {
    if (!inflight) {
      const request = fetchCurrent().finally(() => {
        if (inflight === request) inflight = null;
      });
      inflight = request;
    }
    return inflight;
  }

  /** 读不到新数据时返回上次的数据并标记 stale，页面据此禁止修改。 */
  async function overview({ fresh = false } = {}) {
    let revision = null;
    try {
      revision = (await settings.read()).revision;
      if (!fresh && cache?.revision === revision && now() - cache.at < CACHE_MS) {
        return { data: cache.data, fetchedAt: cache.at, stale: false, error: null };
      }
      const entry = await read();
      return { data: entry.data, fetchedAt: entry.at, stale: false, error: null };
    } catch (error) {
      let last = cache ?? (await loadDisk());
      if (last?.revision !== revision) last = null; // 配置改过，旧缓存作废
      return {
        data: last?.data ?? null, fetchedAt: last?.at ?? null, stale: true,
        error: error.message, errorKind: error.kind ?? 'failed',
      };
    }
  }

  async function detail(projectId, number) {
    const s = await settings.read();
    const project = projectOf(s, projectId);
    const provider = await providerFor(s, project.serverId);
    const task = await provider.detail(project.repo, number);
    return { ...task, projectId, key: `${projectId}#${task.number}` };
  }

  // ---------------------------------------------------------------- 写待办
  async function perform(request) {
    const s = await settings.read();
    const project = projectOf(s, request.projectId);
    const provider = await providerFor(s, project.serverId);
    const { repo } = project;
    const { action, number, ifUpdated } = request;
    const wrap = ({ roll, followed, ...task }) => {
      const result = { task: { ...task, projectId: project.id, key: `${project.id}#${task.number}` } };
      if (followed) result.followed = followed;
      if (roll) {
        const { restore, ...info } = roll;
        result.roll = { ...info, undo: restore ? rememberUndo(project.id, task.number, restore) : null };
      }
      return result;
    };
    switch (action) {
      case 'create': return wrap(await provider.create(repo, request.input ?? {}));
      case 'update': return wrap(await provider.update(repo, number, request.changes ?? {},
        { ifUpdated, takeover: request.takeover !== false }));
      case 'done': return wrap(await provider.close(repo, number, { ifUpdated }));
      case 'skip': return wrap(await provider.skip(repo, number, { ifUpdated }));
      case 'followed': return wrap(await provider.followed(repo, number, request));
      case 'undoRoll': {
        const entry = undos.get(request.token);
        need(entry && entry.expires >= now() && entry.projectId === project.id && entry.number === number, '这次操作已经不能撤销了');
        const task = await provider.unroll(repo, number, entry.restore);
        undos.delete(request.token);
        return wrap(task);
      }
      case 'wontdo': return wrap(await provider.close(repo, number, { ifUpdated, wontdo: true }));
      case 'reopen': return wrap(await provider.reopen(repo, number, { ifUpdated, status: request.status || 'ready' }));
      case 'check': return wrap(await provider.check(repo, number, request));
      case 'note': await provider.note(repo, number, request.text, { ai: request.ai === true }); return {};
      case 'report': await provider.report(repo, number, request.text); return {};
      case 'removeAsset': await provider.removeAsset(repo, number, request.assetId); return {};
      case 'createPlan': return { plan: await provider.createPlan(repo, request.input ?? {}) };
      case 'updatePlan': return { plan: await provider.updatePlan(repo, request.planId, request.input ?? {}) };
      default: throw badRequest('不支持的操作');
    }
  }

  /** 写操作串行执行；同一请求在执行中再次提交时复用同一个结果。 */
  async function act(request) {
    need(request && typeof request === 'object', '请求无效');
    const key = JSON.stringify(request);
    if (!writes.has(key)) {
      const task = queue.then(async () => {
        try {
          return await perform(request);
        } finally {
          invalidate();
        }
      });
      queue = task.catch(() => {});
      writes.set(key, task.finally(() => writes.delete(key)));
    }
    return writes.get(key);
  }

  /** 上传和其他写操作排在同一个队列里。 */
  async function upload({ projectId, number, name, data }) {
    const task = queue.then(async () => {
      try {
        const s = await settings.read();
        const project = projectOf(s, projectId);
        const provider = await providerFor(s, project.serverId);
        return { asset: await provider.upload(project.repo, number, { name, data }) };
      } finally {
        invalidate();
      }
    });
    queue = task.catch(() => {});
    return task;
  }

  async function readAsset({ projectId, number, assetId, commentId }) {
    const s = await settings.read();
    const project = projectOf(s, projectId);
    const provider = await providerFor(s, project.serverId);
    return provider.readAsset(project.repo, number, assetId, commentId);
  }

  /** 批量改：逐条执行，失败的列出来，不因一条失败停下。 */
  async function batch({ items, op } = {}) {
    need(Array.isArray(items) && items.length > 0 && items.length <= 200, '一次最多改 200 条');
    need(op && typeof op === 'object', '请求无效');
    let ok = 0;
    const failed = [];
    const rolled = [];
    for (const item of items) {
      const base = { projectId: item?.projectId, number: item?.number, ifUpdated: item?.ifUpdated };
      try {
        if (op.done === true) {
          const { roll } = await act({ ...base, action: 'done' });
          if (roll) rolled.push({ projectId: base.projectId, number: base.number, to: roll.to, undo: roll.undo });
        } else {
          const changes = {};
          for (const name of ['due', 'priority', 'status', 'planId']) if (name in op) changes[name] = op[name];
          need(Object.keys(changes).length, '没有要改的内容');
          await act({ ...base, action: 'update', changes });
        }
        ok += 1;
      } catch (error) {
        failed.push({ projectId: base.projectId, number: base.number, message: error.message });
      }
    }
    return { ok, failed, rolled };
  }

  // ---------------------------------------------------------------- 设置
  async function view(s) {
    const current = s ?? (await settings.read());
    const servers = await Promise.all(current.servers.map(async (server) => ({
      ...server, tokenSet: !!(await tokens.get(server.id)),
    })));
    return {
      revision: current.revision, servers, projects: current.projects, preferences: current.preferences,
      systemTimeZone: systemTimeZone(), colors: COLORS, labelCount: LABELS.length, sources: describeSources(),
    };
  }

  async function save(revision, change) {
    need(Number.isInteger(revision), '缺少版本号');
    try {
      return await settings.update(revision, change);
    } finally {
      invalidate();
    }
  }

  async function probe({ id, type: wanted, url, token }) {
    const s = await settings.read();
    const existing = id ? serverOf(s, id) : null;
    const type = existing?.type ?? wanted ?? DEFAULT_TYPE;
    need(!wanted || wanted === type, '来源类型不能改，请另外添加一个');
    const target = sourceOf(type).url ?? normalizeUrl(url ?? existing?.url);
    let secret = typeof token === 'string' ? token.trim() : '';
    if (!secret) {
      // 旧令牌只发给原来的地址。
      need(existing && existing.url === target, existing ? '改了地址要重新填写令牌' : '请填写访问令牌');
      secret = await tokens.get(existing.id);
      need(secret, '请填写访问令牌');
    }
    need(/^[\x21-\x7E]+$/.test(secret), '令牌格式不对');
    const { login } = await connect(s, { type, url: target, token: secret }).user();
    return { type, login, url: target, token: secret, insecure: target.startsWith('http:') };
  }

  async function testServer(request) {
    const { login, url, insecure } = await probe(request);
    return { login, url, insecure };
  }

  async function saveServer({ revision, id, type, name, url, token }) {
    const label = text(name, '名称', 60);
    const found = await probe({ id, type, url, token });
    const serverId = id ?? newId('s');
    await save(revision, (s) => {
      const server = { id: serverId, type: found.type, name: label, url: found.url, user: found.login };
      const index = s.servers.findIndex((x) => x.id === serverId);
      if (index < 0) s.servers.push(server);
      else s.servers[index] = server;
      return s;
    });
    await tokens.set(serverId, found.token);
    invalidate();
    return { ...(await view()), savedId: serverId };
  }

  async function removeServer({ revision, id }) {
    const next = await save(revision, (s) => {
      serverOf(s, id);
      need(!s.projects.some((p) => p.serverId === id), '还有项目在用这台服务器，先移除它们');
      s.servers = s.servers.filter((x) => x.id !== id);
      return s;
    });
    await tokens.remove(id);
    return view(next);
  }

  async function searchRepos(serverId, query) {
    const provider = await providerFor(await settings.read(), serverId);
    return { repos: await provider.searchRepos(String(query ?? '').slice(0, 100)) };
  }

  async function saveProject(request) {
    const s = await settings.read();
    const inbox = request.inbox === true || request.id === INBOX;
    const old = s.projects.find((p) => p.id === (inbox ? INBOX : request.id));
    need(!request.id || inbox || old, '项目不存在');
    const project = {
      id: inbox ? INBOX : old?.id ?? newId('p'),
      serverId: request.serverId ?? old?.serverId,
      repo: text(request.repo ?? old?.repo, '仓库', 200),
      name: text(request.name ?? old?.name ?? (inbox ? '收件箱' : request.repo?.split('/')[1]), '名称', 60),
      color: request.color ?? old?.color ?? (inbox ? '#6b7280' : COLORS[s.projects.filter((p) => p.id !== INBOX).length % COLORS.length]),
      workspace: String(request.workspace ?? old?.workspace ?? '').trim(),
      enabled: request.enabled ?? old?.enabled ?? true,
    };
    need(/^[^/\s]+\/[^/\s]+$/.test(project.repo), '仓库应写成 owner/repo');
    need(/^#[0-9a-fA-F]{6}$/.test(project.color), '颜色无效');
    need(!project.workspace || isAbsolute(project.workspace), '本机目录要写完整路径');
    need(typeof project.enabled === 'boolean', '请求无效');
    serverOf(s, project.serverId);
    if (!old || old.repo !== project.repo || old.serverId !== project.serverId) {
      project.repo = (await (await providerFor(s, project.serverId)).repoInfo(project.repo)).repo;
    }
    const next = await save(request.revision, (draft) => {
      serverOf(draft, project.serverId);
      const taken = draft.projects.find((p) => p.id !== project.id && p.serverId === project.serverId
        && p.repo.toLowerCase() === project.repo.toLowerCase());
      if (taken) throw badRequest(`这个仓库已经添加过了（${taken.name}）`);
      const index = draft.projects.findIndex((p) => p.id === project.id);
      if (index < 0) draft.projects.push(project);
      else draft.projects[index] = project;
      return draft;
    });
    return { ...(await view(next)), savedId: project.id };
  }

  async function removeProject({ revision, id }) {
    return view(await save(revision, (s) => {
      need(s.projects.some((p) => p.id === id), '项目不存在');
      s.projects = s.projects.filter((p) => p.id !== id);
      return s;
    }));
  }

  async function orderProjects({ revision, ids }) {
    return view(await save(revision, (s) => {
      need(Array.isArray(ids), '请求无效');
      const rank = (p) => (ids.includes(p.id) ? ids.indexOf(p.id) : ids.length);
      s.projects.sort((a, b) => rank(a) - rank(b));
      return s;
    }));
  }

  async function prepare({ projectId, apply }) {
    const s = await settings.read();
    const project = s.projects.find((p) => p.id === projectId);
    need(project, '项目不存在');
    const provider = await providerFor(s, project.serverId);
    try {
      return { changes: await provider.prepare(project.repo, { apply: apply === true }) };
    } finally {
      if (apply === true) invalidate();
    }
  }

  async function setPreferences({ revision, timeZone }) {
    need(timeZone === null || (typeof timeZone === 'string' && isTimeZone(timeZone)), '时区无效');
    const next = await save(revision, (s) => {
      s.preferences = { ...s.preferences, timeZone };
      return s;
    });
    // 时区已经存好；巡查时间没跟上不算保存失败。
    await Promise.all(Object.values(daily ?? {}).map((task) => task.retime(zoneOf(next)).catch(() => {})));
    return view(next);
  }

  // ---------------------------------------------------------------- 今日简报
  const inboxOf = (s) => {
    const inbox = s.projects.find((p) => p.id === INBOX && p.enabled !== false);
    if (!inbox) throw new AppError('今日简报存在收件箱里，请先在设置里选收件箱', 'bad-request');
    return inbox;
  };

  /** 上一份简报原样读出，不管是哪天的。 */
  async function lastBrief() {
    const s = await settings.read();
    const inbox = inboxOf(s);
    return (await providerFor(s, inbox.serverId)).brief(inbox.repo);
  }

  /** 只用刚读到的数据检查和保存。和其他写操作排在同一个队列里。 */
  function saveBrief(input, resolveRepo) {
    const task = queue.then(async () => {
      try {
        const s = await settings.read();
        const inbox = inboxOf(s);
        const seen = await overview({ fresh: true });
        if (seen.stale || !seen.data) throw new AppError(`连不上服务器，这次不生成简报：${seen.error}`, 'network');
        const provider = await providerFor(s, inbox.serverId);
        const tasks = new Map(seen.data.tasks.map((t) => [t.key, t]));
        const refOf = (project) => ({ repo: project.repo, ...(project.serverId === inbox.serverId ? {} : { host: hostOf(s, project) }) });
        const content = parseInput(input, {
          today: seen.data.today,
          lookup: (item) => {
            const project = resolveRepo(s.projects, item.project);
            return { ...refOf(project), task: tasks.get(`${project.id}#${item.number}`) };
          },
        });
        const brief = nextBrief(await provider.brief(inbox.repo), content, { today: seen.data.today, now: now() });
        const refs = new Map(seen.data.projects.map((p) => [p.id, refOf(p)]));
        const titles = new Map(seen.data.tasks.map((t) => [refKey({ ...refs.get(t.projectId), number: t.number }), t.title]));
        await provider.saveBrief(inbox.repo, brief, { titles, review: !!content.review });
        return { brief };
      } finally {
        invalidate();
      }
    });
    queue = task.catch(() => {});
    return task;
  }

  // ---------------------------------------------------------------- 每天自动做
  const unsupported = { available: false, state: 'off', time: null, next: null, running: false, session: null, lastRun: null };

  async function getDaily() {
    const s = await settings.read();
    const [patrol, brief] = await Promise.all(['patrol', 'brief'].map(async (name) => (daily ? daily[name].status() : unsupported)));
    return { patrol, brief, inbox: s.projects.some((p) => p.id === INBOX && p.enabled !== false) };
  }

  function dailyTask(name) {
    need(daily, '当前环境不支持定时任务');
    need(name === 'patrol' || name === 'brief', '请求无效');
    return daily[name];
  }

  async function setDaily({ name, enabled, time } = {}) {
    const task = dailyTask(name);
    const s = await settings.read();
    if (name === 'brief' && enabled === true) inboxOf(s);
    await task.set({ enabled, time, timeZone: zoneOf(s) });
    return getDaily();
  }

  async function runDaily({ name } = {}) {
    await dailyTask(name).run();
    return getDaily();
  }

  // ---------------------------------------------------------------- 版面
  // 版面单独存：拖一下宽度不能让设置版本号变化、离线缓存作废。
  let layoutQueue = Promise.resolve();

  async function getLayout() {
    let detailWidth = null;
    try {
      if (layoutFile) detailWidth = JSON.parse(await readFile(layoutFile, 'utf8'))?.detailWidth;
    } catch {
      // 没有文件或内容损坏时用默认宽度。
    }
    return { detailWidth: isDetailWidth(detailWidth) ? detailWidth : null };
  }

  async function setLayout({ detailWidth }) {
    need(detailWidth === null || isDetailWidth(detailWidth), '宽度无效');
    const task = layoutQueue.then(async () => {
      if (!layoutFile) return;
      await mkdir(dirname(layoutFile), { recursive: true });
      await writeFile(`${layoutFile}.tmp`, `${JSON.stringify({ detailWidth })}\n`, { mode: 0o600 });
      await rename(`${layoutFile}.tmp`, layoutFile);
    });
    layoutQueue = task.catch(() => {});
    await task;
    return { detailWidth };
  }

  // ---------------------------------------------------------------- 提醒
  // 页面弹通知前先登记，多个窗口或重启都不会重复弹。
  let reminded = null;
  let claimQueue = Promise.resolve();

  async function claimReminders({ items } = {}) {
    need(Array.isArray(items) && items.length <= 200 && items.every((i) => typeof i?.key === 'string'
      && i.key.length <= 200 && Number.isSafeInteger(i.at)), '请求无效');
    const task = claimQueue.then(async () => {
      if (!reminded) {
        try {
          reminded = new Map(Object.entries(JSON.parse(await readFile(remindedFile, 'utf8'))));
        } catch {
          reminded = new Map();
        }
      }
      const next = new Map([...reminded].filter(([, at]) => at >= now() - REMINDED_MS));
      const claimed = [];
      for (const { key, at } of items) {
        const id = `${key}@${at}`;
        if (next.has(id)) continue;
        next.set(id, at);
        claimed.push(key);
      }
      if (claimed.length && remindedFile) {
        await mkdir(dirname(remindedFile), { recursive: true });
        await writeFile(`${remindedFile}.tmp`, JSON.stringify(Object.fromEntries(next)), { mode: 0o600 });
        await rename(`${remindedFile}.tmp`, remindedFile);
      }
      reminded = next;
      return { claimed };
    });
    claimQueue = task.catch(() => {});
    return task;
  }

  // ---------------------------------------------------------------- 本机目录
  async function listWorkspaces() {
    return { workspaces: workspaces ? await workspaces.list() : [] };
  }

  async function openWorkspace({ projectId }) {
    const project = projectOf(await settings.read(), projectId);
    if (!project.workspace) throw new AppError(`「${project.name}」没有关联本机目录，在设置里编辑项目后再试`, 'no-workspace');
    const found = await stat(project.workspace).catch(() => null);
    if (!found?.isDirectory()) throw new AppError('关联的本机目录不存在了，请在设置里重新选择', 'no-workspace');
    need(workspaces, '当前环境不支持打开工作区');
    return { workspaceId: await workspaces.open(project.workspace) };
  }

  return {
    overview, detail, act, batch, upload, readAsset,
    getSettings: () => view(), testServer, saveServer, removeServer, searchRepos,
    saveProject, removeProject, orderProjects, prepare, setPreferences,
    getLayout, setLayout, claimReminders, listWorkspaces, openWorkspace, getDaily, setDaily, runDaily, lastBrief, saveBrief,
    readSettings: () => settings.read(),
  };
}
