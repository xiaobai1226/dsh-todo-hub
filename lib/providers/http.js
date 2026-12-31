// 带令牌的 JSON 请求，各来源共用。不跟随跳转，错误信息里不出现令牌。
import { AppError } from '../errors.js';

const TIMEOUT = 30_000;
const CACHE_MAX = 500;

function explain(status, data) {
  const message = typeof data?.message === 'string' ? data.message : '';
  if (status === 401) return new AppError('令牌无效或已过期', 'auth');
  if (status === 403) {
    const scope = /required=\[([^\]]+)\]/.exec(message)?.[1];
    return new AppError(scope ? `令牌缺少权限：${scope}` : `没有权限：${message || '403'}`, 'auth');
  }
  if (status === 404) return new AppError('仓库或待办不存在，或这个令牌访问不到', 'not-found');
  if (status === 409) return new AppError('内容在别处改过了', 'conflict');
  if (status === 413) return new AppError('文件超过了服务器允许的大小', 'failed');
  if (status === 423) return new AppError('仓库已归档或被锁定，不能修改', 'failed');
  const detail = `${status}${message ? `：${message}` : ''}`;
  return status >= 500
    ? new AppError(`服务器暂时出错，请稍后重试（${detail}）`, 'network')
    : new AppError(`服务器拒绝了请求（${detail}）`, 'failed');
}

/**
 * name 是来源名称，用在提示里。explainFirst(response, data) 返回该来源特有的错误，没有就返回空。
 * cache 是 Map 时，带 { cached: true } 的读取按 ETag 复用上次的结果。
 */
export function createHttp({
  base, token, name, scheme = 'token', headers: common = {}, fetchImpl = globalThis.fetch,
  explainFirst = () => null, redirectText = '服务器返回了跳转，请在设置里填写最终的地址', cache = null,
}) {
  /** 带令牌发请求，读完响应体；不跟随跳转，令牌不会带到别处。 */
  async function send(url, { method, headers, body, timeout = TIMEOUT }, read) {
    let response;
    let payload;
    try {
      response = await fetchImpl(url, {
        method,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeout),
        headers: { ...common, ...headers, Authorization: `${scheme} ${token}` },
        ...(body === undefined ? {} : { body }),
      });
      payload = await read(response);
    } catch (error) {
      if (error instanceof AppError) throw error;
      const reason = error.name === 'TimeoutError' ? '请求超时' : error.cause?.code || error.message;
      throw new AppError(`连不上服务器，请检查地址和网络（${reason}）`, 'network');
    }
    const redirected = response.status >= 300 && response.status < 400 && response.status !== 304;
    if (response.type === 'opaqueredirect' || redirected) throw new AppError(redirectText, 'failed');
    return { response, payload };
  }

  const parse = (text, ok) => {
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      if (ok) throw new AppError(`服务器返回的不是 JSON，请检查地址是否指向 ${name}`, 'failed');
      return null;
    }
  };

  /** body 是 FormData 时按文件上传发送。 */
  async function request(method, path, body, { timeout, cached = false } = {}) {
    const form = body instanceof FormData;
    const known = cached ? cache?.get(path) : undefined;
    const { response, payload } = await send(`${base}${path}`, {
      method,
      timeout,
      headers: {
        Accept: 'application/json',
        ...(body === undefined || form ? {} : { 'Content-Type': 'application/json' }),
        ...(known ? { 'If-None-Match': known.etag } : {}),
      },
      body: body === undefined || form ? body : JSON.stringify(body),
    }, (res) => res.text());
    if (known && response.status === 304) return known.result;
    const data = parse(payload, response.ok);
    if (!response.ok) throw explainFirst(response, data) ?? explain(response.status, data);
    const result = { data, headers: response.headers };
    const etag = response.headers.get('etag');
    if (cached && cache && etag) {
      if (cache.size >= CACHE_MAX) cache.clear();
      cache.set(path, { etag, result });
    }
    return result;
  }

  /** 按完整地址读二进制内容，超过 limit 字节就放弃。 */
  request.download = async (url, { limit, timeout }) => {
    const tooBig = () => new AppError(`文件太大，请在 ${name} 里打开`, 'failed');
    const { response, payload } = await send(url, { method: 'GET', timeout }, async (res) => {
      if (!res.ok) return res.text();
      if (Number(res.headers.get('content-length')) > limit) throw tooBig();
      return Buffer.from(await res.arrayBuffer());
    });
    if (!response.ok) throw explain(response.status, null);
    if (payload.length > limit) throw tooBig();
    return payload;
  };

  return request;
}
