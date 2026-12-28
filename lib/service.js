// 总览缓存和固定的几种写操作。页面能做的事只有这里列出的这些。
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { TaskError } from './runner.js';

const CACHE_MS = 30_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = new Set(['idea', 'ready', 'doing', 'review', 'blocked']);

export class BadRequest extends Error {}

function need(condition, message) {
  if (!condition) throw new BadRequest(message);
}

function text(value, label, max) {
  need(typeof value === 'string' && value.trim() !== '', `${label}不能为空`);
  need(value.length <= max, `${label}太长`);
  return value.trim();
}

/** 把页面操作翻译成 tasks.py 参数；不认识的一律拒绝。 */
export function toCommand(request, projects) {
  need(request && typeof request === 'object', '请求无效');
  const { action } = request;
  if (action === 'create') {
    const project = projects.find((p) => p.repo === request.repo);
    need(project, '未知项目');
    const args = ['--repo', project.repo, 'create', '--type', 'task', '--status', 'ready', '--by', 'me',
      `--title=${text(request.title, '标题', 200)}`, '--body-file', '-'];
    if (request.due) {
      need(DATE.test(request.due), '日期无效');
      args.push('--due', request.due);
    }
    return { args, input: '' };
  }
  need(projects.some((p) => p.repo === request.repo), '未知项目');
  need(Number.isInteger(request.number) && request.number > 0, '编号无效');
  const head = ['--repo', request.repo];
  const number = String(request.number);
  const guard = [];
  if (request.ifUpdated !== undefined) {
    need(typeof request.ifUpdated === 'string' && /^[0-9T:+.Z-]{10,40}$/.test(request.ifUpdated), '版本无效');
    guard.push('--if-updated', request.ifUpdated);
  }
  switch (action) {
    case 'done':
      return { args: [...head, 'close', number, ...guard] };
    case 'reopen':
      need(request.status === undefined || STATUSES.has(request.status), '状态无效');
      return { args: [...head, 'reopen', number, '--status', request.status ?? 'ready', ...guard] };
    case 'status':
      need(STATUSES.has(request.status), '状态无效');
      // 页面上的改状态是用户本人操作，接手「进行中」不需要再确认。
      return { args: [...head, 'status', number, request.status, '--force', ...guard] };
    case 'due':
      need(request.due === null || DATE.test(request.due), '日期无效');
      return { args: [...head, 'edit', number, '--due', request.due ?? 'none', ...guard] };
    case 'check': {
      need(Number.isInteger(request.index) && request.index >= 0, '勾选项无效');
      need(typeof request.checked === 'boolean', '勾选项无效');
      const args = [...head, 'check', number, String(request.index + 1)];
      if (!request.checked) args.push('--off');
      if (typeof request.expect === 'string') args.push(`--expect=${request.expect}`);
      return { args };
    }
    case 'note':
      return { args: [...head, 'note', number, '--body-file', '-'], input: text(request.text, '备注', 8000) };
    default:
      throw new BadRequest('不支持的操作');
  }
}

export function createService({ run, cacheFile, now = Date.now }) {
  let cache = null; // { data, at }
  let inflight = null;
  let generation = 0; // 写操作后递增，丢弃写之前发出的读取结果
  const writes = new Map();
  let queue = Promise.resolve();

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

  /** 读取期间发生过写操作，结果就是旧的，重读一次，不把它交给页面。 */
  async function fetchCurrent() {
    for (let attempt = 1; ; attempt += 1) {
      const started = generation;
      const entry = { data: JSON.parse(await run(['overview', '--json'])), at: now() };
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
    if (!fresh && cache && now() - cache.at < CACHE_MS) {
      return { data: cache.data, fetchedAt: cache.at, stale: false, error: null };
    }
    try {
      const entry = await read();
      return { data: entry.data, fetchedAt: entry.at, stale: false, error: null };
    } catch (error) {
      const last = cache ?? (await loadDisk());
      return { data: last?.data ?? null, fetchedAt: last?.at ?? null, stale: true, error: error.message };
    }
  }

  async function projects() {
    const current = cache ?? (await loadDisk()) ?? (await read());
    return current.data.projects;
  }

  /** 写操作串行执行；同一请求在执行中再次提交时复用同一个结果。 */
  async function act(request) {
    const command = toCommand(request, await projects());
    const key = JSON.stringify([command.args, command.input ?? '']);
    if (!writes.has(key)) {
      const task = queue.then(async () => {
        try {
          return (await run(command.args, command.input)).trim();
        } finally {
          generation += 1;
          cache = null;
          inflight = null;
        }
      });
      queue = task.catch(() => {});
      writes.set(key, task.finally(() => writes.delete(key)));
    }
    return writes.get(key);
  }

  async function detail(repo, number) {
    need((await projects()).some((p) => p.repo === repo), '未知项目');
    need(Number.isInteger(number) && number > 0, '编号无效');
    return JSON.parse(await run(['--repo', repo, 'show', String(number), '--json']));
  }

  async function workspaceOf(repo) {
    const project = (await projects()).find((p) => p.repo === repo);
    need(project, '未知项目');
    if (!project.workspace) throw new TaskError('这个项目没有登记本机目录', 1);
    return project.workspace;
  }

  return { overview, act, detail, workspaceOf };
}
