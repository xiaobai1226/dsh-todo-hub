// 页面冒烟测试：用构建产物在 jsdom 里走一遍主要视图，过程中不能有任何报错。
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { walkActions, walkOnboarding, walkSettings, walkWorkspace } from './flows.ts';
import { BUNDLE, fakeBackend, fakeContext, loadDefinition, materialize, mount } from './harness.ts';
import type { Registered } from './harness.ts';
import { routesFor, scenario } from './scenario.ts';

const definition = await loadDefinition(BUNDLE);
const errors: string[] = [];
const { error, warn } = console;

before(() => {
  const record = (...args: unknown[]) => errors.push(args.map(String).join(' '));
  console.error = record;
  console.warn = record;
});
after(() => { Object.assign(console, { error, warn }); });

function start(language: 'zh' | 'en') {
  const host = fakeContext(() => language);
  const plugin = materialize(definition);
  plugin.apply(host.ctx);
  const t = host.ctx.locale.bind();
  return { host, t, component: (name: string): Registered['component'] => host.slots[name]!.component };
}

for (const language of ['zh', 'en'] as const) {
  test(`主视图、详情和设置能渲染（${language}）`, async () => {
    fakeBackend(routesFor(scenario()));
    window.localStorage.clear();
    const { host, t, component } = start(language);
    const page = await mount(component('main'));
    const seen: Record<string, string> = {};
    const snapshot = (label: string) => { seen[label] = page.container.innerHTML; };
    try {
      await walkWorkspace(page.container, t, snapshot);
      await walkSettings(page.container, t, snapshot);
      await walkActions(page.container, t, snapshot);
    } finally {
      await page.unmount();
      host.dispose();
    }
    assert.ok(Object.keys(seen).length > 40);
    for (const [label, html] of Object.entries(seen)) {
      assert.ok(html.includes('<style>'), label);
      assert.ok(!/\{[a-z]+\}|undefined|\[object /.test(html.replace(/<style>[\s\S]*?<\/style>/, '')), `${label} 里有没替换掉的占位或对象`);
    }
    assert.ok(seen.today!.includes('事项 p-1'));
    assert.ok(seen.detail!.includes('class="th-detail"'));
    assert.deepEqual(errors, []);
  });
}

test('插件设置页和角标', async () => {
  fakeBackend(routesFor(scenario()));
  const { host, t, component } = start('zh');
  const summary = await mount(component('plugins.bundle.config'), { view: 'summary' });
  assert.equal(summary.container.textContent, t('configSummary'));
  const embedded = await mount(component('plugins.bundle.config'), { view: 'page' });
  assert.ok(embedded.container.querySelector('.th.embedded .th-set-h'));
  const badge = await mount(component('sidebar.panellist.trailing'));
  assert.equal(badge.container.textContent, '3');
  const icon = await mount(component('sidebar.panellist'), { size: 18 });
  assert.equal(icon.container.querySelector('svg')!.getAttribute('width'), '18');
  for (const view of [summary, embedded, badge, icon]) await view.unmount();
  host.dispose();
  assert.deepEqual(errors, []);
});

test('首次使用走引导', async () => {
  const world = scenario();
  const empty = { ...world, data: { ...world.data, configured: false, tasks: [], plans: [], projects: [], brief: null }, settings: { ...world.settings, projects: world.settings.projects.slice(0, 1) } };
  fakeBackend(routesFor(empty));
  const { host, t, component } = start('zh');
  const page = await mount(component('main'));
  const seen: string[] = [];
  try {
    await walkOnboarding(page.container, t, () => seen.push(page.container.innerHTML));
  } finally {
    await page.unmount();
    host.dispose();
  }
  assert.ok(seen[0]!.includes('th-steps'));
  assert.deepEqual(errors, []);
});
