import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { BUNDLE, fakeContext, loadDefinition, materialize, required } from './harness.ts';

const definition = await loadDefinition(BUNDLE);
const plugin = materialize(definition);

test('模块按包名注册', () => {
  assert.equal(definition.id, 'dsh-todo-hub');
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'uiWorkspace', 'layout']);
});

test('产物只用页面提供的 React，不带其他依赖', () => {
  assert.deepEqual([...new Set(required)].sort(), ['react', 'react/jsx-runtime']);
  const source = readFileSync(BUNDLE, 'utf8');
  assert.ok(source.startsWith('window.__ModuleLoader__.load('));
  const names = [...source.matchAll(/\brequire\(\s*["'`]([^"'`]+)["'`]\s*\)/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(names)].sort(), ['react', 'react/jsx-runtime']);
  assert.ok(!/^\s*(import|export)\s/m.test(source), '不能带 ESM 语句');
});

test('产物里不带本机目录', () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  for (const file of ['client.js', 'index.js', 'skill.js']) {
    const source = readFileSync(new URL(`../../lib/${file}`, import.meta.url), 'utf8');
    assert.ok(!source.includes(root), file);
    assert.ok(!/\/(Users|home|private|tmp)\//.test(source), file);
  }
});

test('apply 注册面板、侧栏图标、角标和插件设置页', () => {
  const host = fakeContext(() => 'zh');
  plugin.apply(host.ctx);
  assert.deepEqual(Object.fromEntries(Object.entries(host.slots).map(([name, { options }]) => [name, options.key ?? options.id])), {
    main: 'todo-hub', 'sidebar.panellist': 'todo-hub', 'sidebar.panellist.trailing': 'todo-hub', 'plugins.bundle.config': 'dsh-todo-hub',
  });
  assert.equal(host.slots['sidebar.panellist']!.options.label!(), '待办');
  host.dispose();
});
