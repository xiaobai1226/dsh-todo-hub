import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format } from '../../src/client/i18n.ts';
import type { Translate } from '../../src/client/i18n.ts';
import { en } from '../../src/client/locales/en.ts';
import { zh } from '../../src/client/locales/zh.ts';
import {
  clampDetailWidth, dueNotices, dueReminders, followNews, followSections, laneOf, mergeBrief, navCounts, repeatText, sectionsFor,
} from '../../src/client/model.ts';
import type { Filters, Section, Sort } from '../../src/client/model.ts';
import { addDays, daysBetween, mondayOf } from '../../src/shared/dates.ts';
import type { BriefView, OverviewData } from '../../src/shared/types.ts';
import { data, task } from './fixtures.ts';

const messages = { zh, en };

test('日期按自然日计算', () => {
  assert.equal(mondayOf('2027-01-03'), '2026-12-28');
  assert.equal(mondayOf('2026-12-28'), '2026-12-28');
  assert.equal(addDays('2026-12-28', 6), '2027-01-03');
  assert.equal(daysBetween('2026-12-28', '2026-12-27'), -1);
  assert.equal(format('{a}/{b}', { a: 1 }), '1/{b}');
});

test('中英文文案的键一致', () => {
  assert.deepEqual(Object.keys(messages.en).sort(), Object.keys(messages.zh).sort());
});

test('详情宽度限制在 400–960，并给导航和清单留地方', () => {
  assert.equal(clampDetailWidth(100, 3000), 400);
  assert.equal(clampDetailWidth(620.4, 3000), 620);
  assert.equal(clampDetailWidth(2000, 3000), 960);
  assert.equal(clampDetailWidth(900, 1440), 744);
  assert.equal(clampDetailWidth(900, 900), 400);
});

const view = (name: string, options: { filters?: Filters; sort?: Sort; query?: string } = {}) =>
  sectionsFor(name, data, { filters: {}, sort: 'due', query: '', ...options }).map((s) => [s.id, s.tasks.map((t) => t.number)]);

test('各视图的分组：没有日期的能在「全部」里找到，想法单独放', () => {
  assert.deepEqual(view('today'), [['overdue', [5]]]);
  assert.deepEqual(view('all'), [['p', [5, 1, 2]]]);
  assert.deepEqual(view('upcoming'), [['2026-12-30', [1]]]);
  assert.deepEqual(view('idea'), [['p', [3]]]);
  assert.deepEqual(view('done'), [['today', [4]]]);
  assert.deepEqual(view('p'), [['plan-7', [1]], ['loose', [5, 2]]]);
});

test('简报并进今天：重点不重复列，建议挂在待办上，清单里没有的另成一组', () => {
  const brief = {
    focus: [{ key: 'p#5', reason: '最急' }, { key: 'p#99', reason: '已经删了' }],
    adjust: [
      { key: 'p#6', to: '2026-12-29', from: '2026-12-27', reason: '来不及' },
      { key: 'p#1', to: '2027-01-02', from: '2026-12-30', reason: '不在今天' },
      { key: 'p#2', to: '2027-01-02', from: '2026-12-20', reason: '日期已经改过' },
      { key: 'p#4', wontdo: true, from: null, reason: '已经做完' },
    ],
  } as unknown as BriefView;
  const now: OverviewData = { ...data, tasks: [...data.tasks, task(6, { due: '2026-12-27' })], buckets: { ...data.buckets, overdue: ['p#5', 'p#6'] } };
  const sections: Section[] = sectionsFor('today', now, { filters: {}, sort: 'due', query: '' });
  const shape = ({ focus, rest, advice }: ReturnType<typeof mergeBrief>) =>
    [focus.map((f) => f.task.number), rest.map((s) => [s.title[0], s.tasks.map((x) => x.number)]), [...advice.keys()]];
  assert.deepEqual(shape(mergeBrief(sections, { ...now, brief })), [[5], [['restOverdue', [6]], ['briefAdjust', [1]]], ['p#6', 'p#1']]);
  assert.deepEqual(shape(mergeBrief(sections, { ...now, brief: null })), [[], [['overdue', [5, 6]]], []]);
});

test('搜索跨视图，筛选作用在当前视图', () => {
  assert.deepEqual(view('today', { query: '任务 4' }), [['search', [4]]]);
  assert.deepEqual(view('all', { filters: { priority: 'P0' } }), [['p', [5]]]);
});

test('看板列：想法和不做的不出现', () => {
  assert.deepEqual(data.tasks.map(laneOf), ['ready', 'ready', null, 'done', 'ready']);
  assert.equal(laneOf(task(6, { state: 'closed', status: 'wontdo' })), null);
});

test('重复规则说明与服务端一致', async () => {
  const { describeRepeat } = await import('../../src/server/repeat.ts');
  const t: Translate = (key, params) => format(messages.zh[key], params);
  const weekdays = messages.zh.weekdays.split(',');
  const cases = [
    { every: 1, unit: 'day' }, { every: 1, unit: 'week', days: [1, 4] }, { every: 1, unit: 'month', days: [1, 15] }, { every: 1, unit: 'year' },
    { every: 3, unit: 'month', days: [15] }, { every: 2, unit: 'day' },
  ] as const;
  const list = cases.map((c) => ({ ...c, days: 'days' in c ? [...c.days] : null }));
  assert.deepEqual(list.map((c) => repeatText(c, t, weekdays)), ['每天', '每周一、四', '每月 1、15 号', '每年', '每 3 个月（15）', '每 2 天']);
  assert.equal(describeRepeat(list[1]!), repeatText(list[1], t, weekdays));
  assert.equal(repeatText({ every: 2, unit: 'week', days: [7] }, t, weekdays), '每 2 周（周日）');
  assert.equal(repeatText(null, t, weekdays), '不重复');
});

