// 内存版 GitHub：替换 fetch，不开端口。只接受发往 api.github.com 的请求。
import { createHash } from 'node:crypto';

const API = 'https://api.github.com';

export interface FakeLabel { id: number; name: string; color: string }
export interface FakeMilestone { id: number; number: number; title?: string; state: string; description: string | null; due_on: string | null }
export interface FakeIssue {
  id: number;
  number: number;
  title: string;
  body: string | null;
  state: string;
  state_reason: string | null;
  labels: FakeLabel[];
  milestone: FakeMilestone | null;
  user: { login: string };
  author_association: string;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  html_url: string;
  pull_request?: object;
}
export interface FakeComment { id: number; body: string; user: { login: string }; author_association: string; created_at: string | null }
export interface FakeRepo {
  full_name: string;
  private: boolean;
  hasIssues: boolean;
  labels: FakeLabel[];
  issues: Map<number, FakeIssue>;
  comments: Map<number, FakeComment[]>;
  milestones: Map<number, FakeMilestone>;
  next: number;
}
export interface FakeGitHub {
  token: string;
  repos: Map<string, FakeRepo>;
  pageSize: number;
  writes: string[];
  calls: string[];
  notModified: number;
  fail: RegExp | null;
  limit: { status?: number; message?: string; headers?: Record<string, string> } | null;
  moved: boolean;
  frozen: FakeIssue[] | null;
  addRepo(name: string, options?: { isPrivate?: boolean; hasIssues?: boolean }): FakeRepo;
  addIssue(name: string, issue: Partial<FakeIssue>): FakeIssue;
  freezeList(name: string): void;
  fetch: typeof fetch;
}

/** 请求里的 JSON，只列假服务器用到的字段。 */
interface JsonBody {
  name: string;
  color: string;
  title: string;
  body: string;
  labels?: string[];
  milestone?: number;
  state?: string;
  state_reason?: string;
  due_on?: string;
}
type Reply = [status: number, data: unknown, headers?: Record<string, string>];

