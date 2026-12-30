// Gitea / Forgejo 数据源。以后接别的来源，实现同一组方法即可。
// 所有写操作在写入后重新读取核对。
import { BRIEF_TITLE, briefBody, EMPTY_BODY, isBriefIssue, readBrief, reviewBody, REVIEW_PREFIX } from '../brief.js';
import { checklist } from '../checklist.js';
import { dateIn, endOfDay, instantAt, isDate } from '../dates.js';
import { AppError, conflict, need } from '../errors.js';
import { buildFollow, recordFollow } from '../follow.js';
import { buildRepeat, DONE_MARK, followingDate, isTime, joinBody, parseSpec, rollNote, splitBody, uncheckAll } from '../repeat.js';
import { createHttp } from './http.js';

export const STATUSES = ['idea', 'ready', 'doing', 'review', 'blocked'];
export const TYPES = ['feature', 'bug', 'task'];
export const PRIORITIES = ['P0', 'P1', 'P2', 'P3'];
export const ACTORS = ['me', 'ai', 'both'];
/** 页面能上传的单个文件上限，以及代为读取时的上限。 */
export const UPLOAD_LIMIT = 50 * 1024 * 1024;
const DOWNLOAD_LIMIT = 100 * 1024 * 1024;
const FILE_TIMEOUT = 120_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// 结果评论沿用旧标记，旧脚本写过的评论继续认得。
export const REPORT_MARK = '<!-- project-tasks:report -->';
export const AI_MARK = '<!-- todo-hub:ai -->';
const NO_REPEAT_FOLLOW = '重复待办不能设跟进，两者只能选一个';

export const LABELS = [
  ['status/idea', '#c5def5', '待评估'],
  ['status/ready', '#0e8a16', '可开工'],
  ['status/doing', '#fbca04', '进行中'],
  ['status/review', '#5319e7', '待验收'],
  ['status/blocked', '#b60205', '受阻'],
  ['type/feature', '#1d76db', '需求'],
  ['type/bug', '#d73a4a', '缺陷'],
  ['type/task', '#6a737d', '事项'],
  ['priority/P0', '#b60205', '最高'],
  ['priority/P1', '#d93f0b', '高'],
  ['priority/P2', '#fbca04', '中'],
  ['priority/P3', '#cfd3d7', '低'],
  ['resolution/wontdo', '#ffffff', '不做'],
];

// 用到时才建。
const OPTIONAL_LABELS = [
  ['by/me', '#f9d0c4', '你来做'],
  ['by/ai', '#d4c5f9', 'AI 做'],
  ['by/both', '#fef2c0', 'AI 起草你来发'],
];

const namesOf = (issue) => (issue.labels ?? []).map((label) => label.name);
const valueOf = (names, prefix) => names.find((n) => n.startsWith(prefix))?.slice(prefix.length) ?? '';
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

function checkText(...values) {
  if (values.some((v) => /-----BEGIN [A-Z ]*PRIVATE KEY/.test(v ?? ''))) {
    throw new AppError('内容里有私钥，请去掉后重试', 'bad-request');
  }
}

export function apiBase(url) {
  return `${url.replace(/\/+$/, '')}/api/v1`;
}

