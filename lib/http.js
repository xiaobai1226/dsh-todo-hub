// HTTP 层：只允许 DSH 持有者访问，只开放固定的接口。
import { badRequest } from './errors.js';

export const API_PREFIX = '/dsh-todo-hub/api';
const BODY_LIMIT = 256 * 1024;

const STATUS = { 'bad-request': 400, conflict: 409, network: 503, settings: 500 };
export const statusOf = (error) => STATUS[error.kind] ?? 422;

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
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) throw badRequest('请求类型无效');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw badRequest('请求太大');
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw badRequest('请求无效');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw badRequest('请求无效');
  return body;
}

export function createHandler({ service }) {
  const get = {
    '/overview': (q) => service.overview({ fresh: q.has('fresh') }),
    '/task': (q) => service.detail(q.get('projectId'), Number(q.get('number'))),
    '/settings': () => service.getSettings(),
    '/repos': (q) => service.searchRepos(q.get('serverId'), q.get('q')),
    '/workspaces': () => service.listWorkspaces(),
    '/layout': () => service.getLayout(),
  };
  const post = {
    '/action': (body) => service.act(body),
    '/batch': (body) => service.batch(body),
    '/workspace': (body) => service.openWorkspace(body),
    '/servers/test': (body) => service.testServer(body),
    '/servers/save': (body) => service.saveServer(body),
    '/servers/remove': (body) => service.removeServer(body),
    '/projects/save': (body) => service.saveProject(body),
    '/projects/remove': (body) => service.removeProject(body),
    '/projects/order': (body) => service.orderProjects(body),
    '/projects/prepare': (body) => service.prepare(body),
    '/preferences': (body) => service.setPreferences(body),
    '/layout': (body) => service.setLayout(body),
    '/reminders/claim': (body) => service.claimReminders(body),
  };
  return async (req, res, peer) => {
    if (peer?.principal?.kind !== 'owner') return send(res, 403, { error: '仅 DSH 持有者可访问' });
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const route = url.pathname.slice(url.pathname.indexOf(API_PREFIX) + API_PREFIX.length);
      if (req.method === 'GET' && Object.hasOwn(get, route)) {
        return send(res, 200, await get[route](url.searchParams));
      }
      if (req.method === 'POST' && Object.hasOwn(post, route)) {
        return send(res, 200, await post[route](await readJson(req)));
      }
      return send(res, 404, { error: '接口不存在' });
    } catch (error) {
      return send(res, statusOf(error), { error: error.message, kind: error.kind ?? 'failed' });
    }
  };
}
