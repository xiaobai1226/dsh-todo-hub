import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, test } from 'node:test';
import { API_PREFIX, createHandler } from '../lib/http.js';
import { createService } from '../lib/service.js';
import { createSettings } from '../lib/settings.js';
import { createTools } from '../lib/tools.js';
import { seed, startFakeGitea } from './fake-gitea.js';

let fake;
let folder;
let secrets;
let service;
let clock;
const files = () => ({ settings: join(folder, 'settings.json'), cache: join(folder, 'overview.json'), layout: join(folder, 'layout.json') });

function build(extra = {}) {
  return createService({
    settings: createSettings(files().settings),
    cacheFile: files().cache,
    layoutFile: files().layout,
    now: () => Date.now() + clock,
    tokens: {
      get: async (id) => secrets.get(id) ?? null,
      set: async (id, token) => void secrets.set(id, token),
      remove: async (id) => void secrets.delete(id),
    },
    workspaces: { list: async () => [], open: async (dir) => `ws:${dir}` },
    ...extra,
  });
}

beforeEach(async () => {
  fake = await startFakeGitea({ token: 'secret-token-123' });
  await seed(fake);
  folder = await mkdtemp(join(tmpdir(), 'hub-'));
  secrets = new Map();
  clock = 0;
  service = build();
});
afterEach(async () => {
  await fake.close();
  await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
});

/** 走一遍引导：服务器、收件箱、两个项目。 */
async function configure() {
  let view = await service.getSettings();
  view = await service.saveServer({ revision: view.revision, name: '我的 Gitea', url: `${fake.url}/`, token: fake.token });
  const serverId = view.savedId;
  view = await service.saveProject({ revision: view.revision, inbox: true, serverId, repo: 'me/inbox' });
  view = await service.saveProject({ revision: view.revision, serverId, repo: 'me/bookkeeping', name: '记账 App', workspace: folder });
  const app = view.savedId;
  view = await service.saveProject({ revision: view.revision, serverId, repo: 'me/website', name: '官网' });
  return { serverId, app, web: view.savedId, revision: view.revision };
}

test('空白状态可以读，配置后看到全部待办', async () => {
  const empty = await service.overview();
  assert.equal(empty.data.configured, false);
  assert.deepEqual(empty.data.tasks, []);
  const { app } = await configure();
  const { data } = await service.overview();
  assert.equal(data.configured, true);
  assert.equal(data.projects.length, 3);
  assert.equal(data.tasks.length, 15);
  assert.equal(data.buckets.overdue.length, 2);
  assert.equal(data.buckets.today.length, 2);
  assert.equal(data.badge, 4);
  const plan = data.plans.find((p) => p.title === '1.0 上线');
  assert.deepEqual([plan.projectId, plan.done, plan.total, plan.blocked], [app, 1, 6, 1]);
});

test('令牌只进凭据库：配置、缓存和接口返回里都没有', async () => {
  await configure();
  const view = await service.getSettings();
  assert.equal(view.servers[0].tokenSet, true);
  const overview = await service.overview();
  await new Promise((resolve) => setTimeout(resolve, 50));
  for (const text of [JSON.stringify(view), JSON.stringify(overview),
    await readFile(files().settings, 'utf8'), await readFile(files().cache, 'utf8')]) {
    assert.ok(!text.includes(fake.token));
  }
});

test('改地址必须重填令牌，旧令牌不会发到新地址', async () => {
  const { serverId, revision } = await configure();
  const other = await startFakeGitea({ token: 'other' });
  await assert.rejects(service.saveServer({ revision, id: serverId, name: 'x', url: other.url }), /重新填写令牌/);
  await assert.rejects(service.testServer({ id: serverId, url: other.url }), /重新填写令牌/);
  await assert.rejects(service.testServer({ url: 'ftp://x', token: 't' }), /https/);
  assert.equal((await service.testServer({ id: serverId })).login, 'tester');
  await other.close();
});

test('版本号防止两个页面互相覆盖；重复仓库和在用的服务器不能动', async () => {
  const { serverId, app, revision } = await configure();
  await assert.rejects(service.removeProject({ revision: revision - 1, id: app }), { kind: 'conflict' });
  await assert.rejects(service.saveProject({ revision, serverId, repo: 'ME/Bookkeeping', name: '又一个' }), /已经添加过/);
  await assert.rejects(service.removeServer({ revision, id: serverId }), /还有项目在用/);
});

test('配置文件损坏时报错且不覆盖', async () => {
  await writeFile(files().settings, '{坏的');
  await assert.rejects(service.getSettings(), { kind: 'settings' });
  await assert.rejects(service.saveProject({ revision: 0, serverId: 's', repo: 'a/b' }), { kind: 'settings' });
  assert.equal((await service.overview()).errorKind, 'settings');
  assert.equal(await readFile(files().settings, 'utf8'), '{坏的');
});

test('部分项目读不到时其他照常；全部读不到时退回缓存', async () => {
  await configure();
  fake.fail = /GET \/repos\/me\/website/;
  const partial = await service.overview({ fresh: true });
  assert.equal(partial.stale, false);
  assert.match(partial.data.projects.find((p) => p.name === '官网').error, /500/);
  assert.ok(partial.data.tasks.length > 5);
  fake.fail = /GET /;
  const stale = await service.overview({ fresh: true });
  assert.equal(stale.stale, true);
  assert.ok(stale.data.tasks.length > 5);
  // 重启后读磁盘缓存；配置改过则缓存作废。
  await new Promise((resolve) => setTimeout(resolve, 50));
  service = build();
  assert.ok((await service.overview()).data.tasks.length > 5);
  const { revision } = await service.getSettings();
  await service.setPreferences({ revision, timeZone: 'UTC' });
  assert.equal((await service.overview()).data, null);
});

