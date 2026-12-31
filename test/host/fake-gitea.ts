// 内存版 Gitea：自动测试和页面验收用。
// 单独运行：node test/host/fake-gitea.ts --serve [端口]
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { CreateInput } from '../../src/shared/api.ts';

export interface FakeLabel { id: number; name: string; color?: string; description?: string; exclusive?: boolean }
export interface FakeAsset { id: number; uuid: string; name: string; size: number; created_at: string; browser_download_url: string }
export interface FakeComment { id: number; body: string; user: { login: string }; created_at: string; assets?: FakeAsset[] }
export interface FakeMilestone { id: number; title?: string; state: string; description: string; due_on: string | null }
export interface FakeIssue {
  number: number;
  title: string;
  body: string;
  state: string;
  labels: FakeLabel[];
  due_date: string | null;
  milestone: FakeMilestone | null;
  content_version: number;
  updated_at: string;
  closed_at: string | null;
  html_url: string;
  assets?: FakeAsset[];
}
export interface FakeRepo {
  full_name: string;
  private: boolean;
  labels: FakeLabel[];
  issues: Map<number, FakeIssue>;
  comments: Map<number, FakeComment[]>;
  milestones: Map<number, FakeMilestone>;
  next: number;
}
export interface FakeGitea {
  token: string;
  repos: Map<string, FakeRepo>;
  writes: string[];
  readOnly: boolean;
  redirect: boolean;
  maxPage: number;
  fail: RegExp | null;
  files: Map<string, Buffer>;
  url: string;
  addRepo(name: string, options?: { isPrivate?: boolean; issues?: boolean }): FakeRepo;
  close(): Promise<void>;
}

/** 请求里的 JSON，只列假服务器用到的字段。 */
interface JsonBody {
  name: string;
  title: string;
  body: string;
  labels: number[];
  due_date?: string;
  milestone?: number;
  content_version?: number;
  unset_due_date?: boolean;
  state?: string;
}
interface Upload { name: string; size: number; data: Buffer }
type Reply = [status: number, data: unknown, headers?: Record<string, string>];

const ALLOWED = /\.(png|jpe?g|gif|webp|svg|pdf|txt|md|zip|mp4|mov|json|csv|log)$/i;

