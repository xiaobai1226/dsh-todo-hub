import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Context } from '@deepseek-ai/cordis';
import type { SkillCandidate, SkillProvider } from '@deepseek-ai/dsh-skill';
import { apply, inject } from '../../src/skill.ts';

test('skill 注册、读取和卸载', async () => {
  const providers = new Set<SkillProvider>();
  const disposers: (() => unknown)[] = [];
  apply({
    skills: {
      registerProvider(create: () => SkillProvider) {
        const provider = create();
        providers.add(provider);
        return () => providers.delete(provider);
      },
    },
    effect: (run: () => () => unknown) => disposers.push(run()),
  } as unknown as Context);
  assert.deepEqual(inject, ['skills']);
  const [provider] = providers as unknown as [SkillProvider];
  const [candidate] = await provider.list({}) as readonly SkillCandidate[] as [SkillCandidate];
  assert.equal(candidate.name, 'todo-hub');
  assert.equal(candidate.provider, provider.name);
  const skill = (await provider.get(candidate, {}))!;
  assert.match(skill.content, /^# 待办开发流程/);
  assert.match(skill.content, /Refs #N/);
  // 随插件发给别人，不能带个人环境。
  assert.doesNotMatch(skill.content, /project-tasks|tasks\.py|\/Users\/|https?:\/\//);
  for (const dispose of disposers) dispose();
  assert.equal(providers.size, 0);
});