test('两台服务器上的同名仓库互不混淆', async () => {
  const { revision } = await configure();
  const other = await startFakeGitea({ token: 'second' });
  other.addRepo('me/website');
  let view = await service.saveServer({ revision, name: '公司', url: other.url, token: 'second' });
  view = await service.saveProject({ revision: view.revision, serverId: view.savedId, repo: 'me/website', name: '公司官网' });
  const second = view.savedId;
  const prepared = await service.prepare({ projectId: second, apply: true });
  assert.equal(prepared.changes.length, 13);
  const { task } = await service.act({ action: 'create', projectId: second, input: { title: '只在公司' } });
  assert.equal(task.key, `${second}#1`);
  assert.equal(fake.repos.get('me/website').issues.get(1).title, '首页改版：首屏文案和截图');
  await other.close();
});

test('重复提交只执行一次，写完缓存失效', async () => {
  const { app } = await configure();
  await service.overview();
  const request = { action: 'create', projectId: app, input: { title: '只建一次' } };
  const [a, b] = await Promise.all([service.act(request), service.act(request)]);
  assert.equal(a.task.number, b.task.number);
  assert.equal((await service.overview()).data.tasks.filter((t) => t.title === '只建一次').length, 1);
});

test('批量改：失败的逐条列出', async () => {
  const { app } = await configure();
  const { data } = await service.overview();
  const items = data.tasks.filter((t) => t.projectId === app && t.state === 'open').slice(0, 2)
    .map((t) => ({ projectId: t.projectId, number: t.number, ifUpdated: t.updated }));
  items.push({ projectId: app, number: 999 });
  const result = await service.batch({ items, op: { due: '2027-01-05' } });
  assert.equal(result.ok, 2);
  assert.equal(result.failed.length, 1);
  assert.equal(result.failed[0].number, 999);
});

test('交给 AI 需要存在的本机目录', async () => {
  const { app, web } = await configure();
  assert.deepEqual(await service.openWorkspace({ projectId: app }), { workspaceId: `ws:${folder}` });
  await assert.rejects(service.openWorkspace({ projectId: web }), { kind: 'no-workspace' });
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

test('详情宽度单独保存：重启后还在，不动设置版本号和离线缓存', async () => {
  const { revision } = await configure();
  await service.overview();
  assert.deepEqual(await service.getLayout(), { detailWidth: null });
  const handler = createHandler({ service });
  const url = `${API_PREFIX}/layout`;
  const post = (body) => request(handler, { method: 'POST', url, body: JSON.stringify(body) });
  assert.equal((await post({ detailWidth: 620 })).status, 200);
  assert.equal((await request(handler, { url, owner: false })).status, 403);
  for (const detailWidth of [399, 961, 500.5, '620', undefined]) {
    assert.equal((await post({ detailWidth })).status, 400);
  }
  service = build();
  assert.deepEqual((await request(createHandler({ service }), { url })).body, { detailWidth: 620 });
  assert.equal((await service.getSettings()).revision, revision);
  fake.fail = /GET /;
  assert.ok((await service.overview({ fresh: true })).data.tasks.length > 5);
  await service.setLayout({ detailWidth: null });
  assert.deepEqual(await service.getLayout(), { detailWidth: null });
  await writeFile(files().layout, '{坏的');
  assert.deepEqual(await service.getLayout(), { detailWidth: null });
});

test('接口只认持有者和 JSON 请求，错误映射成状态码', async () => {
  const { app } = await configure();
  const handler = createHandler({ service });
  const url = `${API_PREFIX}/action`;
  const body = JSON.stringify({ action: 'done', projectId: app, number: 1, ifUpdated: '2000-01-01T00:00:00Z' });
  assert.equal((await request(handler, { url: `${API_PREFIX}/overview`, owner: false })).status, 403);
  assert.equal((await request(handler, { method: 'POST', url, body, type: 'text/plain' })).status, 400);
  assert.equal((await request(handler, { method: 'POST', url, body })).status, 409);
  assert.equal((await request(handler, { method: 'POST', url, body: '[1]' })).status, 400);
  assert.equal((await request(handler, { url: `${API_PREFIX}/constructor` })).status, 404);
  assert.equal((await request(handler, { url: `${API_PREFIX}/task?projectId=${app}&number=1` })).body.title, '给内测用户发更新说明');
});

test('AI 工具：按目录判断项目，读写走同一份数据', async () => {
  await configure();
  let cwd = join(folder);
  const [read, write] = createTools(service, () => cwd);
  const run = async (tool, args) => (await tool.execute(args, {})).text;
  const today = await run(read, {});
  assert.match(today, /逾期（2）/);
  assert.match(today, /方案进度/);
  assert.match(await run(write, { action: 'create', title: '从会话里记的', due: '2027-01-02' }), /记账 App|从会话里记的/);
  assert.match(await run(read, { view: 'list', query: '会话里' }), /从会话里记的 · 记账 App/);
  await assert.rejects(run(write, { action: 'create', title: '从会话里记的' }), /同名/);
  await assert.rejects(run(write, { action: 'status', number: 3, status: 'doing' }), /进行中/);
  assert.match(await run(write, { action: 'note', number: 1, body: '记一笔' }), /备注/);
  assert.match(await run(read, { view: 'task', number: 1 }), /AI 备注/);
  cwd = tmpdir();
  await assert.rejects(run(write, { action: 'create', title: '不知道放哪' }), /指定 project/);
  assert.match(await run(write, { action: 'create', project: '收件箱', title: '交水费' }), /交水费/);
  assert.match(await run(write, { action: 'plan_create', project: '官网', title: '新方案' }), /新方案/);
  assert.match(await run(write, { action: 'edit', project: '官网', number: 1, plan: '新方案' }), /方案：新方案/);
});
