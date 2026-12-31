// 页面上对待办做的事：写入、撤销提示、交给 AI。
import type { TaskChanges } from '../shared/api.ts';
import type { Status, Task } from '../shared/types.ts';
import { api, errorMessage } from './api.ts';
import { UNDO_TOAST } from './config.ts';
import type { Host } from './host.ts';
import type { Translate } from './i18n.ts';
import { isOpen, ref, shortDate } from './model.ts';
import type { Lane } from './model.ts';
import type { ActResult, Store } from './store.ts';

/** 前端的工作区列表服务，官方没有发布它的类型，只声明用到的部分。 */
interface WorkspaceList {
  list?: { getSnapshot(): { items: { workspaceId: string }[] } };
}

export function createActions(store: Store, ctx: Host, t: Translate) {
  async function reopen(task: Task, status?: Status): Promise<ActResult> {
    return store.act(task.key, { ...ref(task), action: 'reopen', status: status || 'ready' }, { quiet: true });
  }

  /** 完成或不做；成功后给撤销入口。 */
  async function closeTask(task: Task, action: 'done' | 'wontdo' = 'done'): Promise<void> {
    const previous = task.status;
    const result = await store.act(task.key, { ...ref(task), action, ifUpdated: task.updated }, { quiet: true });
    if (result.error) return;
    if (result.roll) return rolled(task, result.roll);
    store.toast(t(action === 'done' ? 'completed' : 'markedWontdo', { title: task.title }), {
      // previous 是打开时的进度；服务端对空进度按「待办」处理。
      actionLabel: t('undo'), action: () => { store.dismiss(); void reopen(result.task!, previous as Status); },
    });
  }

  /** 重复待办滚到下一次后的提示。 */
  function rolled(task: Task, roll: NonNullable<ActResult['roll']>): void {
    const date = shortDate(roll.to);
    const key = roll.skipped ? 'skipped' : task.checklist.total ? 'rolledSteps' : 'rolled';
    const message = t(key, { title: task.title, date });
    store.toast(roll.warning ? `${message}（${roll.warning}）` : message, {
      tone: roll.warning ? 'warn' : undefined,
      duration: UNDO_TOAST,
      actionLabel: roll.undo ? t('undo') : undefined,
      action: roll.undo ? async () => {
        store.dismiss();
        const result = await store.act(task.key, { ...ref(task), action: 'undoRoll', token: roll.undo! }, { quiet: true });
        if (!result.error) store.toast(t('undone'));
      } : undefined,
    });
  }

  async function skipOnce(task: Task): Promise<void> {
    const result = await store.act(task.key, { ...ref(task), action: 'skip', ifUpdated: task.updated }, { quiet: true });
    if (!result.error && result.roll) rolled(task, result.roll);
  }

  async function reopenWithUndo(task: Task, status: Status): Promise<void> {
    const result = await reopen(task, status);
    if (result.error) return;
    store.toast(t('reopened', { title: task.title }), {
      actionLabel: t('undo'), action: () => {
        store.dismiss();
        void store.act(task.key, { ...ref(task), action: task.status === 'wontdo' ? 'wontdo' : 'done' }, { quiet: true });
      },
    });
  }

  const toggleDone = (task: Task) => (isOpen(task) ? closeTask(task) : reopenWithUndo(task, 'ready'));
  const change = (task: Task, changes: TaskChanges) =>
    store.act(task.key, { ...ref(task), action: 'update', changes, ifUpdated: task.updated });

  /** 看板拖动或菜单只改状态，不会让 AI 开工。 */
  function moveTo(task: Task, lane: Lane) {
    if (lane === 'done') return closeTask(task);
    if (!isOpen(task)) return reopenWithUndo(task, lane);
    return change(task, { status: lane });
  }

  /** 刚建的工作区要等前端收到后才能开会话。 */
  async function waitForWorkspace(id: string): Promise<void> {
    const list = (ctx.get('workspaces') as WorkspaceList | undefined)?.list;
    for (let i = 0; list && i < 30; i += 1) {
      if (list.getSnapshot().items.some((item) => item.workspaceId === id)) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  /** startSession 自己会切到会话页。之后不能再切面板，否则会取消这次导航。 */
  function handToAi(task: Task, project: { name: string; repo: string } | undefined) {
    return store.once(`ai:${task.key}`, async () => {
      try {
        const { workspaceId } = await api('/workspace', { projectId: task.projectId });
        await waitForWorkspace(workspaceId);
        ctx.uiWorkspace.startSession(workspaceId as Parameters<Host['uiWorkspace']['startSession']>[0], {
          prompt: t('aiPrompt', { project: project!.name, repo: project!.repo, number: task.number, title: task.title }),
          whenDraftExists: 'append',
        });
      } catch (error) {
        store.toast(t('aiFailed', { reason: errorMessage(error) }), { tone: 'error' });
      }
    });
  }

  /** 改到建议的日期，可撤销。 */
  async function moveDue(task: Task, to: string): Promise<void> {
    const from = task.due;
    const result = await change(task, { due: to });
    if (result.error) return;
    store.toast(t('moved', { title: task.title, date: shortDate(to) }), {
      actionLabel: t('undo'), action: () => { store.dismiss(); void change(result.task!, { due: from }); },
    });
  }

  return { closeTask, skipOnce, toggleDone, change, moveTo, handToAi, moveDue };
}

export type Actions = ReturnType<typeof createActions>;
