import assert from 'node:assert/strict';
import { test } from 'node:test';

let definition;
globalThis.window = { __ModuleLoader__: { load: (value) => { definition = value; } } };
await import('../client.js');
const React = { createElement: () => null };
const plugin = definition.factory(() => React);
const { createReminder, dueReminders, dueNotices, briefNotice, followSections, followNews, navCounts, repeatText, parseMarkdown, parseInline, mondayOf, addDays, daysBetween, format, sectionsFor, mergeBrief, laneOf, clampDetailWidth, messages } = plugin._test;

test('模块按包名注册', () => {
  assert.equal(definition.id, 'dsh-todo-hub');
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'uiWorkspace', 'layout']);
});

test('勾选序号与服务端一致：跳过代码块里的勾选框', () => {
  const blocks = parseMarkdown('说明\n- [ ] 一\n```text\n- [ ] 代码里的\n```\n\n- [x] 二\r\n* [X] 三');
  const items = blocks.filter((b) => b.type === 'list').flatMap((b) => b.items);
  assert.deepEqual(items.map((i) => [i.index, i.text, i.checked]),
    [[0, '一', false], [1, '二', true], [2, '三', true]]);
  assert.equal(blocks.find((b) => b.type === 'code').text, '- [ ] 代码里的');
});

test('解析标题、表格、引用、分隔线和段落', () => {
  const blocks = parseMarkdown('## 标题\n| a | b |\n|---|---|\n| 1 | 2 |\n> 引用\n\n---\n第一行\n第二行\n1. 甲\n2. 乙');
  assert.deepEqual(blocks.map((b) => b.type), ['heading', 'table', 'quote', 'rule', 'paragraph', 'list']);
  assert.deepEqual(blocks[1].rows, [['a', 'b'], ['1', '2']]);
  assert.equal(blocks[5].ordered, true);
});

test('链接只认 http(s)', () => {
  const parts = parseInline('见 [文档](https://a.com/x) 和 <https://b.com>，以及 [坏的](javascript:alert(1)) `码` **重**');
  assert.deepEqual(parts.filter((p) => p.type === 'link').map((p) => p.href), ['https://a.com/x', 'https://b.com']);
  assert.ok(parts.some((p) => p.type === 'code' && p.text === '码'));
  assert.ok(parts.some((p) => p.type === 'strong' && p.text === '重'));
});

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

const task = (number, extra) => ({
  key: `p#${number}`, projectId: 'p', number, title: `任务 ${number}`, state: 'open', status: 'ready',
  priority: '', type: 'task', by: '', due: null, plan: null, closed: null, closedAt: null, ...extra,
});
const data = {
  today: '2026-12-28',
  projects: [{ id: 'p', name: '项目' }],
  plans: [{ id: 7, projectId: 'p', title: '方案', state: 'open' }],
  tasks: [
    task(1, { due: '2026-12-30', plan: { id: 7 } }),
    task(2),
    task(3, { status: 'idea' }),
    task(4, { state: 'closed', status: 'done', closed: '2026-12-28', closedAt: '2026-12-28T01:00:00Z' }),
    task(5, { due: '2026-12-27', priority: 'P0' }),
  ],
  buckets: { overdue: ['p#5'], today: [], doing: [], review: [], upcoming: ['p#1'] },
};
const view = (name, options) => sectionsFor(name, data, { filters: {}, sort: 'due', query: '', ...options })
  .map((s) => [s.id, s.tasks.map((t) => t.number)]);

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
  };
  const now = { ...data, tasks: [...data.tasks, task(6, { due: '2026-12-27' })], buckets: { ...data.buckets, overdue: ['p#5', 'p#6'] } };
  const sections = sectionsFor('today', now, { filters: {}, sort: 'due', query: '' });
  const shape = ({ focus, rest, advice }) => [focus.map((f) => f.task.number), rest.map((s) => [s.title[0], s.tasks.map((x) => x.number)]), [...advice.keys()]];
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
  const { describeRepeat } = await import('../lib/repeat.js');
  const zh = (key, params) => format(messages.zh[key], params);
  const weekdays = messages.zh.weekdays.split(',');
  const cases = [
    { every: 1, unit: 'day' }, { every: 1, unit: 'week', days: [1, 4] }, { every: 1, unit: 'month', days: [1, 15] }, { every: 1, unit: 'year' },
    { every: 3, unit: 'month', days: [15] }, { every: 2, unit: 'day' },
  ];
  assert.deepEqual(cases.map((c) => repeatText(c, zh, weekdays)), ['每天', '每周一、四', '每月 1、15 号', '每年', '每 3 个月（15）', '每 2 天']);
  assert.equal(describeRepeat(cases[1]), repeatText(cases[1], zh, weekdays));
  assert.equal(repeatText({ every: 2, unit: 'week', days: [7] }, zh, weekdays), '每 2 周（周日）');
  assert.equal(repeatText(null, zh, weekdays), '不重复');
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
  const follow = (kind, ago) => ({ every: 1, next: '2027-01-02', state: '已通过', notice: { at: now - ago, kind } });
  const list = [
    task(1, { remindAt: now - 1000, follow: follow('changed', 1000) }), task(2, { follow: follow('failed', 1000) }),
    task(3, { follow: follow('expired', 25 * 3_600_000) }), task(4, { follow: follow('changed', 1000), state: 'closed' }),
    task(5, { follow: { every: 1, next: '2027-01-02' } }), task(6, { status: 'idea', follow: follow('expired', 0) }),
  ];
  assert.deepEqual(dueNotices(list, now).map((n) => [n.id, n.kind]), [['p#1', 'remind'], ['p#1@follow', 'changed'], ['p#2@follow', 'failed'], ['p#6@follow', 'expired']]);
});

