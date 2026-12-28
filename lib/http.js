// HTTP 层：只允许 DSH 持有者访问，错误映射成页面能区分的状态码。
import { BadRequest } from './service.js';

export const API_PREFIX = '/dsh-task-board/api';
const BODY_LIMIT = 64 * 1024;

export function statusOf(error) {
  if (error instanceof BadRequest) return 400;
  if (error.code === 5 || error.code === 3) return 409;
  if (error.code === 4) return 503;
  return 422;
}

function send(res, status, body) {
  if (res.headersSent) return res.end();
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  // 只接受 JSON 请求，跨站表单无法直接发出。
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
    throw new BadRequest('请求类型无效');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new BadRequest('请求太大');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new BadRequest('请求无效');
  }
}

export function createHandler({ service, openWorkspace }) {
  return async (req, res, peer) => {
    if (peer?.principal?.kind !== 'owner') return send(res, 403, { error: '仅 DSH 持有者可访问' });
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const route = url.pathname.slice(url.pathname.indexOf(API_PREFIX) + API_PREFIX.length);
      if (req.method === 'GET' && route === '/overview') {
        return send(res, 200, await service.overview({ fresh: url.searchParams.has('fresh') }));
      }
      if (req.method === 'GET' && route === '/task') {
        return send(res, 200, await service.detail(url.searchParams.get('repo'),
          Number(url.searchParams.get('number'))));
      }
      if (req.method === 'POST' && route === '/action') {
        return send(res, 200, { message: await service.act(await readJson(req)) });
      }
      if (req.method === 'POST' && route === '/workspace') {
        const { repo } = await readJson(req);
        return send(res, 200, { workspaceId: await openWorkspace(await service.workspaceOf(repo)) });
      }
      return send(res, 404, { error: '接口不存在' });
    } catch (error) {
      return send(res, statusOf(error), { error: error.message });
    }
  };
}