export async function startFakeGitea({ token = 'test-token', port = 0, maxPage = 50 } = {}): Promise<FakeGitea> {
  const repos = new Map<string, FakeRepo>();
  const state = { token, repos, writes: [] as string[], readOnly: false, redirect: false, maxPage, fail: null } as FakeGitea;
  let id = 100;
  let tick = Date.parse('2026-12-01T00:00:00Z');
  const stamp = () => new Date((tick += 1000)).toISOString().replace('.000Z', 'Z');

  state.files = new Map(); // uuid → 内容
  state.addRepo = (name, { isPrivate = true } = {}) => {
    const repo: FakeRepo = { full_name: name, private: isPrivate, labels: [], issues: new Map(), comments: new Map(), milestones: new Map(), next: 1 };
    repos.set(name.toLowerCase(), repo);
    return repo;
  };

  const labelsOf = (repo: FakeRepo, ids: number[]) => repo.labels.filter((l) => ids.includes(l.id));

  function handle(method: string, path: string, query: URLSearchParams, body: JsonBody): Reply {
    const download = /^\/attachments\/([0-9a-f-]+)$/.exec(path);
    if (download) return state.files.has(download[1]) ? [200, state.files.get(download[1])] : [404, { message: 'not found' }];
    if (path === '/version') return [200, { version: '28.3.0' }];
    if (path === '/user') return [200, { login: 'tester' }];
    if (path === '/repos/search') {
      const q = (query.get('q') ?? '').toLowerCase();
      const found = [...repos.values()].filter((r) => r.full_name.toLowerCase().includes(q));
      return [200, { ok: true, data: found.map((r) => ({ full_name: r.full_name, private: r.private, permissions: { push: true } })) }];
    }
    const match = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(path);
    const repo = match && repos.get(`${decodeURIComponent(match[1])}/${decodeURIComponent(match[2])}`.toLowerCase());
    if (!repo) return [404, { message: 'not found' }];
    const rest = match[3] ?? '';
    const paged = (list: unknown[]): Reply => {
      const limit = Math.min(Number(query.get('limit') ?? 30), state.maxPage);
      const page = Number(query.get('page') ?? 1);
      return [200, list.slice((page - 1) * limit, page * limit), { 'x-total-count': String(list.length) }];
    };
    if (rest === '') return [200, { full_name: repo.full_name, private: repo.private }];
    if (rest === '/labels') {
      if (method === 'GET') return paged(repo.labels);
      const label: FakeLabel = { id: ++id, ...body };
      repo.labels.push(label);
      return [201, label];
    }
    let m = /^\/issues\/(comments\/)?(\d+)\/assets(?:\/(\d+))?$/.exec(rest);
    if (m) {
      const owner: { assets?: FakeAsset[] } | undefined = m[1]
        ? [...repo.comments.values()].flat().find((c) => c.id === Number(m![2]))
        : repo.issues.get(Number(m[2]));
      if (!owner) return [404, { message: 'not found' }];
      owner.assets ??= [];
      if (m[3]) {
        const asset = owner.assets.find((a) => a.id === Number(m![3]));
        if (!asset) return [404, { message: 'not found' }];
        if (method !== 'DELETE') return [200, asset];
        owner.assets.splice(owner.assets.indexOf(asset), 1);
        state.files.delete(asset.uuid);
        return [204, null];
      }
      if (method === 'GET') return [200, owner.assets];
      const file = (body as unknown as Map<string, Upload>).get('attachment')!;
      const name = query.get('name') ?? file.name;
      if (!ALLOWED.test(name)) return [422, { message: 'file type is not allowed' }];
      const asset = { id: ++id, uuid: randomUUID(), name, size: file.size, created_at: stamp(), browser_download_url: 'http://elsewhere.invalid/never-used' };
      owner.assets.push(asset);
      state.files.set(asset.uuid, file.data);
      return [201, asset];
    }
    m = /^\/labels\/(\d+)$/.exec(rest);
    if (m) {
      const label = repo.labels.find((l) => l.id === Number(m![1]));
      Object.assign(label!, body);
      return [200, label];
    }
    if (rest === '/milestones') {
      if (method === 'GET') return paged([...repo.milestones.values()]);
      const item: FakeMilestone = { id: ++id, state: 'open', description: '', due_on: null, ...body };
      repo.milestones.set(item.id, item);
      return [201, item];
    }
    m = /^\/milestones\/(\d+)$/.exec(rest);
    if (m) {
      const item = repo.milestones.get(Number(m[1]));
      if (!item) return [404, { message: 'not found' }];
      if (method === 'PATCH') Object.assign(item, body);
      return [200, item];
    }
    if (rest === '/issues') {
      if (method === 'GET') return paged([...repo.issues.values()]);
      const number = repo.next++;
      const issue: FakeIssue = {
        number, title: body.title, body: body.body ?? '', state: 'open', labels: labelsOf(repo, body.labels ?? []),
        due_date: body.due_date ?? null, milestone: repo.milestones.get(body.milestone!) ?? null,
        content_version: 0, updated_at: stamp(), closed_at: null, html_url: `https://example.invalid/${repo.full_name}/issues/${number}`,
      };
      repo.issues.set(number, issue);
      return [201, issue];
    }
    m = /^\/issues\/comments\/(\d+)$/.exec(rest);
    if (m) {
      for (const list of repo.comments.values()) {
        const comment = list.find((c) => c.id === Number(m![1]));
        if (!comment) continue;
        if (method === 'DELETE') {
          list.splice(list.indexOf(comment), 1);
          return [200, {}];
        }
        return [200, Object.assign(comment, { body: body.body })];
      }
      return [404, { message: 'not found' }];
    }
    m = /^\/issues\/(\d+)(\/labels|\/comments)?$/.exec(rest);
    const issue = m && repo.issues.get(Number(m[1]));
    if (!issue) return [404, { message: 'not found' }];
    if (m![2] === '/labels') {
      issue.labels = labelsOf(repo, body.labels);
      issue.updated_at = stamp();
      return [200, issue.labels];
    }
    if (m![2] === '/comments') {
      const list = repo.comments.get(issue.number) ?? [];
      repo.comments.set(issue.number, list);
      if (method === 'GET') return [200, list];
      const comment: FakeComment = { id: ++id, body: body.body, user: { login: 'tester' }, created_at: stamp() };
      list.push(comment);
      issue.updated_at = stamp();
      return [201, comment];
    }
    if (method === 'PATCH') {
      const { content_version: version, unset_due_date: unset, milestone, ...changes } = body;
      if (version !== undefined && version !== issue.content_version) return [409, { message: 'issue already changed' }];
      if (unset) issue.due_date = null;
      if (milestone !== undefined) issue.milestone = repo.milestones.get(milestone) ?? null;
      if ('body' in changes) issue.content_version += 1;
      if (changes.state) issue.closed_at = changes.state === 'closed' ? stamp() : null;
      Object.assign(issue, changes);
      issue.updated_at = stamp();
    }
    return [200, issue];
  }

  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const url = new URL(req.url!, 'http://fake');
    const reply = (status: number, data: unknown, headers: Record<string, string> = {}) => {
      const binary = Buffer.isBuffer(data);
      res.writeHead(status, { 'Content-Type': binary ? 'application/octet-stream' : 'application/json', ...headers });
      res.end(binary ? data : JSON.stringify(data));
    };
    if (state.redirect) return reply(302, {}, { Location: 'http://elsewhere.invalid/' });
    if (req.headers.authorization !== `token ${state.token}`) return reply(401, { message: 'invalid token' });
    const path = url.pathname.replace(/^\/api\/v1/, '');
    if (req.method !== 'GET') {
      if (state.readOnly) return reply(403, { message: 'token does not have at least one of required scope(s), required=[write:issue], token scope=read:issue' });
      state.writes.push(`${req.method} ${path}`);
    }
    if (state.fail?.test(`${req.method} ${path}`)) return reply(500, { message: 'boom' });
    const raw = Buffer.concat(chunks);
    const type = req.headers['content-type'] ?? '';
    let body = {} as JsonBody;
    if (type.startsWith('multipart/')) {
      const form = await new Response(raw as Uint8Array<ArrayBuffer>, { headers: { 'content-type': type } }).formData();
      const file = form.get('attachment') as File;
      const data = Buffer.from(await file.arrayBuffer());
      body = new Map([['attachment', { name: file.name, size: data.length, data }]]) as unknown as JsonBody;
    } else if (raw.length) body = JSON.parse(raw.toString('utf8'));
    const [status, data, headers] = handle(req.method!, path, url.searchParams, body);
    return reply(status, data, headers);
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  state.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  state.close = () => new Promise<void>((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });
  return state;
}

