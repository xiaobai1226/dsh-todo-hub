// Gitea / Forgejo 适配器：把统一的待办翻译成工单接口。接口约定见 ./index.js。
import { dateIn, endOfDay } from '../dates.js';
import { AppError, conflict, need } from '../errors.js';
import { createHttp } from './http.js';
import { applyFields, LABELS, notReady, OPTIONAL_LABELS, readFields, sameSet } from './labels.js';

const DOWNLOAD_LIMIT = 100 * 1024 * 1024;
const FILE_TIMEOUT = 120_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function createGiteaProvider({ url, token, timeZone, fetchImpl }) {
  const root = url.replace(/\/+$/, '');
  const request = createHttp({ base: `${root}/api/v1`, token, name: 'Gitea', fetchImpl });
  const call = async (method, path, body) => (await request(method, path, body)).data;

  async function pages(path, limit = 50) {
    const result = [];
    for (let page = 1; ; page += 1) {
      const joiner = path.includes('?') ? '&' : '?';
      const { data, headers } = await request('GET', `${path}${joiner}limit=${limit}&page=${page}`);
      const batch = data ?? [];
      result.push(...batch);
      const total = Number(headers.get('x-total-count'));
      // 服务器可能把每页上限设得比请求的小，有总数时以总数为准。
      if (!batch.length || (total ? result.length >= total : batch.length < limit)) return result;
    }
  }

  const base = (repo) => {
    const [owner, name, ...rest] = String(repo).split('/');
    need(owner && name && !rest.length, '仓库应写成 owner/repo');
    return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  };

  const labelMap = async (repo) => new Map((await pages(`${base(repo)}/labels`)).map((l) => [l.name, l]));
  const missingLabels = (labels) => LABELS.filter(([name]) => !labels.get(name)?.exclusive).map(([name]) => name);

  /** 按名称取标签 id；可选标签按需创建。 */
  async function labelIds(repo, labels, names) {
    const ids = [];
    for (const name of names) {
      if (!labels.has(name)) {
        const spec = OPTIONAL_LABELS.find((row) => row[0] === name);
        // 仓库里别的标签原样保留，它们一定在列表里；走到这里说明被人删了。
        if (!spec) throw conflict(`标签 ${name} 不存在了，请刷新后重试`);
        const [, color, description] = spec;
        labels.set(name, await call('POST', `${base(repo)}/labels`, { name, color, description, exclusive: true }));
      }
      ids.push(labels.get(name).id);
    }
    return ids;
  }

  const toAsset = (a) => ({ id: a.id, name: a.name, size: a.size, created: a.created_at ?? null });

  function toItem(issue) {
    const names = (issue.labels ?? []).map((label) => label.name);
    return {
      number: issue.number,
      title: issue.title,
      body: issue.body ?? '',
      state: issue.state === 'open' ? 'open' : 'closed',
      ...readFields(names),
      due: dateIn(timeZone, issue.due_date),
      plan: issue.milestone ? { id: issue.milestone.id, title: issue.milestone.title } : null,
      updated: issue.updated_at ?? null,
      closedAt: issue.state === 'open' ? null : issue.closed_at ?? null,
      url: issue.html_url ?? null,
      assets: (issue.assets ?? []).map(toAsset),
      native: { names, version: issue.content_version },
    };
  }

  const toPlan = (m) => ({
    id: m.id, title: m.title, description: m.description ?? '', state: m.state ?? 'open', due: dateIn(timeZone, m.due_on),
  });
  const planPayload = ({ due, ...rest }) => ({ ...rest, ...(due ? { due_on: endOfDay(due, timeZone) } : {}) });

  const comments = async (repo, number) => ((await call('GET', `${base(repo)}/issues/${number}/comments`)) ?? []).map((c) => ({
    id: c.id, body: c.body, author: c.user?.login ?? '', created: c.created_at ?? null, assets: (c.assets ?? []).map(toAsset),
  }));

  const plans = async (repo) => (await pages(`${base(repo)}/milestones?state=all`)).map(toPlan);

  return {
    nativeDue: true,

    async user() {
      const user = await call('GET', '/user');
      need(user?.login, '这个地址没有返回账号信息，请检查是否指向 Gitea');
      return { login: user.login };
    },

    async searchRepos(query) {
      const found = await call('GET', `/repos/search?limit=50&sort=updated&order=desc&q=${encodeURIComponent(query)}`);
      return (found?.data ?? []).map((r) => ({
        repo: r.full_name,
        private: !!r.private,
        archived: !!r.archived,
        canWrite: !!(r.permissions?.push || r.permissions?.admin),
      }));
    },

    async repoInfo(repo) {
      const data = await call('GET', base(repo));
      return { repo: data.full_name, private: !!data.private };
    },

    async prepare(repo, { apply }) {
      const labels = await labelMap(repo);
      const changes = [];
      for (const [name, color, description] of LABELS) {
        const current = labels.get(name);
        if (current?.exclusive) continue;
        changes.push({ name, action: current ? 'update' : 'create' });
        if (!apply) continue;
        if (current) await call('PATCH', `${base(repo)}/labels/${current.id}`, { exclusive: true });
        else await call('POST', `${base(repo)}/labels`, { name, color, description, exclusive: true });
      }
      return changes;
    },

    async writable(repo) {
      const labels = await labelMap(repo);
      if (missingLabels(labels).length) throw notReady(repo);
      return labels;
    },

    async list(repo) {
      const [labels, milestones, issues] = await Promise.all([
        labelMap(repo), plans(repo), pages(`${base(repo)}/issues?type=issues&state=all`),
      ]);
      return {
        ready: missingLabels(labels).length === 0,
        items: issues.filter((i) => !i.pull_request).map(toItem),
        plans: milestones,
      };
    },

    async items(repo) {
      return (await pages(`${base(repo)}/issues?type=issues&state=all`)).filter((i) => !i.pull_request).map(toItem);
    },

    async get(repo, number) {
      const issue = await call('GET', `${base(repo)}/issues/${number}`);
      need(!issue.pull_request, `#${number} 是合并请求，不是待办`);
      return toItem(issue);
    },

    async create(repo, fields, labels) {
      const { title, body, due, planId } = fields;
      const payload = { title, body };
      const names = applyFields([], fields);
      if (names.length) payload.labels = await labelIds(repo, labels, names);
      if (due) payload.due_date = endOfDay(due, timeZone);
      if (planId) payload.milestone = planId;
      return (await call('POST', `${base(repo)}/issues`, payload)).number;
    },

    /** 标签和状态要分开写：重新打开先改状态，关闭最后改状态。 */
    async save(repo, item, changes, labels) {
      const path = `${base(repo)}/issues/${item.number}`;
      if (changes.state === 'open') await call('PATCH', path, { state: 'open' });

      const payload = {};
      if (changes.title !== undefined) payload.title = changes.title;
      if (changes.body !== undefined) {
        payload.body = changes.body;
        // 带上版本号，正文在别处改过时服务器会拒绝。
        if (item.native.version !== undefined) payload.content_version = item.native.version;
      }
      if (changes.due === null) payload.unset_due_date = true;
      else if (changes.due) payload.due_date = endOfDay(changes.due, timeZone);
      if (changes.planId !== undefined) payload.milestone = changes.planId ?? 0;
      if (Object.keys(payload).length) await call('PATCH', path, payload);

      const names = applyFields(item.native.names, changes);
      if (!sameSet(names, item.native.names)) await call('PUT', `${path}/labels`, { labels: await labelIds(repo, labels, names) });
      if (changes.state === 'closed') await call('PATCH', path, { state: 'closed' });
    },

    comments,
    addComment: async (repo, number, body) => (await call('POST', `${base(repo)}/issues/${number}/comments`, { body })).id,
    editComment: async (repo, id, body) => { await call('PATCH', `${base(repo)}/issues/comments/${id}`, { body }); },
    removeComment: async (repo, id) => { await call('DELETE', `${base(repo)}/issues/comments/${id}`); },

    plans,
    plan: async (repo, id) => toPlan(await call('GET', `${base(repo)}/milestones/${id}`)),
    createPlan: async (repo, fields) => (await call('POST', `${base(repo)}/milestones`, planPayload(fields))).id,
    savePlan: async (repo, id, fields) => { await call('PATCH', `${base(repo)}/milestones/${id}`, planPayload(fields)); },

    attachments: {
      async upload(repo, number, { name, data }) {
        const form = new FormData();
        form.append('attachment', new Blob([data]), name);
        const path = `${base(repo)}/issues/${number}/assets`;
        let saved;
        try {
          saved = (await request('POST', `${path}?name=${encodeURIComponent(name)}`, form, { timeout: FILE_TIMEOUT })).data;
        } catch (error) {
          // Gitea 对不在允许列表里的类型返回 400 或 422。
          if (/服务器拒绝了请求（(400|422)/.test(error.message)) throw new AppError(`Gitea 不接受这个文件（${name}），多半是类型不在允许列表里`, 'failed');
          throw error;
        }
        return toAsset(await call('GET', `${path}/${saved.id}`));
      },

      /** commentId 为空时是待办本身的附件。 */
      async read(repo, number, assetId, commentId) {
        const owner = commentId ? `comments/${commentId}` : number;
        const asset = await call('GET', `${base(repo)}/issues/${owner}/assets/${assetId}`);
        need(UUID.test(asset.uuid), '附件无效');
        // 地址只用配置的服务器和 UUID 拼，不用接口返回的链接。
        const data = await request.download(`${root}/attachments/${asset.uuid}`, { limit: DOWNLOAD_LIMIT, timeout: FILE_TIMEOUT });
        return { name: asset.name, data };
      },

      async remove(repo, number, assetId) {
        await call('DELETE', `${base(repo)}/issues/${number}/assets/${assetId}`);
      },
    },
  };
}

export const gitea = {
  type: 'gitea',
  name: 'Gitea',
  create: createGiteaProvider,
  tokenPath: '/user/settings/applications',
  newRepoPath: '/repo/create',
};
