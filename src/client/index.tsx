// 「待办」插件的页面入口：只做注册。
import { createActions } from './actions.ts';
import { createViews } from './components/Root.tsx';
import { NS, PANEL } from './config.ts';
import type { Host } from './host.ts';
import { format } from './i18n.ts';
import type { Translate } from './i18n.ts';
import { createLabels } from './labels.ts';
import { en } from './locales/en.ts';
import { zh } from './locales/zh.ts';
import { createReminder } from './reminder.ts';
import { createStore } from './store.ts';

export const inject = ['slots', 'locale', 'uiWorkspace', 'layout'];

export function apply(ctx: Host): void {
  ctx.effect(() => ctx.locale.register(NS, 'zh', zh));
  ctx.effect(() => ctx.locale.register(NS, 'en', en));
  const translate = ctx.locale.bind(NS);
  const t: Translate = (key, params) => format(translate(key), params);
  const store = createStore(t);
  ctx.effect(() => () => store.dispose());
  const reminder = createReminder(store, ctx, t);
  ctx.effect(() => reminder.start());
  const { Page, ConfigView, PanelIcon, NavBadge } = createViews({
    store, ctx, t, reminder, labels: createLabels(t), actions: createActions(store, ctx, t),
  });
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL }, Page));
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist', id: PANEL, order: 5, label: () => t('title'),
  }, PanelIcon));
  ctx.slots.inject('sidebar.panellist.trailing', () => ctx.slots.register({
    name: 'sidebar.panellist.trailing', id: PANEL,
  }, NavBadge));
  ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
    name: 'plugins.bundle.config', key: NS,
  }, ConfigView));
}
