// 所有数据来源都要通过的公共测试。新来源在自己的测试文件里调用一次 contract()。
//
// open({ now }) 返回：
//   tasks            接好该来源的 createTasks，时区 Asia/Shanghai
//   repo             一个空的、还没准备过的仓库
//   writes()         到目前为止的写请求列表
//   labels(number)   服务器上实际的标签名，已排序
//   body(number)     服务器上实际的正文
//   foreign(number, name)  在服务器上直接加一个用户自己的标签
//   breakComments(on)      让写备注失败
//   close()
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { LABELS } from '../../src/server/providers/labels.ts';
import type { CreateInput } from '../../src/shared/api.ts';
import type { Tasks } from '../../src/server/tasks.ts';
import type { Brief } from '../../src/shared/types.ts';

/** open() 交给公共测试的环境。 */
export interface ContractEnv {
  tasks: Tasks;
  repo: string;
  writes(): string[];
  labels(number: number): string[];
  body(number: number): string;
  foreign(number: number, name: string): void;
  breakComments(on: boolean): void;
  close?(): unknown;
}

const DAY = 24 * 3_600_000;

export function contract(name: string, open: (options: { now: () => number }) => Promise<ContractEnv>) {
  let env: ContractEnv;
  let tasks: Tasks;
  let repo: string;
  let clock: number;
  const check = (title: string, run: () => Promise<void>) => test(`${name}：${title}`, run);

  beforeEach(async () => {
    clock = Date.parse('2027-01-01T09:00:00+08:00');
    env = await open({ now: () => clock });
    ({ tasks, repo } = env);
  });
  afterEach(() => env.close?.());

  const ready = () => tasks.prepare(repo, { apply: true });
  const make = async (input: Partial<CreateInput> = {}) => {
    await ready();
    return tasks.create(repo, { title: '切歌后歌词不刷新', priority: 'P1', type: 'bug', ...input });
  };

  check('准备仓库：先预览不写入，执行后幂等', async () => {
    assert.equal((await tasks.prepare(repo)).length, LABELS.length);
    assert.deepEqual(env.writes(), []);
    assert.equal((await tasks.readRepo(repo)).ready, false);
    await ready();
    assert.equal((await tasks.readRepo(repo)).ready, true);
    assert.deepEqual(await ready(), []);
  });

  check('没准备的仓库拒绝写入', async () => {
    await assert.rejects(tasks.create(repo, { title: 'x' }), { kind: 'not-ready' });
    assert.deepEqual(env.writes(), []);
  });

  check('账号、仓库搜索和仓库信息', async () => {
    assert.equal((await tasks.user()).login, 'tester');
    assert.deepEqual((await tasks.searchRepos(repo.split('/')[1])).map((r) => [r.repo, r.private, r.canWrite]), [[repo, true, true]]);
    assert.deepEqual(await tasks.searchRepos('没有这个仓库'), []);
    assert.deepEqual(await tasks.repoInfo(repo.toUpperCase()), { repo, private: true });
  });

  check('新建、改字段、清空字段，用户自己的标签保留', async () => {
    const task = await make({ due: '2026-12-29', by: 'me' });
    assert.equal(task.due, '2026-12-29');
    assert.deepEqual(env.labels(task.number), ['by/me', 'priority/P1', 'status/ready', 'type/bug']);
    env.foreign(task.number, 'good first issue');
    const plan = await tasks.createPlan(repo, { title: '1.0', due: '2027-01-20' });
    const changed = await tasks.update(repo, task.number,
      { title: '新标题', body: '- [ ] 一步', due: null, priority: null, status: 'doing', by: 'both', planId: plan.id },
      { ifUpdated: task.updated });
    assert.deepEqual([changed.title, changed.due, changed.priority, changed.status, changed.by, changed.plan],
      ['新标题', null, '', 'doing', 'both', { id: plan.id, title: '1.0' }]);
    assert.deepEqual(env.labels(task.number), ['by/both', 'good first issue', 'status/doing', 'type/bug']);
    assert.equal(env.body(task.number), '- [ ] 一步');
    assert.equal((await tasks.update(repo, task.number, { planId: null })).plan, null);
  });

  check('只改日期不动正文内容，只改正文不丢日期', async () => {
    const task = await make({ body: '第一段\n\n- [ ] 一步', due: '2027-01-05', remind: '09:00' });
    const moved = await tasks.update(repo, task.number, { due: '2027-01-08' });
    assert.deepEqual([moved.due, moved.remind], ['2027-01-08', '09:00']);
    assert.equal((await tasks.detail(repo, task.number)).body, '第一段\n\n- [ ] 一步');
    assert.deepEqual([(await tasks.update(repo, task.number, { body: '改过\n' })).due, (await tasks.detail(repo, task.number)).body.trim()], ['2027-01-08', '改过']);
    const listed = (await tasks.readRepo(repo)).tasks[0];
    assert.deepEqual([listed.due, listed.remind], ['2027-01-08', '09:00']);
    const cleared = await tasks.update(repo, task.number, { due: null });
    assert.deepEqual([cleared.due, cleared.remind], [null, null]);
    assert.equal(env.body(task.number).trim(), '改过');
    await assert.rejects(tasks.update(repo, task.number, { due: '明天' }), /YYYY-MM-DD/);
  });

  check('内容在别处改过就拒绝', async () => {
    const task = await make();
    await tasks.note(repo, task.number, '别处补充');
    for (const run of [
      () => tasks.update(repo, task.number, { title: 'x' }, { ifUpdated: task.updated }),
      () => tasks.close(repo, task.number, { ifUpdated: task.updated }),
    ]) await assert.rejects(run(), { kind: 'conflict' });
    assert.equal((await tasks.detail(repo, task.number)).state, 'open');
  });

  check('进行中的待办，不接手时拒绝', async () => {
    const task = await make({ status: 'doing' });
    await assert.rejects(tasks.update(repo, task.number, { status: 'doing' }, { takeover: false }), { kind: 'conflict' });
  });

  check('完成、不做、重新打开', async () => {
    const task = await make();
    const dropped = await tasks.close(repo, task.number, { wontdo: true });
    assert.deepEqual([dropped.status, dropped.state, !!dropped.closed], ['wontdo', 'closed', true]);
    await assert.rejects(tasks.update(repo, task.number, { status: 'doing' }), /先重新打开/);
    const reopened = await tasks.reopen(repo, task.number, { status: 'review' });
    assert.deepEqual([reopened.status, reopened.closed], ['review', null]);
    assert.deepEqual(env.labels(task.number), ['priority/P1', 'status/review', 'type/bug']);
    assert.equal((await tasks.close(repo, task.number)).status, 'done');
    assert.deepEqual(env.labels(task.number), ['priority/P1', 'type/bug']);
  });

  check('勾选项：代码块里的不算，文字对不上就拒绝，日期不受影响', async () => {
    const task = await make({ body: '- [ ] 第一步\n```\n- [ ] 代码里的\n```\n- [x] 第二步', due: '2027-01-05' });
    assert.deepEqual(task.checklist, { done: 1, total: 2 });
    const checked = await tasks.check(repo, task.number, { index: 0, checked: true, expect: '第一步' });
    assert.deepEqual([checked.checklist.done, checked.due], [2, '2027-01-05']);
    assert.match((await tasks.detail(repo, task.number)).body, /- \[ \] 代码里的/);
    await assert.rejects(tasks.check(repo, task.number, { index: 5, checked: true }), { kind: 'conflict' });
    await assert.rejects(tasks.check(repo, task.number, { index: 1, checked: false, expect: '改过' }), { kind: 'conflict' });
  });

  check('结果评论只留一条，AI 备注带标记', async () => {
    const task = await make();
    await tasks.note(repo, task.number, '用户反馈');
    await tasks.note(repo, task.number, 'AI 记录', { ai: true });
    await tasks.report(repo, task.number, '第一次');
    await tasks.report(repo, task.number, '第二次');
    const { comments } = await tasks.detail(repo, task.number);
    assert.deepEqual(comments.map((c) => [c.body, c.ai, c.report]),
      [['用户反馈', false, false], ['AI 记录', true, false], ['第二次', true, true]]);
  });

  check('方案：新建、重名、修改、关闭', async () => {
    await ready();
    const plan = await tasks.createPlan(repo, { title: '1.0', due: '2027-01-20', description: '目标' });
    assert.deepEqual([plan.due, plan.description, plan.state], ['2027-01-20', '目标', 'open']);
    await assert.rejects(tasks.createPlan(repo, { title: '1.0' }), /同名/);
    const closed = await tasks.updatePlan(repo, plan.id, { title: '1.0 上线', due: '2027-02-01', state: 'closed' });
    assert.deepEqual([closed.title, closed.due, closed.state], ['1.0 上线', '2027-02-01', 'closed']);
    assert.deepEqual((await tasks.readRepo(repo)).plans.map((p) => [p.id, p.title, p.due]), [[plan.id, '1.0 上线', '2027-02-01']]);
  });

  check('重复待办：完成滚到下一次，可撤销，别处改过就不能撤销', async () => {
    const task = await make({ body: '- [x] 一\n- [ ] 二', due: '2027-01-01', repeat: { unit: 'month' }, remind: '09:00', status: 'doing' });
    const done = await tasks.close(repo, task.number, { ifUpdated: task.updated });
    assert.deepEqual([done.state, done.status, done.due, done.checklist.done, done.remind], ['open', 'ready', '2027-02-01', 0, '09:00']);
    assert.equal(done.roll!.warning, null);
    assert.equal((await tasks.detail(repo, task.number)).comments[0].roll, true);
    await assert.rejects(tasks.close(repo, task.number, { ifUpdated: task.updated }), { kind: 'conflict' }, '再点一次不会多滚一期');

    const undone = await tasks.unroll(repo, task.number, done.roll!.restore!);
    assert.deepEqual([undone.due, undone.status, undone.checklist.done], ['2027-01-01', 'doing', 1]);
    assert.equal((await tasks.detail(repo, task.number)).comments.length, 0);

    const skipped = await tasks.skip(repo, task.number);
    assert.deepEqual([skipped.due, skipped.roll!.skipped], ['2027-02-01', true]);
    await tasks.note(repo, task.number, '别处补充');
    await assert.rejects(tasks.unroll(repo, task.number, skipped.roll!.restore!), { kind: 'conflict' });
    assert.equal((await tasks.close(repo, task.number, { wontdo: true })).status, 'wontdo');
  });

  check('重复待办：记录写不上只提醒', async () => {
    const task = await make({ due: '2027-01-01', repeat: { unit: 'day' } });
    env.breakComments(true);
    const done = await tasks.close(repo, task.number);
    assert.equal(done.due, '2027-01-02');
    assert.match(done.roll!.warning!, /没有写下/);
  });

  check('跟进：记录结果、有变化写备注、和日期互不影响', async () => {
    const task = await make({ body: '## 跟进\n- 查邮件', due: '2027-01-10', follow: { every: 1, state: '审核中' } });
    const same = await tasks.followed(repo, task.number, { result: 'same' });
    assert.deepEqual([same.follow!.next, same.due, same.followed!.warning], ['2027-01-02', '2027-01-10', null]);
    clock += DAY;
    const changed = await tasks.followed(repo, task.number, { result: 'changed', state: '已通过', text: '邮件通知', final: true });
    assert.deepEqual([changed.follow!.state, changed.follow!.ended], ['已通过', 'final']);
    assert.equal((await tasks.detail(repo, task.number)).comments[0].body, '跟进：审核中 → 已通过\n\n邮件通知');
    const cleared = await tasks.update(repo, task.number, { due: null, follow: null });
    assert.deepEqual([cleared.due, cleared.follow], [null, null]);
    assert.equal(env.body(task.number).trim(), '## 跟进\n- 查邮件');
  });

  check('简报：一条固定工单每天覆盖，不进清单，周复盘按周一条', async () => {
    await make();
    const brief = (extra?: Partial<Brief>): Brief => ({ date: '2027-01-01', at: clock, first: clock, focus: [], adjust: [], routine: '', ...extra });
    assert.equal(await tasks.brief(repo), null);
    await tasks.saveBrief(repo, brief({ routine: '看评论' }), { titles: new Map() });
    const review = { week: '2026-12-28', date: '2027-01-03', text: '完成了三件' };
    await tasks.saveBrief(repo, brief({ date: '2027-01-03', review }), { titles: new Map(), review: true });
    await tasks.saveBrief(repo, brief({ date: '2027-01-03', review: { ...review, text: '改过' } }), { titles: new Map(), review: true });
    const data = await tasks.readRepo(repo);
    assert.equal(data.tasks.length, 1);
    assert.deepEqual([data.brief!.date, (await tasks.brief(repo))!.date], ['2027-01-03', '2027-01-03']);
    const { state, comments } = await tasks.detail(repo, 2);
    assert.deepEqual([state, comments.length], ['closed', 1]);
    assert.match(comments[0].body, /改过/);
  });

  check('附件：没实现就明说不支持', async () => {
    const task = await make();
    if (tasks.supports.attachments) {
      const saved = await tasks.upload(repo, task.number, { name: '截图.png', data: Buffer.from('png') });
      assert.equal((await tasks.detail(repo, task.number)).assets.length, 1);
      assert.equal((await tasks.readAsset(repo, task.number, saved.id)).data.toString(), 'png');
      await tasks.removeAsset(repo, task.number, saved.id);
      assert.deepEqual((await tasks.detail(repo, task.number)).assets, []);
      return;
    }
    const before = env.writes().length;
    for (const run of [
      () => tasks.upload(repo, task.number, { name: '截图.png', data: Buffer.from('png') }),
      () => tasks.readAsset(repo, task.number, 1),
      () => tasks.removeAsset(repo, task.number, 1),
    ]) await assert.rejects(run(), { kind: 'unsupported' });
    assert.equal(env.writes().length, before);
    assert.deepEqual((await tasks.detail(repo, task.number)).assets, []);
  });

  check('私钥内容拒绝写入', async () => {
    await ready();
    await assert.rejects(tasks.create(repo, { title: 'k', body: '-----BEGIN RSA PRIVATE KEY-----' }), /私钥/);
  });
}
