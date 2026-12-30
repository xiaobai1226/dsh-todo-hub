// DSH「待办」插件（Host 端）。页面和 AI 工具走同一个服务层。
import { homedir } from 'node:os';
import { join } from 'node:path';
import { API_PREFIX, createHandler } from './lib/http.js';
import { BRIEF, createDaily, PATROL } from './lib/daily.js';
import { createService } from './lib/service.js';
import { createSettings } from './lib/settings.js';
import { createTools } from './lib/tools.js';

export const name = 'dsh-todo-hub';
export const inject = ['webServer', 'workspaceRegistry', 'credentials', 'tools'];

export function apply(ctx) {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh');
  const folder = join(home, 'storages', 'dsh-todo-hub');
  const key = (serverId) => `dsh-todo-hub/${serverId}`;
  // 定时服务可有可无，用到时再取。
  const daily = (spec, name) => createDaily({
    spec,
    file: join(folder, name),
    schedule: () => ctx.get('schedule'),
    archived: (id) => ctx.workspaceRegistry.archivedSessionIds?.includes(id) ?? false,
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
      get: async (id) => (await ctx.credentials.readRecord(key(id)))?.key ?? null,
      set: async (id, token) => {
        await ctx.credentials.modifyRecord(key(id), async () => ({ kind: 'api-key', key: token }));
      },
      remove: (id) => ctx.credentials.deleteRecord(key(id)),
    },
    workspaces: {
      list: async () => ctx.workspaceRegistry.list().flatMap((workspace) => {
        try {
          return [{ title: workspace.title, path: ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId) }];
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

  const cwdOf = (exec) => {
    const session = exec.agent?.session;
    if (!session) return null;
    return ctx.get('workingDirectory')?.get(session) ?? session.header.cwd ?? null;
  };
  for (const tool of createTools(service, cwdOf)) {
    ctx.effect(() => ctx.tools.register(tool), `dsh-todo-hub: ${tool.name}`);
  }
}
