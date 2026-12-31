import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { BRIEF, createDaily, PATROL } from '../../src/server/daily.ts';
import type { DailyOptions, ScheduleApi } from '../../src/server/daily.ts';

const DEFAULT_TIME = PATROL.defaultTime;
const createPatrol = (options: Omit<DailyOptions, 'spec'>) => createDaily({ spec: PATROL, ...options });

type Create = Record<string, string>;
interface Target { kind: string; sessionId: string; create?: Create }
interface Timing { daily: { time: string; time_zone: string } }
interface Entry {
  id: string;
  title: string;
  prompt: string;
  kind: string;
  time: string;
  timeZone: string;
  scheduledAt: string;
  status: string;
  target: Target;
  executionActive?: boolean;
  lastDelivery?: { deliveredAt: string; targetSessionId: string };
}
interface NewEntry { title: string; prompt: string; timing: Timing; target: Target }
interface Edit { id: string; action: string; patch: { timing?: Timing; active?: boolean; target?: Target } }
type FakeSchedule = ScheduleApi & { tasks: Map<string, Entry> };

/** 只实现用到的定时服务接口，时间格式与 DSH 一致。 */
function fakeSchedule(exists: (workspace: string) => boolean = () => true): FakeSchedule {
  const tasks = new Map<string, Entry>();
  let id = 0;
  // DSH 建任务和改任务时都要求目标工作区还在。
  const checkTarget = (target: Target) => {
    const workspace = target.create?.workspaceId;
    if (workspace && !exists(workspace)) throw new Error(`target project "${workspace}" does not exist.`);
  };
  const applied = (timing: Timing) => {
    assert.deepEqual(Object.keys(timing.daily).sort(), ['time', 'time_zone']);
    assert.match(timing.daily.time, /^\d\d:\d\d:\d\d$/);
    return { kind: 'daily', time: `${timing.daily.time}.000`, timeZone: timing.daily.time_zone };
  };
  return {
    tasks,
    async create({ title, prompt, timing, target }: NewEntry) {
      checkTarget(target);
      id += 1;
      const entry = { id: `schedule-${id}`, title, prompt, ...applied(timing), scheduledAt: '2027-01-02T00:45:00.000Z', status: 'active', target: { ...target, sessionId: `session-${id}` } } as Entry;
      tasks.set(entry.id, entry);
      return entry;
    },
    view: async ({ id: key }: { id: string }) => tasks.get(key) ?? { id: key, code: 'schedule_not_found' },
    async run({ id: key }: { id: string }) {
      const entry = tasks.get(key);
      if (!entry) return { id: key, code: 'schedule_not_found' };
      if (entry.executionActive) return { id: key, code: 'schedule_execution_pending' };
      entry.executionActive = true;
      entry.lastDelivery = { deliveredAt: '2027-01-01T03:00:00.000Z', targetSessionId: entry.target.sessionId };
      return entry;
    },
    async edit({ id: key, action, patch }: Edit) {
      const entry = tasks.get(key);
      if (!entry) return { id: key, code: 'schedule_not_found' };
      if (action === 'delete') {
        tasks.delete(key);
        return { id: key, deleted: true };
      }
      if (patch.timing || patch.active || patch.target) checkTarget(patch.target ?? entry.target);
      if (patch.timing) Object.assign(entry, applied(patch.timing));
      if (patch.active) entry.status = 'active';
      if (patch.target) entry.target = { ...patch.target, sessionId: `session-new-${id += 1}` };
      return entry;
    },
  } as unknown as FakeSchedule;
}

