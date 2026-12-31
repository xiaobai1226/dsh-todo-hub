// 跨项目总览。「今天要做什么」只在这里判断，页面和 AI 读同一份结果。
import { addDays, daysBetween } from '../shared/dates.ts';
import { compareTasks } from '../shared/order.ts';
import type {
  Brief, BriefRef, BriefView, Bucket, Overview, OverviewProject, Plan, PlanData, Project, ProjectSupports, RepoTask,
  StoredBrief, Task,
} from '../shared/types.ts';
import { isFollowChanged, isFollowDue } from './follow.ts';

export { compareTasks };

const UPCOMING_DAYS = 7;
export const BUCKETS: Bucket[] = ['overdue', 'today', 'review', 'doing', 'upcoming'];

export function bucketOf(task: Task, today: string): Bucket | null {
  if (task.state !== 'open' || task.status === 'idea') return null;
  if (task.due && task.due < today) return 'overdue';
  if (task.due === today) return 'today';
  if (task.status === 'review') return 'review';
  if (task.status === 'doing') return 'doing';
  if (task.due && task.due <= addDays(today, UPCOMING_DAYS)) return 'upcoming';
  return null;
}

export function summarizePlan(projectId: string, plan: PlanData, tasks: Task[], today: string): Plan {
  const mine = tasks.filter((t) => t.projectId === projectId && t.plan?.id === plan.id && t.status !== 'wontdo');
  const open = mine.filter((t) => t.state === 'open').sort(compareTasks);
  const next = open.find((t) => t.status !== 'blocked' && t.status !== 'idea');
  return {
    ...plan,
    projectId,
    daysLeft: plan.due ? daysBetween(today, plan.due) : null,
    total: mine.length,
    done: mine.length - open.length,
    blocked: open.filter((t) => t.status === 'blocked').length,
    overdue: open.filter((t) => t.due && t.due < today).length,
    next: next ? { key: next.key, number: next.number, title: next.title, due: next.due } : null,
  };
}

/** 参与总览的项目：配置里启用的项目加上服务器地址。 */
export type BoardProject = Omit<Project, 'enabled'> & { enabled?: boolean; host: string };

/** 每个项目的读取结果。 */
export interface RepoResult {
  data?: {
    ready: boolean;
    supports?: ProjectSupports;
    tasks: RepoTask[];
    plans: PlanData[];
    brief?: StoredBrief | null;
  };
  error?: Error & { kind?: OverviewProject['errorKind'] };
}

interface Located { id: string; serverId: string; host: string; repo: string }

/** 简报里的引用属于哪个项目。没有 host 的和收件箱在同一个来源。 */
export function locateProject<P extends Located>(projects: P[], { repo, host }: Pick<BriefRef, 'repo' | 'host'>): P | undefined {
  const matches = projects.filter((p) => p.repo.toLowerCase() === repo.toLowerCase());
  if (host) return matches.find((p) => p.host === host);
  const inbox = projects.find((p) => p.id === 'inbox');
  return matches.find((p) => p.serverId === inbox?.serverId) ?? matches[0];
}

/**
 * 今天的简报，引用换成本机的待办。昨天的不算数。
 * 建议调整只在待办没动过时有效。
 */
export function viewBrief(brief: (Brief & { url?: string | null }) | null | undefined, projects: Located[], tasks: Task[], today: string): BriefView | null {
  if (brief?.date !== today) return null;
  const byKey = new Map(tasks.map((task) => [task.key, task]));
  const locate = (item: BriefRef) => {
    const project = locateProject(projects, item);
    return project ? byKey.get(`${project.id}#${item.number}`) : undefined;
  };
  const resolve = <T extends BriefRef>(items: T[]) => items.flatMap((item) => {
    const task = locate(item);
    return task ? [{ ...item, key: task.key }] : [];
  });
  return {
    date: brief.date, at: brief.at, first: brief.first, routine: brief.routine ?? '',
    review: brief.review ?? null, url: brief.url ?? null,
    focus: resolve(brief.focus),
    adjust: resolve(brief.adjust).filter((item) => {
      const task = byKey.get(item.key)!;
      return task.state === 'open' && (task.due ?? null) === item.from;
    }),
  };
}

/** results 与 projects 一一对应。 */
export function buildOverview(projects: BoardProject[], results: RepoResult[], today: string, now: number = Date.now()): Overview {
  const outProjects: OverviewProject[] = [];
  const tasks: Task[] = [];
  const rawPlans: [string, PlanData][] = [];
  projects.forEach((project, i) => {
    const { data, error } = results[i]!;
    const entry: OverviewProject = {
      id: project.id, serverId: project.serverId, host: project.host, repo: project.repo, name: project.name,
      color: project.color, workspace: project.workspace, inbox: project.id === 'inbox',
      ready: data?.ready ?? false, supports: data?.supports ?? {},
    };
    if (error) Object.assign(entry, { error: error.message, errorKind: error.kind ?? 'failed' });
    else {
      tasks.push(...data!.tasks.map((task) => ({ ...task, projectId: project.id, key: `${project.id}#${task.number}` })));
      rawPlans.push(...data!.plans.map((plan): [string, PlanData] => [project.id, plan]));
    }
    outProjects.push(entry);
  });
  tasks.sort(compareTasks);
  const plans = rawPlans.map(([id, plan]) => summarizePlan(id, plan, tasks, today))
    .sort((a, b) => Number(a.state !== 'open') - Number(b.state !== 'open')
      || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.title.localeCompare(b.title));
  const buckets = Object.fromEntries(BUCKETS.map((name): [Bucket, string[]] => [name, []])) as Record<Bucket, string[]>;
  for (const task of tasks) {
    const name = bucketOf(task, today);
    if (name) buckets[name].push(task.key);
  }
  return {
    today, projects: outProjects, plans, tasks, buckets,
    brief: viewBrief(results[projects.findIndex((p) => p.id === 'inbox')]?.data?.brief, outProjects, tasks, today),
    follow: {
      due: tasks.filter((t) => isFollowDue(t, today)).map((t) => t.key),
      changed: tasks.filter((t) => isFollowChanged(t, now)).map((t) => t.key),
    },
    badge: buckets.overdue.length + buckets.today.length,
  };
}
