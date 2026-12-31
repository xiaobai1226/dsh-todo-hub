// 页面的纯函数：分组、计数、通知判断、重复说明。不碰 DOM 和网络。
import { CHANGED_MS, DETAIL_MAX, DETAIL_MIN } from '../shared/constants.ts';
import { mondayOf } from '../shared/dates.ts';
import { compareTasks } from '../shared/order.ts';
import type {
  BriefView, FollowNoticeKind, OverviewData, OverviewProject, Priority, RepeatUnit, Status, Task, TaskType, Actor,
} from '../shared/types.ts';
import { LIST_MIN, NAV_WIDTH, REMIND_WINDOW } from './config.ts';
import type { MessageKey, Translate } from './i18n.ts';

export const shortDate = (iso: string): string => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

export const yearDate = (iso: string, today: string): string =>
  (iso.slice(0, 4) === today.slice(0, 4) ? shortDate(iso) : `${iso.slice(0, 4)}/${shortDate(iso)}`);

/** 页面宽 page 时，详情能用的宽度；放不下时至少给 DETAIL_MIN。 */
export const clampDetailWidth = (width: number, page: number): number => {
  const max = Math.max(DETAIL_MIN, Math.min(DETAIL_MAX, page - NAV_WIDTH - LIST_MIN));
  return Math.round(Math.min(max, Math.max(DETAIL_MIN, width)));
};

export interface RepeatLike {
  every: number;
  unit: RepeatUnit;
  days?: number[] | null;
}

/** 重复规则的说明。weekdays 按周日起排列。 */
export const repeatText = (repeat: RepeatLike | null | undefined, t: Translate, weekdays: string[]): string => {
  if (!repeat) return t('repeatNone');
  const { every, unit, days } = repeat;
  const names = days?.map((d) => (unit === 'week' ? t('weekShort', { w: weekdays[d % 7] }) : d));
  const list = names?.join(t('listSeparator'));
  if (every === 1) {
    // 中文「每周一、四」里「周」只出现一次。
    if (unit === 'week' && list) return t('repeatOnWeek', { days: days!.map((d) => weekdays[d % 7]).join(t('listSeparator')) });
    if (unit === 'month' && list) return t('repeatOnMonth', { days: list });
    return t(`every_${unit}`);
  }
  return t(`everyN_${unit}`, { n: every }) + (list ? t('repeatDays', { days: list }) : '');
};

/** 现在该弹的提醒：到点了、没超过补发时限、还没做完。 */
export const dueReminders = (tasks: Task[], now: number): Task[] => tasks.filter((task) => task.state === 'open' && task.status !== 'idea'
  && task.remindAt && task.remindAt <= now && now - task.remindAt < REMIND_WINDOW);

export type Notice =
  | { id: string; at: number; kind: 'remind' | FollowNoticeKind; task: Task }
  | { id: string; at: number; kind: 'brief' };
export type TaskNotice = Extract<Notice, { task: Task }>;

/** 该弹的全部通知：到点的提醒，加上跟进的变化、连续失败和到期。id 用来登记，两类互不冲突。 */
export const dueNotices = (tasks: Task[], now: number): TaskNotice[] => [
  ...dueReminders(tasks, now).map((task): TaskNotice => ({ id: task.key, at: task.remindAt!, kind: 'remind', task })),
  ...tasks.filter((task) => task.state === 'open' && task.follow?.notice
    && task.follow.notice.at <= now && now - task.follow.notice.at < REMIND_WINDOW)
    .map((task): TaskNotice => ({ id: `${task.key}@follow`, at: task.follow!.notice!.at, kind: task.follow!.notice!.kind, task })),
];
export const hasNews = (task: Task, now: number): boolean =>
  task.state === 'open' && task.follow?.notice?.kind === 'changed' && now - task.follow.notice.at < CHANGED_MS;

export type FollowNews = 'changed' | 'expired' | 'failed';
/** 跟进里需要看一眼的情况：48 小时内的变化或到期，或最近一次没查成。 */
export const followNews = (task: Task, now: number): FollowNews | null => {
  if (task.state !== 'open' || !task.follow) return null;
  if (hasNews(task, now)) return 'changed';
  if (task.follow.notice?.kind === 'expired' && now - task.follow.notice.at < CHANGED_MS) return 'expired';
  return !task.follow.ended && task.follow.last?.result === 'failed' ? 'failed' : null;
};

/** 当天第一次生成时通知一次，当天重写不再弹。 */
export const briefNotice = (brief: Pick<BriefView, 'date' | 'first'> | null | undefined, now: number): Notice | null =>
  (brief && brief.first <= now && now - brief.first < REMIND_WINDOW
    ? { id: `brief@${brief.date}`, at: brief.first, kind: 'brief' } : null);

