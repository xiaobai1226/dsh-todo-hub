// 页面渲染用的一套假数据，覆盖各视图里会出现的状态。
import type { DailyView, OverviewData, SettingsView, Task, TaskDetail } from '../../src/shared/types.ts';
import { addDays } from '../../src/shared/dates.ts';
import type { Routes } from './harness.ts';

export const TODAY = '2027-03-10';
const HOUR = 3_600_000;

export function scenario(now: number = Date.now()) {
  const make = (projectId: string, number: number, extra: Partial<Task>): Task => ({
    key: `${projectId}#${number}`, projectId, number, title: `事项 ${projectId}-${number}`, state: 'open', status: 'ready',
    priority: '', type: 'task', by: '', due: null, remind: null, remindAt: null, plan: null,
    checklist: { done: 0, total: 0 }, repeat: null, follow: null, updated: '2027-03-09T10:00:00Z',
    closed: null, closedAt: null, url: `https://git.example.com/me/${projectId}/issues/${number}`, ...extra,
  });
  const tasks: Task[] = [
    make('p', 1, { due: addDays(TODAY, -2), priority: 'P0', checklist: { done: 1, total: 3 }, by: 'ai', plan: { id: 7, title: '上线方案' } }),
    make('p', 2, { due: TODAY, status: 'doing', remind: '09:00', repeat: { every: 1, unit: 'week', days: [1, 4] } }),
    make('p', 3, { status: 'review', type: 'bug', priority: 'P2' }),
    make('p', 4, { status: 'blocked', due: addDays(TODAY, 3), type: 'feature', by: 'both' }),
    make('p', 5, { status: 'idea' }),
    make('p', 6, { state: 'closed', status: 'done', closed: TODAY, closedAt: '2027-03-10T01:00:00Z' }),
    make('p', 7, { state: 'closed', status: 'wontdo', closed: addDays(TODAY, -20), closedAt: '2027-02-18T01:00:00Z' }),
    make('inbox', 1, { due: addDays(TODAY, 1), follow: { every: 1, next: addDays(TODAY, 1), state: '审核中', last: { at: TODAY, result: 'changed', reason: '进入复审' }, notice: { at: now - HOUR, kind: 'changed' } } }),
    make('inbox', 2, { follow: { every: 3, next: addDays(TODAY, 1), until: addDays(TODAY, 30), last: { at: TODAY, result: 'failed', reason: '要验证码' }, fails: 2 } }),
    make('inbox', 3, { follow: { every: 7, next: TODAY, ended: 'final', state: '已通过', last: { at: addDays(TODAY, -9), result: 'same' } } }),
    make('inbox', 4, { due: addDays(TODAY, 12), by: 'me', priority: 'P1' }),
    make('inbox', 5, { due: addDays(TODAY, -1) }),
  ];
  const data: OverviewData = {
    today: TODAY,
    configured: true,
    revision: 3,
    timeZone: 'Asia/Shanghai',
    servers: [{ id: 's1', type: 'gitea', name: '我的 Gitea', url: 'https://git.example.com', source: 'Gitea' }],
    projects: [
      { id: 'inbox', serverId: 's1', host: 'git.example.com', repo: 'me/inbox', name: '收件箱', color: '#6b7280', workspace: '', inbox: true, ready: true, supports: { attachments: true } },
      { id: 'p', serverId: 's1', host: 'git.example.com', repo: 'me/app', name: '应用', color: '#3b82f6', workspace: '/tmp/app', inbox: false, ready: true, supports: { attachments: true } },
      { id: 'q', serverId: 's1', host: 'git.example.com', repo: 'me/old', name: '旧项目', color: '#22c55e', workspace: '', inbox: false, ready: false, supports: {} },
      { id: 'e', serverId: 's1', host: 'git.example.com', repo: 'me/broken', name: '出错项目', color: '#a855f7', workspace: '', inbox: false, ready: false, supports: {}, error: '连不上服务器', errorKind: 'network' },
    ],
    plans: [
      { id: 7, projectId: 'p', title: '上线方案', description: '## 目标\n- 上线\n- [ ] 验收', state: 'open', due: addDays(TODAY, 5), daysLeft: 5, total: 4, done: 1, blocked: 1, overdue: 1, next: { key: 'p#1', number: 1, title: '事项 p-1', due: addDays(TODAY, -2) } },
      { id: 8, projectId: 'p', title: '过期方案', description: '', state: 'open', due: addDays(TODAY, -3), daysLeft: -3, total: 0, done: 0, blocked: 0, overdue: 0, next: null },
    ],
    tasks,
    buckets: { overdue: ['p#1', 'inbox#5'], today: ['p#2'], review: ['p#3'], doing: [], upcoming: ['inbox#1', 'p#4'] },
    brief: {
      date: TODAY, at: now - 2 * HOUR, first: now - 30 * HOUR, routine: '看一下审核邮件', url: 'https://git.example.com/me/inbox/issues/99',
      review: { week: '2027-03-08', date: TODAY, text: '本周完成 **3** 件。\n\n- 方案推进' },
      focus: [{ repo: 'me/app', number: 1, key: 'p#1', reason: '已经逾期', step: '先看日志', copy: '你好，进度如下' }],
      adjust: [
        { repo: 'me/inbox', number: 5, key: 'inbox#5', to: addDays(TODAY, 2), from: addDays(TODAY, -1), reason: '今天排不下' },
        { repo: 'me/app', number: 4, key: 'p#4', wontdo: true, from: addDays(TODAY, 3), reason: '不再需要' },
      ],
    },
    follow: { due: ['inbox#3'], changed: ['inbox#1'] },
    badge: 3,
  };
  const settings: SettingsView = {
    revision: 3,
    servers: [{ id: 's1', type: 'gitea', name: '我的 Gitea', url: 'https://git.example.com', user: 'me', tokenSet: true }],
    projects: [
      { id: 'inbox', serverId: 's1', repo: 'me/inbox', name: '收件箱', color: '#6b7280', workspace: '', enabled: true },
      { id: 'p', serverId: 's1', repo: 'me/app', name: '应用', color: '#3b82f6', workspace: '/tmp/app', enabled: true },
      { id: 'q', serverId: 's1', repo: 'me/old', name: '旧项目', color: '#22c55e', workspace: '', enabled: false },
    ],
    preferences: { timeZone: null },
    systemTimeZone: 'Asia/Shanghai',
    colors: ['#3b82f6', '#22c55e', '#a855f7', '#f97316', '#ec4899', '#14b8a6', '#eab308', '#6366f1'],
    labelCount: 16,
    sources: [
      { type: 'gitea', name: 'Gitea', url: null, tokenPath: '/user/settings/applications', newRepoPath: '/repo/create' },
      { type: 'github', name: 'GitHub', url: 'https://github.com', tokenPath: '/settings/personal-access-tokens/new', newRepoPath: '/new' },
    ],
  };
  const daily: DailyView = {
    patrol: { available: true, state: 'on', time: '08:45', next: '2027-03-11T00:45:00Z', running: false, session: 'session-1', lastRun: '2027-03-10T00:45:00Z' },
    brief: { available: true, state: 'off', time: '09:00', next: null, running: false, session: null, lastRun: null },
    inbox: true,
  };
  const detail = (task: Task): TaskDetail => ({
    ...task,
    body: '## 跟进\n去邮箱查。\n\n说明 **重点** `code` [链接](https://a.example.com) <https://b.example.com>\n\n- [ ] 第一步\n- [x] 第二步\n\n1. 甲\n2. 乙\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n> 引用\n\n---\n```\nnpm test\n```',
    items: [{ index: 0, checked: false, text: '第一步' }, { index: 1, checked: true, text: '第二步' }],
    assets: [{ id: 1, name: '截图.png', size: 2048, created: null }, { id: 2, name: '日志.txt', size: 3_000_000, created: null }],
    comments: [
      { id: 11, body: '结果正文', author: 'me', created: '2027-03-09T10:00:00Z', assets: [], report: true, roll: false, ai: true },
      { id: 12, body: '完成记录', author: 'me', created: null, assets: [], report: false, roll: true, ai: false },
      { id: 13, body: '手写备注', author: 'bob', created: '2027-03-08T10:00:00Z', assets: [{ id: 3, name: '附.gif', size: 10, created: null }], report: false, roll: false, ai: false },
    ],
  });
  return { data, settings, daily, detail };
}

