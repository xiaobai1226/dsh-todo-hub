// 给 AI 用的两个工具，和页面走同一套操作。服务器、令牌和准备仓库只能在页面上做。
import { realpath } from 'node:fs/promises';
import { sep } from 'node:path';
import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
import type { ActionResult, CreateInput, PlanInput, TaskChanges } from '../shared/api.ts';
import { fileSize } from '../shared/constants.ts';
import { weekdayOf } from '../shared/dates.ts';
import type {
  Actor, Asset, Bucket, FollowResult, FollowSpec, OverviewData, Plan, Priority, Project, RepeatSpec, RepeatUnit,
  Status, Task, TaskType,
} from '../shared/types.ts';
import { locateProject } from './board.ts';
import { ADJUST_MAX, BRIEF_STEPS, FOCUS_MAX, refKey, weekOf } from './brief.ts';
import { badRequest, messageOf, need } from './errors.ts';
import { describeFollow, followSection, PATROL_STEPS, RESULTS } from './follow.ts';
import { describeRepeat } from './repeat.ts';
import type { Service } from './service.ts';

/** 工具调用时的上下文，只用到会话。 */
type Exec = Parameters<ToolDefinition['execute']>[1];
export type CwdOf = (exec: Exec) => string | null;

/** 两个工具的参数。由模型填写，取值在用到时检查。 */
interface Args {
  view?: string;
  project?: string;
  number?: number;
  status?: string;
  query?: string;
  plan?: string;
  action?: string;
  title?: string;
  body?: string;
  focus?: { project?: string }[];
  adjust?: { project?: string }[];
  routine?: string;
  review?: string;
  due?: string;
  repeat?: RepeatUnit | 'none';
  every?: number;
  days?: number[];
  remind?: string;
  follow_every?: number;
  follow_until?: string;
  follow_state?: string;
  result?: FollowResult;
  final?: boolean;
  priority?: Priority;
  by?: Actor;
  type?: TaskType;
  state?: 'open' | 'closed';
  item?: number;
  checked?: boolean;
  force?: boolean;
}

type Names = Map<string, string>;

const STATUS_TEXT: Record<string, string> = { idea: '想法', ready: '待办', '': '待办', doing: '进行中', review: '待验收', blocked: '受阻', done: '已完成', wontdo: '不做' };
const ACTOR_TEXT: Record<string, string> = { me: '你做', ai: 'AI 做', both: 'AI 起草' };
const BUCKET_TEXT: Record<Bucket, string> = { overdue: '逾期', today: '今天到期', doing: '进行中', review: '待验收', upcoming: '接下来 7 天' };
const BUCKET_ENTRIES = Object.entries(BUCKET_TEXT) as [Bucket, string][];
/** 让 AI 照抄的项目写法：一般是 owner/repo，几个来源里有同名仓库时用项目 id。 */
const projectRefs = (projects: { id: string; repo: string }[]) => new Map(projects.map((p) => [p.id,
  projects.some((x) => x !== p && x.repo.toLowerCase() === p.repo.toLowerCase()) ? p.id : p.repo]));

const LIMIT = 100;
// 写简报时带上正文的条数和每条的长度。
const BODY_TASKS = 15;
const BODY_CHARS = 3000;

const real = (path: string) => realpath(path).catch(() => path);

/** 读的时候传这些表示不按项目筛选。 */
const EVERY = ['全部', 'all'];

