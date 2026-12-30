import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { createPatrol, DEFAULT_TIME } from '../lib/patrol.js';

/** 只实现用到的定时服务接口，时间格式与 DSH 一致。 */
function fakeSchedule() {
  const tasks = new Map();
  let id = 0;
  const applied = (timing) => {
    assert.deepEqual(Object.keys(timing.daily).sort(), ['time', 'time_zone']);
    assert.match(timing.daily.time, /^\d\d:\d\d:\d\d$/);
    return { kind: 'daily', time: `${timing.daily.time}.000`, timeZone: timing.daily.time_zone };
  };
  return {
    tasks,
    async create({ title, prompt, timing, target }) {
      id += 1;
      const entry = { id: `schedule-${id}`, title, prompt, ...applied(timing), scheduledAt: '2027-01-02T00:45:00.000Z', status: 'active', target: { ...target, sessionId: `session-${id}` } };
      tasks.set(entry.id, entry);
      return entry;
    },
    view: async ({ id: key }) => tasks.get(key) ?? { id: key, code: 'schedule_not_found' },
    async edit({ id: key, action, patch }) {
      const entry = tasks.get(key);
      if (!entry) return { id: key, code: 'schedule_not_found' };
      if (action === 'delete') {
        tasks.delete(key);
        return { id: key, deleted: true };
      }
      if (patch.timing) Object.assign(entry, applied(patch.timing));
      if (patch.active) entry.status = 'active';
      if (patch.target) entry.target = { ...patch.target, sessionId: `session-new-${key}` };
      return entry;
    },
  };
}

let folder;
let service;
let archived;
let patrol;
const zone = 'Asia/Shanghai';
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'patrol-'));
  service = fakeSchedule();
  archived = new Set();
  patrol = createPatrol({ file: join(folder, 'sub', 'patrol.json'), schedule: () => service, archived: (id) => archived.has(id) });
});
afterEach(() => rm(folder, { recursive: true, force: true }));
const only = () => [...service.tasks.values()][0];

test('打开建一个任务，重复打开不多建，关闭删除', async () => {
  assert.deepEqual(await patrol.status(), { available: true, state: 'off', time: DEFAULT_TIME, next: null });
  await Promise.all([patrol.set({ enabled: true, timeZone: zone }), patrol.set({ enabled: true, timeZone: zone })]);
  assert.equal(service.tasks.size, 1);
  assert.deepEqual([only().time, only().timeZone, only().target.kind], ['08:45:00.000', zone, 'new_once']);
  assert.match(only().prompt, /view=follow/);
  assert.deepEqual(await patrol.status(), { available: true, state: 'on', time: '08:45', next: '2027-01-02T00:45:00.000Z' });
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
  await assert.rejects(patrol.set({ enabled: 'yes', timeZone: zone }), { kind: 'bad-request' });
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

test('没有定时服务时说明原因；编号存不下时撤掉任务', async () => {
  const none = createPatrol({ file: join(folder, 'x.json'), schedule: () => undefined });
  assert.equal((await none.status()).available, false);
  await assert.rejects(none.set({ enabled: true, timeZone: zone }), /没有启用定时任务/);
  await none.retime(zone);
  // 父路径是文件，目录建不出来。
  await patrol.set({ enabled: true, timeZone: zone });
  const other = fakeSchedule();
  const broken = createPatrol({ file: join(folder, 'sub', 'patrol.json', 'y.json'), schedule: () => other });
  await assert.rejects(broken.set({ enabled: true, timeZone: zone }), /没能保存/);
  assert.equal(other.tasks.size, 0);
});
