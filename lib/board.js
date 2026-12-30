// 跨项目总览。「今天要做什么」只在这里判断，页面和 AI 读同一份结果。
import { addDays, daysBetween } from './dates.js';
import { isFollowChanged, isFollowDue } from './follow.js';

const UPCOMING_DAYS = 7;
export const BUCKETS = ['overdue', 'today', 'review', 'doing', 'upcoming'];

export function compareTasks(a, b) {
  return (a.due ?? '9999-99-99').localeCompare(b.due ?? '9999-99-99')
    || (a.priority || 'P9').localeCompare(b.priority || 'P9')
    || a.number - b.number;
}

export function bucketOf(task, today) {
  if (task.state !== 'open' || task.status === 'idea') return null;
  if (task.due && task.due < today) return 'overdue';
  if (task.due === today) return 'today';
  if (task.status === 'review') return 'review';
  if (task.status === 'doing') return 'doing';
  if (task.due && task.due <= addDays(today, UPCOMING_DAYS)) return 'upcoming';
  return null;
}

export function summarizePlan(projectId, plan, tasks, today) {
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

/** results: 与 projects 一一对应的 { data } 或 { error }。 */
export function buildOverview(projects, results, today, now = Date.now()) {
  const outProjects = [];
  const tasks = [];
  const rawPlans = [];
  projects.forEach((project, i) => {
    const { data, error } = results[i];
    const entry = {
      id: project.id, serverId: project.serverId, repo: project.repo, name: project.name,
      color: project.color, workspace: project.workspace, inbox: project.id === 'inbox',
      ready: data?.ready ?? false,
    };
    if (error) Object.assign(entry, { error: error.message, errorKind: error.kind ?? 'failed' });
    else {
      tasks.push(...data.tasks.map((task) => ({ ...task, projectId: project.id, key: `${project.id}#${task.number}` })));
      rawPlans.push(...data.plans.map((plan) => [project.id, plan]));
    }
    outProjects.push(entry);
  });
  tasks.sort(compareTasks);
  const plans = rawPlans.map(([id, plan]) => summarizePlan(id, plan, tasks, today))
    .sort((a, b) => (a.state !== 'open') - (b.state !== 'open')
      || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.title.localeCompare(b.title));
  const buckets = Object.fromEntries(BUCKETS.map((name) => [name, []]));
  for (const task of tasks) {
    const name = bucketOf(task, today);
    if (name) buckets[name].push(task.key);
  }
  return {
    today, projects: outProjects, plans, tasks, buckets,
    follow: {
      due: tasks.filter((t) => isFollowDue(t, today)).map((t) => t.key),
      changed: tasks.filter((t) => isFollowChanged(t, now)).map((t) => t.key),
    },
    badge: buckets.overdue.length + buckets.today.length,
  };
}
