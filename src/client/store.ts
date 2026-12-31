// 页面状态：总览、设置、写操作和提示。整个插件只有一份。
import type { ActionRequest, ActionResult, BatchOp, BatchRequest, PostRoutes, TaskTarget } from '../shared/api.ts';
import type {
  DailyName, DailyView, ErrorKind, OverviewData, SettingsView, Task,
} from '../shared/types.ts';
import { api, errorMessage, errorStatus } from './api.ts';
import { UNDO_TOAST } from './config.ts';
import type { Translate } from './i18n.ts';

export interface Toast {
  message: string;
  tone?: 'warn' | 'error';
  action?: () => void;
  actionLabel?: string;
  duration?: number;
}

/** 从通知点进来时要打开的视图或待办。 */
export interface Focus {
  key?: string;
  view?: string;
}

export interface OnboardingState {
  step?: number;
  serverId?: string;
}

/** 详情里没保存的输入。 */
export interface Draft {
  body: string | null;
  note: string;
  base: string | undefined;
}

export interface State {
  data: OverviewData | null;
  fetchedAt: number | null;
  stale: boolean;
  error: string | null;
  errorKind: ErrorKind | null;
  loading: boolean;
  settings: SettingsView | null;
  settingsError: string | null;
  /** 正在进行的操作，按待办 key 或操作名记。 */
  pending: Record<string, { action: string }>;
  toast: Toast | null;
  onboarding: OnboardingState | null;
  detailWidth: number | null;
  focus: Focus | null;
  daily: DailyView | null;
  dailyError: string | null;
}

export type ActResult =
  | (ActionResult & { error?: undefined; status?: undefined })
  | { error: string; status: number | undefined; task?: undefined; roll?: undefined };

export type SavePath = '/servers/save' | '/servers/remove' | '/projects/save' | '/projects/remove' | '/projects/order' | '/preferences';

