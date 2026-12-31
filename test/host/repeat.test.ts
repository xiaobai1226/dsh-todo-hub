import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checklist } from '../../src/shared/checklist.ts';
import { buildRepeat, describeRepeat, followingDate, joinBody, nextDate, parseSpec, splitBody, uncheckAll } from '../../src/server/repeat.ts';
import type { RepeatSpec } from '../../src/shared/types.ts';

/** 从起始日起连续完成几次，得到的日期序列。 */
function series(spec: RepeatSpec, start: string, count: number) {
  const repeat = buildRepeat(spec, start);
  const dates = [repeat.anchor];
  while (dates.length < count) dates.push(nextDate(repeat, dates.at(-1)!));
  return dates;
}

test('按天、周、月、年', () => {
  assert.deepEqual(series({ unit: 'day' }, '2026-12-31', 3), ['2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepEqual(series({ unit: 'day', every: 3 }, '2027-01-01', 3), ['2027-01-01', '2027-01-04', '2027-01-07']);
  assert.deepEqual(series({ unit: 'week' }, '2027-01-07', 3), ['2027-01-07', '2027-01-14', '2027-01-21']);
  assert.deepEqual(series({ unit: 'month' }, '2027-01-01', 3), ['2027-01-01', '2027-02-01', '2027-03-01']);
  assert.deepEqual(series({ unit: 'month', every: 3 }, '2026-11-15', 3), ['2026-11-15', '2027-02-15', '2027-05-15']);
  assert.deepEqual(series({ unit: 'year' }, '2028-02-29', 5), ['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
});

test('31 号遇到小月取月末，之后回到 31 号', () => {
  assert.deepEqual(series({ unit: 'month' }, '2027-01-31', 4), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
});

test('一周多天、一月多天，隔周按起始周算', () => {
  // 2027-01-04 是周一。
  assert.deepEqual(series({ unit: 'week', days: [4, 1] }, '2027-01-04', 4), ['2027-01-04', '2027-01-07', '2027-01-11', '2027-01-14']);
  assert.deepEqual(series({ unit: 'week', every: 2, days: [1, 4] }, '2027-01-04', 4), ['2027-01-04', '2027-01-07', '2027-01-18', '2027-01-21']);
  assert.deepEqual(series({ unit: 'month', days: [1, 15] }, '2027-01-01', 4), ['2027-01-01', '2027-01-15', '2027-02-01', '2027-02-15']);
  assert.deepEqual(series({ unit: 'month', days: [30, 31] }, '2027-01-30', 4), ['2027-01-30', '2027-01-31', '2027-02-28', '2027-03-30']);
});

test('起始日不在所选日子里时顺延', () => {
  assert.equal(buildRepeat({ unit: 'week', days: [1] }, '2027-01-08').anchor, '2027-01-11');
  assert.equal(buildRepeat({ unit: 'week', every: 2, days: [1, 4] }, '2027-01-05').anchor, '2027-01-07');
  assert.equal(buildRepeat({ unit: 'month', days: [15] }, '2027-01-10').anchor, '2027-01-15');
  assert.equal(buildRepeat({ unit: 'month', days: [31] }, '2027-02-10').anchor, '2027-02-28');
  assert.deepEqual(buildRepeat({ unit: 'month' }, '2027-03-31').days, [31]);
});

test('下次日期晚于原定日期和今天中较晚者，逾期不堆积', () => {
  const monthly = buildRepeat({ unit: 'month' }, '2027-01-01');
  assert.equal(followingDate(monthly, '2026-12-28'), '2027-02-01', '提前完成');
  assert.equal(followingDate(monthly, '2027-01-01'), '2027-02-01');
  assert.equal(followingDate(monthly, '2027-02-03'), '2027-03-01', '逾期到下个月');
  assert.equal(followingDate(monthly, '2027-05-20'), '2027-06-01', '逾期多期');

  const twice = buildRepeat({ unit: 'week', days: [1, 4] }, '2027-01-04');
  assert.equal(followingDate(twice, '2027-01-06'), '2027-01-07', '周一的拖到周三');
  assert.equal(followingDate(twice, '2027-01-07'), '2027-01-11', '拖到周四，当作一并做了');
});

test('规则校验', () => {
  assert.deepEqual(parseSpec({ unit: 'week', days: [3, 1, 3] }), { every: 1, unit: 'week', days: [1, 3] });
  for (const bad of [{ unit: 'hour' }, { unit: 'day', every: 0 }, { unit: 'day', days: [1] }, { unit: 'week', days: [8] }, { unit: 'month', days: [0] }]) {
    assert.throws(() => parseSpec(bad), { kind: 'bad-request' }, JSON.stringify(bad));
  }
});

test('标记和正文可以拆开再拼回，不影响勾选项', () => {
  const meta = { repeat: buildRepeat({ unit: 'month' }, '2027-01-01'), remind: '09:00' };
  const body = '说明\n\n- [x] 一\n```text\n- [x] 代码里的\n```\n- [X] 二';
  const full = joinBody(body, meta);
  assert.deepEqual(splitBody(full), { body, meta });
  assert.deepEqual(splitBody(`${full.replaceAll('\n', '\r\n')}\r\n\r\n`).meta, meta);
  assert.equal(checklist(full).length, 2);
  assert.equal(uncheckAll(body), '说明\n\n- [ ] 一\n```text\n- [x] 代码里的\n```\n- [ ] 二');
  assert.equal(splitBody(joinBody('', meta)).body, '');
  assert.equal(joinBody('原样\n', {}), '原样\n');
});

test('没有标记或标记损坏时原样当正文', () => {
  for (const raw of ['', '普通正文\n', '<!-- todo-hub:meta {坏的} -->', '<!-- todo-hub:meta {"remind":"25:00"} -->',
    '<!-- todo-hub:meta {"repeat":{"unit":"month"}} -->', `${joinBody('x', { remind: '09:00' })}\n后面又写了字`]) {
    assert.deepEqual(splitBody(raw), { body: raw, meta: null }, raw);
  }
});

test('规则说明', () => {
  assert.equal(describeRepeat({ every: 1, unit: 'week', days: [1, 4] }), '每周一、四');
  assert.equal(describeRepeat({ every: 1, unit: 'month', days: [1] }), '每月 1 号');
  assert.equal(describeRepeat({ every: 3, unit: 'month', days: [15] }), '每 3 个月（15 号）');
  assert.equal(describeRepeat({ every: 2, unit: 'day' }), '每 2 天');
});
