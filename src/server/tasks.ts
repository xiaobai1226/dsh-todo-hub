// 待办的业务规则：校验、重复、跟进、简报、勾选、冲突检查。只用统一字段，不知道数据来自哪里。
// 所有写操作在写入后重新读取核对。来源要实现的方法见 providers/index.js。
import { checklist } from '../shared/checklist.ts';
import { UPLOAD_LIMIT } from '../shared/constants.ts';
import { dateIn, instantAt, isDate } from '../shared/dates.ts';
import type { CreateInput, PlanInput, TaskChanges } from '../shared/api.ts';
import type {
  Actor, Brief, FollowResult, PlanData, Priority, RepoTask, Status, StoredBrief, TaskComment, TaskType,
} from '../shared/types.ts';
import { BRIEF_TITLE, briefBody, EMPTY_BODY, isBriefIssue, readBrief, reviewBody, REVIEW_PREFIX } from './brief.ts';
import { withDueMarker } from './due-marker.ts';
import { AppError, conflict, need } from './errors.ts';
import { buildFollow, recordFollow } from './follow.ts';
import type { Item, ItemChanges, ItemFields, PlanFields, Provider, ProviderComment } from './providers/types.ts';
import { buildRepeat, DONE_MARK, followingDate, isTime, joinBody, type Meta, parseSpec, rollNote, splitBody, uncheckAll } from './repeat.ts';

export const STATUSES: Status[] = ['idea', 'ready', 'doing', 'review', 'blocked'];
export const TYPES: TaskType[] = ['feature', 'bug', 'task'];
export const PRIORITIES: Priority[] = ['P0', 'P1', 'P2', 'P3'];
export const ACTORS: Actor[] = ['me', 'ai', 'both'];
export { UPLOAD_LIMIT };

// 结果评论沿用旧标记，旧脚本写过的评论继续认得。
export const REPORT_MARK = '<!-- todo-hub:report -->';
export const AI_MARK = '<!-- todo-hub:ai -->';
const NO_REPEAT_FOLLOW = '重复待办不能设跟进，两者只能选一个';

/** 撤销一次完成或跳过需要的内容，只存在服务端内存里。 */
export interface Restore {
  body: string;
  due: string | null;
  status: Status | '';
  commentId: number | null;
  after: string | null;
  afterBody: string;
}

export interface Roll {
  from: string;
  to: string;
  skipped: boolean;
  warning: string | null;
  restore: Restore | null;
}

export interface Followed {
  duplicate: boolean;
  warning: string | null;
}

/** 写操作的结果；roll 和 followed 只在对应操作里有。 */
export type Outcome = RepoTask & { roll?: Roll; followed?: Followed };

const clean = (text: unknown) => String(text ?? '').replace(/\r\n/g, '\n').trimEnd();
/** 有的服务器会改换行符或去掉末尾空白，不算内容不同。 */
const sameText = (a: unknown, b: unknown) => clean(a) === clean(b);
const defined = <T extends object>(fields: T) => Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as T;

function checkText(...values: (string | null | undefined)[]) {
  if (values.some((v) => /-----BEGIN [A-Z ]*PRIVATE KEY/.test(v ?? ''))) {
    throw new AppError('内容里有私钥，请去掉后重试', 'bad-request');
  }
}

/** 读回来的内容和提交的改动是否一致。 */
const matches = (actual: Item | PlanData, changes: object) => Object.entries(changes).every(([key, value]) => {
  const fields = actual as unknown as Record<string, unknown> & { plan?: { id: number } | null };
  if (key === 'body' || key === 'description') return sameText(fields[key], value);
  if (key === 'planId') return (fields.plan?.id ?? null) === (value ?? null);
  return (fields[key] || null) === (value || null);
});

export type Tasks = ReturnType<typeof createTasks>;