const FOLLOW_GROUPS = ['changed', 'failed', 'same', 'never', 'stopped'] as const;
export type FollowGroup = (typeof FOLLOW_GROUPS)[number];
// 有了最终结果的会同时停止跟进，刚出结果时仍要排在「有变化」里。
const followGroup = (task: Task, now: number): FollowGroup => (hasNews(task, now) ? 'changed' : task.follow!.ended ? 'stopped'
  : task.follow!.last?.result === 'failed' ? 'failed' : task.follow!.last ? 'same' : 'never');
export const followSections = (tasks: Task[], now: number): { id: FollowGroup; tasks: Task[] }[] => {
  const following = tasks.filter((task) => task.state === 'open' && task.follow)
    .sort((a, b) => a.follow!.next.localeCompare(b.follow!.next) || a.number - b.number);
  return FOLLOW_GROUPS.map((id) => ({ id, tasks: following.filter((task) => followGroup(task, now) === id) })).filter((s) => s.tasks.length);
};

export const isOpen = (task: Task): boolean => task.state === 'open';
export const isActive = (task: Task): boolean => task.state === 'open' && task.status !== 'idea';
export const isUpcoming = (task: Task, today: string): boolean => isActive(task) && !!task.due && task.due > today;

export interface NavCounts {
  today: number;
  upcoming: number;
  all: number;
  idea: number;
  plans: number;
  follow: number;
  followNews: number;
  projects: Record<string, number>;
}

/** 侧栏各项的数量：还没处理完的条数，不受页面筛选和搜索影响。 */
export function navCounts(data: Pick<OverviewData, 'tasks' | 'buckets' | 'today' | 'plans' | 'projects'>, now: number): NavCounts {
  const open = data.tasks.filter(isActive);
  const byKey = new Map(data.tasks.map((task) => [task.key, task]));
  return {
    today: [...data.buckets.overdue, ...data.buckets.today].filter((key) => byKey.get(key) && isOpen(byKey.get(key)!)).length,
    upcoming: data.tasks.filter((task) => isUpcoming(task, data.today)).length,
    all: open.length,
    idea: data.tasks.filter((task) => isOpen(task) && task.status === 'idea').length,
    plans: data.plans.filter((plan) => plan.state === 'open').length,
    follow: data.tasks.filter((task) => isOpen(task) && task.follow && !task.follow.ended).length,
    followNews: data.tasks.filter((task) => followNews(task, now)).length,
    projects: Object.fromEntries(data.projects.map((p) => [p.id, open.filter((task) => task.projectId === p.id).length])),
  };
}

export interface Filters {
  project?: string;
  priority?: Priority | '';
  type?: TaskType | '';
  by?: Actor | '';
  undated?: string;
}

export function matches(task: Task, filters: Filters): boolean {
  if (filters.project && task.projectId !== filters.project) return false;
  if (filters.priority && task.priority !== filters.priority) return false;
  if (filters.type && task.type !== filters.type) return false;
  if (filters.by && task.by !== filters.by) return false;
  if (filters.undated && task.due) return false;
  return true;
}

export type Sort = 'due' | 'priority' | 'updated';

export const COMPARE: Record<Sort, (a: Task, b: Task) => number> = {
  due: compareTasks,
  priority: (a, b) => (a.priority || 'P9').localeCompare(b.priority || 'P9') || (a.due || '9999').localeCompare(b.due || '9999') || a.number - b.number,
  updated: (a, b) => (b.updated || '').localeCompare(a.updated || ''),
};

/** 分组标题：原样文字、[文案键] 或 ['day', 日期]。 */
export type SectionTitle = string | [MessageKey] | ['day', string];
export interface Section {
  id: string;
  title: SectionTitle;
  tone?: string;
  tasks: Task[];
}

