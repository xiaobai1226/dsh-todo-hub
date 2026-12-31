// 前后台共用的数据类型。只放类型，不放运行代码。
// 外部数据（工单、配置文件、AI 参数）仍要在运行时检查，不能因为有类型就当它一定对。

/** 未完成待办的进度。 */
export type Status = 'idea' | 'ready' | 'doing' | 'review' | 'blocked';
/** 界面上显示的状态：没打进度标签是空字符串，已关闭的是 done 或 wontdo。 */
export type TaskStatus = Status | '' | 'done' | 'wontdo';
export type Priority = 'P0' | 'P1' | 'P2' | 'P3';
export type TaskType = 'feature' | 'bug' | 'task';
export type Actor = 'me' | 'ai' | 'both';
export type OpenState = 'open' | 'closed';

export type ErrorKind =
  | 'failed' | 'bad-request' | 'conflict' | 'network' | 'settings'
  | 'auth' | 'not-found' | 'not-ready' | 'unsupported' | 'no-workspace';

// ---------------------------------------------------------------- 重复和跟进
export type RepeatUnit = 'day' | 'week' | 'month' | 'year';

/** 设置重复时提交的内容。days：按周是 1–7，按月是 1–31。 */
export interface RepeatSpec {
  unit: RepeatUnit;
  every?: number;
  days?: number[] | null;
}

/** 页面和 AI 看到的重复规则。 */
export interface Repeat {
  every: number;
  unit: RepeatUnit;
  days: number[] | null;
}

export type FollowResult = 'same' | 'changed' | 'failed';
export type FollowNoticeKind = 'changed' | 'failed' | 'expired';
export type FollowEnd = 'final' | 'expired';

export interface Follow {
  every: number;
  next: string;
  until?: string;
  state?: string;
  last?: { at: string; result: FollowResult; reason?: string };
  fails?: number;
  notice?: { at: number; kind: FollowNoticeKind };
  ended?: FollowEnd;
}

/** 新设或修改跟进时提交的内容；until 为 null 表示不限期。 */
export interface FollowSpec {
  every?: number;
  until?: string | null;
  state?: string;
}

// ---------------------------------------------------------------- 待办
export interface PlanRef {
  id: number;
  title: string;
}

export interface Asset {
  id: number;
  name: string;
  size: number;
  created: string | null;
}

/** 来源适配层之上的待办，还没归到某个项目。 */
export interface RepoTask {
  number: number;
  title: string;
  state: OpenState;
  status: TaskStatus;
  priority: Priority | '';
  type: TaskType | '';
  by: Actor | '';
  due: string | null;
  remind: string | null;
  remindAt: number | null;
  plan: PlanRef | null;
  checklist: { done: number; total: number };
  repeat: Repeat | null;
  follow: Follow | null;
  updated: string | null;
  closed: string | null;
  closedAt: string | null;
  url: string | null;
}

export interface Task extends RepoTask {
  projectId: string;
  /** `项目id#编号`，页面里唯一。 */
  key: string;
}

export interface ChecklistItem {
  index: number;
  checked: boolean;
  text: string;
}

export interface TaskComment {
  id: number;
  body: string;
  author: string;
  created: string | null;
  assets: Asset[];
  /** AI 结果评论，每条待办只有一条。 */
  report: boolean;
  /** 重复待办的完成记录。 */
  roll: boolean;
  ai: boolean;
}

export interface TaskDetail extends Task {
  body: string;
  items: ChecklistItem[];
  comments: TaskComment[];
  assets: Asset[];
}

// ---------------------------------------------------------------- 方案
export interface PlanData {
  id: number;
  title: string;
  description: string;
  state: OpenState;
  due: string | null;
}

export interface Plan extends PlanData {
  projectId: string;
  daysLeft: number | null;
  total: number;
  done: number;
  blocked: number;
  overdue: number;
  next: { key: string; number: number; title: string; due: string | null } | null;
}

// ---------------------------------------------------------------- 今日简报
export interface BriefRef {
  repo: string;
  /** 和收件箱不在同一个来源时才有。 */
  host?: string;
  number: number;
}