/** project 参数可以是名称、id 或 owner/repo；省略时按会话目录找。 */
export async function resolveProject(projects: Project[], ref: string | null | undefined, cwd?: string | null): Promise<Project> {
  const enabled = projects.filter((p) => p.enabled !== false);
  const list = () => enabled.map((p) => `${p.name}（${p.repo}）`).join('、') || '还没有配置项目';
  if (ref) {
    const wanted = String(ref).toLowerCase();
    const found = enabled.filter((p) => [p.id, p.name, p.repo].some((v) => v.toLowerCase() === wanted));
    need(found.length === 1, `${found.length ? '有多个同名项目或仓库，请改用不重复的项目名称' : `没有项目「${ref}」`}。可选：${list()}`);
    return found[0]!;
  }
  if (cwd) {
    const current = await real(cwd);
    let best: { project: Project; length: number } | null = null;
    for (const project of enabled) {
      if (!project.workspace) continue;
      const root = await real(project.workspace);
      if ((current === root || current.startsWith(root + sep)) && root.length > (best?.length ?? 0)) {
        best = { project, length: root.length };
      }
    }
    if (best) return best.project;
  }
  throw badRequest(`无法从当前目录判断项目，请指定 project；用户没说放哪里时，先问放收件箱还是哪个项目，不要猜。可选：${list()}`);
}

/** 读取范围。null 表示全部项目；都没指定时，只有 list 按会话目录收窄。 */
async function scopeOf(projects: Project[], view: string, ref: string | undefined, cwd: string | null): Promise<Project | null> {
  if (ref) {
    const wanted = String(ref).toLowerCase();
    const named = projects.some((p) => p.enabled !== false && [p.id, p.name, p.repo].some((v) => v.toLowerCase() === wanted));
    return !named && EVERY.includes(wanted) ? null : resolveProject(projects, ref);
  }
  if (view !== 'list' || !cwd) return null;
  // 这里唯一会抛的是「判断不出项目」，读列表时退回全部即可。
  return resolveProject(projects, null, cwd).catch(() => null);
}

function line(task: Task, names: Names) {
  const parts = [`#${task.number} ${task.title}`, names.get(task.projectId), STATUS_TEXT[task.status] ?? task.status];
  if (task.priority) parts.push(task.priority);
  if (task.due) parts.push(`截止 ${task.due}`);
  if (task.repeat) parts.push(describeRepeat(task.repeat));
  if (task.remind) parts.push(`提醒 ${task.remind}`);
  if (task.follow) parts.push(describeFollow(task.follow));
  if (task.by) parts.push(ACTOR_TEXT[task.by] ?? task.by);
  if (task.plan) parts.push(`方案：${task.plan.title}`);
  if (task.checklist?.total) parts.push(`步骤 ${task.checklist.done}/${task.checklist.total}`);
  return `- ${parts.filter(Boolean).join(' · ')}`;
}

const fileList = (assets: Asset[] | undefined) => (assets?.length ? [`附件：${assets.map((a) => `${a.name}（${fileSize(a.size)}）`).join('、')}`] : []);

function problems(data: OverviewData) {
  return data.projects.filter((p) => p.error || !p.ready)
    .map((p) => `！${p.name}：${p.error ? `读取失败（${p.error}）` : '仓库还没准备好，只能查看'}`);
}

function planLine(plan: Plan, names: Names) {
  return `- ${names.get(plan.projectId)} / ${plan.title} ${plan.done}/${plan.total}`
    + `${plan.due ? ` · 截止 ${plan.due}` : ''}${plan.state === 'open' ? '' : ' · 已关闭'}`
    + `${plan.next ? ` · 下一步 #${plan.next.number} ${plan.next.title}` : ''}`;
}

type Loaded = OverviewData & { stale: string | null };

