import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { format } from '../../src/client/i18n.ts';
import type { Translate } from '../../src/client/i18n.ts';
import { zh } from '../../src/client/locales/zh.ts';
import { briefNotice } from '../../src/client/model.ts';
import { createReminder } from '../../src/client/reminder.ts';
import type { ReminderHost, ReminderStore } from '../../src/client/reminder.ts';
import { task } from './fixtures.ts';

interface Shown {
  title: string;
  body: string;
  onclick: () => void;
}

const globals = globalThis as unknown as { window: Record<string, unknown>; document: { baseURI: string } };
globals.window = {};

/** 假的桌面环境：记下弹出的通知。 */
function desktop(shown: Shown[], focus: () => void = () => {}) {
  Object.assign(globals.window, {
    location: { protocol: 'dsh-app:' }, focus,
    Notification: class {
      static permission = 'granted';
      title: string;
      body: string;
      constructor(title: string, options: { body: string }) {
        this.title = title;
        this.body = options.body;
        shown.push(this as unknown as Shown);
      }
      close() {}
    },
  });
  globals.document = { baseURI: 'dsh-app://app/' };
}

interface ClaimItem { key: string; at: number }
function fakeFetch(t: TestContext, claimed: (items: ClaimItem[]) => string[]) {
  t.mock.method(globalThis, 'fetch', async (_url: string, init: { body: string }) => {
    const { items } = JSON.parse(init.body) as { items: ClaimItem[] };
    return { ok: true, json: async () => ({ claimed: claimed(items) }) };
  });
}

const host = (selectPanel: (id: string) => void = () => {}): ReminderHost => ({ layout: { selectPanel } });
const storeOf = (state: object, load: (fresh?: boolean) => void = () => {}) => ({
  getSnapshot: () => state,
  load: async (fresh?: boolean) => { load(fresh); },
  set: (patch: object) => Object.assign(state, patch),
}) as unknown as ReminderStore;
const translate: Translate = (key, params) => format(zh[key], params);
const byKey: Translate = (key) => key;
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test('跟进通知：内容写明新状态，点击打开那一条', async (t) => {
  const shown: Shown[] = [];
  desktop(shown);
  fakeFetch(t, (items) => items.map((i) => i.key));
  const notice = { at: Date.now() - 1000, kind: 'changed' };
  const state = {
    fetchedAt: Date.now(), focus: null as unknown,
    data: { projects: [{ id: 'p', name: '工作' }], tasks: [task(1, { follow: { every: 1, next: '2027-01-02', state: '已通过', notice } })] },
  };
  const store = storeOf(state);
  const run = async () => { createReminder(store, host(), translate).start()(); await settle(); };
  await run();
  assert.deepEqual([shown[0]!.title, shown[0]!.body], ['任务 1', '跟进有变化：已通过 · 工作']);
  state.data.tasks.push(task(2, { remindAt: Date.now() - 1000 }));
  await run();
  assert.deepEqual([shown[1]!.title, shown[1]!.body], ['2 条待办有新情况', '任务 2：待办提醒\n任务 1：跟进有变化：已通过']);
  shown[1]!.onclick();
  assert.deepEqual(state.focus, { key: 'p#1' });
});

test('简报通知：当天按首次生成时刻只弹一次，点击回到今天', async (t) => {
  const now = Date.now();
  assert.equal(briefNotice(null, now), null);
  assert.deepEqual(briefNotice({ date: '2027-01-01', first: now - 1000 }, now), { id: 'brief@2027-01-01', at: now - 1000, kind: 'brief' });
  assert.equal(briefNotice({ date: '2027-01-01', first: now - 25 * 3_600_000 }, now), null);

  const shown: Shown[] = [];
  const claims: string[] = [];
  desktop(shown);
  fakeFetch(t, (items) => {
    claims.push(...items.map((i) => `${i.key}@${i.at}`));
    return items.map((i) => i.key);
  });
  const brief = { date: '2027-01-01', first: now - 1000, at: now, focus: [{ key: 'p#1' }] };
  const state = { fetchedAt: Date.now(), focus: null as unknown, data: { projects: [], tasks: [task(1)], brief } };
  const reminder = createReminder(storeOf(state), host(), byKey);
  const run = async () => { reminder.start()(); await settle(); };
  await run();
  brief.at = now + 1000;
  await run();
  assert.deepEqual([shown.length, shown[0]!.title, shown[0]!.body, claims], [1, 'briefNotice', '任务 1', [`brief@2027-01-01@${now - 1000}`]]);
  shown[0]!.onclick();
  assert.deepEqual(state.focus, { view: 'today' });
});

test('提醒：登记到的才弹，只弹一次，点击打开那一条', async (t) => {
  const shown: Shown[] = [];
  const claims: string[][] = [];
  const focused: string[] = [];
  desktop(shown, () => focused.push('window'));
  fakeFetch(t, (items) => {
    claims.push(items.map((i) => i.key));
    // 第二条已经被别的窗口登记过。
    return ['p#1'];
  });
  const state = {
    fetchedAt: Date.now(), focus: null as unknown,
    data: { projects: [{ id: 'p', name: '收件箱' }], tasks: [task(1, { remindAt: Date.now() - 1000 }), task(2, { remindAt: Date.now() - 1000 })] },
  };
  const loads: (boolean | undefined)[] = [];
  const reminder = createReminder(storeOf(state, (fresh) => loads.push(fresh)), host((id) => focused.push(id)), byKey);
  reminder.start()();
  await settle();
  reminder.start()();
  await settle();

  assert.deepEqual(claims, [['p#1', 'p#2']]);
  assert.deepEqual(loads, [true], '弹之前重新读一次');
  assert.equal(shown.length, 1);
  assert.deepEqual([shown[0]!.title, shown[0]!.body], ['任务 1', 'remindTitle · 收件箱']);
  shown[0]!.onclick();
  assert.deepEqual(focused, ['window', 'todo-hub']);
  assert.deepEqual(state.focus, { key: 'p#1' });
  assert.equal(reminder.test(), 'remindSent');
  (globals.window.Notification as { permission: string }).permission = 'denied';
  assert.equal(reminder.test(), 'remindDenied');
});
