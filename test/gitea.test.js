import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { dateIn, endOfDay } from '../lib/dates.js';
import { createGiteaProvider, LABELS } from '../lib/providers/gitea.js';
import { startFakeGitea } from './fake-gitea.js';

let fake;
let provider;
const repo = 'me/app';

beforeEach(async () => {
  fake = await startFakeGitea();
  fake.addRepo(repo);
  provider = createGiteaProvider({ url: fake.url, token: fake.token, timeZone: 'Asia/Shanghai' });
});
afterEach(() => fake.close());

const ready = () => provider.prepare(repo, { apply: true });
const make = async (input = {}) => {
  await ready();
  return provider.create(repo, { title: '切歌后歌词不刷新', priority: 'P1', type: 'bug', ...input });
};
const labels = (number) => fake.repos.get(repo).issues.get(number).labels.map((l) => l.name).sort();

test('准备仓库：先预览不写入，执行后幂等', async () => {
  const preview = await provider.prepare(repo);
  assert.equal(preview.length, LABELS.length);
  assert.deepEqual(fake.writes, []);
  assert.equal((await provider.readRepo(repo)).ready, false);
  await ready();
  assert.equal((await provider.readRepo(repo)).ready, true);
  assert.deepEqual(await ready(), []);
});

test('没准备的仓库拒绝写入', async () => {
  await assert.rejects(provider.create(repo, { title: 'x' }), { kind: 'not-ready' });
  assert.deepEqual(fake.writes, []);
});

test('新建、改字段、清空字段', async () => {
  const task = await make({ due: '2026-12-29', by: 'me' });
  assert.equal(task.due, '2026-12-29');
  assert.deepEqual(labels(task.number), ['by/me', 'priority/P1', 'status/ready', 'type/bug']);
  const plan = await provider.createPlan(repo, { title: '1.0', due: '2027-01-20' });
  assert.equal(plan.due, '2027-01-20');
  const changed = await provider.update(repo, task.number,
    { title: '新标题', body: '- [ ] 一步', due: null, priority: null, status: 'doing', by: 'both', planId: plan.id },
    { ifUpdated: task.updated });
  assert.deepEqual([changed.title, changed.due, changed.priority, changed.status, changed.by, changed.plan.title],
    ['新标题', null, '', 'doing', 'both', '1.0']);
  assert.equal((await provider.update(repo, task.number, { planId: null })).plan, null);
});

test('内容在别处改过就拒绝', async () => {
  const task = await make();
  await provider.note(repo, task.number, '别处补充');
  for (const run of [
    () => provider.update(repo, task.number, { title: 'x' }, { ifUpdated: task.updated }),
    () => provider.close(repo, task.number, { ifUpdated: task.updated }),
  ]) await assert.rejects(run(), { kind: 'conflict' });
  assert.equal((await provider.detail(repo, task.number)).state, 'open');
});

test('进行中的待办，不接手时拒绝', async () => {
  const task = await make({ status: 'doing' });
  await assert.rejects(provider.update(repo, task.number, { status: 'doing' }, { takeover: false }), { kind: 'conflict' });
});

test('完成、不做、重新打开', async () => {
  const task = await make();
  assert.equal((await provider.close(repo, task.number, { wontdo: true })).status, 'wontdo');
  await assert.rejects(provider.update(repo, task.number, { status: 'doing' }), /先重新打开/);
  const reopened = await provider.reopen(repo, task.number, { status: 'review' });
  assert.equal(reopened.status, 'review');
  assert.deepEqual(labels(task.number), ['priority/P1', 'status/review', 'type/bug']);
  assert.equal((await provider.close(repo, task.number)).status, 'done');
});

test('勾选项：代码块里的不算，文字对不上就拒绝', async () => {
  const task = await make({ body: '- [ ] 第一步\n```\n- [ ] 代码里的\n```\n- [x] 第二步' });
  assert.deepEqual(task.checklist, { done: 1, total: 2 });
  assert.equal((await provider.check(repo, task.number, { index: 0, checked: true, expect: '第一步' })).checklist.done, 2);
  assert.match((await provider.detail(repo, task.number)).body, /- \[ \] 代码里的/);
  await assert.rejects(provider.check(repo, task.number, { index: 5, checked: true }), { kind: 'conflict' });
  await assert.rejects(provider.check(repo, task.number, { index: 1, checked: false, expect: '改过' }), { kind: 'conflict' });
});

test('结果评论只留一条，AI 备注带标记', async () => {
  const task = await make();
  await provider.note(repo, task.number, '用户反馈');
  await provider.note(repo, task.number, 'AI 记录', { ai: true });
  await provider.report(repo, task.number, '第一次');
  await provider.report(repo, task.number, '第二次');
  const { comments } = await provider.detail(repo, task.number);
  assert.deepEqual(comments.map((c) => [c.body, c.ai, c.report]),
    [['用户反馈', false, false], ['AI 记录', true, false], ['第二次', true, true]]);
});

test('分页按总数取全，即使服务器每页上限更小', async () => {
  await ready();
  fake.maxPage = 4;
  for (let i = 0; i < 11; i += 1) await provider.create(repo, { title: `第 ${i} 条` });
  const data = await provider.readRepo(repo);
  assert.equal(data.tasks.length, 11);
  assert.equal(data.ready, true);
});

test('错误信息能区分原因，且不带令牌', async () => {
  const bad = createGiteaProvider({ url: fake.url, token: 'wrong-secret', timeZone: 'UTC' });
  await assert.rejects(bad.user(), (error) => error.kind === 'auth' && !error.message.includes('wrong-secret'));
  await ready();
  fake.readOnly = true;
  await assert.rejects(provider.create(repo, { title: 'x' }), /缺少权限：write:issue/);
  await assert.rejects(provider.readRepo('me/none'), { kind: 'not-found' });
  fake.redirect = true;
  await assert.rejects(provider.user(), /跳转/);
  const offline = createGiteaProvider({ url: 'http://127.0.0.1:1', token: 'secret', timeZone: 'UTC' });
  await assert.rejects(offline.user(), { kind: 'network' });
});

test('私钥内容拒绝写入', async () => {
  await ready();
  await assert.rejects(provider.create(repo, { title: 'k', body: '-----BEGIN RSA PRIVATE KEY-----' }), /私钥/);
});

test('日期按时区换算', () => {
  assert.equal(endOfDay('2026-12-29', 'Asia/Shanghai'), '2026-12-29T23:59:59+08:00');
  assert.equal(endOfDay('2026-07-01', 'America/New_York'), '2026-07-01T23:59:59-04:00');
  assert.equal(endOfDay('2026-01-01', 'UTC'), '2026-01-01T23:59:59+00:00');
  assert.equal(dateIn('Asia/Shanghai', '2026-12-29T15:59:59Z'), '2026-12-29');
  assert.equal(dateIn('Asia/Shanghai', '2026-12-29T16:00:00Z'), '2026-12-30');
  assert.equal(dateIn('UTC', '0001-01-01T00:00:00Z'), null);
});