export function createTools(service: Service, cwdOf: CwdOf): ToolDefinition[] {
  async function data(): Promise<Loaded> {
    const result = await service.overview({ fresh: true });
    need(result.data, result.error ?? '读不到数据');
    need(result.data.configured, '还没有配置项目。请让用户打开左侧「待办」页面完成设置。');
    const stale = result.stale ? `！连不上服务器，以下是 ${new Date(result.fetchedAt!).toISOString()} 的数据：${result.error}` : null;
    return { ...result.data, stale };
  }

  const PATROL_TEXT: Record<string, string> = {
    off: '每日巡查没有打开，不会自动查。请让用户在「待办 → 设置 → 每天自动做」打开。',
    paused: '每日巡查已暂停，不会自动查。请让用户在「待办 → 设置 → 每天自动做」打开。',
    archived: '每日巡查的会话已归档，不会自动查。请让用户在「待办 → 设置 → 每天自动做」重新打开。',
  };
  /** 设了跟进但没人去查时提醒一句。 */
  async function patrolHint() {
    const state = (await service.getDaily().catch(() => null))?.patrol.state;
    const hint = state ? PATROL_TEXT[state] : undefined;
    return hint ? [`！${hint}`] : [];
  }

  /** 今天该查的，带查法和步骤。只用刚读到的数据，旧数据会漏查或重复查。 */
  async function followText(all: Loaded, names: Names, wanted: (task: { projectId: string }) => boolean) {
    need(!all.stale, `${all.stale}。这次不能巡查，稍后再试。`);
    const following = all.tasks.filter((t) => wanted(t) && t.state === 'open' && t.follow);
    const due = following.filter((t) => all.follow.due.includes(t.key));
    const rest = following.filter((t) => !due.includes(t));
    const out: string[] = [];
    if (due.length) out.push(PATROL_STEPS, `\n今天要查（${due.length}）`);
    else out.push(following.length ? '今天没有要查的，回一句说明即可。' : '没有设置跟进的待办，回一句说明即可。');
    const refs = projectRefs(all.projects);
    for (const task of due) {
      out.push(`\n${line(task, names)}`, `project：${refs.get(task.projectId)}`);
      try {
        const { body } = await service.detail(task.projectId, task.number);
        const section = followSection(body);
        out.push(section ? `去哪查：\n${section}`
          : `正文没有「## 跟进」一节，按正文判断去哪查；判断不了就记 failed，说明缺少查法。正文：\n${body.slice(0, 4000) || '（没有正文）'}`);
      } catch (error) {
        out.push(`正文读取失败（${messageOf(error)}），这条记为没查成。`);
      }
    }
    if (rest.length) out.push(`\n今天不用查（${rest.length}）`, ...rest.map((t) => line(t, names)));
    return out;
  }

  async function readText(args: Args, exec: Exec): Promise<string> {
    const view = args.view ?? 'today';
    const projects = (await service.readSettings()).projects;
    if (view === 'task') {
      const project = await resolveProject(projects, args.project, cwdOf(exec));
      const task = await service.detail(project.id, args.number!);
      return [
        line(task, new Map([[project.id, project.name]])),
        task.url ?? '',
        '', task.body || '（没有正文）',
        ...task.items.length ? ['', `勾选项：${task.items.map((i) => `${i.index + 1}.${i.checked ? '✓' : '○'} ${i.text}`).join('；')}`] : [],
        ...fileList(task.assets),
        ...task.comments.flatMap((c) => ['', `--- ${c.report ? 'AI 结果' : c.roll ? '完成记录' : c.ai ? 'AI 备注' : c.author} ${c.created ?? ''}`, c.body, ...fileList(c.assets)]),
      ].join('\n');
    }
    const all = await data();
    const names = new Map(all.projects.map((p) => [p.id, p.name]));
    const scope = await scopeOf(projects, view, args.project, cwdOf(exec));
    const only = scope?.id ?? null;
    const wanted = (task: { projectId: string }) => !only || task.projectId === only;
    const out: string[] = [];
    if (all.stale) out.push(all.stale);
    if (view === 'brief') {
      out.push(...await briefText(all, names));
    } else if (view === 'projects') {
      out.push(...all.projects.map((p) => `- ${p.name} · ${p.repo} · ${p.workspace || '未关联本机目录'}${p.ready ? '' : ' · 未准备'}`));
    } else if (view === 'plans') {
      const plans = all.plans.filter((p) => wanted({ projectId: p.projectId }));
      out.push(plans.length ? plans.map((p) => planLine(p, names)).join('\n') : '没有方案');
    } else if (view === 'follow') {
      out.push(...await followText(all, names, wanted));
    } else if (view === 'today') {
      const byKey = new Map(all.tasks.map((t) => [t.key, t]));
      out.push(`${all.today} 的待办`);
      const changed = (all.follow?.changed ?? []).map((key) => byKey.get(key)!).filter(wanted);
      if (changed.length) out.push(`\n跟进有变化（${changed.length}）`, ...changed.map((t) => line(t, names)));
      for (const [name, label] of BUCKET_ENTRIES) {
        const tasks = all.buckets[name].map((key) => byKey.get(key)!).filter(wanted);
        if (tasks.length) out.push(`\n${label}（${tasks.length}）`, ...tasks.map((t) => line(t, names)));
      }
      const undated = all.tasks.filter((t) => wanted(t) && t.state === 'open' && t.status !== 'idea' && !t.due).length;
      if (undated) out.push(`\n另有 ${undated} 条未完成的没有安排日期（view=list 查看）`);
      const plans = all.plans.filter((p) => p.state === 'open' && wanted({ projectId: p.projectId }));
      if (plans.length) out.push('\n方案进度', ...plans.map((p) => planLine(p, names)));
    } else {
      need(view === 'list', '不认识的 view');
      const query = String(args.query ?? '').trim().toLowerCase();
      const status = args.status ?? 'open';
      const plan = args.plan ? String(args.plan).trim() : null;
      const range = !scope ? '全部项目' : args.project ? scope.name : `${scope.name}（按当前目录，看全部传 project=all）`;
      need(!plan || all.plans.some((p) => p.title === plan && wanted({ projectId: p.projectId })), `没有方案「${plan}」，查找范围：${range}`);
      const tasks = all.tasks.filter((t) => wanted(t)
        && (status === 'all' || (status === 'open' ? t.state === 'open'
          : status === 'ready' ? t.state === 'open' && ['', 'ready'].includes(t.status) : t.status === status))
        && (!query || t.title.toLowerCase().includes(query)) && (!plan || t.plan?.title === plan));
      out.push(`范围：${range} · ${tasks.length} 条`, ...tasks.slice(0, LIMIT).map((t) => line(t, names)));
      if (tasks.length > LIMIT) out.push(`只列出前 ${LIMIT} 条，请用 project、status、plan 或 query 缩小范围`);
    }
    out.push(...problems(all));
    return out.join('\n');
  }

  /** 写简报要看的东西：步骤、今天的分组和正文、上一份重点做完没有。 */
  async function briefText(all: Loaded, names: Names) {
    need(!all.stale, `${all.stale}。这次不生成简报，稍后再试。`);
    const last = await service.lastBrief();
    const byKey = new Map(all.tasks.map((t) => [t.key, t]));
    const sunday = weekdayOf(all.today) === 7;
    const out = [BRIEF_STEPS, `\n今天是 ${all.today}（周${'一二三四五六日'[weekdayOf(all.today) - 1]}）`];
    for (const [name, label] of BUCKET_ENTRIES) {
      const tasks = all.buckets[name].map((key) => byKey.get(key)!);
      if (tasks.length) out.push(`\n${label}（${tasks.length}）`, ...tasks.map((t) => line(t, names)));
    }
    const refs = projectRefs(all.projects);
    const wanted = [...all.buckets.overdue, ...all.buckets.today, ...all.buckets.doing].slice(0, BODY_TASKS);
    if (wanted.length) out.push('\n这些待办的正文（project 照抄）');
    for (const key of wanted) {
      const task = byKey.get(key)!;
      out.push(`\n### project=${refs.get(task.projectId)} number=${task.number} ${task.title}`);
      try {
        const { body } = await service.detail(task.projectId, task.number);
        out.push(body ? body.slice(0, BODY_CHARS) : '（没有正文）');
      } catch (error) {
        out.push(`（正文读取失败：${messageOf(error)}）`);
      }
    }
    // 当天重写时，要对照的仍是前一份。
    const before = last?.date === all.today ? last.prev : last;
    if (before?.focus?.length) {
      out.push(`\n上一份简报（${before.date}）的重点`, ...before.focus.map((item) => {
        const task = byKey.get(`${locateProject(all.projects, item)?.id}#${item.number}`);
        return `- ${refKey(item)} ${task ? `${task.title}：${task.state === 'open' ? '还没完成' : '已完成'}` : '（找不到了）'}`;
      }));
    }
    if (sunday) {
      const done = all.tasks.filter((t) => t.state !== 'open' && t.status === 'done' && t.closed! >= weekOf(all.today));
      out.push(`\n本周完成（${done.length}）`, ...done.map((t) => line(t, names)));
    }
    const plans = all.plans.filter((p) => p.state === 'open');
    if (plans.length) out.push('\n方案进度', ...plans.map((p) => planLine(p, names)));
    return out;
  }

  async function writeText(args: Args, exec: Exec): Promise<string> {
    const projects = (await service.readSettings()).projects;
    if (args.action === 'brief') {
      // 简报跨项目，每一条自己带 project，不按目录判断。
      const enabled = projects.filter((p) => p.enabled !== false);
      const byRef = new Map<string, Project>();
      for (const ref of [...args.focus ?? [], ...args.adjust ?? []].map((item) => item?.project)) {
        need(ref, 'focus 和 adjust 的每一条都要有 project');
        byRef.set(ref, await resolveProject(enabled, ref));
      }
      const { brief } = await service.saveBrief(args, (_, ref) => byRef.get(ref)!);
      return `今日简报已保存：重点 ${brief.focus.length} 条，建议调整 ${brief.adjust.length} 条。用户在「待办 → 今天」里看。`;
    }
    const project = await resolveProject(projects, args.project, cwdOf(exec));
    const names = new Map([[project.id, project.name]]);
    const base = { projectId: project.id };
    const numbered = () => {
      need(Number.isInteger(args.number) && args.number! > 0, '这个操作需要 number');
      return { ...base, number: args.number! };
    };
    const planId = async (title: string | undefined) => {
      if (title === undefined) return undefined;
      if (title === '') return null;
      const all = await data();
      const found = all.plans.find((p) => p.projectId === project.id && (p.title === title || String(p.id) === title));
      need(found, `「${project.name}」里没有方案「${title}」`);
      return found.id;
    };
    const done = (result: ActionResult, verb: string) => {
      if (!result.task) return `${verb}（${project.name}）`;
      const { roll } = result;
      const head = roll ? `${roll.skipped ? '已跳过' : '已完成'} ${roll.from} 这次，下次 ${roll.to}（重复待办保持打开）` : verb;
      return [head, line(result.task, names), ...roll?.warning ? [`！${roll.warning}`] : []].join('\n');
    };
    /** repeat 为 none 表示取消；省略表示不改。 */
    const repeatOf = (): RepeatSpec | null | undefined => {
      if (args.repeat === undefined) {
        need(args.every === undefined && args.days === undefined, 'every 和 days 要和 repeat 一起给');
        return undefined;
      }
      return args.repeat === 'none' ? null : { unit: args.repeat, every: args.every ?? 1, days: args.days };
    };
    /** follow_every 为 0 表示取消；都省略表示不改。 */
    const followOf = (): FollowSpec | null | undefined => {
      if (args.follow_every === 0) return null;
      const spec: FollowSpec = {};
      if (args.follow_every !== undefined) spec.every = args.follow_every;
      if (args.follow_until !== undefined) spec.until = args.follow_until || null;
      if (args.follow_state !== undefined) spec.state = args.follow_state;
      return Object.keys(spec).length ? spec : undefined;
    };
    const withHint = async (text: string, follow: FollowSpec | null | undefined) => (follow ? [text, ...await patrolHint()].join('\n') : text);

    switch (args.action) {
      case 'create': {
        const title = String(args.title ?? '').trim();
        need(title, 'create 需要 title');
        if (!args.force) {
          const same = (await data()).tasks.find((t) => t.projectId === project.id && t.state === 'open' && t.title.trim() === title);
          need(!same, `已有同名未完成待办 #${same?.number}。补充信息用 note；确实要新建再加 force。`);
        }
        const follow = followOf() ?? undefined;
        const input: CreateInput = {
          title, body: args.body ?? '', type: args.type ?? 'task', priority: args.priority,
          status: (args.status ?? 'ready') as Status, by: args.by, due: args.due || undefined, planId: await planId(args.plan),
          repeat: repeatOf() ?? undefined, remind: args.remind && args.remind !== 'none' ? args.remind : undefined, follow,
        };
        return withHint(done(await service.act({ ...base, action: 'create', input }), '已新建'), follow);
      }
      case 'edit': {
        const changes: TaskChanges = {};
        const fields = changes as Record<string, unknown>;
        for (const name of ['title', 'body', 'priority', 'by', 'type', 'status'] as const) if (args[name] !== undefined) fields[name] = args[name];
        if (args.due !== undefined) changes.due = args.due || null;
        const repeat = repeatOf();
        if (repeat !== undefined) changes.repeat = repeat;
        if (args.remind !== undefined) changes.remind = args.remind === 'none' || args.remind === '' ? null : args.remind;
        if (args.plan !== undefined) changes.planId = await planId(args.plan);
        const follow = followOf();
        if (follow !== undefined) changes.follow = follow;
        need(Object.keys(changes).length, 'edit 没有要改的字段');
        return withHint(done(await service.act({ ...numbered(), action: 'update', changes, takeover: args.force === true }), '已修改'), follow);
      }
      case 'followed': {
        need(RESULTS.includes(args.result!), 'followed 需要 result：same、changed 或 failed');
        const outcome = await service.act({ ...numbered(), action: 'followed', result: args.result!, state: args.follow_state, text: args.body, final: args.final === true });
        const { duplicate, warning } = outcome.followed!;
        return [done(outcome, duplicate ? '今天已经记过同样的结果，没有重复写' : '已记录'), ...warning ? [`！${warning}`] : []].join('\n');
      }
      case 'status':
        need(args.status, 'status 操作需要 status');
        return done(await service.act({ ...numbered(), action: 'update', changes: { status: args.status as Status }, takeover: args.force === true }), '状态已改');
      case 'done': return done(await service.act({ ...numbered(), action: 'done' }), '已标记完成');
      case 'skip': return done(await service.act({ ...numbered(), action: 'skip' }), '已跳过');
      case 'wontdo': return done(await service.act({ ...numbered(), action: 'wontdo' }), '已标记不做');
      case 'reopen': return done(await service.act({ ...numbered(), action: 'reopen', status: args.status as Status | undefined }), '已重新打开');
      case 'check':
        need(Number.isInteger(args.item) && args.item! > 0, 'check 需要 item（第几个勾选项）');
        return done(await service.act({ ...numbered(), action: 'check', index: args.item! - 1, checked: args.checked !== false }), '勾选项已更新');
      case 'note': return done(await service.act({ ...numbered(), action: 'note', text: args.body!, ai: true }), `已给 #${args.number} 加备注`);
      case 'report': return done(await service.act({ ...numbered(), action: 'report', text: args.body! }), `#${args.number} 的结果已写入`);
      case 'plan_create': {
        const { plan } = await service.act({ ...base, action: 'createPlan', input: { title: args.title, description: args.body, due: args.due || undefined } });
        return `已新建方案「${plan!.title}」（${project.name}）`;
      }
      case 'plan_edit': {
        need(args.plan, 'plan_edit 需要 plan（现在的方案标题）');
        const input: PlanInput = {};
        if (args.title !== undefined) input.title = args.title;
        if (args.body !== undefined) input.description = args.body;
        if (args.due) input.due = args.due;
        if (args.state !== undefined) input.state = args.state;
        const { plan } = await service.act({ ...base, action: 'updatePlan', planId: (await planId(args.plan))!, input });
        return `已修改方案「${plan!.title}」（${project.name}）`;
      }
      default: throw badRequest('不支持的 action');
    }
  }

  const string = (description: string, extra?: { enum: readonly string[] }) => ({ type: 'string' as const, description, ...extra });
  const integer = (description: string) => ({ type: 'integer' as const, description });
  const boolean = (description: string) => ({ type: 'boolean' as const, description });
  const tool = (
    name: string, description: string, properties: Record<string, object>, required: string[],
    run: (args: Args, exec: Exec) => Promise<string>, readOnly: boolean,
  ): ToolDefinition => ({
    name,
    description,
    parameters: { type: 'object', additionalProperties: false, properties, required },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { text: { type: 'string' } }, required: ['text'] },
      render: (_args: unknown, value: unknown) => [{ type: 'text' as const, text: (value as { text: string }).text }],
    },
    ...(readOnly ? { isConcurrencySafe: () => true } : {}),
    async execute(args: unknown, exec: Exec) {
      need(args && typeof args === 'object', '参数无效');
      return { text: await run(args as Args, exec) };
    },
  });

  const ref = { project: string('项目名称或 owner/repo'), number: integer('待办编号') };
  const items = (description: string, extra: Record<string, object>, required: string[]) => ({
    type: 'array', description,
    items: { type: 'object', additionalProperties: false, properties: { ...ref, ...extra }, required: ['project', 'number', ...required] },
  });

  const project = string('项目名称或 owner/repo；个人事项用“收件箱”。省略时按会话目录判断');
  return [
    tool('todo_hub_read',
      '读用户的长期待办（「待办」页面的同一份数据，存在 Gitea 或 GitHub 工单里；和单次会话的 todo_write 执行清单无关）。'
      + '用户问今天做什么、进度到哪、有哪些需求或 bug、做 #N 时使用。'
      + '给用户出跨天的执行、运营或推广方案前，先用 view=today 和 view=plans 查有没有相关的已有方案；有就在它的基础上调整，不另起一份。',
      {
        view: string('today 今天（默认）/ list 列表 / task 单条详情 / plans 方案进度 / projects 项目 / follow 今天要跟进的外部进度和巡查步骤 / brief 写今日简报要看的内容和步骤',
          { enum: ['today', 'list', 'task', 'plans', 'projects', 'follow', 'brief'] }),
        project: string('项目名称或 owner/repo；个人事项用“收件箱”。省略时：view=task 和 list 按会话目录判断（list 判断不出就列全部），其他跨项目；传 all 不筛选'),
        number: integer('view=task 时的编号'),
        status: string('view=list 时筛选，默认 open', { enum: ['open', 'ready', 'doing', 'review', 'blocked', 'idea', 'done', 'all'] }),
        query: string('view=list 时按标题搜索'),
        plan: string('view=list 时只看这个方案（填标题）；连同已完成的一起看用 status=all'),
      }, [], readText, true),
    tool('todo_hub_write',
      '改用户的长期待办。用户要求记录、改期、完成，或开发中回写进度时使用。'
      + '用户要求记录、开发或验收时直接写，不用先复述确认；这只限本工具，推送、PR、合并、发版不在内。'
      + '待办只用 todo_hub_read / todo_hub_write 读写，不要改用命令行或接口。'
      + '待办里已有的事有进展、做完、受阻或改期时当场回写，不用等用户提醒。'
      + '事情要跨好几天，或有步骤需要用户亲自做，而待办里还没有时，在回复末尾问一句要不要放进待办，用户同意才建；'
      + '同一件事只问一次；当场能做完的不问，定时任务和子代理里不问。'
      + '开发（做 #N）、验收、把反馈整理成需求或缺陷、准备版本前，先加载 todo-hub skill。'
      + '发帖、私信等用户本人做的事，只有用户确认或有可查证据才能 done。'
      + '重复待办 done 后不关闭，日期自动移到下一次，不要重复调用。'
      + '等外部结果的事（审核、申诉、工单回复）用 follow_every 设跟进，并在正文写「## 跟进」一节，说明去哪查、什么算变化；'
      + '由每日巡查统一去查，不要为它另建定时任务。'
      + 'plan_create、plan_edit 和批量新建要用户明确要求。正文和备注里不要写密码、令牌、本机完整路径。'
      + 'brief 保存今日简报，先用 todo_hub_read（view=brief）取步骤。',
      {
        action: string('操作；followed 是记一次跟进结果；brief 是保存今日简报', { enum: ['create', 'edit', 'status', 'check', 'note', 'report', 'done', 'skip', 'wontdo', 'reopen', 'followed', 'plan_create', 'plan_edit', 'brief'] }),
        project,
        number: integer('待办编号'),
        title: string('create / edit / plan_create / plan_edit 的标题'),
        body: string('create/edit 的正文（步骤写成 "- [ ] …"）；note 的备注；report 的结果（每条待办只保留一份）；followed 查到了什么或没查成的原因；方案说明'),
        focus: items(`brief：今天的重点，最多 ${FOCUS_MAX} 条`, {
          reason: string('为什么排今天，一句'), step: string('第一步做什么，一句'), copy: string('可直接复制的文案'),
        }, ['reason']),
        adjust: items(`brief：建议改期或不做，最多 ${ADJUST_MAX} 条；to 和 wontdo 二选一`, {
          to: string('建议改到 YYYY-MM-DD'), wontdo: boolean('建议不做'), reason: string('理由，一句'),
        }, ['reason']),
        routine: string('brief：每天例行今天要看什么'),
        review: string('brief：周复盘，只在周日写'),
        due: string('截止日期 YYYY-MM-DD；edit 时传空字符串清除'),
        repeat: string('create/edit：重复单位，需要有截止日期；none 取消重复。skip 跳过这次，wontdo 结束重复', { enum: ['day', 'week', 'month', 'year', 'none'] }),
        every: integer('重复间隔，默认 1；例如 repeat=month、every=3 是每 3 个月'),
        days: { type: 'array', items: { type: 'integer' }, description: '按周重复时的星期（1 周一到 7 周日），或按月重复时的日期（1–31），可多个' },
        remind: string('create/edit：到日期当天几点在用户电脑上弹通知，HH:MM；none 取消。需要有截止日期'),
        follow_every: integer('create/edit：每几天查一次外部结果，1–365，默认填 1（每天）；用户要求或对方限制查看频率才拉长；0 取消跟进。不需要截止日期，不能和重复同时用'),
        follow_until: string('create/edit：跟进到哪天为止 YYYY-MM-DD；空字符串表示不限期'),
        follow_state: string('外部进度的当前状态，一行，如「审核中」。create/edit 设初始状态；followed 有变化时必填'),
        result: string('followed：same 没变化 / changed 有变化 / failed 没查成', { enum: RESULTS }),
        final: boolean('followed：changed 且已有最终结果（如通过、被拒），停止跟进'),
        priority: string('优先级', { enum: ['P0', 'P1', 'P2', 'P3'] }),
        status: string('idea 想法 / ready 待办 / doing 进行中 / review 待验收 / blocked 受阻', { enum: ['idea', 'ready', 'doing', 'review', 'blocked'] }),
        by: string('谁来做：me 用户 / ai / both AI 起草用户发', { enum: ['me', 'ai', 'both'] }),
        type: string('类型', { enum: ['feature', 'bug', 'task'] }),
        plan: string('方案标题；edit 时传空字符串移出方案'),
        state: string('plan_edit 关闭或重开方案', { enum: ['open', 'closed'] }),
        item: integer('check：第几个勾选项，从 1 起'),
        checked: boolean('check：默认 true'),
        force: boolean('接手别的会话正在做的待办，或允许同名新建'),
      }, ['action'], writeText, false),
  ];
}
