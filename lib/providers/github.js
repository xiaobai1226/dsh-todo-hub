// GitHub（github.com）适配器。接口约定见 ./index.js。
// 没有截止日期：不声明 nativeDue，由公共层存进正文。附件没有公开接口，不实现。
import { AppError, need } from '../errors.js';
import { createHttp } from './http.js';
import { applyFields, LABELS, notReady, OPTIONAL_LABELS, readFields, sameSet } from './labels.js';

const API = 'https://api.github.com';
/** 刚写过或读过的内容保留多久。列表接口会晚几秒才更新。 */
const RECENT_MS = 60_000;
const LIMIT_MAX = 3_600_000;
const REPO_PAGES = 10;
const MEMBERS = ['OWNER', 'MEMBER', 'COLLABORATOR'];
const DROPPED = ['not_planned', 'duplicate'];

/** user 是令牌所属账号。memory 由服务端按连接保存，跨请求复用。 */
export function createGitHubProvider({ token, user, timeZone, fetchImpl, now = Date.now, memory = {} }) {
  memory.etags ??= new Map();
  memory.issues ??= new Map(); // owner/repo#编号 → { issue, at }
  memory.labels ??= new Map(); // owner/repo:标签名 → 创建时刻
  memory.blockedUntil ??= 0;

  function limited() {
    const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' }).format(memory.blockedUntil + 59_999);
    return new AppError(`GitHub 暂时限制了请求次数，约 ${time} 恢复`, 'network');
  }

  /** GitHub 特有的错误；普通的交给公共说明。 */
  function explainFirst(response, data) {
    const { status, headers } = response;
    const message = String(data?.message ?? '');
    const wait = Number(headers.get('retry-after'));
    const drained = headers.get('x-ratelimit-remaining') === '0';
    if (status === 429 || (status === 403 && (wait || drained || /rate limit/i.test(message)))) {
      const until = wait ? now() + wait * 1000 : drained ? Number(headers.get('x-ratelimit-reset')) * 1000 : 0;
      memory.blockedUntil = Math.min(Math.max(until, now() + RECENT_MS), now() + LIMIT_MAX);
      return limited();
    }
    if (status === 403 && /not accessible by/i.test(message)) return new AppError('令牌权限不够：需要这个仓库的 Issues 读写权限', 'auth');
    if (status === 410) {
      if (/disabled/i.test(message)) return new AppError('这个仓库关闭了 Issues，请先在 GitHub 仓库设置里打开', 'failed');
      if (/issue was deleted/i.test(message)) return new AppError('这条待办已经在 GitHub 上删除了', 'not-found');
      // 请求头里的接口版本停用后，GitHub 同样返回 410。
      return new AppError(`GitHub 接口版本已停用，请更新插件（410${message ? `：${message}` : ''}）`, 'failed');
    }
    return null;
  }

  const http = createHttp({
    base: API, token, name: 'GitHub', scheme: 'Bearer', fetchImpl, explainFirst, cache: memory.etags,
    headers: { 'User-Agent': 'dsh-todo-hub', 'X-GitHub-Api-Version': '2026-03-10' },
    redirectText: '仓库改名或转移了，请在设置里重新选择仓库',
  });
  /** 被限流后，恢复之前不再发请求，否则限制会延长。 */
  const request = async (...args) => {
    if (now() < memory.blockedUntil) throw limited();
    return http(...args);
  };
  const call = async (method, path, body) => (await request(method, path, body)).data;

  /** 翻页跟着 Link 响应头走，只认同一个接口地址。 */
  function nextPath(link) {
    const next = /<([^>]+)>;\s*rel="next"/.exec(link ?? '')?.[1];
    if (!next) return null;
    if (!next.startsWith(`${API}/`)) throw new AppError('GitHub 返回的翻页地址不对', 'failed');
    return next.slice(API.length);
  }

  async function pages(path, { cached = false, max = Infinity } = {}) {
    const result = [];
    let next = `${path}${path.includes('?') ? '&' : '?'}per_page=100`;
    for (let page = 1; next && page <= max; page += 1) {
      const { data, headers } = await request('GET', next, undefined, { cached });
      result.push(...data ?? []);
      next = nextPath(headers.get('link'));
    }
    return result;
  }

  const base = (repo) => {
    const [owner, name, ...rest] = String(repo).split('/');
    need(owner && name && !rest.length, '仓库应写成 owner/repo');
    return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  };

  // ---------------------------------------------------------------- 标签
  const labelKey = (repo, name) => `${repo.toLowerCase()}:${name}`;

  async function labelNames(repo) {
    const names = new Set((await pages(`${base(repo)}/labels`, { cached: true })).map((l) => l.name));
    for (const [name] of [...LABELS, ...OPTIONAL_LABELS]) {
      if (now() - (memory.labels.get(labelKey(repo, name)) ?? -Infinity) < RECENT_MS) names.add(name);
    }
    return names;
  }

  async function createLabel(repo, [name, color, description]) {
    try {
      await call('POST', `${base(repo)}/labels`, { name, color: color.slice(1), description });
    } catch (error) {
      if (/（422/.test(error.message)) throw new AppError(`标签 ${name} 建不了，多半是已有只差大小写的同名标签，请先在 GitHub 上改名`, 'failed');
      throw error;
    }
    memory.labels.set(labelKey(repo, name), now());
  }

  /** GitHub 会用默认颜色自动建不存在的标签，所以可选标签先建好。 */
  async function ensureLabels(repo, known, names) {
    for (const spec of OPTIONAL_LABELS) {
      if (!names.includes(spec[0]) || known.has(spec[0])) continue;
      await createLabel(repo, spec);
      known.add(spec[0]);
    }
  }

  const missing = (names) => LABELS.filter(([name]) => !names.has(name));

  // ---------------------------------------------------------------- 工单
  const issueKey = (repo, number) => `${repo.toLowerCase()}#${number}`;

  function keep(repo, issue) {
    memory.issues.set(issueKey(repo, issue.number), { issue, at: now() });
    return issue;
  }

  function recentOf(repo) {
    const found = [];
    for (const [key, { issue, at }] of memory.issues) {
      if (now() - at >= RECENT_MS) memory.issues.delete(key);
      else if (key.startsWith(`${repo.toLowerCase()}#`)) found.push(issue);
    }
    return found;
  }

  function toItem(issue) {
    const names = (issue.labels ?? []).map((label) => (typeof label === 'string' ? label : label.name));
    const open = issue.state === 'open';
    const fields = readFields(names);
    const author = issue.user?.login ?? '';
    return {
      number: issue.number,
      title: issue.title,
      body: issue.body ?? '',
      state: open ? 'open' : 'closed',
      ...fields,
      // 在网页上以「不计划」或「重复」关闭的，也算不做。
      wontdo: fields.wontdo || (!open && DROPPED.includes(issue.state_reason)),
      due: null,
      plan: issue.milestone ? { id: issue.milestone.number, title: issue.milestone.title } : null,
      updated: issue.updated_at ?? null,
      closedAt: open ? null : issue.closed_at ?? null,
      url: issue.html_url ?? null,
      // 组织成员默认隐藏，关联身份可能看不出来，所以令牌本人单独判断。
      trusted: MEMBERS.includes(issue.author_association) || (!!user && author.toLowerCase() === user.toLowerCase()),
      native: { names },
    };
  }

  /** 按创建时间升序，新工单只影响最后一页，前面的页能一直复用。 */
  async function items(repo) {
    const issues = await pages(`${base(repo)}/issues?state=all&sort=created&direction=asc`, { cached: true });
    const byNumber = new Map(issues.map((issue) => [issue.number, issue]));
    for (const issue of recentOf(repo)) {
      const listed = byNumber.get(issue.number);
      if (!listed || listed.updated_at <= issue.updated_at) byNumber.set(issue.number, issue);
    }
    return [...byNumber.values()].filter((issue) => !issue.pull_request).map(toItem);
  }

  async function get(repo, number) {
    let issue;
    try {
      issue = await call('GET', `${base(repo)}/issues/${number}`);
    } catch (error) {
      if (error.kind === 'not-found') memory.issues.delete(issueKey(repo, number));
      throw error;
    }
    need(!issue.pull_request, `#${number} 是合并请求，不是待办`);
    const recent = memory.issues.get(issueKey(repo, number));
    if (recent && now() - recent.at < RECENT_MS && issue.updated_at < recent.issue.updated_at) return toItem(recent.issue);
    return toItem(keep(repo, issue));
  }

  // ---------------------------------------------------------------- 方案
  // 截止日只有日期有意义。写 UTC 中午，不管 GitHub 按哪个时区取日期都是同一天。
  const toPlan = (m) => ({
    id: m.number, title: m.title, description: m.description ?? '', state: m.state ?? 'open', due: m.due_on?.slice(0, 10) ?? null,
  });
  const planPayload = ({ due, ...rest }) => ({ ...rest, ...(due ? { due_on: `${due}T12:00:00Z` } : {}) });
  const plans = async (repo) => (await pages(`${base(repo)}/milestones?state=all`, { cached: true })).map(toPlan);

  return {
    async user() {
      const found = await call('GET', '/user');
      need(found?.login, '没有读到账号信息，请检查令牌');
      return { login: found.login };
    },

    async searchRepos(query) {
      const wanted = query.trim().toLowerCase();
      const repos = await pages('/user/repos?sort=updated&affiliation=owner,collaborator,organization_member', { cached: true, max: REPO_PAGES });
      return repos.filter((r) => r.full_name.toLowerCase().includes(wanted)).slice(0, 50).map((r) => ({
        repo: r.full_name,
        private: !!r.private,
        archived: !!r.archived,
        canWrite: !!(r.permissions?.push || r.permissions?.admin),
      }));
    },

    async repoInfo(repo) {
      const data = await call('GET', base(repo));
      need(data.has_issues !== false, '这个仓库关闭了 Issues，请先在 GitHub 仓库设置里打开');
      return { repo: data.full_name, private: !!data.private };
    },

    async prepare(repo, { apply }) {
      const wanted = missing(await labelNames(repo));
      if (apply) for (const spec of wanted) await createLabel(repo, spec);
      return wanted.map(([name]) => ({ name, action: 'create' }));
    },

    async writable(repo) {
      const names = await labelNames(repo);
      if (missing(names).length) throw notReady(repo);
      return names;
    },

    async list(repo) {
      const [names, milestones, found] = await Promise.all([labelNames(repo), plans(repo), items(repo)]);
      return { ready: missing(names).length === 0, items: found, plans: milestones };
    },

    items,
    get,

    async create(repo, fields, known) {
      const names = applyFields([], fields);
      if (names.length) await ensureLabels(repo, known, names);
      const { title, body, planId } = fields;
      return keep(repo, await call('POST', `${base(repo)}/issues`, {
        title, body, ...(names.length ? { labels: names } : {}), ...(planId ? { milestone: planId } : {}),
      })).number;
    },

    /** 全部改动合成一次请求。 */
    async save(repo, item, changes, known) {
      const payload = {};
      if (changes.title !== undefined) payload.title = changes.title;
      if (changes.body !== undefined) payload.body = changes.body;
      if (changes.planId !== undefined) payload.milestone = changes.planId;
      const names = applyFields(item.native.names, changes);
      if (!sameSet(names, item.native.names)) {
        await ensureLabels(repo, known, names);
        payload.labels = names;
      }
      if (changes.state) payload.state = changes.state;
      if (changes.state === 'closed') payload.state_reason = changes.wontdo ? 'not_planned' : 'completed';
      if (Object.keys(payload).length) keep(repo, await call('PATCH', `${base(repo)}/issues/${item.number}`, payload));
    },

    comments: async (repo, number) => (await pages(`${base(repo)}/issues/${number}/comments`)).map((c) => ({
      id: c.id, body: c.body ?? '', author: c.user?.login ?? '', created: c.created_at ?? null,
      trusted: MEMBERS.includes(c.author_association) || (!!user && c.user?.login?.toLowerCase() === user.toLowerCase()),
    })),
    addComment: async (repo, number, body) => (await call('POST', `${base(repo)}/issues/${number}/comments`, { body })).id,
    editComment: async (repo, id, body) => { await call('PATCH', `${base(repo)}/issues/comments/${id}`, { body }); },
    removeComment: async (repo, id) => { await call('DELETE', `${base(repo)}/issues/comments/${id}`); },

    plans,
    plan: async (repo, id) => toPlan(await call('GET', `${base(repo)}/milestones/${id}`)),
    createPlan: async (repo, fields) => (await call('POST', `${base(repo)}/milestones`, planPayload(fields))).number,
    savePlan: async (repo, id, fields) => { await call('PATCH', `${base(repo)}/milestones/${id}`, planPayload(fields)); },
  };
}

export const github = {
  type: 'github',
  name: 'GitHub',
  url: 'https://github.com',
  create: createGitHubProvider,
  tokenPath: '/settings/personal-access-tokens/new',
  newRepoPath: '/new',
};
