// 数据来源适配器的约定。适配器只翻译接口，不写业务规则。
// repo 是 owner/repo，number 是数字编号，日期是 YYYY-MM-DD。
import type { Actor, Asset, LabelChange, OpenState, PlanData, PlanRef, Priority, RepoHit, Status, TaskType } from '../../shared/types.ts';

/** 来源里的一条工单，翻译成统一字段。没有值的字段是空字符串，日期是 null。 */
export interface Item {
  number: number;
  title: string;
  body: string;
  state: OpenState;
  status: Status | '';
  priority: Priority | '';
  type: TaskType | '';
  by: Actor | '';
  wontdo: boolean;
  due: string | null;
  plan: PlanRef | null;
  updated: string | null;
  closedAt: string | null;
  url: string | null;
  assets?: Asset[];
  /** false 表示仓库外的人提的。 */
  trusted?: boolean;
  /** 由适配器自用。 */
  native: { names: string[]; version?: number };
}

export interface ProviderComment {
  id: number;
  body: string;
  author: string;
  created: string | null;
  assets?: Asset[];
  trusted?: boolean;
}

export interface ItemFields {
  title: string;
  body: string;
  type?: TaskType;
  status?: Status;
  priority?: Priority | null;
  by?: Actor | null;
  due?: string | null;
  planId?: number | null;
}

/** 没提到的字段不动，null 表示清掉。 */
export interface ItemChanges {
  title?: string;
  body?: string;
  due?: string | null;
  planId?: number | null;
  status?: Status | null;
  priority?: Priority | null;
  by?: Actor | null;
  type?: TaskType;
  state?: OpenState;
  wontdo?: boolean;
}

export interface PlanFields {
  title?: string;
  description?: string;
  due?: string;
  state?: OpenState;
}

export interface Attachments {
  upload(repo: string, number: number, file: { name: string; data: Uint8Array }): Promise<Asset>;
  /** commentId 为空时是待办本身的附件。 */
  read(repo: string, number: number, assetId: number, commentId?: number | null): Promise<{ name: string; data: Buffer }>;
  remove(repo: string, number: number, assetId: number): Promise<void>;
}

/**
 * C 是 writable() 返回的上下文，原样传给 create 和 save，公共层不看它的内容。
 * 可选成员不写就是不支持，页面不显示入口。
 */
export interface Provider<C = unknown> {
  /** 有原生截止日期；否则不用处理 due，由 due-marker 存进正文。 */
  nativeDue?: boolean;
  user(): Promise<{ login: string }>;
  searchRepos(query: string): Promise<RepoHit[]>;
  repoInfo(repo: string): Promise<{ repo: string; private: boolean }>;
  /** 列出（apply 时执行）让仓库可写所需的改动，已就绪时为空。 */
  prepare(repo: string, options: { apply: boolean }): Promise<LabelChange[]>;
  /** 仓库没准备好时抛 notReady(repo)。 */
  writable(repo: string): Promise<C>;
  list(repo: string): Promise<{ ready: boolean; items: Item[]; plans: PlanData[] }>;
  items(repo: string): Promise<Item[]>;
  get(repo: string, number: number): Promise<Item>;
  /** 不带标签类字段时可以不传 context。 */
  create(repo: string, fields: ItemFields, context?: C): Promise<number>;
  /** 不改标签类字段时可以不传 context。 */
  save(repo: string, item: Item, changes: ItemChanges, context?: C | null): Promise<void>;
  comments(repo: string, number: number): Promise<ProviderComment[]>;
  addComment(repo: string, number: number, body: string): Promise<number>;
  editComment(repo: string, id: number, body: string): Promise<void>;
  removeComment(repo: string, id: number): Promise<void>;
  plans(repo: string): Promise<PlanData[]>;
  plan(repo: string, id: number): Promise<PlanData>;
  createPlan(repo: string, fields: PlanFields): Promise<number>;
  savePlan(repo: string, id: number, fields: PlanFields): Promise<void>;
  attachments?: Attachments;
}

export interface ProviderOptions {
  url: string;
  token: string;
  /** 令牌所属账号。 */
  user?: string;
  timeZone: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** 服务端按连接保存、跨请求复用的内存（缓存、限流）。 */
  memory?: object;
}

export interface Source {
  type: string;
  name: string;
  /** 有值表示地址固定。 */
  url?: string;
  /** 创建令牌和仓库的页面路径。 */
  tokenPath: string;
  newRepoPath: string;
  create(options: ProviderOptions): Provider;
}