let folder: string;
let service: FakeSchedule;
let archived: Set<string>;
let patrol: ReturnType<typeof createDaily>;
let spaces: { id: string; title: string }[];
const zone = 'Asia/Shanghai';
const HOME = { id: 'w-default', title: 'default-workspace' };
const APP = { id: 'w-app', title: 'app' };
const NOTES = { id: 'w-notes', title: 'notes' };
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'patrol-'));
  spaces = [APP, HOME, NOTES];
  service = fakeSchedule((id) => spaces.some((w) => w.id === id));
  archived = new Set<string>();
  patrol = createPatrol({
    file: join(folder, 'sub', 'patrol.json'), schedule: () => service,
    archived: (id) => archived.has(id), workspaces: () => spaces,
  });
});
afterEach(() => rm(folder, { recursive: true, force: true }));
const only = () => [...service.tasks.values()][0];

test('打开建一个任务，重复打开不多建，关闭删除', async () => {
  const idle = { next: null, running: false, session: null, lastRun: null };
  assert.deepEqual(await patrol.status(), { available: true, state: 'off', time: DEFAULT_TIME, ...idle });
  await Promise.all([patrol.set({ enabled: true, timeZone: zone }), patrol.set({ enabled: true, timeZone: zone })]);
  assert.equal(service.tasks.size, 1);
  assert.deepEqual([only().time, only().timeZone, only().target.kind], ['08:45:00.000', zone, 'new_once']);
  assert.match(only().prompt, /view=follow/);
  assert.deepEqual(await patrol.status(), { available: true, state: 'on', time: '08:45', ...idle, next: '2027-01-02T00:45:00.000Z' });
  assert.equal(JSON.parse(await readFile(join(folder, 'sub', 'patrol.json'), 'utf8')).id, only().id);
  assert.equal((await patrol.set({ enabled: false, timeZone: zone })).state, 'off');
  assert.equal(service.tasks.size, 0);
  assert.equal((await patrol.set({ enabled: false, timeZone: zone })).state, 'off', '已经关着再关一次');
});

test('改时间和时区只改原来的任务', async () => {
  await patrol.set({ enabled: true, time: '07:30', timeZone: zone });
  assert.equal((await patrol.set({ enabled: true, time: '21:05', timeZone: zone })).time, '21:05');
  await patrol.retime('UTC');
  assert.deepEqual([service.tasks.size, only().time, only().timeZone], [1, '21:05:00.000', 'UTC']);
  await assert.rejects(patrol.set({ enabled: true, time: '25:00', timeZone: zone }), /HH:MM/);
  await assert.rejects(patrol.set({ enabled: 'yes' as unknown as boolean, timeZone: zone }), { kind: 'bad-request' });
});

test('在自动化任务页暂停、删除、改规则或归档会话后，状态如实显示并能恢复', async () => {
  await patrol.set({ enabled: true, timeZone: zone });
  only().status = 'paused';
  assert.deepEqual([(await patrol.status()).state, (await patrol.status()).next], ['paused', null]);
  assert.equal((await patrol.set({ enabled: true, timeZone: zone })).state, 'on');

  archived.add(only().target.sessionId);
  assert.equal((await patrol.status()).state, 'archived');
  assert.equal((await patrol.set({ enabled: true, timeZone: zone })).state, 'on', '换一个新会话');

  only().kind = 'rrule';
  assert.equal((await patrol.status()).time, null);
  await patrol.retime('UTC');
  assert.equal(only().timeZone, zone, '不覆盖用户自己的规则');

  service.tasks.clear();
  assert.equal((await patrol.status()).state, 'off');
  await patrol.set({ enabled: true, timeZone: zone });
  assert.equal(service.tasks.size, 1);
});

const turnOn = (extra: { time?: string } = {}) => patrol.set({ enabled: true, timeZone: zone, ...extra });
/** 模拟用户在自动化任务页改了工作区和会话设置。 */
const choose = (create: Create) => { only().target.create = create; };
const archive = () => archived.add(only().target.sessionId);

test('新建任务放进默认工作区；没有就用第一个，一个都没有才不分组', async () => {
  await turnOn();
  assert.deepEqual(only().target.create, { workspaceId: HOME.id });
  await patrol.set({ enabled: false, timeZone: zone });

  spaces = [APP, NOTES];
  await turnOn();
  assert.deepEqual(only().target.create, { workspaceId: APP.id });
  await patrol.set({ enabled: false, timeZone: zone });

  spaces = [];
  await turnOn();
  assert.deepEqual(only().target.create, {});
});

