import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFollow, describeFollow, followSection, isFollowChanged, isFollowDue, recordFollow } from '../../src/server/follow.ts';
import { joinBody, splitBody } from '../../src/server/repeat.ts';
import type { Follow, OpenState } from '../../src/shared/types.ts';

const DAY = '2027-01-01';
const NOW = Date.parse('2027-01-01T00:45:00Z');
const at = (today: string, now = NOW) => ({ today, now });
const daily = (extra?: Partial<Follow>): Follow => ({ every: 1, next: DAY, state: '审核中', ...extra });

test('标记能存跟进：尖括号和注释结尾不会破坏正文', () => {
  const follow = daily({ state: '审核 --> <b>中</b>', until: '2027-01-13', last: { at: DAY, result: 'failed', reason: '要登录 -->' }, fails: 1 });
  const full = joinBody('正文', { remind: '09:00', follow });
  assert.equal(full.match(/-->/g)!.length, 1);
  assert.deepEqual(splitBody(full), { body: '正文', meta: { remind: '09:00', follow } });
  assert.deepEqual(splitBody(joinBody('正文', { follow })).meta, { follow }, '只有跟进也保留标记');
  const broken = '<!-- todo-hub:meta {"follow":{"every":0,"next":"2027-01-01"}} -->';
  assert.deepEqual(splitBody(broken), { body: broken, meta: null });
});

test('没变化：只排下次，不通知', () => {
  const { follow, duplicate } = recordFollow(daily({ every: 3 }), { result: 'same' }, at(DAY));
  assert.deepEqual(follow, { every: 3, next: '2027-01-04', state: '审核中', last: { at: DAY, result: 'same' } });
  assert.equal(duplicate, false);
  assert.equal(recordFollow({ every: 1, next: DAY }, { result: 'same', state: '审核中' }, at(DAY)).follow.state, '审核中', '第一次查时补上状态');
  assert.throws(() => recordFollow(daily(), { result: 'same', state: '已通过' }, at(DAY)), /changed/);
});

test('有变化：换状态并通知；最终结果停止跟进', () => {
  const { follow } = recordFollow(daily(), { result: 'changed', state: '要求 补\n材料' }, at(DAY));
  assert.deepEqual([follow.state, follow.next, follow.notice, follow.ended], ['要求 补 材料', '2027-01-02', { at: NOW, kind: 'changed' }, undefined]);
  const done = recordFollow(daily(), { result: 'changed', state: '已通过', final: true }, at(DAY)).follow;
  assert.equal(done.ended, 'final');
  assert.throws(() => recordFollow(done, { result: 'same' }, at('2027-01-02')), { kind: 'conflict' });
  assert.throws(() => recordFollow(daily(), { result: 'changed' }, at(DAY)), /当前状态/);
  assert.throws(() => recordFollow(daily(), { result: 'same', final: true }, at(DAY)), /最终结果/);
  assert.throws(() => recordFollow(daily(), { result: 'changed', state: '长'.repeat(101) }, at(DAY)), /100/);
});

test('没查成：第二天再试，连续 3 次通知，查成后清零', () => {
  let follow = daily({ every: 7 });
  const kinds: (number | null)[] = [];
  for (const today of ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04']) {
    follow = recordFollow(follow, { result: 'failed', reason: '要登录' }, at(today, Date.parse(`${today}T01:00:00Z`))).follow;
    kinds.push(follow.notice?.at ?? null);
  }
  assert.deepEqual([follow.fails, follow.next, follow.state, follow.last!.reason], [4, '2027-01-05', '审核中', '要登录']);
  assert.deepEqual(kinds, [null, null, Date.parse('2027-01-03T01:00:00Z'), Date.parse('2027-01-03T01:00:00Z')], '第 4 次不重复通知');
  follow = recordFollow(follow, { result: 'same' }, at('2027-01-05')).follow;
  assert.deepEqual([follow.fails, follow.next], [undefined, '2027-01-12']);
});

