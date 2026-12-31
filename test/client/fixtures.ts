// 测试里用的待办数据，只写用例关心的字段。
import type { OverviewData, Task } from '../../src/shared/types.ts';

export const task = (number: number, extra: Partial<Record<keyof Task, unknown>> = {}): Task => ({
  key: `p#${number}`, projectId: 'p', number, title: `任务 ${number}`, state: 'open', status: 'ready',
  priority: '', type: 'task', by: '', due: null, plan: null, closed: null, closedAt: null, ...extra,
}) as unknown as Task;

export const data = {
  today: '2026-12-28',
  projects: [{ id: 'p', name: '项目' }],
  plans: [{ id: 7, projectId: 'p', title: '方案', state: 'open' }],
  tasks: [
    task(1, { due: '2026-12-30', plan: { id: 7 } }),
    task(2),
    task(3, { status: 'idea' }),
    task(4, { state: 'closed', status: 'done', closed: '2026-12-28', closedAt: '2026-12-28T01:00:00Z' }),
    task(5, { due: '2026-12-27', priority: 'P0' }),
  ],
  buckets: { overdue: ['p#5'], today: [], doing: [], review: [], upcoming: ['p#1'] },
} as unknown as OverviewData;
