import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, test } from 'node:test';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { WebRoute } from '@deepseek-ai/dsh-host-webserver';
import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
import type { ActionRequest, BatchRequest, CreateInput, TaskChanges } from '../../src/shared/api.ts';
import type { FollowResult, SettingsView } from '../../src/shared/types.ts';
import type { Daily } from '../../src/server/daily.ts';
import type { Service, ServiceOptions } from '../../src/server/service.ts';
import { API_PREFIX, createHandler } from '../../src/server/http.ts';
import { createService } from '../../src/server/service.ts';
import { createSettings } from '../../src/server/settings.ts';
import { createTools } from '../../src/server/tools.ts';
import { seed, startFakeGitea } from './fake-gitea.ts';
import type { FakeGitea } from './fake-gitea.ts';
import { createFakeGitHub } from './fake-github.ts';

/** 工具测试不用到会话。 */
const exec = {} as unknown as Parameters<ToolDefinition['execute']>[1];
const textOf = (value: unknown) => (value as { text: string }).text;

/** record() 的参数。 */
interface Followed { result: FollowResult; state?: string; text?: string; final?: boolean }

let fake: FakeGitea;
let folder: string;
let secrets: Map<string, string>;
let service: Service;
let clock: number;
const files = () => ({
  settings: join(folder, 'settings.json'), cache: join(folder, 'overview.json'),
  layout: join(folder, 'layout.json'), reminded: join(folder, 'reminded.json'),
});

function build(extra: Partial<ServiceOptions> = {}) {
  return createService({
    settings: createSettings(files().settings),
    cacheFile: files().cache,
    layoutFile: files().layout,
    remindedFile: files().reminded,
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
  secrets = new Map<string, string>();
  clock = 0;
  service = build();
});
afterEach(async () => {
  await fake.close();
  await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
});

/** 走一遍引导：服务器、收件箱、两个项目。 */
async function configure() {
  let view: SettingsView & { savedId?: string } = await service.getSettings();
  view = await service.saveServer({ revision: view.revision, name: '我的 Gitea', url: `${fake.url}/`, token: fake.token });
  const serverId = view.savedId!;
  view = await service.saveProject({ revision: view.revision, inbox: true, serverId, repo: 'me/inbox' });
  view = await service.saveProject({ revision: view.revision, serverId, repo: 'me/bookkeeping', name: '记账 App', workspace: folder });
  const app = view.savedId!;
  view = await service.saveProject({ revision: view.revision, serverId, repo: 'me/website', name: '官网' });
  return { serverId, app, web: view.savedId!, revision: view.revision };
}

test('空白状态可以读，配置后看到全部待办', async () => {
  const empty = await service.overview();
  assert.equal(empty.data!.configured, false);
  assert.deepEqual(empty.data!.tasks, []);
  const { app } = await configure();
  const data = (await service.overview()).data!;
  assert.equal(data.configured, true);
  assert.equal(data.projects.length, 3);
  assert.equal(data.tasks.length, 15);
  assert.equal(data.buckets.overdue.length, 2);
  assert.equal(data.buckets.today.length, 2);
  assert.equal(data.badge, 4);
  const plan = data.plans.find((p) => p.title === '1.0 上线')!;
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
  assert.match(partial.data!.projects.find((p) => p.name === '官网')!.error!, /500/);
  assert.ok(partial.data!.tasks.length > 5);
  fake.fail = /GET /;
  const stale = await service.overview({ fresh: true });
  assert.equal(stale.stale, true);
  assert.ok(stale.data!.tasks.length > 5);
  // 重启后读磁盘缓存；配置改过则缓存作废。
  await new Promise((resolve) => setTimeout(resolve, 50));
  service = build();
  assert.ok((await service.overview()).data!.tasks.length > 5);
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
  const task = (await service.act({ action: 'create', projectId: second, input: { title: '只在公司' } })).task!;
  assert.equal(task.key, `${second}#1`);
  assert.equal(fake.repos.get('me/website')!.issues.get(1)!.title, '首页改版：首屏文案和截图');
  await other.close();
});

test('重复提交只执行一次，写完缓存失效', async () => {
  const { app } = await configure();
  await service.overview();
  const request: ActionRequest = { action: 'create', projectId: app, input: { title: '只建一次' } };
  const [a, b] = await Promise.all([service.act(request), service.act(request)]);
  assert.equal(a.task!.number, b.task!.number);
  assert.equal((await service.overview()).data!.tasks.filter((t) => t.title === '只建一次').length, 1);
});

test('批量改：失败的逐条列出', async () => {
  const { app } = await configure();
  const data = (await service.overview()).data!;
  const items: BatchRequest['items'] = data.tasks.filter((t) => t.projectId === app && t.state === 'open').slice(0, 2)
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

type Peer = Parameters<WebRoute['handler']>[2];
const peerOf = (owner: boolean) => ({ principal: { kind: owner ? 'owner' : 'guest' } }) as unknown as Peer;

/** 接口返回里测试用到的字段。 */
interface ReplyBody {
  title?: string;
  inbox?: boolean;
  error?: string;
  claimed?: string[];
}

async function request(handler: WebRoute['handler'], { method = 'GET', url, body, type = 'application/json', owner = true }: {
  method?: string; url: string; body?: string; type?: string; owner?: boolean;
}) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(body)]);
  Object.assign(req, { method, url, headers: { 'content-type': type } });
  const res = {
    headersSent: false,
    status: 0,
    body: undefined as unknown as ReplyBody,
    writeHead(status: number) { this.status = status; },
    end(text?: string) { this.body = text && JSON.parse(text); },
  };
  await handler(req as unknown as IncomingMessage, res as unknown as ServerResponse, peerOf(owner));
  return res;
}

