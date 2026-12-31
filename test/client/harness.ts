// 在 jsdom 里加载构建好的页面插件：假的 DSH 接口、假的后台，渲染注册出来的视图。
import { JSDOM } from 'jsdom';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const BUNDLE = fileURLToPath(new URL('../../lib/client.js', import.meta.url));

export interface Plugin {
  inject: string[];
  apply: (ctx: unknown) => void;
}
export interface Definition {
  id: string;
  factory: (require: (name: string) => unknown) => Plugin;
}

export const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://dsh.test/', pretendToBeVisual: true });

let loading: Definition | undefined;
const win = dom.window as unknown as Record<string, unknown>;
win.__ModuleLoader__ = { load: (definition: Definition) => { loading = definition; } };

// react-dom 在加载时读这些全局变量，所以要在导入它之前放好。
for (const name of ['window', 'document', 'navigator', 'HTMLElement', 'Node', 'Element', 'Event', 'KeyboardEvent', 'MouseEvent', 'getComputedStyle', 'localStorage', 'MutationObserver']) {
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: name === 'window' ? dom.window : win[name] });
}
class ResizeObserverStub {
  observe() {}
  disconnect() {}
}
Object.assign(globalThis, { ResizeObserver: ResizeObserverStub });

const react = await import('react');
const jsxRuntime = await import('react/jsx-runtime');
const { createRoot } = await import('react-dom/client');

export const required: string[] = [];

/** 读入一个按 DSH 格式打包的脚本。 */
export async function loadDefinition(file: string): Promise<Definition> {
  loading = undefined;
  await import(pathToFileURL(file).href);
  if (!loading) throw new Error(`${file} 没有向模块加载器登记`);
  return loading;
}

export function materialize(definition: Definition): Plugin {
  return definition.factory((name) => {
    required.push(name);
    if (name === 'react') return (react as unknown as { default: unknown }).default ?? react;
    if (name === 'react/jsx-runtime') return (jsxRuntime as unknown as { default: unknown }).default ?? jsxRuntime;
    throw new Error(`页面插件不该依赖 ${name}`);
  });
}

export interface Registered {
  options: { name: string; key?: string; id?: string; label?: () => string };
  component: (props: Record<string, unknown>) => unknown;
}

/** 返回假的 ctx 和插件登记下来的东西。 */
export function fakeContext(language: () => 'zh' | 'en') {
  const dictionaries: Record<string, Record<string, string>> = {};
  const slots: Record<string, Registered> = {};
  const disposers: (() => void)[] = [];
  const calls: unknown[][] = [];
  const listeners = new Set<() => void>();
  const ctx = {
    effect(run: () => void | (() => void)) {
      const dispose = run();
      if (dispose) disposers.push(dispose);
    },
    locale: {
      register(_ns: string, locale: string, dictionary: Record<string, string>) {
        dictionaries[locale] = dictionary;
        return () => {};
      },
      bind: () => (key: string) => dictionaries[language()]?.[key] ?? key,
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    slots: {
      inject: (_name: string, run: () => void) => { run(); },
      register(options: Registered['options'], component: Registered['component']) {
        slots[options.name] = { options, component };
        return () => {};
      },
    },
    layout: { selectPanel: (id: string) => calls.push(['selectPanel', id]) },
    uiWorkspace: {
      startSession: (...args: unknown[]) => calls.push(['startSession', ...args]),
      openSession: (...args: unknown[]) => calls.push(['openSession', ...args]),
    },
    get: () => undefined,
  };
  return {
    ctx, slots, calls,
    changeLanguage: () => listeners.forEach((listener) => listener()),
    dispose: () => disposers.splice(0).forEach((dispose) => dispose()),
  };
}

export type Routes = (path: string, query: URLSearchParams, body: unknown) => unknown;

/** 假的后台。routes 返回 undefined 表示没有这个接口。 */
export function fakeBackend(routes: Routes) {
  const requests: { method: string; path: string; body: unknown }[] = [];
  const fetch = async (input: URL | string, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input));
    const path = url.pathname.replace('/dsh-todo-hub/api', '');
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body;
    requests.push({ method: init?.method ?? 'GET', path, body });
    const found = routes(path, url.searchParams, body);
    return { ok: found !== undefined, status: found === undefined ? 404 : 200, json: async () => found ?? { error: '接口不存在' } };
  };
  Object.assign(globalThis, { fetch });
  return requests;
}

/** 做一个操作，然后像浏览器里那样等请求和随后的重绘走完。 */
export const act = async (work: () => unknown = () => {}) => {
  await work();
  for (let i = 0; i < 4; i += 1) await new Promise((resolve) => setTimeout(resolve, 3));
};

/** 把一个注册出来的组件渲染到页面上。 */
export async function mount(component: Registered['component'], props: Record<string, unknown> = {}) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(() => root.render(react.createElement(component as never, props)));
  return {
    container,
    unmount: async () => {
      await act(() => root.unmount());
      container.remove();
    },
  };
}
