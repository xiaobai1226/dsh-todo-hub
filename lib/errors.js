// 错误带 kind，HTTP 层和页面据此区分处理方式。
export class AppError extends Error {
  constructor(message, kind = 'failed') {
    super(message);
    this.kind = kind;
  }
}

export const badRequest = (message) => new AppError(message, 'bad-request');
export const conflict = (message) => new AppError(message, 'conflict');

export function need(condition, message) {
  if (!condition) throw badRequest(message);
}