export function createGiteaProvider({ url, token, timeZone, fetchImpl, now = Date.now }) {
  const request = createHttp({ base: apiBase(url), token, fetchImpl });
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

  async function requireReady(repo) {
    const labels = await labelMap(repo);
    if (missingLabels(labels).length) {
      throw new AppError(`仓库 ${repo} 还没有准备好，请先在设置里点「准备仓库」`, 'not-ready');
    }
    return labels;
  }

  /** 按名称取标签 id；可选标签按需创建。 */
  async function labelIds(repo, labels, names) {
    const ids = [];
    for (const name of names) {
      if (!labels.has(name)) {
        const spec = OPTIONAL_LABELS.find((row) => row[0] === name);
        if (!spec) {
          // 仓库里别的标签原样保留，它们一定在列表里；走到这里说明被人删了。
          throw conflict(`标签 ${name} 不存在了，请刷新后重试`);
        }
        const [, color, description] = spec;
        labels.set(name, await call('POST', `${base(repo)}/labels`, { name, color, description, exclusive: true }));
      }
      ids.push(labels.get(name).id);
    }
    return ids;
  }

  async function getIssue(repo, number) {
    need(Number.isInteger(number) && number > 0, '编号无效');
    const issue = await call('GET', `${base(repo)}/issues/${number}`);
    need(!issue.pull_request, `#${number} 是合并请求，不是待办`);
    return issue;
  }

  async function fresh(repo, number, ifUpdated) {
    const issue = await getIssue(repo, number);
    if (ifUpdated && issue.updated_at !== ifUpdated) throw conflict(`#${number} 在别处改过了`);
    return issue;
  }

  async function setLabels(repo, number, names, labels) {
    await call('PUT', `${base(repo)}/issues/${number}/labels`, { labels: await labelIds(repo, labels, names) });
    const actual = namesOf(await getIssue(repo, number));
    if (!sameSet(actual, names)) throw new AppError(`写入后核对失败：#${number} 的标签没有按预期更新`);
  }

  async function setState(repo, number, state) {
    await call('PATCH', `${base(repo)}/issues/${number}`, { state });
    if ((await getIssue(repo, number)).state !== state) {
      throw new AppError(`写入后核对失败：#${number} 没有变为 ${state}`);
    }
  }

  const duePayload = (due) => {
    need(isDate(due), '日期应为 YYYY-MM-DD');
    return endOfDay(due, timeZone);
  };

  function toTask(issue) {
    const names = namesOf(issue);
    const status = issue.state !== 'open'
      ? (names.includes('resolution/wontdo') ? 'wontdo' : 'done')
      : valueOf(names, 'status/');
    const items = checklist(issue.body);
    const { meta } = splitBody(issue.body);
    const rule = meta?.repeat;
    const due = dateIn(timeZone, issue.due_date);
    const remind = meta?.remind ?? null;
    return {
      number: issue.number,
      title: issue.title,
      state: issue.state,
      status,
      priority: valueOf(names, 'priority/'),
      type: valueOf(names, 'type/'),
      by: valueOf(names, 'by/'),
      due,
      remind,
      remindAt: remind && due && issue.state === 'open' ? instantAt(due, remind, timeZone) : null,
      plan: issue.milestone ? { id: issue.milestone.id, title: issue.milestone.title } : null,
      checklist: { done: items.filter((i) => i.checked).length, total: items.length },
      repeat: rule ? { every: rule.every, unit: rule.unit, days: rule.days ?? null } : null,
      follow: meta?.follow ?? null,
      updated: issue.updated_at ?? null,
      closed: issue.state === 'open' ? null : dateIn(timeZone, issue.closed_at),
      closedAt: issue.state === 'open' ? null : issue.closed_at ?? null,
      url: issue.html_url ?? null,
    };
  }

  const toPlan = (m) => ({
    id: m.id,
    title: m.title,
    description: m.description ?? '',
    state: m.state ?? 'open',
    due: dateIn(timeZone, m.due_on),
  });

  const toAsset = (a) => ({ id: a.id, name: a.name, size: a.size, created: a.created_at ?? null });

  /** 附件所在位置：待办本身，或它的某条备注。 */
  const assetPath = (repo, number, commentId) => {
    if (commentId === undefined || commentId === null) return `${base(repo)}/issues/${number}/assets`;
    need(Number.isInteger(commentId) && commentId > 0, '备注无效');
    return `${base(repo)}/issues/comments/${commentId}/assets`;
  };

  const commentsOf = async (repo, number) => (await call('GET', `${base(repo)}/issues/${number}/comments`)) ?? [];

  const toComment = (c) => ({
    body: c.body.replace(REPORT_MARK, '').replace(AI_MARK, '').replace(DONE_MARK, '').trim(),
    report: c.body.startsWith(REPORT_MARK),
    roll: c.body.startsWith(DONE_MARK),
    id: c.id,
    assets: (c.assets ?? []).map(toAsset),
    ai: c.body.startsWith(REPORT_MARK) || c.body.includes(AI_MARK),
    author: c.user?.login ?? '',
    created: c.created_at ?? null,
  });

  /** 重复待办的一次完成或跳过：日期后移、步骤清空、状态回到待办，工单保持打开。 */
  async function roll(repo, issue, labels, { skipped = false } = {}) {
    const { number } = issue;
    const { meta, body } = splitBody(issue.body);
    const from = meta.repeat.at;
    const to = followingDate(meta.repeat, dateIn(timeZone, now()));
    const items = checklist(issue.body);
    // 正文和日期放在同一次请求里并带版本号，重复点击不会多滚一期。
    const nextBody = joinBody(uncheckAll(body), { ...meta, repeat: { ...meta.repeat, at: to } });
    const payload = { body: nextBody, due_date: duePayload(to) };
    if (issue.content_version !== undefined) payload.content_version = issue.content_version;
    await call('PATCH', `${base(repo)}/issues/${number}`, payload);
    const moved = await getIssue(repo, number);
    if (moved.body !== nextBody || dateIn(timeZone, moved.due_date) !== to) {
      throw new AppError(`写入后核对失败：#${number} 没有滚到下一次`);
    }

    // 日期已经滚过去了，后面的失败只能提醒，不能让人重试。
    const warnings = [];
    const names = namesOf(issue);
    const status = names.filter((n) => n.startsWith('status/'));
    const next = [...names.filter((n) => !n.startsWith('status/')), 'status/ready'];
    if (!sameSet(next, names)) {
      await setLabels(repo, number, next, labels).catch(() => warnings.push('状态没有改回待办'));
    }
    let commentId = null;
    const note = rollNote({ from, to, skipped, done: items.filter((i) => i.checked).length, total: items.length });
    try {
      commentId = (await call('POST', `${base(repo)}/issues/${number}/comments`, { body: note })).id;
    } catch {
      warnings.push('没有写下这次的记录');
    }
    const after = await getIssue(repo, number).catch(() => null);
    return {
      ...toTask(after ?? moved),
      roll: {
        from, to, skipped, warning: warnings.join('；') || null,
        restore: after ? { body: issue.body ?? '', due: dateIn(timeZone, issue.due_date), status, commentId, after: after.updated_at, afterBody: nextBody } : null,
      },
    };
  }

  async function getMilestone(repo, id) {
    need(Number.isInteger(id) && id > 0, '方案无效');
    return call('GET', `${base(repo)}/milestones/${id}`);
  }

  async function verifyPlan(repo, id, payload, due) {
    const actual = await getMilestone(repo, id);
    for (const key of ['title', 'description', 'state']) {
      if (key in payload && (actual[key] ?? '') !== payload[key]) {
        throw new AppError('写入后核对失败：方案没有按预期更新');
      }
    }
    if (due && dateIn(timeZone, actual.due_on) !== due) throw new AppError('写入后核对失败：方案截止日期没有更新');
    return toPlan(actual);
  }

  function planPayload({ title, description, due, state }) {
    const payload = {};
    if (title !== undefined) {
      need(typeof title === 'string' && title.trim(), '方案需要标题');
      payload.title = title.trim();
    }
    if (description !== undefined) payload.description = String(description);
    if (due) payload.due_on = duePayload(due);
    if (state !== undefined) {
      need(state === 'open' || state === 'closed', '方案状态无效');
      payload.state = state;
    }
    checkText(payload.title, payload.description);
    return payload;
  }

  /** 放简报的固定工单。两台电脑同时建出多条时，认编号最小的。 */
  const briefIssue = (issues) => issues.filter((i) => !i.pull_request && isBriefIssue(i.body)).sort((a, b) => a.number - b.number)[0] ?? null;
  const findBrief = async (repo) => briefIssue(await pages(`${base(repo)}/issues?type=issues&state=all`));
  const toBrief = (issue) => {
    const value = issue && readBrief(issue.body);
    return value ? { ...value, url: issue.html_url ?? null } : null;
  };

  return {
    async user() {
      const user = await call('GET', '/user');
      need(user?.login, '这个地址没有返回账号信息，请检查是否指向 Gitea');
      return { login: user.login };
    },

    async searchRepos(query = '') {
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

    /** 列出（apply 时执行）让仓库可写所需的改动。只动标签。 */
    async prepare(repo, { apply = false } = {}) {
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
      if (apply && changes.length && missingLabels(await labelMap(repo)).length) {
        throw new AppError('写入后核对失败：标签没有建齐');
      }
      return changes;
    },

    async readRepo(repo) {
      const [labels, milestones, issues] = await Promise.all([
        labelMap(repo),
        pages(`${base(repo)}/milestones?state=all`),
        pages(`${base(repo)}/issues?type=issues&state=all`),
      ]);
      return {
        ready: missingLabels(labels).length === 0,
        // 放简报的工单不是待办，不进任何清单和计数。
        tasks: issues.filter((i) => !i.pull_request && !isBriefIssue(i.body)).map(toTask),
        plans: milestones.map(toPlan),
        brief: toBrief(briefIssue(issues)),
      };
    },

    async brief(repo) {
      return toBrief(await findBrief(repo));
    },

    /** 覆盖固定工单的正文，没有时先建一条并关闭。review 按周各一条评论，同一周重写就覆盖。 */
    async saveBrief(repo, brief, { titles, review = false }) {
      const body = briefBody(brief, titles);
      checkText(body, brief.review?.text);
      let issue = await findBrief(repo);
      if (!issue) {
        issue = await call('POST', `${base(repo)}/issues`, { title: BRIEF_TITLE, body: EMPTY_BODY });
      }
      const { number } = issue;
      // 建完没关上或被人重新打开时补上，否则别的工具会把它当成待办。
      if (issue.state !== 'closed') await setState(repo, number, 'closed');
      await call('PATCH', `${base(repo)}/issues/${number}`, { body });
      if ((await getIssue(repo, number)).body !== body) throw new AppError('写入后核对失败：简报没有保存');
      if (!review) return;
      const note = reviewBody(brief.review);
      const head = `${REVIEW_PREFIX}${brief.review.week} -->`;
      const mine = (await commentsOf(repo, number)).find((c) => c.body.startsWith(head));
      if (mine) await call('PATCH', `${base(repo)}/issues/comments/${mine.id}`, { body: note });
      else await call('POST', `${base(repo)}/issues/${number}/comments`, { body: note });
      if (!(await commentsOf(repo, number)).some((c) => c.body === note)) {
        throw new AppError('写入后核对失败：简报已保存，周复盘没有写上');
      }
    },

    async detail(repo, number) {
      const [issue, comments] = await Promise.all([getIssue(repo, number), commentsOf(repo, number)]);
      return {
        ...toTask(issue),
        body: splitBody(issue.body).body,
        items: checklist(issue.body).map(({ index, checked, text }) => ({ index, checked, text })),
        comments: comments.map(toComment),
        assets: (issue.assets ?? []).map(toAsset),
      };
    },

    async upload(repo, number, { name, data }) {
      const clean = String(name ?? '').replace(/[\u0000-\u001f\u007f/\\]/g, '').trim().slice(-200);
      need(clean && clean !== '.' && clean !== '..', '文件名无效');
      need(data?.length, '文件是空的');
      need(data.length <= UPLOAD_LIMIT, '单个文件不能超过 50 MB');
      need(!/\.(heic|heif)$/i.test(clean), 'HEIC 图片传不上去，请先转成 JPG 或 PNG');
      await requireReady(repo);
      await getIssue(repo, number);
      const form = new FormData();
      form.append('attachment', new Blob([data]), clean);
      let saved;
      try {
        saved = (await request('POST', `${base(repo)}/issues/${number}/assets?name=${encodeURIComponent(clean)}`, form, { timeout: FILE_TIMEOUT })).data;
      } catch (error) {
        // Gitea 对不在允许列表里的类型返回 400 或 422。
        if (/服务器拒绝了请求（(400|422)/.test(error.message)) throw new AppError(`Gitea 不接受这个文件（${clean}），多半是类型不在允许列表里`, 'failed');
        throw error;
      }
      const actual = await call('GET', `${base(repo)}/issues/${number}/assets/${saved.id}`);
      if (actual.size !== data.length) throw new AppError(`写入后核对失败：#${number} 的附件大小不一致`);
      return toAsset(actual);
    },

    async readAsset(repo, number, assetId, commentId) {
      need(Number.isInteger(number) && number > 0 && Number.isInteger(assetId) && assetId > 0, '附件无效');
      if (commentId !== undefined && commentId !== null) {
        need((await commentsOf(repo, number)).some((c) => c.id === commentId), '备注无效');
      }
      const asset = await call('GET', `${assetPath(repo, number, commentId)}/${assetId}`);
      need(UUID.test(asset.uuid), '附件无效');
      // 地址只用配置的服务器和 UUID 拼，不用接口返回的链接。
      const data = await request.download(`${url.replace(/\/+$/, '')}/attachments/${asset.uuid}`, { limit: DOWNLOAD_LIMIT, timeout: FILE_TIMEOUT });
      return { name: asset.name, data };
    },

    async removeAsset(repo, number, assetId) {
      need(Number.isInteger(assetId) && assetId > 0, '附件无效');
      await requireReady(repo);
      await getIssue(repo, number);
      await call('DELETE', `${base(repo)}/issues/${number}/assets/${assetId}`);
      if ((await call('GET', `${base(repo)}/issues/${number}/assets`) ?? []).some((a) => a.id === assetId)) {
        throw new AppError(`写入后核对失败：#${number} 的附件没有删掉`);
      }
    },

    async create(repo, input) {
      const { type = 'task', priority, status = 'ready', by, planId, repeat, remind, follow } = input;
      let { body = '', due } = input;
      const title = String(input.title ?? '').trim();
      need(title, '标题不能为空');
      need(title.length <= 250, '标题太长');
      need(TYPES.includes(type), '类型无效');
      need(!priority || PRIORITIES.includes(priority), '优先级无效');
      need(STATUSES.includes(status), '状态无效');
      need(!by || ACTORS.includes(by), '执行人无效');
      checkText(title, body, follow?.state);
      if (repeat || remind || follow) {
        need(isDate(due) || !(repeat || remind), '设置重复或提醒要先添加日期');
        need(!remind || isTime(remind), '提醒时间应为 HH:MM');
        need(!(repeat && follow), NO_REPEAT_FOLLOW);
        const meta = {};
        if (repeat) {
          meta.repeat = buildRepeat(repeat, due);
          due = meta.repeat.anchor;
        }
        if (remind) meta.remind = remind;
        if (follow) meta.follow = buildFollow(follow, null, dateIn(timeZone, now()));
        body = joinBody(splitBody(body).body, meta);
      }
      const labels = await requireReady(repo);
      const names = [`type/${type}`, `status/${status}`];
      if (priority) names.push(`priority/${priority}`);
      if (by) names.push(`by/${by}`);
      const payload = { title, body, labels: await labelIds(repo, labels, names) };
      if (due) payload.due_date = duePayload(due);
      if (planId) payload.milestone = (await getMilestone(repo, planId)).id;
      const created = await call('POST', `${base(repo)}/issues`, payload);
      const actual = await getIssue(repo, created.number);
      if (actual.title !== title || !sameSet(namesOf(actual), names)
        || (due && dateIn(timeZone, actual.due_date) !== due)) {
        throw new AppError(`写入后核对失败：#${created.number} 和提交的内容不一致`);
      }
      return toTask(actual);
    },

    async update(repo, number, changes, { ifUpdated, takeover = true } = {}) {
      const { title, body, priority, status, planId, by, type, repeat, remind, follow } = changes;
      let { due } = changes;
      need(title === undefined || (typeof title === 'string' && title.trim() && title.length <= 250), '标题无效');
      need(body === undefined || typeof body === 'string', '正文无效');
      need(priority === undefined || priority === null || PRIORITIES.includes(priority), '优先级无效');
      need(status === undefined || STATUSES.includes(status), '状态无效');
      need(by === undefined || by === null || ACTORS.includes(by), '执行人无效');
      need(type === undefined || TYPES.includes(type), '类型无效');
      if (repeat) parseSpec(repeat);
      need(remind === undefined || remind === null || isTime(remind), '提醒时间应为 HH:MM');
      checkText(title, body, follow?.state);
      const labels = await requireReady(repo);
      const issue = await fresh(repo, number, ifUpdated);
      const names = namesOf(issue);
      need(status === undefined || issue.state === 'open', `#${number} 已完成，先重新打开`);
      if (status === 'doing' && !takeover && names.includes('status/doing')) {
        throw conflict(`#${number} 已在进行中，可能有别的会话在做；确认接手再加 force`);
      }

      const payload = {};
      if (title !== undefined) payload.title = title.trim();
      // 清除日期时，挂在日期上的重复和提醒一起清除；跟进不依赖日期，留着。
      if (body !== undefined || repeat !== undefined || remind !== undefined || follow !== undefined || due === null) {
        const current = splitBody(issue.body);
        const meta = { ...current.meta };
        if (due === null) {
          delete meta.repeat;
          delete meta.remind;
        }
        if (repeat === null) delete meta.repeat;
        else if (repeat) {
          const date = due ?? dateIn(timeZone, issue.due_date);
          need(date, '设置重复要先添加日期');
          meta.repeat = buildRepeat(repeat, date);
          if (meta.repeat.anchor !== dateIn(timeZone, issue.due_date)) due = meta.repeat.anchor;
        }
        if (remind === null) delete meta.remind;
        else if (remind) {
          need(due ?? dateIn(timeZone, issue.due_date), '设置提醒要先添加日期');
          meta.remind = remind;
        }
        if (follow === null) delete meta.follow;
        else if (follow) meta.follow = buildFollow(follow, meta.follow, dateIn(timeZone, now()));
        need(!(meta.repeat && meta.follow), NO_REPEAT_FOLLOW);
        const full = joinBody(body === undefined ? current.body : splitBody(body).body, meta);
        // 没有标记、也没改正文时不碰它。
        if (body !== undefined || (current.meta || repeat || remind || follow) && full !== issue.body) {
          payload.body = full;
          if (issue.content_version !== undefined) payload.content_version = issue.content_version;
        }
      }
      if (due === null) payload.unset_due_date = true;
      else if (due !== undefined) payload.due_date = duePayload(due);
      if (planId !== undefined) payload.milestone = planId === null ? 0 : (await getMilestone(repo, planId)).id;
      if (Object.keys(payload).length) {
        await call('PATCH', `${base(repo)}/issues/${number}`, payload);
        const actual = await getIssue(repo, number);
        if (('title' in payload && actual.title !== payload.title)
          || ('body' in payload && actual.body !== payload.body)
          || (planId !== undefined && (actual.milestone?.id ?? 0) !== payload.milestone)
          || (due !== undefined && dateIn(timeZone, actual.due_date) !== due)) {
          throw new AppError(`写入后核对失败：#${number} 没有按预期更新`);
        }
      }

      let changed = names;
      for (const [prefix, value] of [['status/', status], ['priority/', priority], ['by/', by], ['type/', type]]) {
        if (value === undefined) continue;
        changed = changed.filter((n) => !n.startsWith(prefix));
        if (value !== null) changed = [...changed, prefix + value];
      }
      if (!sameSet(changed, names)) await setLabels(repo, number, changed, labels);
      return toTask(await getIssue(repo, number));
    },

    async close(repo, number, { wontdo = false, ifUpdated } = {}) {
      const labels = await requireReady(repo);
      const issue = await fresh(repo, number, ifUpdated);
      if (!wontdo && issue.state === 'open' && splitBody(issue.body).meta?.repeat) return roll(repo, issue, labels);
      const names = namesOf(issue);
      const changed = names.filter((n) => !n.startsWith('status/') && !n.startsWith('resolution/'));
      if (wontdo) changed.push('resolution/wontdo');
      if (!sameSet(changed, names)) await setLabels(repo, number, changed, labels);
      await setState(repo, number, 'closed');
      return toTask(await getIssue(repo, number));
    },

    /** 跳过重复待办的这一次。 */
    async skip(repo, number, { ifUpdated } = {}) {
      const labels = await requireReady(repo);
      const issue = await fresh(repo, number, ifUpdated);
      need(issue.state === 'open' && splitBody(issue.body).meta?.repeat, `#${number} 不是进行中的重复待办`);
      return roll(repo, issue, labels, { skipped: true });
    },

    /** 记一次跟进结果。先更新标记再写备注；备注失败只提醒，不能让人重试整个操作。 */
    async followed(repo, number, { result, state, text, final }) {
      const detail = String(text ?? '').trim();
      need(detail.length <= 20_000, '说明太长');
      checkText(state, detail);
      await requireReady(repo);
      const issue = await getIssue(repo, number);
      const { meta, body } = splitBody(issue.body);
      need(issue.state === 'open', `#${number} 已完成，不再跟进`);
      need(meta?.follow, `#${number} 没有设置跟进`);
      const { follow, duplicate } = recordFollow(meta.follow, { result, state, reason: detail || undefined, final },
        { today: dateIn(timeZone, now()), now: now() });
      if (duplicate) return { ...toTask(issue), followed: { duplicate, warning: null } };

      const nextBody = joinBody(body, { ...meta, follow });
      const payload = { body: nextBody };
      if (issue.content_version !== undefined) payload.content_version = issue.content_version;
      await call('PATCH', `${base(repo)}/issues/${number}`, payload);
      const saved = await getIssue(repo, number);
      if (saved.body !== nextBody) throw new AppError(`写入后核对失败：#${number} 的跟进没有更新`);
      if (result !== 'changed') return { ...toTask(saved), followed: { duplicate, warning: null } };

      const before = meta.follow.state;
      const head = before && before !== follow.state ? `跟进：${before} → ${follow.state}` : `跟进：${follow.state}`;
      const note = detail ? `${head}\n\n${detail}` : head;
      let warning = null;
      try {
        await call('POST', `${base(repo)}/issues/${number}/comments`, { body: `${note}\n\n${AI_MARK}` });
      } catch {
        warning = `状态已更新，但备注没有写上，请用 note 补写：${note}`;
      }
      return { ...toTask(await getIssue(repo, number).catch(() => saved)), followed: { duplicate, warning } };
    },

    /** 撤销一次完成或跳过；期间在别处改过就拒绝。 */
    async unroll(repo, number, restore) {
      const labels = await requireReady(repo);
      const issue = await getIssue(repo, number);
      if (issue.updated_at !== restore.after || issue.body !== restore.afterBody) {
        throw conflict(`#${number} 在别处改过了，没有撤销`);
      }
      const payload = { body: restore.body };
      if (restore.due) payload.due_date = duePayload(restore.due);
      else payload.unset_due_date = true;
      if (issue.content_version !== undefined) payload.content_version = issue.content_version;
      await call('PATCH', `${base(repo)}/issues/${number}`, payload);
      const restored = await getIssue(repo, number);
      if (restored.body !== restore.body || dateIn(timeZone, restored.due_date) !== restore.due) {
        throw new AppError(`写入后核对失败：#${number} 没有恢复`);
      }
      const names = namesOf(restored);
      const previous = [...names.filter((n) => !n.startsWith('status/')), ...restore.status];
      if (!sameSet(previous, names)) await setLabels(repo, number, previous, labels);
      if (restore.commentId) await call('DELETE', `${base(repo)}/issues/comments/${restore.commentId}`);
      return toTask(await getIssue(repo, number));
    },

    async reopen(repo, number, { status = 'ready', ifUpdated } = {}) {
      need(STATUSES.includes(status), '状态无效');
      const labels = await requireReady(repo);
      await fresh(repo, number, ifUpdated);
      await setState(repo, number, 'open');
      const names = namesOf(await getIssue(repo, number));
      const changed = names.filter((n) => !n.startsWith('status/') && !n.startsWith('resolution/'));
      changed.push(`status/${status}`);
      await setLabels(repo, number, changed, labels);
      return toTask(await getIssue(repo, number));
    },

    /** 勾选或取消正文里的第 index 个勾选项（从 0 起）。 */
    async check(repo, number, { index, checked, expect }) {
      need(Number.isInteger(index) && index >= 0 && typeof checked === 'boolean', '勾选项无效');
      await requireReady(repo);
      const issue = await getIssue(repo, number);
      const body = issue.body ?? '';
      const item = checklist(body)[index];
      if (!item) throw conflict(`#${number} 没有第 ${index + 1} 个勾选项`);
      if (typeof expect === 'string' && item.text.trim() !== expect.trim()) {
        throw conflict(`#${number} 的勾选项在别处改过了`);
      }
      if (item.checked === checked) return toTask(issue);
      const lines = body.split('\n');
      lines[item.line] = lines[item.line].replace(/\[[ xX]\]/, checked ? '[x]' : '[ ]');
      const payload = { body: lines.join('\n') };
      if (issue.content_version !== undefined) payload.content_version = issue.content_version;
      await call('PATCH', `${base(repo)}/issues/${number}`, payload);
      const after = await getIssue(repo, number);
      if (checklist(after.body)[index]?.checked !== checked) throw new AppError(`写入后核对失败：#${number} 勾选项没有更新`);
      return toTask(after);
    },

    async note(repo, number, text, { ai = false } = {}) {
      need(typeof text === 'string' && text.trim(), '备注不能为空');
      need(text.length <= 20_000, '备注太长');
      checkText(text);
      await requireReady(repo);
      await getIssue(repo, number);
      const body = ai ? `${text.trim()}\n\n${AI_MARK}` : text.trim();
      const created = await call('POST', `${base(repo)}/issues/${number}/comments`, { body });
      if (!(await commentsOf(repo, number)).some((c) => c.id === created.id && c.body === body)) {
        throw new AppError(`写入后核对失败：#${number} 的备注没有保存`);
      }
    },

    /** 每条待办只保留一条 AI 结果评论。 */
    async report(repo, number, text) {
      need(typeof text === 'string' && text.trim(), '结果不能为空');
      checkText(text);
      await requireReady(repo);
      await getIssue(repo, number);
      const body = `${REPORT_MARK}\n${text.trim()}`;
      const mine = (await commentsOf(repo, number)).find((c) => c.body.startsWith(REPORT_MARK));
      if (mine) await call('PATCH', `${base(repo)}/issues/comments/${mine.id}`, { body });
      else await call('POST', `${base(repo)}/issues/${number}/comments`, { body });
      const after = (await commentsOf(repo, number)).filter((c) => c.body.startsWith(REPORT_MARK));
      if (after.length !== 1 || after[0].body !== body) throw new AppError(`写入后核对失败：#${number} 的结果评论不一致`);
    },

    async createPlan(repo, input) {
      await requireReady(repo);
      const payload = planPayload(input);
      need(payload.title, '方案需要标题');
      const existing = await pages(`${base(repo)}/milestones?state=all`);
      need(!existing.some((m) => m.title === payload.title), `已有同名方案「${payload.title}」`);
      const saved = await call('POST', `${base(repo)}/milestones`, payload);
      return verifyPlan(repo, saved.id, payload, input.due);
    },

    async updatePlan(repo, id, input) {
      await requireReady(repo);
      await getMilestone(repo, id);
      const payload = planPayload(input);
      need(Object.keys(payload).length, '没有要改的内容');
      await call('PATCH', `${base(repo)}/milestones/${id}`, payload);
      return verifyPlan(repo, id, payload, input.due);
    },
  };
}
