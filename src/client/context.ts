// 组件共用的东西：整个插件一份的服务，和当前面板的弹出菜单。
import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Status } from '../shared/types.ts';
import type { Actions } from './actions.ts';
import type { Host } from './host.ts';
import type { Translate } from './i18n.ts';
import type { Labels, MenuSpec } from './labels.ts';
import type { Reminder } from './reminder.ts';
import type { State, Store } from './store.ts';

export interface App {
  store: Store;
  ctx: Host;
  t: Translate;
  reminder: Reminder;
  labels: Labels;
  actions: Actions;
}

export const AppContext = createContext<App | null>(null);
export const useApp = (): App => useContext(AppContext)!;
export function useStore(): State {
  const { store } = useApp();
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}

/** 打开菜单；isOpen 和 close 挂在同一个函数上。 */
export interface MenuApi {
  (anchor: Element, spec: MenuSpec): void;
  isOpen: boolean;
  close: (refocus?: boolean) => void;
}
export const MenuContext = createContext<MenuApi>(Object.assign(() => {}, { isOpen: false, close: () => {} }));

/** 总览读到之后的状态。 */
export type ReadyState = State & { data: NonNullable<State['data']> };

/** 清单、看板和详情之间传的界面状态。 */
export interface Ui {
  sel: string | null;
  picking: boolean;
  picked: Set<string>;
  searching: boolean;
  showProject: boolean;
  showPlan: boolean;
  open: (key: string) => void;
  openPlan: (key: string | null) => void;
  toggle: (key: string) => void;
  stopPicking: () => void;
  quickInto: (status: Exclude<Status, 'idea'>) => void;
}
