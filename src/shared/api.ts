// 页面和后台之间的接口约定：路径、请求和返回。
import type {
  Actor, Asset, DailyName, DailyView, FollowResult, FollowSpec, LabelChange, OverviewResponse, PlanData, Priority,
  RepeatSpec, RepoHit, SettingsView, Status, Task, TaskDetail, TaskType, WorkspaceChoice,
} from './types.ts';

export const API_PREFIX = '/dsh-todo-hub/api';
/** 上传请求带上它；跨站页面带不上自定义请求头。 */
export const UPLOAD_HEADER = 'X-Todo-Hub-Upload';

export interface TaskTarget {
  projectId: string;
  number: number;
}

export interface CreateInput {
  title: string;
  body?: string;
  type?: TaskType;
  status?: Status;
  priority?: Priority | null | '';
  by?: Actor | null | '';
  due?: string | null;
  planId?: number | null;
  repeat?: RepeatSpec;
  remind?: string;
  follow?: FollowSpec;
}

/** 没提到的字段不动，null 表示清掉。 */
export interface TaskChanges {
  title?: string;
  body?: string;
  priority?: Priority | null;
  status?: Status;
  planId?: number | null;
  by?: Actor | null;
  type?: TaskType;
  repeat?: RepeatSpec | null;
  remind?: string | null;
  follow?: FollowSpec | null;
  due?: string | null;
}

export interface PlanInput {
  title?: string;
  description?: string;
  due?: string | null;
  state?: 'open' | 'closed';
}

/** ifUpdated 是读到时的更新时间；在别处改过就拒绝。 */
type Guarded = TaskTarget & { ifUpdated?: string | null };

export type ActionRequest =
  | { action: 'create'; projectId: string; input: CreateInput }
  | Guarded & { action: 'update'; changes: TaskChanges; takeover?: boolean }
  | Guarded & { action: 'done' | 'skip' | 'wontdo' }
  | Guarded & { action: 'reopen'; status?: Status }
  | TaskTarget & { action: 'followed'; result: FollowResult; state?: string; text?: string; final?: boolean }
  | TaskTarget & { action: 'undoRoll'; token: string }
  | TaskTarget & { action: 'check'; index: number; checked: boolean; expect?: string }
  | TaskTarget & { action: 'note'; text: string; ai?: boolean }
  | TaskTarget & { action: 'report'; text: string }
  | TaskTarget & { action: 'removeAsset'; assetId: number }
  | { action: 'createPlan'; projectId: string; input: PlanInput }
  | { action: 'updatePlan'; projectId: string; planId: number; input: PlanInput };

export interface RollInfo {
  from: string;
  to: string;
  skipped: boolean;
  warning: string | null;
  /** 撤销凭据；不能撤销时是 null。 */
  undo: string | null;
}

export interface ActionResult {
  task?: Task;
  followed?: { duplicate: boolean; warning: string | null };
  roll?: RollInfo;
  plan?: PlanData;
}

export interface BatchOp {
  done?: boolean;
  due?: string | null;
  priority?: Priority | null;
  status?: Status;
  planId?: number | null;
}

export interface BatchRequest {
  items: Guarded[];
  op: BatchOp;
}

export interface BatchResult {
  ok: number;
  failed: (TaskTarget & { message: string })[];
  rolled: (TaskTarget & { to: string; undo: string | null })[];
}

export interface ServerProbe {
  id?: string;
  type?: string;
  url?: string;
  token?: string;
}

export interface ProjectSave {
  revision: number;
  id?: string;
  inbox?: boolean;
  serverId?: string;
  repo?: string;
  name?: string;
  color?: string;
  workspace?: string;
  enabled?: boolean;
}

export interface GetResponses {
  '/overview': OverviewResponse;
  '/task': TaskDetail;
  '/settings': SettingsView;
  '/repos': { repos: RepoHit[] };
  '/workspaces': { workspaces: WorkspaceChoice[] };
  '/layout': { detailWidth: number | null };
  '/daily': DailyView;
}

export interface PostRoutes {
  '/action': { body: ActionRequest; response: ActionResult };
  '/batch': { body: BatchRequest; response: BatchResult };
  '/workspace': { body: { projectId: string }; response: { workspaceId: string } };
  '/servers/test': { body: ServerProbe; response: { login: string; url: string; insecure: boolean } };
  '/servers/save': { body: ServerProbe & { revision: number; name: string }; response: SettingsView & { savedId: string } };
  '/servers/remove': { body: { revision: number; id: string }; response: SettingsView };
  '/projects/save': { body: ProjectSave; response: SettingsView & { savedId: string } };
  '/projects/remove': { body: { revision: number; id: string }; response: SettingsView };
  '/projects/order': { body: { revision: number; ids: string[] }; response: SettingsView };
  '/projects/prepare': { body: { projectId: string; apply: boolean }; response: { changes: LabelChange[] } };
  '/preferences': { body: { revision: number; timeZone: string | null }; response: SettingsView };
  '/layout': { body: { detailWidth: number | null }; response: { detailWidth: number | null } };
  '/daily': { body: { name: DailyName; enabled: boolean; time?: string }; response: DailyView };
  '/daily/run': { body: { name: DailyName }; response: DailyView };
  '/reminders/claim': { body: { items: { key: string; at: number }[] }; response: { claimed: string[] } };
}

/** POST /asset 上传附件的返回。 */
export interface UploadResponse {
  asset: Asset;
}
