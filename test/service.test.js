import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { API_PREFIX, createHandler, statusOf } from '../lib/http.js';
import { createRunner, TaskError } from '../lib/runner.js';
import { BadRequest, createService, toCommand } from '../lib/service.js';

const projects = [{ name: 'A', repo: 'me/app', workspace: '/tmp/a' }];
const overviewJson = JSON.stringify({ projects, tasks: [], badge: 0 });

function fakeRun(overrides = {}) {
  const calls = [];
  const run = async (args, input) => {
    calls.push({ args, input });
    const handler = overrides[args[0] === 'overview' ? 'overview' : args[2]];
    if (handler) return handler(args, input);
    return args[0] === 'overview' ? overviewJson : 'ok';
  };
  return { run, calls };
}

test('页面操作只翻译成固定的命令', () => {
  const base = { repo: 'me/app', number: 3 };
  assert.deepEqual(toCommand({ ...base, action: 'done', ifUpdated: '2026-12-28T10:00:00+08:00' }, projects).args,
    ['--repo', 'me/app', 'close', '3', '--if-updated', '2026-12-28T10:00:00+08:00']);
  assert.deepEqual(toCommand({ ...base, action: 'check', index: 0, checked: false, expect: '--repo x/y' }, projects).args,
    ['--repo', 'me/app', 'check', '3', '1', '--off', '--expect=--repo x/y']);
  assert.deepEqual(toCommand({ ...base, action: 'due', due: null }, projects).args.slice(2),
    ['edit', '3', '--due', 'none']);
  const created = toCommand({ action: 'create', repo: 'me/app', title: '--help', due: '2026-12-29' }, projects);
  assert.ok(created.args.includes('--title=--help'));
  assert.equal(created.input, '');
});

test('拒绝未知项目、未知操作和畸形参数', () => {
  const base = { repo: 'me/app', number: 3 };
  for (const request of [
    null,
    { action: 'done', repo: 'other/repo', number: 1 },
    { ...base, action: 'delete' },
    { ...base, action: 'done', number: '3' },
    { ...base, action: 'done', ifUpdated: '--force' },
    { ...base, action: 'status', status: 'closed' },
    { ...base, action: 'due', due: '12/29' },
    { ...base, action: 'note', text: '  ' },
    { action: 'create', repo: 'me/app', title: '' },
  ]) {
    assert.throws(() => toCommand(request, projects), BadRequest, JSON.stringify(request));
  }
});

test('缓存 30 秒，读取失败时返回上次数据并标记过期', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'tb-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const cacheFile = join(folder, 'overview.json');
  let clock = 1000;
  let broken = false;
  const { run, calls } = fakeRun({
    overview: () => {
      if (broken) throw new TaskError('无法访问 Gitea', 4);
      return overviewJson;
    },
  });
  const service = createService({ run, cacheFile, now: () => clock });
  assert.equal((await service.overview()).stale, false);
  await service.overview();
  assert.equal(calls.length, 1);
  clock += 31_000;
  await service.overview();
  assert.equal(calls.length, 2);
  broken = true;
  const stale = await service.overview({ fresh: true });
  assert.equal(stale.stale, true);
  assert.equal(stale.data.projects[0].repo, 'me/app');
  assert.match(stale.error, /无法访问/);
  // 缓存文件异步写入；重启后的服务能读到它。
  for (let i = 0; i < 50; i += 1) {
    if (await readFile(cacheFile, 'utf8').catch(() => null)) break;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  const restarted = await createService({ run, cacheFile, now: () => clock }).overview();
  assert.equal(restarted.stale, true);
  assert.equal(restarted.data.projects.length, 1);
});

