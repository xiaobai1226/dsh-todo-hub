// 错误带 kind，HTTP 层和页面据此区分处理方式。
import type { ErrorKind } from '../shared/types.ts';

export class AppError extends Error {
  kind: ErrorKind;

  constructor(message: string, kind: ErrorKind = 'failed') {
    super(message);
    this.kind = kind;
  }
}

export const badRequest = (message: string): AppError => new AppError(message, 'bad-request');
export const conflict = (message: string): AppError => new AppError(message, 'conflict');

export function need(condition: unknown, message: string): asserts condition {
  if (!condition) throw badRequest(message);
}

/** catch 到的东西不一定是 Error；取说明文字。 */
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export const kindOf = (error: unknown): ErrorKind | undefined => (error as { kind?: ErrorKind } | null | undefined)?.kind;