/** 按这套数据回应页面请求；overview 可以换成别的总览。 */
export function routesFor(world: ReturnType<typeof scenario>, overview: () => unknown = () => ({ data: world.data, fetchedAt: Date.now(), stale: false, error: null })): Routes {
  return (path, query, body) => {
    if (path === '/overview') return overview();
    if (path === '/settings') return world.settings;
    if (path === '/layout') return { detailWidth: (body as { detailWidth?: number } | undefined)?.detailWidth ?? 520 };
    if (path === '/daily' || path === '/daily/run') return world.daily;
    if (path === '/task') {
      const task = world.data.tasks.find((x) => x.projectId === query.get('projectId') && x.number === Number(query.get('number')));
      return task && world.detail(task);
    }
    if (path === '/workspaces') return { workspaces: [{ title: 'app', path: '/tmp/app' }, { title: '/tmp/other', path: '/tmp/other' }] };
    if (path === '/servers/test') return { login: 'me', url: 'https://git.example.com', insecure: false };
    if (path === '/servers/save') return { ...world.settings, savedId: 's1' };
    if (path === '/projects/save') return { ...world.settings, savedId: 'p' };
    if (path === '/projects/remove' || path === '/projects/order' || path === '/preferences' || path === '/servers/remove') return world.settings;
    if (path === '/asset') return { asset: { id: 9, name: '新.txt', size: 1, created: null } };
    if (path === '/repos') return { repos: [{ repo: 'me/new', private: true, archived: false, canWrite: true }, { repo: 'me/open', private: false, archived: false, canWrite: true }] };
    if (path === '/projects/prepare') return { changes: [{ name: 'status/idea', action: 'create' }] };
    if (path === '/reminders/claim') return { claimed: [] };
    if (path === '/action') return { task: world.data.tasks[1] };
    if (path === '/batch') return { ok: 1, failed: [], rolled: [] };
    if (path === '/workspace') return { workspaceId: 'w1' };
    return undefined;
  };
}