test('当天重查没查成的：只换说明，不重复计数', () => {
  const once = recordFollow(daily(), { result: 'failed', reason: '邮箱连不上' }, at(DAY)).follow;
  const again = recordFollow(once, { result: 'failed', reason: '还要登录' }, at(DAY));
  assert.deepEqual([again.duplicate, again.follow.fails, again.follow.last!.reason, again.follow.next], [false, 1, '还要登录', once.next]);
  assert.equal(recordFollow(once, { result: 'failed' }, at(DAY)).duplicate, true);
  const fixed = recordFollow(again.follow, { result: 'same', reason: '邮箱恢复，没有新邮件' }, at(DAY)).follow;
  assert.deepEqual([fixed.fails, fixed.last!.result, fixed.last!.reason], [undefined, 'same', '邮箱恢复，没有新邮件']);
});

test('说明超过 300 字时截掉并加省略号', () => {
  const { follow } = recordFollow(daily(), { result: 'same', reason: '长'.repeat(400) }, at(DAY));
  assert.deepEqual([follow.last!.reason!.length, follow.last!.reason!.at(-1)], [300, '…']);
});

test('到期：到期日当天查最后一次，仍没结果就停止并通知', () => {
  const first = recordFollow(daily({ every: 3, until: '2027-01-03' }), { result: 'same' }, at(DAY)).follow;
  assert.deepEqual([first.next, first.ended], ['2027-01-03', undefined]);
  const last = recordFollow(first, { result: 'same' }, at('2027-01-03')).follow;
  assert.deepEqual([last.ended, last.notice!.kind], ['expired', 'expired']);
  const changed = recordFollow(first, { result: 'changed', state: '补材料' }, at('2027-01-03')).follow;
  assert.deepEqual([changed.ended, changed.notice!.kind], ['expired', 'changed'], '变化比到期重要');
});

test('到期后没查成：不停，查成才停；连续 3 次没查成才放弃', () => {
  const follow = daily({ until: '2027-01-03' });
  const task = (value: Follow) => ({ state: 'open' as const, follow: value });
  const onDay = recordFollow(follow, { result: 'failed' }, at('2027-01-03')).follow;
  assert.deepEqual([onDay.ended, onDay.next, isFollowDue(task(onDay), '2027-01-03')], [undefined, '2027-01-04', true], '当天还能重查');
  assert.equal(recordFollow(onDay, { result: 'same' }, at('2027-01-04')).follow.ended, 'expired');

  // 关机错过到期日。
  let missed = follow;
  const ends = ['2027-01-08', '2027-01-09', '2027-01-10'].map((today) => {
    missed = recordFollow(missed, { result: 'failed' }, at(today)).follow;
    return missed.ended;
  });
  assert.deepEqual([ends, missed.notice!.kind], [[undefined, undefined, 'expired'], 'expired']);

  // 之前已经连续没查成，到期日当天也不停。
  const stuck = recordFollow(daily({ until: '2027-01-03', fails: 5 }), { result: 'failed' }, at('2027-01-03')).follow;
  assert.equal(stuck.ended, undefined);
});

test('同一天重复提交相同结果不算新的一次', () => {
  for (const input of [{ result: 'same' }, { result: 'failed' }, { result: 'changed', state: '补材料' }, { result: 'changed', state: '已通过', final: true }] as Parameters<typeof recordFollow>[1][]) {
    const once = recordFollow(daily(), input, at(DAY)).follow;
    const again = recordFollow(once, input, at(DAY, NOW + 1000));
    assert.deepEqual([again.duplicate, again.follow], [true, once], JSON.stringify(input));
  }
  const changed = recordFollow(daily(), { result: 'changed', state: '补材料' }, at(DAY)).follow;
  assert.equal(recordFollow(changed, { result: 'changed', state: '已通过' }, at(DAY)).duplicate, false);
});