/** 页面验收用的示例数据。日期相对今天。 */
export async function seed(fake: FakeGitea) {
  const { createGiteaProvider } = await import('../../src/server/providers/gitea.ts');
  const { createTasks } = await import('../../src/server/tasks.ts');
  const { addDays, dateIn, systemTimeZone } = await import('../../src/shared/dates.ts');
  const zone = systemTimeZone();
  const today = dateIn(zone, Date.now());
  const day = (n: number) => addDays(today!, n);
  const provider = createTasks(createGiteaProvider({ url: fake.url, token: fake.token, timeZone: zone }), { timeZone: zone });
  for (const name of ['me/inbox', 'me/bookkeeping', 'me/website']) {
    fake.addRepo(name);
    await provider.prepare(name, { apply: true });
  }
  fake.addRepo('me/dsh-plugins');
  fake.addRepo('me/public-notes', { isPrivate: false });
  const app = 'me/bookkeeping';
  const web = 'me/website';
  const v1 = await provider.createPlan(app, { title: '1.0 上线', due: day(23), description: '## 目标\n\n内测反馈清零后上架。' });
  const grow = await provider.createPlan(web, { title: '开年拉新', due: day(34) });
  const add = (repo: string, title: string, input: Omit<CreateInput, 'title'> = {}) => provider.create(repo, { title, ...input });
  await add(app, '给内测用户发更新说明', { due: day(-1), priority: 'P1', planId: v1.id, by: 'both',
    body: '0.9 版修了导入和同步问题，告诉内测用户可以更新，并收一下反馈。\n\n- [x] 确认内测版本号\n- [ ] 发到内测群\n- [ ] 两天后汇总反馈\n\n```text\n0.9 版已经可以更新啦：\n导入账单不再重复，多设备同步更快。\n```' });
  await provider.note(app, 1, '话术已起草，版本号还需要你确认。', { ai: true });
  await add(app, '回复应用商店的两条评论', { due: day(-2), priority: 'P2', by: 'me' });
  await add('me/inbox', '续费域名和服务器', { due: today, priority: 'P1' });
  await add(app, '修复导出 CSV 时中文乱码', { due: today, priority: 'P0', status: 'doing', planId: v1.id, by: 'ai', type: 'bug' });
  await add(web, '首页改版：首屏文案和截图', { due: day(3), status: 'doing', planId: grow.id, body: '- [x] 定结构\n- [x] 写标题\n- [ ] 出截图\n- [ ] 移动端检查\n- [ ] 上线' });
  await add(app, '深色模式下统计图看不清', { status: 'review', by: 'ai', planId: v1.id, type: 'bug' });
  await add('me/inbox', '给房东转房租', { due: day(4), priority: 'P2', by: 'me' });
  await add(app, '写 1.0 版本的商店介绍', { due: day(1), planId: v1.id });
  await add(web, '整理常见问题页面', { due: day(2), planId: grow.id });
  await add(app, '上线前检查隐私说明', { due: day(7), priority: 'P1', status: 'blocked', planId: v1.id });
  await add('me/inbox', '周末体检预约');
  await add(web, '首页加载太慢', { priority: 'P2' });
  await add(app, '支持多币种记账', { status: 'idea', type: 'feature' });
  await add(app, '桌面小组件', { status: 'idea', type: 'feature' });
  const done = await add(app, '内测版打包发给 10 个人', { planId: v1.id });
  await provider.close(app, done.number);
}

if (process.argv.includes('--serve')) {
  const port = Number(process.argv[process.argv.indexOf('--serve') + 1]) || 0;
  const fake = await startFakeGitea({ port });
  await seed(fake);
  console.log(`假 Gitea：${fake.url}  令牌：${fake.token}`);
}
