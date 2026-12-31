// 系统通知：到点的提醒、跟进的新情况和今日简报。只在桌面应用里发。
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client';
import { api } from './api.ts';
import { PANEL, REMIND_REFRESH, REMIND_TICK } from './config.ts';
import type { MessageKey, Translate } from './i18n.ts';
import { briefNotice, dueNotices } from './model.ts';
import type { Notice, TaskNotice } from './model.ts';
import type { Focus, Store } from './store.ts';

export type ReminderStore = Pick<Store, 'getSnapshot' | 'load' | 'set'>;
export interface ReminderHost {
  layout: { selectPanel(panelId: MainPanelId): void };
}

export function createReminder(store: ReminderStore, ctx: ReminderHost, t: Translate) {
  const handled = new Set<string>();
  const idOf = (notice: Notice) => `${notice.id}@${notice.at}`;
  let busy = false;
  const available = () => window.location?.protocol === 'dsh-app:'
    && typeof window.Notification === 'function' && window.Notification.permission !== 'denied';

  /** focus: { key } 打开那一条，{ view } 打开视图。 */
  function show(title: string, body: string, focus: Focus): void {
    const notice = new window.Notification(title, { body });
    notice.onclick = () => {
      notice.close();
      window.focus();
      ctx.layout.selectPanel(PANEL as MainPanelId);
      store.set({ focus });
    };
  }

  const waiting = (): Notice[] => {
    const { data } = store.getSnapshot();
    const brief = briefNotice(data?.brief, Date.now());
    return [...dueNotices(data?.tasks ?? [], Date.now()), ...brief ? [brief] : []].filter((notice) => !handled.has(idOf(notice)));
  };
  const reasonOf = ({ kind, task }: TaskNotice) =>
    (kind === 'remind' ? t('remindTitle') : t(`notice_${kind}`, { state: task.follow!.state ?? '' }));

  async function check(): Promise<void> {
    if (busy || !available()) return;
    busy = true;
    try {
      const { fetchedAt } = store.getSnapshot();
      // 窗口隐藏时页面不轮询，这里自己保持数据新鲜。
      if (!fetchedAt || Date.now() - fetchedAt > REMIND_REFRESH) await store.load(false);
      if (!waiting().length) return;
      // 弹之前按最新数据再看一遍，别处可能已经做完了。
      await store.load(true);
      const due = waiting();
      if (!due.length) return;
      const { claimed } = await api('/reminders/claim', { items: due.map(({ id, at }) => ({ key: id, at })) });
      due.forEach((notice) => handled.add(idOf(notice)));
      const fresh = due.filter((notice) => claimed.includes(notice.id));
      if (fresh.some((notice) => notice.kind === 'brief')) {
        const data = store.getSnapshot().data!;
        const titles = data.brief!.focus.map((item) => data.tasks.find((task) => task.key === item.key)?.title).filter(Boolean);
        show(t('briefNotice'), titles.join('\n'), { view: 'today' });
      }
      const mine = fresh.filter((notice): notice is TaskNotice => notice.kind !== 'brief');
      if (!mine.length) return;
      const projects = store.getSnapshot().data!.projects;
      if (mine.length === 1) {
        const { task } = mine[0]!;
        show(task.title, `${reasonOf(mine[0]!)} · ${projects.find((p) => p.id === task.projectId)?.name ?? ''}`, { key: task.key });
      } else if (mine.every((notice) => notice.kind === 'remind')) {
        show(t('remindMany', { n: mine.length }), mine.map(({ task }) => task.title).join('\n'), { view: 'today' });
      } else {
        // 跟进的待办不一定在「今天」里，打开第一条有新情况的。
        const first = mine.find((notice) => notice.kind !== 'remind')!;
        show(t('noticeMany', { n: mine.length }), mine.map((notice) => `${notice.task.title}：${reasonOf(notice)}`).join('\n'), { key: first.task.key });
      }
    } catch {
      // 这次没成，下一轮再试。
    } finally {
      busy = false;
    }
  }

  return {
    start(): () => void {
      const timer = setInterval(check, REMIND_TICK);
      void check();
      return () => clearInterval(timer);
    },
    /** 返回说明结果的文案键。 */
    test(): MessageKey {
      if (window.Notification?.permission === 'denied') return 'remindDenied';
      if (!available()) return 'remindUnavailable';
      show(t('remindTitle'), t('remindTestBody'), { view: 'today' });
      return 'remindSent';
    },
  };
}

export type Reminder = ReturnType<typeof createReminder>;