test('详情宽度单独保存：重启后还在，不动设置版本号和离线缓存', async () => {
  const { revision } = await configure();
  await service.overview();
  assert.deepEqual(await service.getLayout(), { detailWidth: null });
  const handler = createHandler({ service });
  const url = `${API_PREFIX}/layout`;
  const post = (body: object) => request(handler, { method: 'POST', url, body: JSON.stringify(body) });
  assert.equal((await post({ detailWidth: 620 })).status, 200);
  assert.equal((await request(handler, { url, owner: false })).status, 403);
  for (const detailWidth of [399, 961, 500.5, '620', undefined]) {
    assert.equal((await post({ detailWidth })).status, 400);
  }
  service = build();
  assert.deepEqual((await request(createHandler({ service }), { url })).body, { detailWidth: 620 });
  assert.equal((await service.getSettings()).revision, revision);
  fake.fail = /GET /;
  assert.ok((await service.overview({ fresh: true })).data!.tasks.length > 5);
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
  const run = async (tool: ToolDefinition, args: object) => textOf(await tool.execute(args, exec));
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

test('AI 工具：列表在关联目录里只列当前项目，其他视图仍跨项目', async () => {
  await configure();
  let cwd = join(folder, 'sub');
  await mkdir(cwd);
  const [read, write] = createTools(service, () => cwd);
  const run = async (tool: ToolDefinition, args: object) => textOf(await tool.execute(args, exec));
  await run(write, { action: 'create', project: '收件箱', title: '交水费' });

  // 关联目录的子目录也算。
  const here = await run(read, { view: 'list' });
  assert.match(here, /范围：记账 App（按当前目录，看全部传 project=all）/);
  assert.doesNotMatch(here, /交水费|· 官网 ·/);
  for (const project of ['all', '全部']) {
    const every = await run(read, { view: 'list', project });
    assert.match(every, /范围：全部项目/);
    assert.match(every, /交水费/);
  }
  assert.match(await run(read, { view: 'list', project: '收件箱' }), /范围：收件箱 · 4 条/);
  assert.match(await run(read, {}), /· 官网 ·/);

  cwd = tmpdir();
  assert.match(await run(read, { view: 'list' }), /范围：全部项目/);
  await assert.rejects(run(write, { action: 'create', title: '不知道放哪' }), /先问放收件箱还是哪个项目/);
});

/** 建一条从 2027-01-01 起每月重复、带两个步骤的待办；时钟固定在当天。 */
async function monthly() {
  const { app } = await configure();
  clock = Date.parse('2027-01-01T04:00:00Z') - Date.now();
  await service.setPreferences({ revision: (await service.getSettings()).revision, timeZone: 'Asia/Shanghai' });
  const task = (await service.act({ action: 'create', projectId: app, input: {
    title: '备份', body: '- [ ] 神舟\n- [ ] 腾讯', due: '2027-01-01', repeat: { unit: 'month' },
  } })).task!;
  const ref = { projectId: app, number: task.number };
  const issue = () => fake.repos.get('me/bookkeeping')!.issues.get(task.number)!;
  return { app, ref, task, issue };
}

test('重复待办完成后滚到下一期：步骤清空、状态回到待办、留记录', async () => {
  const { app, ref, task, issue } = await monthly();
  assert.deepEqual(task.repeat, { every: 1, unit: 'month', days: [1] });
  await service.act({ ...ref, action: 'check', index: 0, checked: true });
  await service.act({ ...ref, action: 'update', changes: { status: 'doing' } });
  const before = await service.detail(app, task.number);
  assert.equal(before.body, '- [x] 神舟\n- [ ] 腾讯', '页面看不到隐藏标记');

  const request: ActionRequest = { ...ref, action: 'done', ifUpdated: before.updated };
  const [a, b] = await Promise.all([service.act(request), service.act(request)]);
  assert.equal(a, b);
  await assert.rejects(service.act(request), { kind: 'conflict' }, '再点一次不会多滚一期');
  assert.deepEqual([a.roll!.from, a.roll!.to, a.roll!.warning], ['2027-01-01', '2027-02-01', null]);
  assert.deepEqual([a.task!.state, a.task!.status, a.task!.due], ['open', 'ready', '2027-02-01']);
  const after = await service.detail(app, task.number);
  assert.equal(after.body, '- [ ] 神舟\n- [ ] 腾讯');
  assert.equal(after.comments.length, 1);
  assert.equal(after.comments[0].roll, true);
  assert.equal(after.comments[0].body, '2027-01-01 这次已完成（步骤 1/2），下次 2027-02-01。');
  assert.match(issue().body, /todo-hub:meta .*"at":"2027-02-01"/);
});

test('撤销恢复正文、日期、状态并删掉记录；别处改过就拒绝', async () => {
  const { app, ref, task, issue } = await monthly();
  await service.act({ ...ref, action: 'check', index: 1, checked: true });
  await service.act({ ...ref, action: 'update', changes: { status: 'doing' } });
  const original = issue().body;
  const first = await service.act({ ...ref, action: 'skip' });
  assert.equal(first.roll!.skipped, true);
  await assert.rejects(service.act({ ...ref, number: 1, action: 'undoRoll', token: first.roll!.undo! }), /不能撤销/);
  const undone = await service.act({ ...ref, action: 'undoRoll', token: first.roll!.undo! });
  assert.deepEqual([undone.task!.due, undone.task!.status, undone.task!.checklist.done], ['2027-01-01', 'doing', 1]);
  assert.equal(issue().body, original);
  assert.equal((await service.detail(app, task.number)).comments.length, 0);
  await assert.rejects(service.act({ ...ref, action: 'undoRoll', token: first.roll!.undo! }), /不能撤销/);

  const second = await service.act({ ...ref, action: 'done' });
  await service.act({ ...ref, action: 'note', text: '别处动过' });
  await assert.rejects(service.act({ ...ref, action: 'undoRoll', token: second.roll!.undo! }), { kind: 'conflict' });
  const third = await service.act({ ...ref, action: 'done' });
  clock += 11 * 60_000;
  await assert.rejects(service.act({ ...ref, action: 'undoRoll', token: third.roll!.undo! }), /不能撤销/);
});

test('日期已经滚过去时，记录和标签失败只给提醒', async () => {
  const { ref } = await monthly();
  await service.act({ ...ref, action: 'update', changes: { status: 'doing' } });
  fake.fail = /(PUT .*labels|POST .*comments)/;
  const result = await service.act({ ...ref, action: 'done' });
  assert.equal(result.task!.due, '2027-02-01');
  assert.equal(result.roll!.warning, '状态没有改回待办；没有写下这次的记录');
});

test('改正文保留重复；清日期取消重复；不做就关闭', async () => {
  const { app, ref, task, issue } = await monthly();
  await service.act({ ...ref, action: 'update', changes: { body: '新正文\n- [ ] 一' } });
  assert.match(issue().body, /^新正文\n- \[ \] 一\n\n<!-- todo-hub:meta /);
  await service.act({ ...ref, action: 'update', changes: { due: '2027-01-09' } });
  const moved = await service.act({ ...ref, action: 'done' });
  assert.equal(moved.roll!.to, '2027-02-01', '手动改日期只影响这一次');

  const cleared = await service.act({ ...ref, action: 'update', changes: { due: null } });
  assert.deepEqual([cleared.task!.due, cleared.task!.repeat], [null, null]);
  assert.equal(issue().body, '新正文\n- [ ] 一');
  await assert.rejects(service.act({ ...ref, action: 'update', changes: { repeat: { unit: 'day' } } }), /先添加日期/);
  await assert.rejects(service.act({ ...ref, action: 'skip' }), /重复待办/);

  const set = await service.act({ ...ref, action: 'update', changes: { due: '2027-01-05', repeat: { unit: 'week', days: [1] } } });
  assert.equal(set.task!.due, '2027-01-11', '顺延到所选星期');
  const off = await service.act({ ...ref, action: 'update', changes: { repeat: null } });
  assert.deepEqual([off.task!.repeat, off.task!.due], [null, '2027-01-11']);
  await service.act({ ...ref, action: 'update', changes: { repeat: { unit: 'day' } } });
  const closed = await service.act({ ...ref, action: 'wontdo' });
  assert.deepEqual([closed.task!.state, closed.roll], ['closed', undefined]);
  assert.equal((await service.detail(app, task.number)).body, '新正文\n- [ ] 一');
});

test('AI 工具能设重复、跳过和完成', async () => {
  await monthly();
  const [read, write] = createTools(service, () => folder);
  const run = async (tool: ToolDefinition, args: object) => textOf(await tool.execute(args, exec));
  const created = await run(write, { action: 'create', title: '健身', due: '2027-01-04', repeat: 'week', days: [1, 4] });
  assert.match(created, /每周一、四/);
  const number = Number(/#(\d+)/.exec(created)![1]);
  assert.match(await run(write, { action: 'done', number }), /已完成 2027-01-04 这次，下次 2027-01-07/);
  assert.match(await run(write, { action: 'skip', number }), /已跳过 2027-01-07 这次，下次 2027-01-11/);
  assert.match(await run(read, { view: 'task', number }), /完成记录/);
  assert.doesNotMatch(await run(read, { view: 'task', number }), /todo-hub:meta/);
  assert.doesNotMatch(await run(write, { action: 'edit', number, repeat: 'none' }), /每周/);
  await assert.rejects(run(write, { action: 'edit', number, every: 2 }), /repeat/);
});

test('提醒时刻按时区算，重复待办滚动后跟着走，清日期一起清掉', async () => {
  const { app, ref, task } = await monthly();
  const set = await service.act({ ...ref, action: 'update', changes: { remind: '09:00' } });
  assert.equal(set.task!.remind, '09:00');
  assert.equal(set.task!.remindAt, Date.parse('2027-01-01T09:00:00+08:00'));
  const rolled = await service.act({ ...ref, action: 'done' });
  assert.equal(rolled.task!.remindAt, Date.parse('2027-02-01T09:00:00+08:00'));
  assert.equal((await service.detail(app, task.number)).body, '- [ ] 神舟\n- [ ] 腾讯');
  const off = await service.act({ ...ref, action: 'update', changes: { remind: null } });
  assert.deepEqual([off.task!.remind, off.task!.remindAt, off.task!.repeat?.unit], [null, null, 'month']);
  await assert.rejects(service.act({ ...ref, action: 'update', changes: { remind: '9点' } }), /HH:MM/);
  const cleared = await service.act({ ...ref, action: 'update', changes: { remind: '21:30' } });
  assert.equal(cleared.task!.remind, '21:30');
  assert.equal((await service.act({ ...ref, action: 'update', changes: { due: null } })).task!.remind, null);
  await assert.rejects(service.act({ ...ref, action: 'update', changes: { remind: '09:00' } }), /先添加日期/);
  await assert.rejects(service.act({ action: 'create', projectId: app, input: { title: '无日期', remind: '09:00' } }), /先添加日期/);
});

test('提醒只登记一次，重启后仍记得，过期记录会清掉', async () => {
  const handler = () => createHandler({ service });
  const post = async (items: object[], owner = true) => request(handler(), { method: 'POST', url: `${API_PREFIX}/reminders/claim`, body: JSON.stringify({ items }), owner });
  const at = Date.now();
  const both = [{ key: 'p#1', at }, { key: 'p#2', at }];
  assert.equal((await post(both, false)).status, 403);
  const [a, b] = await Promise.all([post(both), post(both)]);
  assert.deepEqual([...a.body.claimed!, ...b.body.claimed!].sort(), ['p#1', 'p#2']);
  service = build();
  assert.deepEqual((await post([...both, { key: 'p#1', at: at + 1 }])).body.claimed, ['p#1']);
  clock = 49 * 3_600_000;
  assert.deepEqual((await post([{ key: 'p#3', at: at + clock }])).body.claimed, ['p#3']);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(files().reminded, 'utf8'))), [`p#3@${at + clock}`]);
  assert.equal((await post([{ key: 'p#1' }])).status, 400);
});

