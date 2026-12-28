// DSH 推进台（Host 端）。读写全部经由 project-tasks 脚本，页面和 AI 会话看到同一份数据。
import { homedir } from 'node:os';
import { join } from 'node:path';
import { API_PREFIX, createHandler } from './lib/http.js';
import { createRunner } from './lib/runner.js';
import { createService } from './lib/service.js';

export const name = 'dsh-task-board';
export const inject = ['webServer', 'workspaceRegistry'];

export function apply(ctx, config = {}) {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh');
  const service = createService({
    run: createRunner(config),
    cacheFile: join(home, 'storages', 'dsh-task-board', 'overview.json'),
  });
  const openWorkspace = async (directory) => (await ctx.workspaceRegistry.create(directory)).id;
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    auth: 'required',
    handler: createHandler({ service, openWorkspace }),
  }), 'dsh-task-board: api');
}