export function createStore(t: Translate) {
  let state: State = {
    data: null, fetchedAt: null, stale: false, error: null, errorKind: null, loading: false,
    settings: null, settingsError: null, pending: {}, toast: null, onboarding: null,
    detailWidth: null, focus: null, daily: null, dailyError: null,
  };
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setInterval> | undefined;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let pollers: number[] = [];
  let running: Promise<void> | null = null;
  let sequence = 0;
  let layoutRead: Promise<void> | null = null;
  let layoutChanged = false;
  let layoutWrite: Promise<unknown> = Promise.resolve();
  const set = (patch: Partial<State>): void => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const setPending = (key: string, value: { action: string } | null): void => {
    const { [key]: _, ...rest } = state.pending;
    set({ pending: value ? { ...rest, [key]: value } : rest });
  };

  function load(fresh?: boolean): Promise<void> {
    if (running && !fresh) return running;
    set({ loading: true });
    // 只有最新一次读取能写状态，避免写操作之前发出的旧响应把页面弹回去。
    const id = ++sequence;
    const request: Promise<void> = api(`/overview${fresh ? '?fresh=1' : ''}`)
      .then((result) => {
        if (id !== sequence) return;
        set({
          // 配置改过之后读不到数据时，不能继续显示旧的。
          data: result.data ?? (result.stale ? state.data : null), fetchedAt: result.fetchedAt,
          stale: result.stale, error: result.error, errorKind: result.errorKind ?? null, loading: false,
        });
      })
      .catch((error: unknown) => {
        if (id === sequence) set({ stale: true, error: errorMessage(error), errorKind: 'network', loading: false });
      })
      .finally(() => {
        if (running === request) running = null;
      });
    running = request;
    return request;
  }

  function schedule(): void {
    clearInterval(timer);
    timer = undefined;
    if (!pollers.length) return;
    timer = setInterval(() => {
      if (!document.hidden) void load(false);
    }, Math.min(...pollers));
  }

  /** 错误要用户看到并关掉，其余几秒后消失。 */
  function toast(message: string, options: Omit<Toast, 'message'> = {}): void {
    clearTimeout(toastTimer);
    set({ toast: { message, ...options } });
    if (options.tone !== 'error') toastTimer = setTimeout(() => set({ toast: null }), options.duration ?? 5000);
  }

  function patchTask(task: Task): void {
    if (!state.data) return;
    const tasks = state.data.tasks.some((x) => x.key === task.key)
      ? state.data.tasks.map((x) => (x.key === task.key ? { ...x, ...task } : x))
      : [...state.data.tasks, task];
    set({ data: { ...state.data, tasks } });
  }

  return {
    load,
    toast,
    drafts: new Map<string, Draft>(),
    dismiss: (): void => set({ toast: null }),
    /** 详情宽度只读一次；读不到就用默认宽度。 */
    loadLayout(): Promise<void> {
      layoutRead ??= api('/layout')
        .then(({ detailWidth }) => {
          // 读回来之前用户已经拖过，以用户的为准。
          if (!layoutChanged) set({ detailWidth: detailWidth ?? null });
        })
        .catch(() => { layoutRead = null; });
      return layoutRead;
    },
    /** null 恢复默认。保存失败不打扰，本次打开期间照样生效。 */
    setDetailWidth(width: number | null): void {
      layoutChanged = true;
      set({ detailWidth: width });
      // 依次写，且总是写最新值，连续按键时旧值不会后到。
      layoutWrite = layoutWrite.then(() => api('/layout', { detailWidth: state.detailWidth })).catch(() => {});
    },
    set,
    getSnapshot: (): State => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** 页面和角标各自订阅轮询间隔，取最短的。 */
    poll(interval: number): () => void {
      pollers.push(interval);
      schedule();
      if (!state.fetchedAt || Date.now() - state.fetchedAt > 30_000) void load(false);
      return () => {
        pollers.splice(pollers.indexOf(interval), 1);
        schedule();
      };
    },
    async once<T>(key: string, work: () => Promise<T>): Promise<T | undefined> {
      if (state.pending[key]) return undefined;
      setPending(key, { action: 'busy' });
      try {
        return await work();
      } finally {
        setPending(key, null);
      }
    },
    /** 一次写操作。成功返回结果；失败说明原因并返回 { error, status }。 */
    async act(key: string, body: ActionRequest, { quiet }: { quiet?: boolean } = {}): Promise<ActResult> {
      if (state.pending[key]) return { error: 'busy', status: 0 };
      setPending(key, body);
      try {
        const result = await api('/action', body);
        if (result.task) patchTask(result.task);
        void load(true);
        if (!quiet) toast(t('saved'));
        return result;
      } catch (error) {
        await load(true);
        if (errorStatus(error) === 409) toast(t('conflict'), { tone: 'warn' });
        else toast(t('failed', { reason: errorMessage(error) }), { tone: 'error' });
        return { error: errorMessage(error), status: errorStatus(error) };
      } finally {
        setPending(key, null);
      }
    },
    async batch(items: BatchRequest['items'], op: BatchOp, titles: Map<string, string>): Promise<void> {
      if (state.pending.batch) return;
      setPending('batch', { action: 'batch' });
      try {
        const { ok, failed, rolled = [] } = await api('/batch', { items, op });
        await load(true);
        if (failed.length) {
          const names = failed.map((f) => `${titles.get(`${f.projectId}#${f.number}`) || `#${f.number}`}（${f.message}）`);
          toast(t('batchFail', { n: failed.length, titles: names.join('；') }), { tone: 'error' });
        } else if (rolled.length) {
          const undoable = rolled.filter((r): r is TaskTarget & { to: string; undo: string } => !!r.undo);
          toast(t('batchRolled', { n: ok, r: rolled.length }), {
            duration: UNDO_TOAST,
            actionLabel: undoable.length ? t('undoRolled') : undefined,
            action: undoable.length ? async () => {
              set({ toast: null });
              try {
                for (const r of undoable) await api('/action', { action: 'undoRoll', projectId: r.projectId, number: r.number, token: r.undo });
                toast(t('undone'));
              } catch (error) {
                toast(t('failed', { reason: errorMessage(error) }), { tone: 'error' });
              }
              await load(true);
            } : undefined,
          });
        } else toast(t('batchOk', { n: ok }));
      } catch (error) {
        toast(t('failed', { reason: errorMessage(error) }), { tone: 'error' });
      } finally {
        setPending('batch', null);
      }
    },
    async loadSettings(): Promise<SettingsView | null> {
      try {
        set({ settings: await api('/settings'), settingsError: null });
      } catch (error) {
        set({ settingsError: errorMessage(error) });
      }
      return state.settings;
    },
    async loadDaily(): Promise<void> {
      try {
        set({ daily: await api('/daily'), dailyError: null });
      } catch (error) {
        set({ dailyError: errorMessage(error) });
      }
    },
    /** 开关和时间。出错抛给表单显示。 */
    async saveDaily(body: PostRoutes['/daily']['body']): Promise<void> {
      set({ daily: await api('/daily', body), dailyError: null });
    },
    /** 马上做一次。 */
    async runDaily(name: DailyName): Promise<void> {
      try {
        set({ daily: await api('/daily/run', { name }), dailyError: null });
      } catch (error) {
        toast(t('failed', { reason: errorMessage(error) }), { tone: 'error' });
      }
    },
    /** 改设置：返回的新设置直接生效；出错抛给表单显示。 */
    async save<P extends SavePath>(path: P, body: Omit<PostRoutes[P]['body'], 'revision'>): Promise<PostRoutes[P]['response']> {
      try {
        const result = await api(path, { ...body, revision: state.settings!.revision } as PostRoutes[P]['body']);
        if (result.revision !== undefined) set({ settings: result });
        void load(true);
        return result;
      } catch (error) {
        if (errorStatus(error) === 409) await this.loadSettings();
        throw error;
      }
    },
    dispose(): void {
      clearInterval(timer);
      clearTimeout(toastTimer);
      pollers = [];
      listeners.clear();
    },
  };
}

export type Store = ReturnType<typeof createStore>;