test('AI 工具能设和取消提醒', async () => {
  await monthly();
  const [, write] = createTools(service, () => folder);
  const run = async (args: object) => textOf(await write.execute(args, exec));
  const created = await run({ action: 'create', title: '保号', due: '2027-01-01', repeat: 'month', remind: '09:00' });
  assert.match(created, /每月 1 号 · 提醒 09:00/);
  const number = Number(/#(\d+)/.exec(created)![1]);
  assert.doesNotMatch(await run({ action: 'edit', number, remind: 'none' }), /提醒/);
});

async function fileRequest({ method = 'GET', query, body, owner = true, header = true }: {
  method?: string; query: Record<string, string>; body?: Buffer; owner?: boolean; header?: boolean;
}) {
  const req = Readable.from(body ? [body] : []);
  Object.assign(req, { method, url: `${API_PREFIX}/asset?${new URLSearchParams(query)}`, headers: header ? { 'x-todo-hub-upload': '1' } : {} });
  const res = {
    headersSent: false,
    status: 0,
    headers: {} as Record<string, string>,
    data: undefined as unknown as Buffer,
    json: undefined as unknown as () => { asset: { id: number } },
    writeHead(status: number, headers: Record<string, string>) { this.status = status; this.headers = headers; },
    end(data: Buffer) { this.data = data; },
  };
  await createHandler({ service })(req as unknown as IncomingMessage, res as unknown as ServerResponse, peerOf(owner));
  res.json = () => JSON.parse(res.data as unknown as string);
  return res;
}

test('附件：上传、读取、删除；图片直接显示，其他强制下载', async () => {
  const { app } = await configure();
  const query = { projectId: app, number: '1' };
  const put = (name: string, body: Buffer, extra?: { owner?: boolean; header?: boolean }) => fileRequest({ method: 'POST', query: { ...query, name }, body, ...extra });
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

  assert.equal((await put('截图.png', png, { owner: false })).status, 403);
  assert.equal((await put('截图.png', png, { header: false })).status, 400);
  assert.equal(fake.files.size, 0);
  const uploaded = await put('截图 (1).png', png);
  assert.equal(uploaded.status, 200);
  const { asset } = uploaded.json();
  await put('../脚本.svg', Buffer.from('<svg onload="x()"/>'));
  const detail = await service.detail(app, 1);
  assert.deepEqual(detail.assets.map((a) => [a.name, a.size]), [['截图 (1).png', 7], ['..脚本.svg', 19]]);

  const shown = await fileRequest({ query: { ...query, id: String(asset.id) } });
  assert.equal(shown.status, 200);
  assert.deepEqual(shown.data, png);
  assert.equal(shown.headers['Content-Type'], 'image/png');
  assert.match(shown.headers['Content-Disposition'], /^inline; filename\*=UTF-8''%E6%88%AA%E5%9B%BE%20%281%29\.png$/);
  assert.equal(shown.headers['X-Content-Type-Options'], 'nosniff');
  assert.match(shown.headers['Content-Security-Policy'], /sandbox/);
  const svg = await fileRequest({ query: { ...query, id: String(detail.assets[1].id) } });
  assert.equal(svg.headers['Content-Type'], 'application/octet-stream');
  assert.match(svg.headers['Content-Disposition'], /^attachment/);
  assert.equal((await fileRequest({ query: { ...query, id: String(asset.id) }, owner: false })).status, 403);
  assert.equal((await fileRequest({ query: { ...query, number: '2', id: String(asset.id) } })).status, 422, '别的待办读不到');

  const [read] = createTools(service, () => folder);
  assert.match(textOf(await read.execute({ view: 'task', number: 1 }, exec)), /附件：截图 \(1\)\.png（1 KB）/);

  await service.act({ projectId: app, number: 1, action: 'removeAsset', assetId: asset.id });
  assert.deepEqual((await service.detail(app, 1)).assets.map((a) => a.name), ['..脚本.svg']);
});

test('附件：不支持的类型、HEIC、超限、跳转和空文件都说清原因', async () => {
  const { app } = await configure();
  const up = (name: string, data: Buffer) => service.upload({ projectId: app, number: 1, name, data });
  await assert.rejects(up('病毒.exe', Buffer.from('x')), /不接受这个文件/);
  await assert.rejects(up('照片.HEIC', Buffer.from('x')), /转成 JPG/);
  await assert.rejects(up('大.zip', Buffer.alloc(50 * 1024 * 1024 + 1)), /50 MB/);
  await assert.rejects(up('空.txt', Buffer.alloc(0)), /空的/);
  await assert.rejects(up('//', Buffer.from('x')), /文件名/);
  const { asset } = await up('a.txt', Buffer.from('hi'));
  fake.redirect = true;
  await assert.rejects(service.readAsset({ projectId: app, number: 1, assetId: asset.id }), /跳转/);
});

test('批量完成里的重复待办：返回下次日期，可撤销', async () => {
  const { ref, issue } = await monthly();
  const before = issue().body;
  const result = await service.batch({ items: [ref, { projectId: ref.projectId, number: 1 }], op: { done: true } });
  assert.deepEqual([result.ok, result.rolled.length, result.rolled[0].to], [2, 1, '2027-02-01']);
  await service.act({ ...ref, action: 'undoRoll', token: result.rolled[0]!.undo! });
  assert.equal(issue().body, before);
});

/** 建一条每天跟进的待办，时钟固定在北京时间 2027-01-01 中午。 */
async function following(input: Partial<CreateInput> = {}) {
  const { app } = await configure();
  clock = Date.parse('2027-01-01T04:00:00Z') - Date.now();
  await service.setPreferences({ revision: (await service.getSettings()).revision, timeZone: 'Asia/Shanghai' });
  const task = (await service.act({ action: 'create', projectId: app, input: {
    title: '平台申诉', body: '说明\n\n## 跟进\n- 查邮件', follow: { every: 1, state: '审核中' }, ...input,
  } })).task!;
  const ref = { projectId: app, number: task.number };
  return {
    app, ref, task,
    issue: () => fake.repos.get('me/bookkeeping')!.issues.get(task.number)!,
    comments: async () => (await service.detail(app, task.number)).comments,
    record: (extra: Followed) => service.act({ ...ref, action: 'followed', ...extra }),
  };
}

test('跟进：没变化不写备注，有变化写一条，重复提交不多写', async () => {
  const { ref, task, issue, comments, record } = await following();
  assert.deepEqual(task.follow, { every: 1, next: '2027-01-01', state: '审核中' }, '没有日期也能跟进');
  assert.deepEqual((await service.overview({ fresh: true })).data!.follow.due, [task.key]);
  const same = await record({ result: 'same' });
  assert.deepEqual([same.task!.follow!.last, same.task!.follow!.next], [{ at: '2027-01-01', result: 'same' }, '2027-01-02']);
  assert.equal((await comments()).length, 0);
  assert.deepEqual((await service.overview({ fresh: true })).data!.follow, { due: [], changed: [] });

  clock += 24 * 3_600_000;
  const change: Followed = { result: 'changed', state: '要求补材料', text: '原文：请补充营业执照。' };
  const changed = await record(change);
  assert.deepEqual(changed.followed, { duplicate: false, warning: null });
  assert.equal((await record(change)).followed!.duplicate, true);
  const notes = await comments();
  assert.deepEqual([notes.length, notes[0].ai, notes[0].body], [1, true, '跟进：审核中 → 要求补材料\n\n原文：请补充营业执照。']);
  assert.deepEqual((await service.overview({ fresh: true })).data!.follow.changed, [task.key]);
  assert.match(issue().body, /^说明\n\n## 跟进\n- 查邮件\n\n<!-- todo-hub:meta /);

  await service.act({ ...ref, action: 'done' });
  await assert.rejects(record({ result: 'same' }), /已完成/);
  assert.deepEqual((await service.overview({ fresh: true })).data!.follow, { due: [], changed: [] });
});

test('跟进：清日期、改正文都保留；和重复互斥；取消后标记去掉', async () => {
  const { ref, issue } = await following({ due: '2027-01-13', remind: '10:00' });
  const update = async (changes: TaskChanges) => (await service.act({ ...ref, action: 'update', changes })).task!;
  const cleared = await update({ due: null });
  assert.deepEqual([cleared.due, cleared.remind, cleared.follow!.state], [null, null, '审核中']);
  assert.equal((await update({ body: '新正文' })).follow!.every, 1);
  await assert.rejects(update({ due: '2027-01-05', repeat: { unit: 'day' } }), /只能选一个/);
  assert.equal((await update({ follow: { every: 3 } })).follow!.state, '审核中');
  assert.equal((await update({ follow: null })).follow, null);
  assert.equal(issue().body, '新正文');
  await assert.rejects(service.act({ ...ref, action: 'followed', result: 'same' }), /没有设置跟进/);
  await update({ due: '2027-01-05', repeat: { unit: 'day' } });
  await assert.rejects(update({ follow: { every: 1 } }), /只能选一个/);
});

test('跟进：备注失败给出原文，版本冲突不写入', async () => {
  const { issue, record } = await following();
  fake.fail = /POST .*comments/;
  const result = await record({ result: 'changed', state: '已通过', text: '账号恢复', final: true });
  assert.match(result.followed!.warning!, /没有写上.*审核中 → 已通过\n\n账号恢复/s);
  assert.equal(result.task!.follow!.ended, 'final');
  fake.fail = null;

  const other = await service.act({ action: 'create', projectId: result.task!.projectId, input: { title: '另一条', follow: { every: 1 } } });
  const target = fake.repos.get('me/bookkeeping')!.issues.get(other.task!.number)!;
  const before = target.body;
  // 读完之后、写之前，别处改了正文。
  Object.defineProperty(target, 'content_version', { get: (() => { let n = 0; return () => (n += 1); })(), set() {}, enumerable: true, configurable: true });
  await assert.rejects(service.act({ projectId: result.task!.projectId, number: other.task!.number, action: 'followed', result: 'same' }), { kind: 'conflict' });
  assert.equal(target.body, before);
  assert.ok(issue().body.includes('final'));
});

test('AI 工具：巡查读到查法和步骤，记录结果；断网不用旧数据', async () => {
  const states = { state: 'off' };
  const task_ = { status: async () => states, retime: async () => {}, set: async () => states };
  service = build({ daily: { patrol: task_ as unknown as Daily, brief: task_ as unknown as Daily } });
  const { task } = await following();
  const [read, write] = createTools(service, () => folder);
  const run = async (tool: ToolDefinition, args: object) => textOf(await tool.execute(args, exec));
  const created = await run(write, { action: 'create', title: '接口审核', follow_every: 2, follow_until: '2027-01-16' });
  assert.match(created, /跟进：每 2 天，还没有状态，还没查过，下次 2027-01-01，到 2027-01-16 为止/);
  assert.match(created, /每日巡查没有打开/);
  states.state = 'on';
  const number = Number(/#(\d+)/.exec(created)![1]);
  assert.doesNotMatch(await run(write, { action: 'edit', number, follow_state: '排队中' }), /巡查没有打开/);

  const todo = await run(read, { view: 'follow' });
  assert.match(todo, /巡查步骤/);
  assert.match(todo, /今天要查（2）/);
  assert.match(todo, /project：me\/bookkeeping\n去哪查：\n- 查邮件/);
  assert.match(todo, /没有「## 跟进」一节/);
  await assert.rejects(run(write, { action: 'followed', number }), /result/);
  assert.match(await run(write, { action: 'followed', number, result: 'failed', body: '要登录' }), /已记录[\s\S]*没查成（要登录）/);
  assert.match(await run(write, { action: 'followed', number: task.number, result: 'changed', follow_state: '已通过', final: true }), /已有结果，停止跟进/);
  assert.match(await run(write, { action: 'followed', number: task.number, result: 'changed', follow_state: '已通过', final: true }), /没有重复写/);
  // 没查成的当天还能重查；查成后就不用再查了。
  assert.match(await run(read, { view: 'follow' }), /今天要查（1）[\s\S]*没查成（要登录）/);
  assert.match(await run(write, { action: 'followed', number, result: 'same', body: '登录后看过，仍在排队' }), /没变化（登录后看过，仍在排队）/);
  const later = await run(read, { view: 'follow' });
  assert.match(later, /今天没有要查的[\s\S]*今天不用查（2）/);
  assert.doesNotMatch(later, /巡查步骤/);
  assert.match(await run(read, {}), /跟进有变化（1）\n- #\d+ 平台申诉/);
  assert.doesNotMatch(await run(write, { action: 'edit', number, follow_every: 0 }), /跟进/);

  fake.fail = /GET /;
  await assert.rejects(run(read, { view: 'follow' }), /不能巡查/);
});

test('AI 工具：清单能按方案筛选', async () => {
  await configure();
  const [read] = createTools(service, () => folder);
  const run = async (args: object) => textOf(await read.execute({ view: 'list', ...args }, exec));
  assert.match(await run({ plan: '1.0 上线' }), /^范围：记账 App.* · 5 条/);
  assert.match(await run({ plan: '1.0 上线', status: 'all' }), /^范围：记账 App.* · 6 条/);
  await assert.rejects(run({ plan: '没有的' }), /没有方案/);
});

test('定时任务接口：只认持有者，开关、立即运行和改时区', async () => {
  const calls: unknown[] = [];
  const fakeTask = (name: string) => ({
    status: async () => ({ available: true, state: 'off' }),
    set: async (input: unknown) => void calls.push([name, input]),
    run: async () => void calls.push([name, 'run']),
    retime: async (zone: string) => { calls.push([name, zone]); throw new Error('不影响保存时区'); },
  }) as unknown as Daily;
  service = build({ daily: { patrol: fakeTask('patrol'), brief: fakeTask('brief') } });
  const handler = createHandler({ service });
  const url = `${API_PREFIX}/daily`;
  const post = (path: string, body: object) => request(handler, { method: 'POST', url: path, body: JSON.stringify(body) });
  assert.equal((await request(handler, { url, owner: false })).status, 403);
  assert.equal((await request(handler, { url })).body.inbox, false);
  const refused = await post(url, { name: 'brief', enabled: true });
  assert.match(refused.body.error!, /收件箱/);
  const { revision } = await configure();
  await service.setPreferences({ revision, timeZone: 'UTC' });
  assert.equal((await post(url, { name: 'brief', enabled: true, time: '09:10' })).body.inbox, true);
  await post(`${url}/run`, { name: 'patrol' });
  assert.equal((await post(url, { name: 'constructor', enabled: true })).status, 400);
  assert.deepEqual(calls, [['patrol', 'UTC'], ['brief', 'UTC'], ['brief', { enabled: true, time: '09:10', timeZone: 'UTC' }], ['patrol', 'run']]);
});

// ---------------------------------------------------------------- 今日简报
/** 配置好后返回读写工具和一个按标题找任务的方法。clock 让“今天”落在指定日期。 */
async function briefing(date: string) {
  clock = Date.parse(`${date}T02:00:00Z`) - Date.now();
  const ids = await configure();
  const view = await service.getSettings();
  await service.setPreferences({ revision: view.revision, timeZone: 'UTC' });
  const [read, write] = createTools(service, () => folder);
  const run = async (tool: ToolDefinition, args: object) => textOf(await tool.execute(args, exec));
  const data = async () => (await service.overview({ fresh: true })).data!;
  const find = async (title: string) => (await data()).tasks.find((t) => t.title === title)!;
  return {
    ...ids, data, find,
    read: (args?: object) => run(read, { view: 'brief', ...args }),
    save: (args: object) => run(write, { action: 'brief', ...args }),
  };
}
const inboxRepo = () => fake.repos.get('me/inbox')!;
const briefIssue = () => [...inboxRepo().issues.values()].find((i) => i.title === '每日简报');
const reviews = () => inboxRepo().comments.get(briefIssue()!.number) ?? [];

test('简报：固定一条工单每天覆盖，不进清单，昨天的不当今天的', async () => {
  // 示例数据的日期按今天生成，简报日期用今天。
  const today = new Date().toISOString().slice(0, 10);
  const { data, find, read, save } = await briefing(today);
  const before = (await data()).tasks.length;
  assert.match(await read(), /写简报的步骤[\s\S]*正文（project 照抄）[\s\S]*确认内测版本号/);

  const overdue = await find('给内测用户发更新说明');
  const later = await find('回复应用商店的两条评论');
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const content = {
    focus: [{ project: '记账 App', number: overdue.number, reason: '逾期了', step: '先确认版本号', copy: '第一行\n第二行 @某人 https://a.com/issues/1' }],
    adjust: [{ project: 'me/bookkeeping', number: later.number, to: tomorrow, reason: '今天做不完' }],
    routine: '回评论',
  };
  assert.match(await save(content), /重点 1 条，建议调整 1 条/);
  await save(content);

  assert.equal([...inboxRepo().issues.values()].filter((i) => i.title === '每日简报').length, 1, '只有一条');
  assert.equal(briefIssue()!.state, 'closed');
  assert.doesNotMatch(briefIssue()!.body, /#\d|@|:\/\//, '不让 Gitea 记引用和提醒');
  const seen = await data();
  assert.equal(seen.tasks.length, before, '不算待办');
  assert.equal(seen.brief!.focus[0].key, overdue.key);
  assert.equal(seen.brief!.focus[0].copy, '第一行\n第二行 @某人 https://a.com/issues/1', '读回来是原文');
  assert.deepEqual(seen.brief!.adjust.map((a) => [a.key, a.to]), [[later.key, tomorrow]]);

  // 改了日期，建议就作废。
  await service.act({ projectId: later.projectId, number: later.number, action: 'update', changes: { due: tomorrow } });
  assert.deepEqual((await data()).brief!.adjust, []);

  clock += 24 * 3_600_000;
  assert.equal((await data()).brief, null, '昨天的不算');
  assert.match(await read(), new RegExp(`上一份简报（${today}）的重点\n- me/bookkeeping#${overdue.number} 给内测用户发更新说明：还没完成`));
});

test('简报：当天重写保留首次时刻和上一份，周复盘按周一条', async () => {
  // 2027-01-03 是周日。
  const { data, find, save, read } = await briefing('2027-01-02');
  const task = await find('周末体检预约');
  const focus = [{ project: '收件箱', number: task.number, reason: '周末了' }];
  await assert.rejects(save({ focus, review: '不该写' }), /只在周日/);
  await save({ focus });
  clock += 24 * 3_600_000;
  assert.match(await read(), /本周完成（/);
  await save({ focus, review: '本周完成 #1 和 #2' });
  const first = (await data()).brief!;
  clock += 3_600_000;
  await save({ focus: [], review: '改过的复盘' });
  const second = (await data()).brief!;
  assert.deepEqual([second.first, second.at > first.at, second.focus, second.review!.text], [first.first, true, [], '改过的复盘']);
  assert.equal(reviews().length, 1, '同一周覆盖');
  assert.match(reviews()[0].body, /改过的复盘/);

  // 之后几天沿用最近一篇，下周日新增一条。
  clock += 24 * 3_600_000;
  await save({ focus });
  assert.equal((await data()).brief!.review!.date, '2027-01-03');
  clock += 6 * 24 * 3_600_000;
  await save({ focus, review: '第二周' });
  assert.equal(reviews().length, 2);
});

test('简报：内容不对就退回，断网不生成', async () => {
  const { find, save, read } = await briefing('2027-01-04');
  const task = await find('周末体检预约');
  const item = { project: '收件箱', number: task.number, reason: '理由' };
  for (const [bad, message] of [
    [{ focus: [item, item] }, /重复/],
    [{ focus: [{ ...item, number: 99 }] }, /没有 #99/],
    [{ focus: [{ ...item, reason: '' }] }, /reason/],
    [{ focus: [item, item, item, item] }, /最多 3 条/],
    [{ focus: [{ number: 1, reason: 'x' }] }, /都要有 project/],
    [{ adjust: [{ ...item, to: '2027-01-01' }] }, /今天或以后/],
    [{ adjust: [{ ...item }] }, /要么给 to/],
    [{ adjust: [{ ...item, to: '2027-01-09', wontdo: true }] }, /要么给 to/],
  ]) await assert.rejects(save(bad), message, JSON.stringify(bad));
  assert.equal(briefIssue(), undefined, '没通过检查不建工单');
  fake.fail = /GET /;
  await assert.rejects(save({ focus: [item] }), /不生成简报/);
  await assert.rejects(read(), /不生成简报|读/);
});

// ---------------------------------------------------------------- 多个来源
/** 在 configure 的基础上接一个 GitHub，仓库名和 Gitea 上的收件箱项目同名。 */
async function mixed() {
  const hub = createFakeGitHub();
  hub.addRepo('me/bookkeeping');
  service = build({ fetchImpl: (url, init) => (String(url).startsWith('https://api.github.com/') ? hub.fetch(url, init) : fetch(url, init)) });
  const ids = await configure();
  let view = await service.saveServer({ revision: ids.revision, type: 'github', name: 'GitHub', url: 'https://evil.invalid', token: hub.token });
  const hubId = view.savedId;
  view = await service.saveProject({ revision: view.revision, serverId: hubId, repo: 'me/bookkeeping', name: '公司项目' });
  const work = view.savedId;
  await service.prepare({ projectId: work, apply: true });
  return { ...ids, hub, hubId, work, revision: view.revision };
}

test('GitHub 和 Gitea 一起用：各写各的，页面知道谁支持附件', async () => {
  const { app, work, hub } = await mixed();
  const task = (await service.act({ action: 'create', projectId: work, input: { title: '公司的事', due: '2027-01-05' } })).task!;
  assert.deepEqual([task.key, task.due, hub.repos.get('me/bookkeeping')!.issues.size], [`${work}#1`, '2027-01-05', 1]);
  const data = (await service.overview({ fresh: true })).data!;
  assert.ok(data.tasks.some((t) => t.key === task.key));
  assert.deepEqual([app, work].map((id) => data.projects.find((p) => p.id === id)!.supports.attachments), [true, false]);
  assert.deepEqual(data.servers.map((s) => [s.type, s.source]), [['gitea', 'Gitea'], ['github', 'GitHub']]);
  const before = hub.writes.length;
  await assert.rejects(service.upload({ projectId: work, number: 1, name: 'a.png', data: Buffer.from('x') }), { kind: 'unsupported' });
  assert.equal(hub.writes.length, before);
});

test('连接 GitHub：地址固定，类型不能改，不认识的类型说清楚', async () => {
  const { hubId, serverId, revision, hub } = await mixed();
  const view = await service.getSettings();
  assert.deepEqual(view.servers.find((s) => s.id === hubId), { id: hubId, type: 'github', name: 'GitHub', url: 'https://github.com', user: 'tester', tokenSet: true });
  assert.deepEqual(view.sources.map((s) => [s.type, s.name, s.url]), [['gitea', 'Gitea', null], ['github', 'GitHub', 'https://github.com']]);
  await assert.rejects(service.saveServer({ revision, id: serverId, type: 'github', name: 'x', token: hub.token }), /类型不能改/);
  await assert.rejects(service.testServer({ type: 'jira', url: 'https://a.com', token: 't' }), /不认识的数据来源/);
  assert.equal((await service.testServer({ id: hubId })).login, 'tester', '不重填令牌也能测试');
  assert.ok(!JSON.stringify(view).includes(hub.token));
});

test('两个来源有同名仓库：简报不会认错待办', async () => {
  const { app, work } = await mixed();
  await service.act({ action: 'create', projectId: work, input: { title: '公司的事', status: 'doing' } });
  const [read, write] = createTools(service, () => folder);
  const run = async (tool: ToolDefinition, args: object) => textOf(await tool.execute(args, exec));
  assert.match(await run(read, { view: 'brief' }), new RegExp(`project=${work} number=1 公司的事`), '同名时给 AI 不重复的写法');
  await run(write, { action: 'brief', focus: [{ project: work, number: 1, reason: '公司' }, { project: app, number: 1, reason: '个人' }] });
  const data = (await service.overview({ fresh: true })).data!;
  assert.deepEqual(data.brief!.focus.map((f) => f.key), [`${work}#1`, `${app}#1`]);
  clock += 24 * 3_600_000;
  assert.match(await run(read, { view: 'brief' }), /- github\.com\/me\/bookkeeping#1 公司的事：还没完成\n- me\/bookkeeping#1 给内测用户发更新说明/);
});

test('GitHub 被限流时，其他来源照常', async () => {
  const { work, hub } = await mixed();
  hub.limit = { headers: { 'retry-after': '300' } };
  const { data: found, stale } = await service.overview({ fresh: true });
  const data = found!;
  assert.equal(stale, false);
  assert.match(data.projects.find((p) => p.id === work)!.error!, /限制了请求次数/);
  assert.ok(data.tasks.length > 5);
});
