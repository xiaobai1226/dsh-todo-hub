// 页面发给后台的请求。路径和返回类型见 ../shared/api.ts。
import { UPLOAD_HEADER } from '../shared/api.ts';
import type { GetResponses, PostRoutes, TaskTarget, UploadResponse } from '../shared/api.ts';
import { API } from './config.ts';

type GetRoute = keyof GetResponses;
export type GetPath = GetRoute | `${GetRoute}?${string}`;
export type GetResponse<P extends GetPath> = P extends `${infer R}?${string}`
  ? R extends GetRoute ? GetResponses[R] : never
  : P extends GetRoute ? GetResponses[P] : never;

/** status 是 HTTP 状态码；连不上时是 0。 */
export type RequestError = Error & { status?: number };

export const errorMessage = (error: unknown): string => (error as Error).message;
export const errorStatus = (error: unknown): number | undefined => (error as RequestError).status;

export function api<P extends keyof PostRoutes>(path: P, body: PostRoutes[P]['body']): Promise<PostRoutes[P]['response']>;
export function api<P extends GetPath>(path: P): Promise<GetResponse<P>>;
export async function api(path: string, body?: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(new URL(`${API}${path}`, document.baseURI), body === undefined ? undefined : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch (error) {
    throw Object.assign(new Error(errorMessage(error)), { status: 0 });
  }
  const payload = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw Object.assign(new Error(payload.error || `HTTP ${response.status}`), { status: response.status });
  return payload;
}

export async function uploadFile(target: TaskTarget, file: Blob, name: string): Promise<UploadResponse> {
  const query = new URLSearchParams({ projectId: target.projectId, number: String(target.number), name });
  const response = await fetch(new URL(`${API}/asset?${query}`, document.baseURI), {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream', [UPLOAD_HEADER]: '1' }, body: file,
  });
  const payload = (await response.json().catch(() => ({}))) as UploadResponse & { error?: string };
  if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
  return payload;
}

export const assetUrl = (target: TaskTarget, asset: { id: number }, commentId?: number): string => {
  const query = new URLSearchParams({
    projectId: target.projectId, number: String(target.number), id: String(asset.id),
    ...(commentId ? { comment: String(commentId) } : {}),
  });
  return new URL(`${API}/asset?${query}`, document.baseURI).href;
};