test('设置和修改跟进', () => {
  assert.deepEqual(buildFollow({ every: 2, state: '审核中', until: '2027-01-09' }, undefined, DAY), { every: 2, next: DAY, until: '2027-01-09', state: '审核中' });
  const checked: Follow = { every: 1, next: '2027-01-02', state: '审核中', last: { at: DAY, result: 'same' } };
  assert.equal(buildFollow({ every: 3 }, checked, DAY).next, '2027-01-04');
  assert.equal(buildFollow({ every: 3 }, checked, DAY).state, '审核中');
  assert.equal(buildFollow({ every: 3 }, checked, '2027-01-20').next, '2027-01-20', '很久没查，今天就查');
  assert.deepEqual(buildFollow({ state: '' }, checked, DAY), { every: 1, next: '2027-01-02', last: checked.last });
  assert.equal(buildFollow({ until: null }, { ...checked, until: '2027-01-05' }, DAY).until, undefined);
  const ended: Follow = { ...checked, until: DAY, ended: 'expired', notice: { at: NOW, kind: 'expired' } };
  assert.deepEqual(buildFollow({ every: 1 }, ended, '2027-01-02'), checked, '过期后重新跟进');
  assert.equal(buildFollow({ state: '改字' }, ended, '2027-01-02').ended, 'expired', '只改状态不会重新开始');
  for (const bad of [{}, { every: 0 }, { every: 366 }, { every: 1.5 }, { every: 1, until: '2026-12-31' }, { every: 1, until: '1/9' }]) {
    assert.throws(() => buildFollow(bad, undefined, DAY), { kind: 'bad-request' }, JSON.stringify(bad));
  }
});

test('该查的和有变化的', () => {
  const task = (follow: Follow | null, state: OpenState = 'open') => ({ state, follow });
  assert.equal(isFollowDue(task(daily()), DAY), true);
  assert.equal(isFollowDue(task(daily()), '2027-01-09'), true, '错过的补一次');
  assert.equal(isFollowDue(task(daily({ next: '2027-01-02' })), DAY), false);
  assert.equal(isFollowDue(task(daily({ last: { at: DAY, result: 'same' } })), DAY), false, '一天只查一次');
  assert.equal(isFollowDue(task(daily({ next: '2027-01-02', last: { at: DAY, result: 'failed' } })), DAY), true, '当天没查成可以重查');
  assert.equal(isFollowDue(task(daily({ ended: 'final' })), DAY), false);
  assert.equal(isFollowDue(task(daily(), 'closed'), DAY), false);
  assert.equal(isFollowDue(task(null), DAY), false);
  const news = task(daily({ notice: { at: NOW, kind: 'changed' } }));
  assert.equal(isFollowChanged(news, NOW + 47 * 3_600_000), true);
  assert.equal(isFollowChanged(news, NOW + 49 * 3_600_000), false);
  assert.equal(isFollowChanged(task(daily({ notice: { at: NOW, kind: 'failed' } })), NOW), false);
});

test('只取「## 跟进」一节', () => {
  const body = '## 目标\n恢复\n## 跟进\n- 查邮件\n```bash\n# 不是标题\n```\n### 细节\n看历史记录\n## 步骤\n- [ ] 一';
  assert.equal(followSection(body), '- 查邮件\n```bash\n# 不是标题\n```\n### 细节\n看历史记录');
  assert.equal(followSection('## Follow-up\r\nmail'), 'mail');
  assert.equal(followSection('```\n## 跟进\n假的\n```'), '');
  assert.equal(followSection('## 跟进记录\n别的'), '');
  assert.equal(followSection(null), '');
});

test('说明文字', () => {
  assert.equal(describeFollow(daily({ until: '2027-01-13' })), '跟进：每天，状态「审核中」，还没查过，下次 2027-01-01，到 2027-01-13 为止');
  assert.equal(describeFollow({ every: 3, next: DAY, last: { at: DAY, result: 'failed', reason: '要登录' }, fails: 2, ended: 'expired' }),
    '跟进：每 3 天，还没有状态，2027-01-01 没查成（要登录），连续 2 次没查成，已到期，停止跟进');
});