export interface BriefFocus extends BriefRef {
  reason: string;
  step?: string;
  copy?: string;
}

export interface BriefAdjust extends BriefRef {
  to?: string;
  wontdo?: boolean;
  /** 写简报时的日期；待办日期一变，建议作废。 */
  from: string | null;
  reason: string;
}

export interface BriefReview {
  week: string;
  date: string;
  text: string;
}

/** 存在固定工单正文里的简报。 */
export interface Brief {
  date: string;
  at: number;
  /** 当天第一次生成的时刻，通知按它去重。 */
  first: number;
  focus: BriefFocus[];
  adjust: BriefAdjust[];
  routine: string;
  prev?: { date: string; focus: BriefRef[] };
  review?: BriefReview;
}

export type StoredBrief = Brief & { url: string | null };

/** 页面用的简报：引用换成本机待办的 key。 */
export interface BriefView {
  date: string;
  at: number;
  first: number;
  routine: string;
  review: BriefReview | null;
  url: string | null;
  focus: (BriefFocus & { key: string })[];
  adjust: (BriefAdjust & { key: string })[];
}

// ---------------------------------------------------------------- 每天自动做
export type DailyName = 'patrol' | 'brief';

export interface DailyStatus {
  available: boolean;
  state: 'off' | 'on' | 'paused' | 'archived';
  time: string | null;
  next: string | null;
  running: boolean;
  session: string | null;
  lastRun: string | null;
}

export interface DailyView {
  patrol: DailyStatus;
  brief: DailyStatus;
  inbox: boolean;
}

// ---------------------------------------------------------------- 设置
export interface Server {
  id: string;
  type: string;
  name: string;
  url: string;
  /** 令牌所属账号。 */
  user: string;
}

export interface Project {
  id: string;
  serverId: string;
  repo: string;
  name: string;
  color: string;
  workspace: string;
  enabled: boolean;
}

export interface Preferences {
  timeZone: string | null;
}

/** 配置文件的内容。 */
export interface Settings {
  version: 1;
  revision: number;
  servers: Server[];
  projects: Project[];
  preferences: Preferences;
}

/** 一个数据来源的说明，页面据此画表单。url 有值表示地址固定。 */
export interface SourceInfo {
  type: string;
  name: string;
  url: string | null;
  tokenPath: string;
  newRepoPath: string;
}

export interface SettingsView {
  revision: number;
  servers: (Server & { tokenSet: boolean })[];
  projects: Project[];
  preferences: Preferences;
  systemTimeZone: string;
  colors: string[];
  labelCount: number;
  sources: SourceInfo[];
}

export interface RepoHit {
  repo: string;
  private: boolean;
  archived: boolean;
  canWrite: boolean;
}

export interface LabelChange {
  name: string;
  action: 'create' | 'update';
}

export interface WorkspaceChoice {
  title: string;
  path: string;
}

// ---------------------------------------------------------------- 总览
export type Bucket = 'overdue' | 'today' | 'review' | 'doing' | 'upcoming';

export interface ProjectSupports {
  attachments?: boolean;
}

export interface OverviewProject {
  id: string;
  serverId: string;
  host: string;
  repo: string;
  name: string;
  color: string;
  workspace: string;
  inbox: boolean;
  ready: boolean;
  supports: ProjectSupports;
  error?: string;
  errorKind?: ErrorKind;
}

export interface OverviewServer {
  id: string;
  type: string;
  name: string;
  url: string;
  /** 来源的显示名称。 */
  source: string;
}

export interface Overview {
  today: string;
  projects: OverviewProject[];
  plans: Plan[];
  tasks: Task[];
  buckets: Record<Bucket, string[]>;
  brief: BriefView | null;
  follow: { due: string[]; changed: string[] };
  badge: number;
}

export interface OverviewData extends Overview {
  configured: boolean;
  revision: number;
  timeZone: string;
  servers: OverviewServer[];
}

export interface OverviewResponse {
  data: OverviewData | null;
  fetchedAt: number | null;
  /** true 表示读不到新数据，页面禁止修改。 */
  stale: boolean;
  error: string | null;
  errorKind?: ErrorKind;
}
