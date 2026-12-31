// 进度、优先级等字段和仓库标签的互转。Gitea 和 GitHub 共用；用户自己的标签原样保留。
import type { Priority, Status, TaskType, Actor } from '../../shared/types.ts';
import { AppError } from '../errors.ts';
import type { ItemChanges } from './types.ts';

export type LabelSpec = [name: string, color: string, description: string];

export const LABELS: LabelSpec[] = [
  ['status/idea', '#c5def5', '待评估'],
  ['status/ready', '#0e8a16', '可开工'],
  ['status/doing', '#fbca04', '进行中'],
  ['status/review', '#5319e7', '待验收'],
  ['status/blocked', '#b60205', '受阻'],
  ['type/feature', '#1d76db', '需求'],
  ['type/bug', '#d73a4a', '缺陷'],
  ['type/task', '#6a737d', '事项'],
  ['priority/P0', '#b60205', '最高'],
  ['priority/P1', '#d93f0b', '高'],
  ['priority/P2', '#fbca04', '中'],
  ['priority/P3', '#cfd3d7', '低'],
  ['resolution/wontdo', '#ffffff', '不做'],
];

/** 用到时才建。 */
export const OPTIONAL_LABELS: LabelSpec[] = [
  ['by/me', '#f9d0c4', '你来做'],
  ['by/ai', '#d4c5f9', 'AI 做'],
  ['by/both', '#fef2c0', 'AI 起草你来发'],
];

const FIELDS = ['status', 'priority', 'type', 'by'] as const;

export const sameSet = (a: string[], b: string[]): boolean => a.length === b.length && a.every((x) => b.includes(x));

export interface LabelFields {
  status: Status | '';
  priority: Priority | '';
  type: TaskType | '';
  by: Actor | '';
  wontdo: boolean;
}

export function readFields(names: string[]): LabelFields {
  const valueOf = (field: string) => names.find((n) => n.startsWith(`${field}/`))?.slice(field.length + 1) ?? '';
  return {
    ...Object.fromEntries(FIELDS.map((field) => [field, valueOf(field)])),
    wontdo: names.includes('resolution/wontdo'),
  } as LabelFields;
}

/** 按改动算出新的标签名。没提到的字段不动，null 表示清掉。 */
export function applyFields(names: string[], changes: ItemChanges): string[] {
  let out = names;
  for (const field of FIELDS) {
    if (changes[field] === undefined) continue;
    out = out.filter((n) => !n.startsWith(`${field}/`));
    if (changes[field]) out = [...out, `${field}/${changes[field]}`];
  }
  if (changes.wontdo !== undefined) {
    out = out.filter((n) => !n.startsWith('resolution/'));
    if (changes.wontdo) out = [...out, 'resolution/wontdo'];
  }
  return out;
}

export const notReady = (repo: string): AppError => new AppError(`仓库 ${repo} 还没有准备好，请先在设置里点「准备仓库」`, 'not-ready');