test('跟进通知：内容写明新状态，点击打开那一条', async (t) => {
  const shown = [];
  Object.assign(window, {
    location: { protocol: 'dsh-app:' }, focus: () => {},
    Notification: class { static permission = 'granted'; constructor(title, options) { Object.assign(this, { title, body: options.body }); shown.push(this); } close() {} },
  });
  globalThis.document = { baseURI: 'dsh-app://app/' };
  t.mock.method(globalThis, 'fetch', async (url, init) => ({ ok: true, json: async () => ({ claimed: JSON.parse(init.body).items.map((i) => i.key) }) }));
  const notice = { at: Date.now() - 1000, kind: 'changed' };
  const state = {
    fetchedAt: Date.now(), focus: null,
    data: { projects: [{ id: 'p', name: '工作' }], tasks: [task(1, { follow: { every: 1, next: '2027-01-02', state: '已通过', notice } })] },
  };
  const store = { getSnapshot: () => state, load: async () => {}, set: (patch) => Object.assign(state, patch) };
  const zh = (key, params) => format(messages.zh[key], params);
  const run = async () => { createReminder(store, { layout: { selectPanel: () => {} } }, zh).start()(); await new Promise((resolve) => setTimeout(resolve, 20)); };
  await run();
  assert.deepEqual([shown[0].title, shown[0].body], ['任务 1', '跟进有变化：已通过 · 工作']);
  state.data.tasks.push(task(2, { remindAt: Date.now() - 1000 }));
  await run();
  assert.deepEqual([shown[1].title, shown[1].body], ['2 条待办有新情况', '任务 2：待办提醒\n任务 1：跟进有变化：已通过']);
  shown[1].onclick();
  assert.deepEqual(state.focus, { key: 'p#1' });
});

test('跟进视图：按有变化、没查成、没新变化、还没查、已停止分组', () => {
  const now = Date.parse('2027-01-01T09:00:00+08:00');
  const follow = (extra) => ({ every: 1, next: '2027-01-02', ...extra });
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
  const follow = (extra) => ({ every: 1, next: '2027-01-02', ...extra });
  const tasks = [
    ...data.tasks,
    task(6, { due: '2026-12-28' }),
    task(7, { due: '2027-01-05', status: 'idea' }),
    task(8, { due: '2027-01-05', state: 'closed' }),
    task(9, { due: '2027-01-05', follow: follow() }),
    task(10, { follow: follow({ ended: 'expired' }) }),
    task(11, { follow: follow(), state: 'closed' }),
  ];
  const next = { ...data, tasks, buckets: { ...data.buckets, today: ['p#6'] } };
  const counts = navCounts(next, now);
  assert.deepEqual(counts, { today: 2, upcoming: 2, all: 6, idea: 2, plans: 1, follow: 1, followNews: 0, projects: { p: 6 } });
  const shown = sectionsFor('upcoming', next, { filters: {}, sort: 'due', query: '' }).flatMap((s) => s.tasks);
  assert.equal(counts.upcoming, shown.length);
});

