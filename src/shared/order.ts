// 待办的默认排序，页面和 AI 看到的顺序一致。
import type { Priority } from './types.ts';

interface Sortable {
  due: string | null;
  priority: Priority | '';
  number: number;
}

/** 先按日期（没有日期的在后），再按优先级，最后按编号。 */
export function compareTasks(a: Sortable, b: Sortable): number {
  return (a.due ?? '9999-99-99').localeCompare(b.due ?? '9999-99-99')
    || (a.priority || 'P9').localeCompare(b.priority || 'P9')
    || a.number - b.number;
}