test('会话归档后重新打开，沿用用户选的工作区和会话设置', async () => {
  for (const [before, after] of [
    [{ workspaceId: NOTES.id, agentPreset: 'code' }, { workspaceId: NOTES.id, agentPreset: 'code' }],
    [{ cwd: '/tmp/x' }, { cwd: '/tmp/x' }],
    [{}, { workspaceId: HOME.id }],
  ] as [Create, Create][]) {
    await turnOn();
    choose(before);
    const session = only().target.sessionId;
    archive();
    assert.equal((await turnOn()).state, 'on');
    assert.notEqual(only().target.sessionId, session);
    assert.deepEqual(only().target.create, after);
  }
});

test('只改时间或解除暂停，不动工作区和会话', async () => {
  await turnOn();
  choose({ workspaceId: NOTES.id });
  const target = structuredClone(only().target);
  await turnOn({ time: '07:00' });
  only().status = 'paused';
  await turnOn();
  await patrol.retime('UTC');
  assert.deepEqual(only().target, target);
  assert.deepEqual([only().time, only().timeZone, only().status], ['07:00:00.000', 'UTC', 'active']);
});

test('工作区删掉后，改时间、解除暂停和改时区都换到默认工作区', async () => {
  for (const change of [
    () => turnOn({ time: '07:00' }),
    () => { only().status = 'paused'; return turnOn(); },
    () => patrol.retime('UTC'),
  ]) {
    spaces = [APP, HOME, NOTES];
    await patrol.set({ enabled: false, timeZone: zone });
    await turnOn();
    choose({ workspaceId: NOTES.id });
    const session = only().target.sessionId;
    spaces = [APP, HOME];
    await change();
    assert.deepEqual(only().target.create, { workspaceId: HOME.id });
    assert.notEqual(only().target.sessionId, session);
  }
});

test('没有定时服务时说明原因；编号存不下时撤掉任务', async () => {
  const none = createPatrol({ file: join(folder, 'x.json'), schedule: () => undefined });
  assert.equal((await none.status()).available, false);
  await assert.rejects(none.set({ enabled: true, timeZone: zone }), /没有启用定时任务/);
  await assert.rejects(none.run(), /没有启用定时任务/);
  await none.retime(zone);
  // 父路径是文件，目录建不出来。
  await patrol.set({ enabled: true, timeZone: zone });
  const other = fakeSchedule();
  const broken = createPatrol({ file: join(folder, 'sub', 'patrol.json', 'y.json'), schedule: () => other });
  await assert.rejects(broken.set({ enabled: true, timeZone: zone }), /没能保存/);
  assert.equal(other.tasks.size, 0);
});

test('马上做一次：没打开、会话归档和正在进行都说清楚', async () => {
  await assert.rejects(patrol.run(), /还没有打开/);
  await turnOn();
  const running = await patrol.run();
  assert.deepEqual([running.running, running.session, running.lastRun], [true, only().target.sessionId, '2027-01-01T03:00:00.000Z']);
  await assert.rejects(patrol.run(), { kind: 'conflict' });
  delete only().executionActive;
  archive();
  await assert.rejects(patrol.run(), /已归档/);
});

test('巡查和简报是两个任务，互不影响', async () => {
  const brief = createDaily({ spec: BRIEF, file: join(folder, 'brief-task.json'), schedule: () => service, workspaces: () => spaces });
  await turnOn();
  await brief.set({ enabled: true, timeZone: zone });
  assert.deepEqual([...service.tasks.values()].map((t) => [t.title, t.time]), [['巡查外部进度', '08:45:00.000'], ['生成今日简报', '09:00:00.000']]);
  assert.match([...service.tasks.values()][1].prompt, /view=brief/);
  await patrol.set({ enabled: false, timeZone: zone });
  assert.equal((await brief.status()).state, 'on');
});