test('重复点击只执行一次，写操作串行，写完丢弃缓存', async () => {
  const order = [];
  const slow = async (args) => {
    order.push(`start ${args[3]}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
    order.push(`end ${args[3]}`);
    return 'ok';
  };
  const { run, calls } = fakeRun({ close: slow });
  const service = createService({ run });
  await service.overview();
  const done = (number) => service.act({ action: 'done', repo: 'me/app', number });
  await Promise.all([done(1), done(1), done(2)]);
  assert.deepEqual(order, ['start 1', 'end 1', 'start 2', 'end 2']);
  await service.overview();
  assert.equal(calls.filter((c) => c.args[0] === 'overview').length, 2);
});

test('读取途中发生写操作时，不把写之前的数据交给页面', async () => {
  let version = 'old';
  let release;
  let reads = 0;
  const { run } = fakeRun({
    overview: async () => {
      reads += 1;
      const seen = version;
      if (reads === 2) await new Promise((resolve) => { release = resolve; });
      return JSON.stringify({ projects, version: seen });
    },
    close: () => { version = 'new'; return 'ok'; },
  });
  const service = createService({ run });
  await service.overview();
  const polling = service.overview({ fresh: true });
  await new Promise((resolve) => setTimeout(resolve, 5));
  await service.act({ action: 'done', repo: 'me/app', number: 1 });
  release();
  assert.equal((await polling).data.version, 'new');
});

test('写失败后下一个写操作照常执行', async () => {
  const { run } = fakeRun({
    close: (args) => {
      if (args[3] === '1') throw new TaskError('已在别处修改过', 5);
      return 'ok';
    },
  });
  const service = createService({ run });
  const done = (number) => service.act({ action: 'done', repo: 'me/app', number });
  await assert.rejects(done(1), /别处修改/);
  assert.equal(await done(2), 'ok');
});

async function request(handler, { method = 'GET', url, body, type = 'application/json', owner = true }) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(body)]);
  Object.assign(req, { method, url, headers: { 'content-type': type } });
  const res = {
    headersSent: false,
    writeHead(status) { this.status = status; },
    end(text) { this.body = text && JSON.parse(text); },
  };
  await handler(req, res, { principal: { kind: owner ? 'owner' : 'guest' } });
  return res;
}

test('接口只认持有者和 JSON 请求，错误映射成状态码', async () => {
  const { run } = fakeRun({ close: () => { throw new TaskError('冲突', 5); } });
  const handler = createHandler({ service: createService({ run }), openWorkspace: async (dir) => `ws:${dir}` });
  const action = JSON.stringify({ action: 'done', repo: 'me/app', number: 1 });
  const url = `${API_PREFIX}/action`;
  assert.equal((await request(handler, { url: `${API_PREFIX}/overview`, owner: false })).status, 403);
  assert.equal((await request(handler, { method: 'POST', url, body: action, type: 'text/plain' })).status, 400);
  assert.equal((await request(handler, { method: 'POST', url, body: action })).status, 409);
  assert.equal((await request(handler, { method: 'POST', url, body: '{' })).status, 400);
  assert.equal((await request(handler, { url: `${API_PREFIX}/nothing` })).status, 404);
  const workspace = await request(handler, { method: 'POST', url: `${API_PREFIX}/workspace`, body: '{"repo":"me/app"}' });
  assert.deepEqual(workspace.body, { workspaceId: 'ws:/tmp/a' });
  assert.equal(statusOf(new TaskError('', 4)), 503);
});

test('脚本的退出码和错误信息原样带回', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'tb-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const script = join(folder, 'fake.py');
  const { writeFile } = await import('node:fs/promises');
  await writeFile(script, 'import sys\nif sys.argv[1] == "fail":\n    print("错误：内容冲突", file=sys.stderr)\n    sys.exit(5)\nprint(sys.stdin.read() + "|" + sys.argv[1])\n');
  const run = createRunner({ script });
  assert.equal((await run(['a b; rm -rf /'], '输入')).trim(), '输入|a b; rm -rf /');
  await assert.rejects(run(['fail']), (error) => error.code === 5 && error.message === '内容冲突');
});
