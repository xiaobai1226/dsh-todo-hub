// 带令牌的 JSON 请求。不跟随跳转，错误信息里不出现令牌。
import { AppError } from '../errors.js';

const TIMEOUT = 30_000;

function explain(status, data) {
  const message = typeof data?.message === 'string' ? data.message : '';
  if (status === 401) return new AppError('令牌无效或已过期', 'auth');
  if (status === 403) {
    const scope = /required=\[([^\]]+)\]/.exec(message)?.[1];
    return new AppError(scope ? `令牌缺少权限：${scope}` : `没有权限：${message || '403'}`, 'auth');
  }
  if (status === 404) return new AppError('仓库或待办不存在，或这个令牌访问不到', 'not-found');
  if (status === 409) return new AppError('内容在别处改过了', 'conflict');
  if (status === 423) return new AppError('仓库已归档或被锁定，不能修改', 'failed');
  const detail = `${status}${message ? `：${message}` : ''}`;
  return status >= 500
    ? new AppError(`服务器暂时出错，请稍后重试（${detail}）`, 'network')
    : new AppError(`服务器拒绝了请求（${detail}）`, 'failed');
}

export function createHttp({ base, token, fetchImpl = globalThis.fetch }) {
  return async function request(method, path, body) {
    let response;
    let text;
    try {
      response = await fetchImpl(`${base}${path}`, {
        method,
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT),
        headers: {
          Accept: 'application/json',
          Authorization: `token ${token}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      text = await response.text();
    } catch (error) {
      const reason = error.name === 'TimeoutError' ? '请求超时' : error.cause?.code || error.message;
      throw new AppError(`连不上服务器，请检查地址和网络（${reason}）`, 'network');
    }
    if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
      throw new AppError('服务器返回了跳转，请在设置里填写最终的地址', 'failed');
    }
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        if (response.ok) throw new AppError('服务器返回的不是 JSON，请检查地址是否指向 Gitea', 'failed');
      }
    }
    if (!response.ok) throw explain(response.status, data);
    return { data, headers: response.headers };
  };
}
