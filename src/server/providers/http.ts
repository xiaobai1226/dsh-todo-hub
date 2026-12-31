// 带令牌的 JSON 请求，各来源共用。不跟随跳转，错误信息里不出现令牌。
import { AppError } from '../errors.ts';

const TIMEOUT = 30_000;
const CACHE_MAX = 500;

export interface HttpResult<T> {
  data: T;
  headers: Headers;
}

export interface RequestOptions {
  timeout?: number;
  /** 按 ETag 复用上次的结果。 */
  cached?: boolean;
}

export interface Http {
  <T = unknown>(method: string, path: string, body?: unknown, options?: RequestOptions): Promise<HttpResult<T>>;
  /** 按完整地址读二进制内容，超过 limit 字节就放弃。 */
  download(url: string, options: { limit: number; timeout: number }): Promise<Buffer>;
}

export type EtagCache = Map<string, { etag: string; result: HttpResult<unknown> }>;

export interface HttpOptions {
  base: string;
  token: string;
  name: string;
  scheme?: string;
  headers?: Record<string, string>;
  fetchImpl?: typeof fetch;
  explainFirst?: (response: Response, data: unknown) => AppError | null;
  redirectText?: string;
  cache?: EtagCache | null;
}

function explain(status: number, data: unknown): AppError {
  const raw = (data as { message?: unknown } | null | undefined)?.message;
  const message = typeof raw === 'string' ? raw : '';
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
}: HttpOptions): Http {
  /** 带令牌发请求，读完响应体；不跟随跳转，令牌不会带到别处。 */
  async function send<T>(
    url: string,
    { method, headers, body, timeout = TIMEOUT }: { method: string; headers?: Record<string, string>; body?: RequestInit['body']; timeout?: number },
    read: (response: Response) => Promise<T>,
  ): Promise<{ response: Response; payload: T }> {
    let response: Response;
    let payload: T;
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
      const failure = error as Error & { cause?: { code?: string } };
      const reason = failure.name === 'TimeoutError' ? '请求超时' : failure.cause?.code || failure.message;
      throw new AppError(`连不上服务器，请检查地址和网络（${reason}）`, 'network');
    }
    const redirected = response.status >= 300 && response.status < 400 && response.status !== 304;
    if (response.type === 'opaqueredirect' || redirected) throw new AppError(redirectText, 'failed');
    return { response, payload };
  }

  const parse = (text: string, ok: boolean): unknown => {
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      if (ok) throw new AppError(`服务器返回的不是 JSON，请检查地址是否指向 ${name}`, 'failed');
      return null;
    }
  };

  /** body 是 FormData 时按文件上传发送。 */
  async function request<T = unknown>(method: string, path: string, body?: unknown, { timeout, cached = false }: RequestOptions = {}): Promise<HttpResult<T>> {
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
      body: body === undefined || form ? (body as FormData | undefined) : JSON.stringify(body),
    }, (res) => res.text());
    if (known && response.status === 304) return known.result as HttpResult<T>;
    const data = parse(payload, response.ok);
    if (!response.ok) throw explainFirst(response, data) ?? explain(response.status, data);
    const result = { data: data as T, headers: response.headers };
    const etag = response.headers.get('etag');
    if (cached && cache && etag) {
      if (cache.size >= CACHE_MAX) cache.clear();
      cache.set(path, { etag, result });
    }
    return result;
  }

  /** 按完整地址读二进制内容，超过 limit 字节就放弃。 */
  const download: Http['download'] = async (url, { limit, timeout }) => {
    const tooBig = () => new AppError(`文件太大，请在 ${name} 里打开`, 'failed');
    const { response, payload } = await send(url, { method: 'GET', timeout }, async (res) => {
      if (!res.ok) {
        await res.text();
        return Buffer.alloc(0);
      }
      if (Number(res.headers.get('content-length')) > limit) throw tooBig();
      return Buffer.from(await res.arrayBuffer());
    });
    if (!response.ok) throw explain(response.status, null);
    if (payload.length > limit) throw tooBig();
    return payload;
  };

  return Object.assign(request, { download });
}
