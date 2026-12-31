// DSH「待办」插件（Host 端）。页面和 AI 工具走同一个服务层。
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
// 只为类型：这些包把各自的服务声明到 Context 上。
import type {} from '@deepseek-ai/dsh-credentials';
import type {} from '@deepseek-ai/dsh-host-webserver';
import type {} from '@deepseek-ai/dsh-schedule';
import type {} from '@deepseek-ai/dsh-tools';
import type {} from '@deepseek-ai/dsh-working-directory';
import type {} from '@deepseek-ai/dsh-workspace';
import { BRIEF, createDaily, type DailySpec, PATROL } from './server/daily.ts';
import { API_PREFIX, createHandler } from './server/http.ts';
import { createService } from './server/service.ts';
import { createSettings } from './server/settings.ts';
import { createTools, type CwdOf } from './server/tools.ts';

export const name = 'dsh-todo-hub';
export const inject = ['webServer', 'workspaceRegistry', 'credentials', 'tools'];

export function apply(ctx: Context): void {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh');
  const folder = join(home, 'storages', 'dsh-todo-hub');
  const key = (serverId: string) => `dsh-todo-hub/${serverId}` as Parameters<Context['credentials']['readRecord']>[0];
  // 定时服务可有可无，用到时再取。
  const daily = (spec: DailySpec, file: string) => createDaily({
    spec,
    file: join(folder, file),
    schedule: () => ctx.get('schedule'),
    archived: (id) => (ctx.workspaceRegistry.archivedSessionIds as readonly string[] | undefined)?.includes(id) ?? false,
    workspaces: () => ctx.workspaceRegistry.list().map(({ id, title }) => ({ id, title })),
  });
  const service = createService({
    settings: createSettings(join(folder, 'settings.json')),
    cacheFile: join(folder, 'overview.json'),
    layoutFile: join(folder, 'layout.json'),
    remindedFile: join(folder, 'reminded.json'),
    // 巡查沿用 0.4 的文件名，升级后不用重新打开。
    daily: { patrol: daily(PATROL, 'patrol.json'), brief: daily(BRIEF, 'brief-task.json') },
    // 令牌只放 DSH 凭据库。
    tokens: {
      get: async (id) => {
        const record = await ctx.credentials.readRecord(key(id));
        return (record as { key?: string } | null | undefined)?.key ?? null;
      },
      set: async (id, token) => {
        await ctx.credentials.modifyRecord(key(id), async () => ({ kind: 'api-key', key: token }));
      },
      remove: async (id) => ctx.credentials.deleteRecord(key(id)),
    },
    workspaces: {
      list: async () => ctx.workspaceRegistry.list().flatMap((workspace) => {
        try {
          return [{ title: workspace.title ?? '', path: ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId) }];
        } catch {
          return [];
        }
      }),
      open: async (directory) => (await ctx.workspaceRegistry.create(directory)).id,
    },
  });
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    auth: 'required',
    handler: createHandler({ service }),
  }), 'dsh-todo-hub: api');

  const cwdOf: CwdOf = (exec) => {
    const session = exec.agent?.session;
    if (!session) return null;
    return ctx.get('workingDirectory')?.get(session) ?? session.header.cwd ?? null;
  };
  for (const tool of createTools(service, cwdOf)) {
    ctx.effect(() => ctx.tools.register(tool), `dsh-todo-hub: ${tool.name}`);
  }
}