/** 当前视图要显示的分组。 */
export function sectionsFor(
  view: string,
  data: Pick<OverviewData, 'tasks' | 'buckets' | 'today' | 'plans' | 'projects'>,
  { filters, sort, query }: { filters: Filters; sort: Sort; query: string },
): Section[] {
  const byKey = new Map(data.tasks.map((task) => [task.key, task]));
  const compare = COMPARE[sort] || COMPARE.due;
  const pick = (list: Task[]) => list.filter((task) => matches(task, filters)).sort(compare);
  const section = (id: string, title: SectionTitle, list: Task[], tone?: string): Section => ({ id, title, tone, tasks: list });
  const needle = (query || '').trim().toLowerCase();
  if (needle) {
    return [section('search', ['searchResult'], pick(data.tasks.filter((t) => t.title.toLowerCase().includes(needle))))].filter((s) => s.tasks.length);
  }
  const byProject = (list: Task[]) => data.projects.map((p) => section(p.id, p.name, pick(list.filter((t) => t.projectId === p.id))));
  let out: Section[];
  if (view === 'today') {
    const bucket = (name: 'overdue' | 'today' | 'doing' | 'review') =>
      pick((data.buckets[name] || []).map((key) => byKey.get(key)).filter((t): t is Task => !!t && isOpen(t)));
    out = [section('overdue', ['overdue'], bucket('overdue'), 'red'), section('today', ['dueToday'], bucket('today')),
      section('doing', ['doing'], bucket('doing')), section('review', ['review'], bucket('review'))];
  } else if (view === 'upcoming') {
    const later = pick(data.tasks.filter((t) => isUpcoming(t, data.today)));
    const days = [...new Set(later.map((t) => t.due!))].sort();
    out = days.map((day) => section(day, ['day', day], later.filter((t) => t.due === day)));
  } else if (view === 'all') {
    out = byProject(data.tasks.filter(isActive));
  } else if (view === 'idea') {
    out = byProject(data.tasks.filter((t) => isOpen(t) && t.status === 'idea'));
  } else if (view === 'done') {
    const closed = data.tasks.filter((t) => !isOpen(t) && matches(t, filters))
      .sort((a, b) => (b.closedAt || '').localeCompare(a.closedAt || ''));
    const week = mondayOf(data.today);
    out = [section('today', ['today'], closed.filter((t) => t.closed === data.today)),
      section('week', ['thisWeek'], closed.filter((t) => t.closed !== data.today && (t.closed ?? '') >= week)),
      section('older', ['earlier'], closed.filter((t) => !((t.closed ?? '') >= week)))];
  } else {
    const mine = data.tasks.filter((t) => t.projectId === view && isActive(t));
    const plans = data.plans.filter((p) => p.projectId === view && p.state === 'open');
    const inPlan = new Set(plans.map((p) => p.id));
    out = plans.map((p) => section(`plan-${p.id}`, p.title, pick(mine.filter((t) => t.plan?.id === p.id))));
    out.push(section('loose', [plans.length ? 'loose' : 'todo'], pick(mine.filter((t) => !t.plan || !inPlan.has(t.plan.id)))));
  }
  return out.filter((s) => s.tasks.length);
}

export type BriefItem = BriefView['focus'][number];
export type BriefAdvice = BriefView['adjust'][number];

/**
 * 把简报并进「今天」：重点单独排在最前，其余分组不再重复列；建议挂在对应的待办上，清单里没有的另成一组。
 * 待办改过日期或做完后，建议作废。
 */
export function mergeBrief(sections: Section[], data: Pick<OverviewData, 'tasks' | 'brief'>): {
  focus: { item: BriefItem; task: Task }[];
  rest: Section[];
  advice: Map<string, BriefAdvice>;
} {
  const { brief } = data;
  const byKey = new Map(data.tasks.map((task) => [task.key, task]));
  const focus = (brief?.focus ?? []).flatMap((item) => (byKey.has(item.key) ? [{ item, task: byKey.get(item.key)! }] : []));
  const advice = new Map((brief?.adjust ?? []).filter((item) => {
    const task = byKey.get(item.key);
    return task && isOpen(task) && (task.due ?? null) === item.from;
  }).map((item) => [item.key, item]));
  const taken = new Set(focus.map(({ task }) => task.key));
  const REST: Partial<Record<string, MessageKey>> = { overdue: 'restOverdue', today: 'restToday' };
  const rest = sections.map((s): Section => {
    const tasks = s.tasks.filter((task) => !taken.has(task.key));
    return tasks.length < s.tasks.length && REST[s.id] ? { ...s, title: [REST[s.id]!], tasks } : { ...s, tasks };
  }).filter((s) => s.tasks.length);
  const shown = new Set([...taken, ...rest.flatMap((s) => s.tasks.map((task) => task.key))]);
  const extra = [...advice.keys()].filter((key) => !shown.has(key)).map((key) => byKey.get(key)!);
  if (extra.length) rest.push({ id: 'adjust', title: ['briefAdjust'], tasks: extra });
  return { focus, rest, advice };
}

export const LANES = ['ready', 'doing', 'review', 'blocked', 'done'] as const;
export type Lane = (typeof LANES)[number];
export const laneOf = (task: Task): Lane | null => {
  if (task.state !== 'open') return task.status === 'done' ? 'done' : null;
  if (task.status === 'idea') return null;
  // 打开着的待办，状态只会是进度或空。
  return (task.status || 'ready') as Exclude<Status, 'idea'>;
};

// ---------------------------------------------------------------- 项目和待办
export const projectOf = (data: Pick<OverviewData, 'projects'>, id: string): OverviewProject | undefined =>
  data.projects.find((p) => p.id === id);

export const sourceName = (data: Pick<OverviewData, 'servers'>, project: { serverId: string } | undefined): string =>
  data.servers.find((s) => s.id === project?.serverId)?.source ?? 'Gitea';

export const writable = (state: { data: Pick<OverviewData, 'projects'>; stale: boolean }, task: Task): boolean => {
  const project = projectOf(state.data, task.projectId);
  return !state.stale && !!project?.ready && !project.error;
};

export const ref = (task: Task): { projectId: string; number: number } => ({ projectId: task.projectId, number: task.number });

export const planKey = (plan: { projectId: string; id: number }): string => `${plan.projectId}/${plan.id}`;
