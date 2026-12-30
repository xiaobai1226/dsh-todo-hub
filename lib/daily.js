// 每天自动做的事：用 DSH 的定时服务为每件事维护一个任务。
// 任务指令只说去读哪个视图，步骤写在插件里，升级插件就能更新。
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { AppError, conflict, need } from './errors.js';
import { isTime } from './repeat.js';

export const PATROL = {
  title: '巡查外部进度',
  prompt: '用 todo_hub_read（view=follow）读取今天要跟进的待办，按返回的步骤逐条查看并记录。',
  defaultTime: '08:45',
};
export const BRIEF = {
  title: '生成今日简报',
  prompt: '用 todo_hub_read（view=brief）读取今天的待办和写简报的步骤，按步骤生成今日简报并保存。',
  defaultTime: '09:00',
};
// 和自动化任务页新建任务时的默认工作区一致。
const DEFAULT_WORKSPACE = 'default-workspace';

/**
 * schedule：返回 DSH 定时服务，没有时返回 undefined。
 * archived：会话是否已归档；归档后定时任务发不进去。
 * workspaces：当前的工作区 { id, title }，顺序同侧边栏。
 */
export function createDaily({ spec, file, schedule, archived = () => false, workspaces = () => [] }) {
  let queue = Promise.resolve();
  const serial = (work) => {
    const task = queue.then(work);
    queue = task.catch(() => {});
    return task;
  };

  async function savedId() {
    try {
      return JSON.parse(await readFile(file, 'utf8')).id ?? null;
    } catch {
      return null;
    }
  }

  async function saveId(id) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, `${JSON.stringify({ id })}\n`, { mode: 0o600 });
    await rename(`${file}.tmp`, file);
  }

  /** 当前任务；用户在自动化任务页删掉了就是 null。 */
  async function current(service) {
    const id = await savedId();
    if (!id) return null;
    const entry = await service.view({ id });
    return entry.code ? null : entry;
  }

  const isArchived = (entry) => !!entry.target?.sessionId && archived(entry.target.sessionId);

  /** 任务指向的工作区被删掉后，DSH 拒绝改时间，也投递不了。 */
  const workspaceGone = (entry) => {
    const id = entry.target?.create?.workspaceId;
    return !!id && !workspaces().some((w) => w.id === id);
  };

  /** 新会话放哪：沿用原来的选择和其他会话设置；没选过或工作区已删除时用默认工作区。 */
  function newTarget(entry) {
    const list = workspaces();
    const { workspaceId, ...rest } = entry?.target?.create ?? {};
    const chosen = list.find((w) => w.id === workspaceId)
      // 指定了目录的不换成工作区。
      ?? (rest.cwd ? undefined : list.find((w) => w.title === DEFAULT_WORKSPACE) ?? list[0]);
    return { kind: 'new_once', create: chosen ? { ...rest, workspaceId: chosen.id } : rest };
  }

  const idle = { next: null, running: false, session: null, lastRun: null };

  function describe(entry) {
    if (!entry) return { available: true, state: 'off', time: spec.defaultTime, ...idle };
    const state = isArchived(entry) ? 'archived' : entry.status === 'active' ? 'on' : 'paused';
    return {
      available: true, state,
      // 用户在自动化任务页改成了别的规则时没有固定钟点。
      time: entry.kind === 'daily' ? entry.time.slice(0, 5) : null,
      next: state === 'on' ? entry.scheduledAt : null,
      // DSH 在 AI 整轮结束后才清掉这个标记。
      running: entry.executionActive === true,
      session: entry.lastDelivery?.targetSessionId ?? null,
      lastRun: entry.lastDelivery?.deliveredAt ?? null,
    };
  }

  const unavailable = { available: false, state: 'off', time: spec.defaultTime, ...idle };

  async function status() {
    const service = schedule();
    return service ? describe(await current(service)) : unavailable;
  }

  function checkEdit(result) {
    if (result.code) throw new AppError(`「${spec.title}」任务刚在别处改过，请再试一次`, 'conflict');
    return result;
  }

  function requireService() {
    const service = schedule();
    if (!service) throw new AppError(`当前 DSH 没有启用定时任务，不能使用「${spec.title}」`, 'failed');
    return service;
  }

  async function set({ enabled, time, timeZone }) {
    need(typeof enabled === 'boolean', '请求无效');
    need(time === undefined || isTime(time), '时间应为 HH:MM');
    return serial(async () => {
      const service = requireService();
      const entry = await current(service);
      if (!enabled) {
        if (entry) {
          const result = await service.edit({ id: entry.id, action: 'delete' });
          if (result.code && result.code !== 'schedule_not_found') checkEdit(result);
        }
        await rm(file, { force: true });
        return describe(null);
      }
      const timing = (value) => ({ kind: 'daily', daily: { time: `${value}:00`, time_zone: timeZone } });
      if (entry && entry.status !== 'ended') {
        const patch = {};
        if (time !== undefined) patch.timing = timing(time);
        if (entry.status === 'paused') patch.active = true;
        if (isArchived(entry) || workspaceGone(entry)) patch.target = newTarget(entry);
        if (!Object.keys(patch).length) return describe(entry);
        return describe(checkEdit(await service.edit({ id: entry.id, action: 'update', patch })));
      }
      const created = await service.create({ title: spec.title, prompt: spec.prompt, timing: timing(time ?? spec.defaultTime), target: newTarget(entry) });
      try {
        await saveId(created.id);
      } catch (error) {
        // 记不住编号就会留下一个管不到的任务，撤掉它。
        await service.edit({ id: created.id, action: 'delete' }).catch(() => {});
        throw new AppError(`没能保存「${spec.title}」的设置：${error.code ?? error.message}`, 'settings');
      }
      return describe(created);
    });
  }

  /** 马上做一次，不影响原定时间。 */
  function run() {
    return serial(async () => {
      const service = requireService();
      const entry = await current(service);
      need(entry, `「${spec.title}」还没有打开`);
      need(!isArchived(entry), `「${spec.title}」的会话已归档，请在设置里重新打开`);
      const result = await service.run({ id: entry.id });
      if (result.code === 'schedule_execution_pending') throw conflict(`「${spec.title}」正在进行或刚刚做过，稍后再试`);
      checkEdit(result);
      return describe(result);
    });
  }

  /** 时区改了，钟点不变。 */
  function retime(timeZone) {
    return serial(async () => {
      const service = schedule();
      const entry = service && await current(service);
      if (entry?.kind !== 'daily' || entry.timeZone === timeZone) return;
      const patch = { timing: { kind: 'daily', daily: { time: entry.time.slice(0, 8), time_zone: timeZone } } };
      if (workspaceGone(entry)) patch.target = newTarget(entry);
      await service.edit({ id: entry.id, action: 'update', patch });
    });
  }

  return { status, set, run, retime };
}
