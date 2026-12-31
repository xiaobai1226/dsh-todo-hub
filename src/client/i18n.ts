// 翻译函数的类型和占位符替换。
import type { MessageKey } from './locales/zh.ts';

export type { MessageKey } from './locales/zh.ts';
export type Params = Record<string, string | number | null | undefined>;
export type Translate = (key: MessageKey, params?: Params) => string;

export const format = (template: string, params?: Params): string =>
  String(template).replace(/\{(\w+)\}/g, (all, key: string) => (params && key in params ? String(params[key]) : all));