export function createTasks<C>(source: Provider<C>, { timeZone, now = Date.now }: { timeZone: string; now?: () => number }) {
  const provider = source.nativeDue ? source : withDueMarker(source);
  // now() 一定是有效时刻，换算结果不会是 null。
  const today = () => dateIn(timeZone, now())!;
  // 是否支持只看有没有实现，不另写开关。
  const supports = { attachments: !!provider.attachments };

  /** 陌生人提的工单不认跟进标记：巡查会照正文去做事。 */
  const metaOf = (item: Item): Meta | null => {
    const { meta } = splitBody(item.body);
    if (!meta?.follow || item.trusted !== false) return meta;
    const { follow: _, ...rest } = meta;
    return rest;
  };
  const isBrief = (item: Item) => item.trusted !== false && isBriefIssue(item.body);

  async function getItem(repo: string, number: number) {
    need(Number.isInteger(number) && number > 0, '编号无效');
    return provider.get(repo, number);
  }

  async function fresh(repo: string, number: number, ifUpdated?: string | null) {
    const item = await getItem(repo, number);
    if (ifUpdated && item.updated !== ifUpdated) throw conflict(`#${number} 在别处改过了`);
    return item;
  }

  /** 保存并核对，返回最新内容。labels 是 provider.writable 的返回值，原样传回。 */
  async function save(repo: string, item: Item, changes: ItemChanges, labels?: C | null, problem = '没有按预期更新') {
    await provider.save(repo, item, changes, labels);
    const actual = await getItem(repo, item.number);
    if (!matches(actual, changes)) throw new AppError(`写入后核对失败：#${item.number} ${problem}`);
    return actual;
  }

  function toTask(item: Item): RepoTask {
    const items = checklist(item.body);
    const meta = metaOf(item);
    const rule = meta?.repeat;
    const remind = meta?.remind ?? null;
    const open = item.state === 'open';
    return {
      number: item.number,
      title: item.title,
      state: item.state,
      status: open ? item.status : item.wontdo ? 'wontdo' : 'done',
      priority: item.priority,
      type: item.type,
      by: item.by,
      due: item.due,
      remind,
      remindAt: remind && item.due && open ? instantAt(item.due, remind, timeZone) : null,
      plan: item.plan,
      checklist: { done: items.filter((i) => i.checked).length, total: items.length },
      repeat: rule ? { every: rule.every, unit: rule.unit, days: rule.days ?? null } : null,
      follow: meta?.follow ?? null,
      updated: item.updated,
      closed: dateIn(timeZone, item.closedAt),
      closedAt: item.closedAt,
      url: item.url,
    };
  }

  const isReport = (c: ProviderComment) => c.trusted !== false && c.body.startsWith(REPORT_MARK);
  const toComment = (c: ProviderComment): TaskComment => ({
    body: c.body.replace(REPORT_MARK, '').replace(AI_MARK, '').replace(DONE_MARK, '').trim(),
    report: isReport(c),
    roll: c.trusted !== false && c.body.startsWith(DONE_MARK),
    id: c.id,
    assets: c.assets ?? [],
    ai: isReport(c) || (c.trusted !== false && c.body.includes(AI_MARK)),
    author: c.author,
    created: c.created,
  });

  /** 重复待办的一次完成或跳过：日期后移、步骤清空、状态回到待办，保持打开。 */
  async function roll(repo: string, item: Item, labels: C, { skipped = false } = {}): Promise<Outcome> {
    const { number } = item;
    const { body } = splitBody(item.body);
    const meta = metaOf(item)!;
    const repeat = meta.repeat!;
    const from = repeat.at;
    const to = followingDate(repeat, today());
    const items = checklist(item.body);
    // 正文和日期放在同一次保存里，重复点击不会多滚一期。
    const nextBody = joinBody(uncheckAll(body), { ...meta, repeat: { ...repeat, at: to } });
    const moved = await save(repo, item, { body: nextBody, due: to }, labels, '没有滚到下一次');

    // 日期已经滚过去了，后面的失败只能提醒，不能让人重试。
    const warnings: string[] = [];
    if (moved.status !== 'ready') {
      await save(repo, moved, { status: 'ready' }, labels).catch(() => warnings.push('状态没有改回待办'));
    }
    let commentId: number | null = null;
    const note = rollNote({ from, to, skipped, done: items.filter((i) => i.checked).length, total: items.length });
    try {
      commentId = await provider.addComment(repo, number, note);
    } catch {
      warnings.push('没有写下这次的记录');
    }
    const after = await getItem(repo, number).catch(() => null);
    return {
      ...toTask(after ?? moved),
      roll: {
        from, to, skipped, warning: warnings.join('；') || null,
        restore: after ? { body: item.body, due: item.due, status: item.status, commentId, after: after.updated, afterBody: nextBody } : null,
      },
    };
  }

  function planFields({ title, description, due, state }: PlanInput): PlanFields {
    const fields: PlanFields = {};
    if (title !== undefined) {
      need(typeof title === 'string' && title.trim(), '方案需要标题');
      fields.title = title.trim();
    }
    if (description !== undefined) fields.description = String(description);
    if (due) {
      need(isDate(due), '日期应为 YYYY-MM-DD');
      fields.due = due;
    }
    if (state !== undefined) {
      need(state === 'open' || state === 'closed', '方案状态无效');
      fields.state = state;
    }
    checkText(fields.title, fields.description);
    return fields;
  }

  async function getPlan(repo: string, id: number) {
    need(Number.isInteger(id) && id > 0, '方案无效');
    return provider.plan(repo, id);
  }

  async function verifyPlan(repo: string, id: number, fields: PlanFields) {
    const actual = await getPlan(repo, id);
    if (!matches(actual, fields)) throw new AppError('写入后核对失败：方案没有按预期更新');
    return actual;
  }

  /** 放简报的固定工单。两台电脑同时建出多条时，认编号最小的。 */
  const briefItem = (items: Item[]) => items.filter(isBrief).sort((a, b) => a.number - b.number)[0] ?? null;
  const toBrief = (item: Item | null): StoredBrief | null => {
    const value = item && readBrief(item.body);
    return value ? { ...value, url: item.url } : null;
  };

  function attachments() {
    if (!provider.attachments) throw new AppError('这个来源不支持附件', 'unsupported');
    return provider.attachments;
  }

  return {
    supports,
    user: () => provider.user(),
    searchRepos: (query = '') => provider.searchRepos(query),
    repoInfo: (repo: string) => provider.repoInfo(repo),

    /** 列出（apply 时执行）让仓库可写所需的改动。只动标签。 */
    async prepare(repo: string, { apply = false } = {}) {
      const changes = await provider.prepare(repo, { apply });
      if (apply && changes.length && (await provider.prepare(repo, { apply: false })).length) {
        throw new AppError('写入后核对失败：标签没有建齐');
      }
      return changes;
    },

    async readRepo(repo: string) {
      const { ready, items, plans } = await provider.list(repo);
      return {
        ready,
        supports,
        // 放简报的工单不是待办，不进任何清单和计数。
        tasks: items.filter((item) => !isBrief(item)).map(toTask),
        plans,
        brief: toBrief(briefItem(items)),
      };
    },

    async brief(repo: string) {
      return toBrief(briefItem(await provider.items(repo)));
    },

    /** 覆盖固定工单的正文，没有时先建一条并关闭。review 按周各一条评论，同一周重写就覆盖。 */
    async saveBrief(repo: string, brief: Brief, { titles, review = false }: { titles: Map<string, string>; review?: boolean }) {
      const body = briefBody(brief, titles);
      checkText(body, brief.review?.text);
      let item = briefItem(await provider.items(repo));
      if (!item) item = await getItem(repo, await provider.create(repo, { title: BRIEF_TITLE, body: EMPTY_BODY }));
      // 建完没关上或被人重新打开时补上，否则别的工具会把它当成待办。
      if (item.state !== 'closed') await save(repo, item, { state: 'closed' });
      // 正文每天整个覆盖，写之前重新读一次，不和关闭前的版本号冲突。
      item = await getItem(repo, item.number);
      await save(repo, item, { body }, null, '简报没有保存');
      if (!review) return;
      const note = reviewBody(brief.review!);
      const head = `${REVIEW_PREFIX}${brief.review!.week} -->`;
      const mine = (await provider.comments(repo, item.number)).find((c) => c.trusted !== false && c.body.startsWith(head));
      if (mine) await provider.editComment(repo, mine.id, note);
      else await provider.addComment(repo, item.number, note);
      if (!(await provider.comments(repo, item.number)).some((c) => sameText(c.body, note))) {
        throw new AppError('写入后核对失败：简报已保存，周复盘没有写上');
      }
    },

    async detail(repo: string, number: number) {
      const [item, comments] = await Promise.all([getItem(repo, number), provider.comments(repo, number)]);
      return {
        ...toTask(item),
        body: splitBody(item.body).body,
        items: checklist(item.body).map(({ index, checked, text }) => ({ index, checked, text })),
        comments: comments.map(toComment),
        assets: item.assets ?? [],
      };
    },

    async upload(repo: string, number: number, { name, data }: { name: string | null | undefined; data: Uint8Array }) {
      const files = attachments();
      const label = String(name ?? '').replace(/[\u0000-\u001f\u007f/\\]/g, '').trim().slice(-200);
      need(label && label !== '.' && label !== '..', '文件名无效');
      need(data?.length, '文件是空的');
      need(data.length <= UPLOAD_LIMIT, '单个文件不能超过 50 MB');
      need(!/\.(heic|heif)$/i.test(label), 'HEIC 图片传不上去，请先转成 JPG 或 PNG');
      await provider.writable(repo);
      await getItem(repo, number);
      const saved = await files.upload(repo, number, { name: label, data });
      if (saved.size !== data.length) throw new AppError(`写入后核对失败：#${number} 的附件大小不一致`);
      return saved;
    },

    async readAsset(repo: string, number: number, assetId: number, commentId?: number | null) {
      const files = attachments();
      need(Number.isInteger(number) && number > 0 && Number.isInteger(assetId) && assetId > 0, '附件无效');
      if (commentId !== undefined && commentId !== null) {
        need((await provider.comments(repo, number)).some((c) => c.id === commentId), '备注无效');
      }
      return files.read(repo, number, assetId, commentId);
    },

    async removeAsset(repo: string, number: number, assetId: number) {
      const files = attachments();
      need(Number.isInteger(assetId) && assetId > 0, '附件无效');
      await provider.writable(repo);
      await getItem(repo, number);
      await files.remove(repo, number, assetId);
      if ((await getItem(repo, number)).assets!.some((a) => a.id === assetId)) {
        throw new AppError(`写入后核对失败：#${number} 的附件没有删掉`);
      }
    },

    async create(repo: string, input: CreateInput) {
      const { type = 'task', priority, status = 'ready', by, planId, repeat, remind, follow } = input;
      let { body = '', due } = input;
      const title = String(input.title ?? '').trim();
      need(title, '标题不能为空');
      need(title.length <= 250, '标题太长');
      need(TYPES.includes(type), '类型无效');
      need(!priority || PRIORITIES.includes(priority), '优先级无效');
      need(STATUSES.includes(status), '状态无效');
      need(!by || ACTORS.includes(by), '执行人无效');
      need(!due || isDate(due), '日期应为 YYYY-MM-DD');
      checkText(title, body, follow?.state);
      if (repeat || remind || follow) {
        need(due || !(repeat || remind), '设置重复或提醒要先添加日期');
        need(!remind || isTime(remind), '提醒时间应为 HH:MM');
        need(!(repeat && follow), NO_REPEAT_FOLLOW);
        const meta: Meta = {};
        if (repeat) {
          meta.repeat = buildRepeat(repeat, due!);
          due = meta.repeat.anchor;
        }
        if (remind) meta.remind = remind;
        if (follow) meta.follow = buildFollow(follow, null, today());
        body = joinBody(splitBody(body).body, meta);
      }
      const labels = await provider.writable(repo);
      if (planId) await getPlan(repo, planId);
      const fields: ItemFields = { title, body, type, status, priority: priority || null, by: by || null, due: due || null, planId: planId || null };
      const number = await provider.create(repo, fields, labels);
      const actual = await getItem(repo, number);
      if (!matches(actual, fields)) throw new AppError(`写入后核对失败：#${number} 和提交的内容不一致`);
      return toTask(actual);
    },

    async update(repo: string, number: number, input: TaskChanges, { ifUpdated, takeover = true }: { ifUpdated?: string | null; takeover?: boolean } = {}) {
      const { title, body, priority, status, planId, by, type, repeat, remind, follow } = input;
      let { due } = input;
      need(title === undefined || (typeof title === 'string' && title.trim() && title.length <= 250), '标题无效');
      need(body === undefined || typeof body === 'string', '正文无效');
      need(priority === undefined || priority === null || PRIORITIES.includes(priority), '优先级无效');
      need(status === undefined || STATUSES.includes(status), '状态无效');
      need(by === undefined || by === null || ACTORS.includes(by), '执行人无效');
      need(type === undefined || TYPES.includes(type), '类型无效');
      need(due === undefined || due === null || isDate(due), '日期应为 YYYY-MM-DD');
      if (repeat) parseSpec(repeat);
      need(remind === undefined || remind === null || isTime(remind), '提醒时间应为 HH:MM');
      checkText(title, body, follow?.state);
      const labels = await provider.writable(repo);
      const item = await fresh(repo, number, ifUpdated);
      need(status === undefined || item.state === 'open', `#${number} 已完成，先重新打开`);
      need(!follow || item.trusted !== false, `#${number} 是别人提的，不能设跟进；请新建一条自己的待办来跟进`);
      if (status === 'doing' && !takeover && item.status === 'doing') {
        throw conflict(`#${number} 已在进行中，可能有别的会话在做；确认接手再加 force`);
      }

      let nextBody: string | undefined;
      // 清除日期时，挂在日期上的重复和提醒一起清除；跟进不依赖日期，留着。
      if (body !== undefined || repeat !== undefined || remind !== undefined || follow !== undefined || due === null) {
        const current = metaOf(item);
        const meta: Meta = { ...current };
        if (due === null) {
          delete meta.repeat;
          delete meta.remind;
        }
        if (repeat === null) delete meta.repeat;
        else if (repeat) {
          const date = due ?? item.due;
          need(date, '设置重复要先添加日期');
          meta.repeat = buildRepeat(repeat, date);
          if (meta.repeat.anchor !== item.due) due = meta.repeat.anchor;
        }
        if (remind === null) delete meta.remind;
        else if (remind) {
          need(due ?? item.due, '设置提醒要先添加日期');
          meta.remind = remind;
        }
        if (follow === null) delete meta.follow;
        else if (follow) meta.follow = buildFollow(follow, meta.follow, today());
        need(!(meta.repeat && meta.follow), NO_REPEAT_FOLLOW);
        const full = joinBody(splitBody(body ?? item.body).body, meta);
        // 没有标记、也没改正文时不碰它。
        if (body !== undefined || ((current || repeat || remind || follow) && full !== item.body)) nextBody = full;
      }
      if (planId) await getPlan(repo, planId);
      const changes = defined<ItemChanges>({ title: title?.trim(), body: nextBody, due, planId, status, priority, by, type });
      return toTask(Object.keys(changes).length ? await save(repo, item, changes, labels) : item);
    },

    async close(repo: string, number: number, { wontdo = false, ifUpdated }: { wontdo?: boolean; ifUpdated?: string | null } = {}): Promise<Outcome> {
      const labels = await provider.writable(repo);
      const item = await fresh(repo, number, ifUpdated);
      if (!wontdo && item.state === 'open' && metaOf(item)?.repeat) return roll(repo, item, labels);
      return toTask(await save(repo, item, { state: 'closed', status: null, wontdo }, labels));
    },

    /** 跳过重复待办的这一次。 */
    async skip(repo: string, number: number, { ifUpdated }: { ifUpdated?: string | null } = {}) {
      const labels = await provider.writable(repo);
      const item = await fresh(repo, number, ifUpdated);
      need(item.state === 'open' && metaOf(item)?.repeat, `#${number} 不是进行中的重复待办`);
      return roll(repo, item, labels, { skipped: true });
    },

    /** 记一次跟进结果。先更新标记再写备注；备注失败只提醒，不能让人重试整个操作。 */
    async followed(repo: string, number: number, { result, state, text, final }: { result: FollowResult; state?: string; text?: string; final?: boolean }): Promise<Outcome> {
      const detail = String(text ?? '').trim();
      need(detail.length <= 20_000, '说明太长');
      checkText(state, detail);
      const labels = await provider.writable(repo);
      const item = await getItem(repo, number);
      const meta = metaOf(item);
      need(item.state === 'open', `#${number} 已完成，不再跟进`);
      need(meta?.follow, `#${number} 没有设置跟进`);
      const { follow, duplicate } = recordFollow(meta.follow, { result, state, reason: detail || undefined, final },
        { today: today(), now: now() });
      if (duplicate) return { ...toTask(item), followed: { duplicate, warning: null } };

      const body = joinBody(splitBody(item.body).body, { ...meta, follow });
      const saved = await save(repo, item, { body }, labels, '的跟进没有更新');
      if (result !== 'changed') return { ...toTask(saved), followed: { duplicate, warning: null } };

      const before = meta.follow!.state;
      const head = before && before !== follow.state ? `跟进：${before} → ${follow.state}` : `跟进：${follow.state}`;
      const note = detail ? `${head}\n\n${detail}` : head;
      let warning: string | null = null;
      try {
        await provider.addComment(repo, number, `${note}\n\n${AI_MARK}`);
      } catch {
        warning = `状态已更新，但备注没有写上，请用 note 补写：${note}`;
      }
      return { ...toTask(await getItem(repo, number).catch(() => saved)), followed: { duplicate, warning } };
    },

    /** 撤销一次完成或跳过；期间在别处改过就拒绝。 */
    async unroll(repo: string, number: number, restore: Restore) {
      const labels = await provider.writable(repo);
      const item = await getItem(repo, number);
      if (item.updated !== restore.after || !sameText(item.body, restore.afterBody)) {
        throw conflict(`#${number} 在别处改过了，没有撤销`);
      }
      const restored = await save(repo, item, { body: restore.body, due: restore.due }, labels, '没有恢复');
      if (restored.status !== restore.status) await save(repo, restored, { status: restore.status || null }, labels);
      if (restore.commentId) await provider.removeComment(repo, restore.commentId);
      return toTask(await getItem(repo, number));
    },

    async reopen(repo: string, number: number, { status = 'ready', ifUpdated }: { status?: Status; ifUpdated?: string | null } = {}) {
      need(STATUSES.includes(status), '状态无效');
      const labels = await provider.writable(repo);
      const item = await fresh(repo, number, ifUpdated);
      return toTask(await save(repo, item, { state: 'open', status, wontdo: false }, labels));
    },

    /** 勾选或取消正文里的第 index 个勾选项（从 0 起）。 */
    async check(repo: string, number: number, { index, checked, expect }: { index: number; checked: boolean; expect?: string }) {
      need(Number.isInteger(index) && index >= 0 && typeof checked === 'boolean', '勾选项无效');
      const labels = await provider.writable(repo);
      const item = await getItem(repo, number);
      const line = checklist(item.body)[index];
      if (!line) throw conflict(`#${number} 没有第 ${index + 1} 个勾选项`);
      if (typeof expect === 'string' && line.text.trim() !== expect.trim()) {
        throw conflict(`#${number} 的勾选项在别处改过了`);
      }
      if (line.checked === checked) return toTask(item);
      const lines = item.body.split('\n');
      lines[line.line] = lines[line.line]!.replace(/\[[ xX]\]/, checked ? '[x]' : '[ ]');
      return toTask(await save(repo, item, { body: lines.join('\n') }, labels, '勾选项没有更新'));
    },

    async note(repo: string, number: number, text: string, { ai = false } = {}) {
      need(typeof text === 'string' && text.trim(), '备注不能为空');
      need(text.length <= 20_000, '备注太长');
      checkText(text);
      await provider.writable(repo);
      await getItem(repo, number);
      const body = ai ? `${text.trim()}\n\n${AI_MARK}` : text.trim();
      const id = await provider.addComment(repo, number, body);
      if (!(await provider.comments(repo, number)).some((c) => c.id === id && sameText(c.body, body))) {
        throw new AppError(`写入后核对失败：#${number} 的备注没有保存`);
      }
    },

    /** 每条待办只保留一条 AI 结果评论。 */
    async report(repo: string, number: number, text: string) {
      need(typeof text === 'string' && text.trim(), '结果不能为空');
      checkText(text);
      await provider.writable(repo);
      await getItem(repo, number);
      const body = `${REPORT_MARK}\n${text.trim()}`;
      const mine = (await provider.comments(repo, number)).find(isReport);
      if (mine) await provider.editComment(repo, mine.id, body);
      else await provider.addComment(repo, number, body);
      const after = (await provider.comments(repo, number)).filter(isReport);
      if (after.length !== 1 || !sameText(after[0]!.body, body)) throw new AppError(`写入后核对失败：#${number} 的结果评论不一致`);
    },

    async createPlan(repo: string, input: PlanInput) {
      await provider.writable(repo);
      const fields = planFields(input);
      need(fields.title, '方案需要标题');
      need(!(await provider.plans(repo)).some((p) => p.title === fields.title), `已有同名方案「${fields.title}」`);
      return verifyPlan(repo, await provider.createPlan(repo, fields), fields);
    },

    async updatePlan(repo: string, id: number, input: PlanInput) {
      await provider.writable(repo);
      await getPlan(repo, id);
      const fields = planFields(input);
      need(Object.keys(fields).length, '没有要改的内容');
      await provider.savePlan(repo, id, fields);
      return verifyPlan(repo, id, fields);
    },
  };
}