test('跟进新情况：变化和到期标 48 小时，没查成一直标到查成为止', () => {
  const now = Date.parse('2027-01-03T09:00:00+08:00');
  const hour = 3_600_000;
  const follow = (extra) => ({ every: 1, next: '2027-01-04', ...extra });
  const notice = (kind, ago) => ({ notice: { at: now - ago * hour, kind } });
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

test('简报通知：当天按首次生成时刻只弹一次，点击回到今天', async (t) => {
  const now = Date.now();
  assert.equal(briefNotice(null, now), null);
  assert.deepEqual(briefNotice({ date: '2027-01-01', first: now - 1000 }, now), { id: 'brief@2027-01-01', at: now - 1000, kind: 'brief' });
  assert.equal(briefNotice({ date: '2027-01-01', first: now - 25 * 3_600_000 }, now), null);

  const shown = [];
  const claims = [];
  Object.assign(window, {
    location: { protocol: 'dsh-app:' }, focus: () => {},
    Notification: class { static permission = 'granted'; constructor(title, options) { Object.assign(this, { title, body: options.body }); shown.push(this); } close() {} },
  });
  globalThis.document = { baseURI: 'dsh-app://app/' };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const ids = JSON.parse(init.body).items.map((i) => `${i.key}@${i.at}`);
    claims.push(...ids);
    return { ok: true, json: async () => ({ claimed: JSON.parse(init.body).items.map((i) => i.key) }) };
  });
  const brief = { date: '2027-01-01', first: now - 1000, at: now, focus: [{ key: 'p#1' }] };
  const state = { fetchedAt: Date.now(), focus: null, data: { projects: [], tasks: [task(1)], brief } };
  const store = { getSnapshot: () => state, load: async () => {}, set: (patch) => Object.assign(state, patch) };
  const reminder = createReminder(store, { layout: { selectPanel: () => {} } }, (key) => key);
  const run = async () => { reminder.start()(); await new Promise((resolve) => setTimeout(resolve, 20)); };
  await run();
  brief.at = now + 1000;
  await run();
  assert.deepEqual([shown.length, shown[0].title, shown[0].body, claims], [1, 'briefNotice', '任务 1', [`brief@2027-01-01@${now - 1000}`]]);
  shown[0].onclick();
  assert.deepEqual(state.focus, { view: 'today' });
});

test('提醒：登记到的才弹，只弹一次，点击打开那一条', async (t) => {
  const shown = [];
  const claims = [];
  const focused = [];
  Object.assign(window, {
    location: { protocol: 'dsh-app:' },
    focus: () => focused.push('window'),
    Notification: class { static permission = 'granted'; constructor(title, options) { Object.assign(this, { title, body: options.body }); shown.push(this); } close() {} },
  });
  globalThis.document = { baseURI: 'dsh-app://app/' };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const { items } = JSON.parse(init.body);
    claims.push(items.map((i) => i.key));
    // 第二条已经被别的窗口登记过。
    return { ok: true, json: async () => ({ claimed: ['p#1'] }) };
  });
  const state = {
    fetchedAt: Date.now(), focus: null,
    data: { projects: [{ id: 'p', name: '收件箱' }], tasks: [task(1, { remindAt: Date.now() - 1000 }), task(2, { remindAt: Date.now() - 1000 })] },
  };
  const loads = [];
  const store = { getSnapshot: () => state, load: async (fresh) => loads.push(fresh), set: (patch) => Object.assign(state, patch) };
  const reminder = createReminder(store, { layout: { selectPanel: (id) => focused.push(id) } }, (key) => key);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  reminder.start()();
  await settle();
  reminder.start()();
  await settle();

  assert.deepEqual(claims, [['p#1', 'p#2']]);
  assert.deepEqual(loads, [true], '弹之前重新读一次');
  assert.equal(shown.length, 1);
  assert.deepEqual([shown[0].title, shown[0].body], ['任务 1', 'remindTitle · 收件箱']);
  shown[0].onclick();
  assert.deepEqual(focused, ['window', 'todo-hub']);
  assert.deepEqual(state.focus, { key: 'p#1' });
  assert.equal(reminder.test(), 'remindSent');
  window.Notification.permission = 'denied';
  assert.equal(reminder.test(), 'remindDenied');
});