test('提醒：到点才弹，超过 24 小时、做完的和想法不弹', () => {
  const now = Date.parse('2027-01-01T09:00:10+08:00');
  const hour = 3_600_000;
  const list = [
    task(1, { remindAt: now - 10_000 }), task(2, { remindAt: now + 1000 }), task(3, { remindAt: now - 23 * hour }),
    task(4, { remindAt: now - 25 * hour }), task(5, { remindAt: now - 1000, state: 'closed' }),
    task(6, { remindAt: now - 1000, status: 'idea' }), task(7, { remindAt: null }),
  ];
  assert.deepEqual(dueReminders(list, now).map((t) => t.number), [1, 3]);
});

test('跟进通知：变化、连续失败和到期都弹，登记的键和提醒分开', () => {
  const now = Date.parse('2027-01-01T09:00:10+08:00');
  const follow = (kind: string, ago: number) => ({ every: 1, next: '2027-01-02', state: '已通过', notice: { at: now - ago, kind } });
  const list = [
    task(1, { remindAt: now - 1000, follow: follow('changed', 1000) }), task(2, { follow: follow('failed', 1000) }),
    task(3, { follow: follow('expired', 25 * 3_600_000) }), task(4, { follow: follow('changed', 1000), state: 'closed' }),
    task(5, { follow: { every: 1, next: '2027-01-02' } }), task(6, { status: 'idea', follow: follow('expired', 0) }),
  ];
  assert.deepEqual(dueNotices(list, now).map((n) => [n.id, n.kind]), [['p#1', 'remind'], ['p#1@follow', 'changed'], ['p#2@follow', 'failed'], ['p#6@follow', 'expired']]);
});

test('跟进视图：按有变化、没查成、没新变化、还没查、已停止分组', () => {
  const now = Date.parse('2027-01-01T09:00:00+08:00');
  const follow = (extra: object = {}) => ({ every: 1, next: '2027-01-02', ...extra });
  const list = [
    task(1, { follow: follow({ last: { at: '2027-01-01', result: 'same' } }) }),
    task(2, { follow: follow({ last: { at: '2027-01-01', result: 'failed' } }) }),
    task(3, { follow: follow({ notice: { at: now - 1000, kind: 'changed' }, last: { at: '2027-01-01', result: 'changed' } }) }),
    task(4, { follow: follow() }),
    task(5, { follow: follow({ ended: 'final' }) }),
    task(6, { follow: follow(), state: 'closed' }),
    task(7),
  ];
  assert.deepEqual(followSections(list, now).map((s) => [s.id, s.tasks.map((t) => t.number)]),
    [['changed', [3]], ['failed', [2]], ['same', [1]], ['never', [4]], ['stopped', [5]]]);
});

test('侧栏数量：数还没处理完的，即将到来和页面条数一致', () => {
  const now = Date.parse('2027-01-01T09:00:00+08:00');
  const follow = (extra: object = {}) => ({ every: 1, next: '2027-01-02', ...extra });
  const tasks = [
    ...data.tasks,
    task(6, { due: '2026-12-28' }),
    task(7, { due: '2027-01-05', status: 'idea' }),
    task(8, { due: '2027-01-05', state: 'closed' }),
    task(9, { due: '2027-01-05', follow: follow() }),
    task(10, { follow: follow({ ended: 'expired' }) }),
    task(11, { follow: follow(), state: 'closed' }),
  ];
  const next: OverviewData = { ...data, tasks, buckets: { ...data.buckets, today: ['p#6'] } };
  const counts = navCounts(next, now);
  assert.deepEqual(counts, { today: 2, upcoming: 2, all: 6, idea: 2, plans: 1, follow: 1, followNews: 0, projects: { p: 6 } });
  const shown = sectionsFor('upcoming', next, { filters: {}, sort: 'due', query: '' }).flatMap((s) => s.tasks);
  assert.equal(counts.upcoming, shown.length);
});

test('跟进新情况：变化和到期标 48 小时，没查成一直标到查成为止', () => {
  const now = Date.parse('2027-01-03T09:00:00+08:00');
  const hour = 3_600_000;
  const follow = (extra: object = {}) => ({ every: 1, next: '2027-01-04', ...extra });
  const notice = (kind: string, ago: number) => ({ notice: { at: now - ago * hour, kind } });
  const list = [
    task(1, { follow: follow(notice('changed', 1)) }),
    task(2, { follow: follow({ ended: 'final', ...notice('changed', 47) }) }),
    task(3, { follow: follow({ ended: 'final', ...notice('changed', 49) }) }),
    task(4, { follow: follow({ ended: 'expired', ...notice('expired', 1) }) }),
    task(5, { follow: follow({ ended: 'expired', ...notice('expired', 49) }) }),
    task(6, { follow: follow({ last: { at: '2026-12-20', result: 'failed' } }) }),
    task(7, { follow: follow(notice('changed', 1)), state: 'closed' }),
    task(8, { follow: follow() }),
  ];
  assert.deepEqual(list.map((x) => followNews(x, now)), ['changed', 'changed', null, 'expired', null, 'failed', null, null]);
  assert.deepEqual(followSections(list, now).map((s) => [s.id, s.tasks.map((x) => x.number)]),
    [['changed', [1, 2]], ['failed', [6]], ['never', [8]], ['stopped', [3, 4, 5]]]);
  const counts = navCounts({ ...data, tasks: list }, now);
  assert.deepEqual([counts.follow, counts.followNews], [3, 4]);
});