export function createFakeGitHub({ token = 'gh-token', login = 'tester', pageSize = 100, start = Date.parse('2026-12-01T00:00:00Z') } = {}): FakeGitHub {
  const repos = new Map<string, FakeRepo>();
  const state = {
    token, repos, pageSize, writes: [] as string[], calls: [] as string[], notModified: 0,
    fail: null, limit: null, moved: false, frozen: null,
  } as unknown as FakeGitHub;
  let id = 1000;
  let tick = start;
  const stamp = () => new Date((tick += 1000)).toISOString().replace('.000Z', 'Z');

  state.addRepo = (name, { isPrivate = true, hasIssues = true } = {}) => {
    const repo: FakeRepo = { full_name: name, private: isPrivate, hasIssues, labels: [], issues: new Map(), comments: new Map(), milestones: new Map(), next: 1 };
    repos.set(name.toLowerCase(), repo);
    return repo;
  };
  /** 在网页上操作，或别人提的工单。 */
  state.addIssue = (name, issue) => {
    const repo = repos.get(name.toLowerCase())!;
    const number = repo.next++;
    const full: FakeIssue = {
      id: ++id, number, title: `第 ${number} 条`, body: null, state: 'open', state_reason: null, labels: [], milestone: null,
      user: { login }, author_association: 'OWNER', created_at: stamp(), updated_at: stamp(), closed_at: null,
      html_url: `https://github.com/${repo.full_name}/issues/${number}`, ...issue,
    };
    repo.issues.set(number, full);
    return full;
  };
  /** 让列表接口停在现在的内容，模拟更新延迟。 */
  state.freezeList = (name) => { state.frozen = structuredClone([...repos.get(name.toLowerCase())!.issues.values()]); };

  const labelsFor = (repo: FakeRepo, names: string[]) => names.map((name) => {
    let label = repo.labels.find((l) => l.name === name);
    if (!label) repo.labels.push(label = { id: ++id, name, color: 'ededed' });
    return label;
  });

  function handle(method: string, path: string, query: URLSearchParams, body: JsonBody): Reply {
    if (path === '/user') return [200, { login }];
    const paged = (list: unknown[]): Reply => {
      const size = Math.min(Number(query.get('per_page') ?? 30), state.pageSize);
      const page = Number(query.get('page') ?? 1);
      const headers: Record<string, string> = {};
      if (page * size < list.length) {
        query.set('page', String(page + 1));
        headers.link = `<${API}${path}?${query}>; rel="next", <${API}${path}?page=99>; rel="last"`;
      }
      return [200, list.slice((page - 1) * size, page * size), headers];
    };
    if (path === '/user/repos') return paged([...repos.values()].map((r) => ({ full_name: r.full_name, private: r.private, archived: false, permissions: { push: true } })));

    const match = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(path);
    const repo = match && repos.get(`${decodeURIComponent(match[1])}/${decodeURIComponent(match[2])}`.toLowerCase());
    if (!repo) return [404, { message: 'Not Found' }];
    const rest = match[3] ?? '';
    if (rest === '') return [200, { full_name: repo.full_name, private: repo.private, has_issues: repo.hasIssues }];
    // 和真实接口一致：关闭 Issues 后列表返回空，单条读取和写入返回 410。
    if (rest.startsWith('/issues') && !repo.hasIssues) {
      return rest === '/issues' && method === 'GET' ? [200, []] : [410, { message: 'Issues has been disabled in this repository.' }];
    }

    if (rest === '/labels') {
      if (method === 'GET') return paged(repo.labels);
      if (repo.labels.some((l) => l.name.toLowerCase() === body.name.toLowerCase())) return [422, { message: 'Validation Failed', errors: [{ code: 'already_exists' }] }];
      if (!/^[0-9a-f]{6}$/i.test(body.color)) return [422, { message: 'Validation Failed' }];
      repo.labels.push({ id: ++id, ...body });
      return [201, repo.labels.at(-1)];
    }

    if (rest === '/milestones') {
      if (method === 'GET') return paged([...repo.milestones.values()]);
      const number = repo.milestones.size + 1;
      const item: FakeMilestone = { id: ++id, number, state: 'open', description: null, due_on: null };
      repo.milestones.set(number, item);
      return [201, writeMilestone(item, body)];
    }
    let m = /^\/milestones\/(\d+)$/.exec(rest);
    if (m) {
      const item = repo.milestones.get(Number(m[1]));
      if (!item) return [404, { message: 'Not Found' }];
      return [200, method === 'PATCH' ? writeMilestone(item, body) : item];
    }

    if (rest === '/issues') {
      if (method === 'GET') return paged(state.frozen ?? [...repo.issues.values()]);
      const issue = state.addIssue(repo.full_name, {
        title: body.title, body: body.body || null, labels: labelsFor(repo, body.labels ?? []), milestone: repo.milestones.get(body.milestone!) ?? null,
      });
      return [201, issue];
    }
    m = /^\/issues\/comments\/(\d+)$/.exec(rest);
    if (m) {
      for (const list of repo.comments.values()) {
        const comment = list.find((c) => c.id === Number(m![1]));
        if (!comment) continue;
        if (method === 'DELETE') return list.splice(list.indexOf(comment), 1), [204, null];
        return [200, Object.assign(comment, { body: body.body })];
      }
      return [404, { message: 'Not Found' }];
    }
    m = /^\/issues\/(\d+)(\/comments)?$/.exec(rest);
    const issue = m && repo.issues.get(Number(m[1]));
    if (!issue) return [404, { message: 'Not Found' }];
    if (m![2]) {
      const list = repo.comments.get(issue.number) ?? [];
      repo.comments.set(issue.number, list);
      if (method === 'GET') return paged(list);
      list.push({ id: ++id, body: body.body, user: { login }, author_association: 'OWNER', created_at: stamp() });
      issue.updated_at = stamp();
      return [201, list.at(-1)];
    }
    if (method === 'PATCH') {
      const { labels, milestone, state: next, state_reason: reason, ...fields } = body;
      Object.assign(issue, fields);
      if ('body' in fields) issue.body = fields.body || null;
      if (labels) issue.labels = labelsFor(repo, labels);
      if (milestone !== undefined) issue.milestone = repo.milestones.get(milestone) ?? null;
      if (next && next !== issue.state) {
        issue.state = next;
        issue.state_reason = next === 'open' ? 'reopened' : reason ?? 'completed';
        issue.closed_at = next === 'open' ? null : stamp();
      }
      issue.updated_at = stamp();
    }
    return [200, issue];
  }

  /** GitHub 只留日期，按太平洋时间取，返回当天零点。 */
  function writeMilestone(item: FakeMilestone, body: JsonBody) {
    Object.assign(item, body);
    if (body.due_on) {
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(body.due_on));
      item.due_on = `${day}T00:00:00Z`;
    }
    return item;
  }

  state.fetch = async (input, { method = 'GET', headers: given = {}, body } = {}) => {
    const headers = given as Record<string, string>;
    const url = new URL(input as string | URL);
    if (url.origin !== API) throw new Error(`发到了别的地址：${url.origin}`);
    state.calls.push(`${method} ${url.pathname}`);
    const reply = (status: number, data: unknown, extra: Record<string, string> = {}) => new Response(data === null ? null : JSON.stringify(data), { status, headers: extra });
    if (headers.Authorization !== `Bearer ${state.token}`) return reply(401, { message: 'Bad credentials' });
    if (state.limit) return reply(state.limit.status ?? 403, { message: state.limit.message ?? 'API rate limit exceeded' }, state.limit.headers);
    if (state.moved) return reply(301, { message: 'Moved Permanently' }, { location: `${API}/repositories/1` });
    if (state.fail?.test(`${method} ${url.pathname}`)) return reply(500, { message: 'boom' });
    if (method !== 'GET') state.writes.push(`${method} ${url.pathname}`);
    const [status, data, extra] = handle(method, url.pathname, url.searchParams, (body ? JSON.parse(body as string) : {}) as JsonBody);
    if (method !== 'GET' || status !== 200) return reply(status, data, extra);
    const etag = `W/"${createHash('sha1').update(JSON.stringify([data, extra])).digest('hex')}"`;
    if (headers['If-None-Match'] === etag) {
      state.notModified += 1;
      return new Response(null, { status: 304 });
    }
    return reply(status, data, { ...extra, etag });
  };
  return state;
}
