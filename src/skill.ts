// 随插件提供的流程说明 skill。单独一行加载：没有 skill 服务时这行不启用，页面和工具照常。
import { readFile } from 'node:fs/promises';
import type { Context } from '@deepseek-ai/cordis';
import type { SkillProvider } from '@deepseek-ai/dsh-skill';

export const name = 'dsh-todo-hub-skill';
export const inject = ['skills'];

const BODY = new URL('../skill/SKILL.md', import.meta.url);

const SUMMARY: Omit<Awaited<ReturnType<SkillProvider['get']>> & object, 'content'> = {
  name: 'todo-hub',
  description: '用「待办」插件管理需求和缺陷的流程：做 #N、验收通过或不行、把用户反馈整理成需求或缺陷、准备上线某版本时使用。'
    + '只是查看、记一条待办或改期，直接用 todo_hub_read / todo_hub_write，不必加载。',
  invocation: { modelInvocable: true, userInvocable: true },
  provider: 'dsh-todo-hub',
  source: 'bundled',
};

const provider: SkillProvider = {
  name: SUMMARY.provider,
  // rank 与 DSH 自带的 skill 一致，只影响目录里的排序。
  list: async () => [{ ...SUMMARY, rank: 600, locator: BODY }],
  get: async () => ({ ...SUMMARY, content: await readFile(BODY, 'utf8') }),
};

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.skills.registerProvider(() => provider), 'dsh-todo-hub: skill');
}
