// 在已经渲染好的页面上走一遍各视图，每一步交给 snapshot 记录。
import { act } from './harness.ts';

export type Snapshot = (label: string) => void;

const all = (root: Element, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
const find = (root: Element, selector: string, label?: string): HTMLElement => {
  const found = all(root, selector).find((node) => label === undefined
    || node.getAttribute('aria-label') === label || node.textContent === label || node.getAttribute('title') === label);
  if (!found) throw new Error(`页面上没有 ${selector} ${label ?? ''}`);
  return found;
};
const click = (node: HTMLElement) => act(() => node.click());
const key = (node: Element, value: string) => act(() => { node.dispatchEvent(new window.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })); });

/** React 受控输入要绕过它记的旧值。 */
export const type = (node: HTMLElement, value: string) => act(() => {
  const proto = Object.getPrototypeOf(node) as object;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(node, value);
  node.dispatchEvent(new window.Event('input', { bubbles: true }));
});

export async function walkWorkspace(root: Element, t: (key: string) => string, snapshot: Snapshot): Promise<void> {
  snapshot('today');
  const nav = () => find(root, '.th-nav');
  const item = async (label: string) => {
    const button = all(nav(), '.th-item').find((node) => node.querySelector(':scope > span:not(.n)')?.textContent === label);
    if (!button) throw new Error(`导航里没有 ${label}`);
    await click(button);
  };
  const closeMenu = async () => { await key(find(root, '.th-menu'), 'Escape'); };
  const menuFrom = async (label: string, selector = 'button') => {
    await click(find(root, selector, label));
    snapshot(`menu ${label}`);
    await closeMenu();
  };

  // 简报：展开文案、收起和展开
  await click(find(root, '.th-copy-text'));
  snapshot('brief copy open');
  await click(find(root, '.th-fold'));
  snapshot('brief folded');
  await click(find(root, '.th-fold'));
  await menuFrom(t('more'), '.th-sec-head button');

  for (const view of ['upcoming', 'all', 'idea', 'done', 'plans', 'followView'] as const) {
    await item(t(view));
    snapshot(view);
  }
  await item('应用');
  snapshot('project');
  await item('旧项目');
  snapshot('project not ready');
  await item(t('inbox'));
  snapshot('inbox');

  // 看板
  await item(t('all'));
  await click(find(root, '.th-seg button', t('boardView')));
  snapshot('board');
  await menuFrom(`${t('move')}：事项 p-1`, '.th-move');
  await click(find(root, '.th-lane .th-lane-head button'));
  snapshot('board quick add');
  await click(find(root, '.th-seg button', t('list')));

  // 筛选、排序、搜索、多选
  await menuFrom(t('filter'), '.th-titlerow button');
  await menuFrom(t('sort'), '.th-titlerow button');
  await click(find(root, '.th-titlerow button', t('filter')));
  await click(all(find(root, '.th-menu'), 'button').find((node) => node.textContent === 'P0')!);
  snapshot('filtered');
  await click(find(root, '.th-actions button', t('clearFilters')));
  await type(find(root, '.th-search input'), '事项 p');
  snapshot('search');
  await type(find(root, '.th-search input'), '没有这个');
  snapshot('search empty');
  await type(find(root, '.th-search input'), '');
  await click(find(root, '.th-titlerow button', t('multi')));
  await click(all(root, '.th-row')[0]!);
  snapshot('multi');
  await menuFrom(t('priority'), '.th-float button');
  await click(find(root, '.th-float button', t('exitMulti')));

  // 快速添加
  const quick = find(root, '.th-quick input');
  await act(() => quick.focus());
  snapshot('quick focused');
  await menuFrom(t('date'), '.th-chip');
  await act(() => quick.blur());

  // 方案详情
  await item(t('plans'));
  await click(all(root, 'button.th-plan')[0]!);
  snapshot('plan detail');
  await click(find(root, '.th-actions button', t('planGoal')));
  snapshot('plan goal');
  await click(find(root, '.th-seg button', t('boardView')));
  snapshot('plan board');

  // 详情
  await item(t('today'));
  await click(all(root, '.th-row').find((node) => node.dataset.key === 'p#1')!);
  snapshot('detail');
  const detail = () => find(root, '.th-detail');
  for (let index = 0; index < 8; index += 1) {
    await click(all(detail(), '.th-prop')[index]!);
    snapshot(`detail menu ${index}`);
    await closeMenu();
  }
  await menuFrom(t('more'), '.th-dhead button');
  await click(find(detail(), '.th-h button', t('edit')));
  snapshot('detail editing');
  await type(find(detail(), 'textarea.th-ta'), '改过的正文');
  await click(find(detail(), '.th-dhead button', t('close')));
  await click(all(root, '.th-row').find((node) => node.dataset.key === 'p#1')!);
  snapshot('detail draft kept');
  await click(find(detail(), '.th-preview'));
  snapshot('zoom');
  await key(find(root, '.th-zoom'), 'Escape');
  await type(find(detail(), 'textarea[aria-label="' + t('addNote') + '"]'), '备注');
  snapshot('detail note');
  await click(find(detail(), '.th-dhead button', t('close')));
  await click(all(root, '.th-row').find((node) => node.dataset.key === 'inbox#5')!);
  snapshot('detail plain');
  await key(find(root, '.th-detail'), 'Escape');
  snapshot('detail closed');
}

export async function walkSettings(root: Element, t: (key: string) => string, snapshot: Snapshot): Promise<void> {
  await click(find(root, '.th-nav-foot button'));
  snapshot('settings');
  const add = () => all(root, '.th-set-h button');
  await click(add()[0]!);
  snapshot('settings add server');
  await click(all(root, '.th-form .th-seg button')[1]!);
  snapshot('settings add github');
  await click(add()[0]!);
  await click(find(root, '.th-tr button', t('editServer')));
  snapshot('settings edit server');
  await click(find(root, '.th-tr button', t('editServer')));
  await click(find(root, '.th-tr button', t('test')));
  snapshot('settings tested');
  await click(add()[1]!);
  snapshot('settings add project');
  await click(add()[1]!);
  // 服务器行的按钮也叫「编辑」，项目行用拖动手柄认。
  const editProject = () => click(all(root, '.th-grip ~ button.th-btn')[0]!);
  await editProject();
  snapshot('settings edit project');
  await click(find(root, '.th-form button', t('change')));
  snapshot('settings edit project repo');
  await editProject();
  await click(find(root, '.th-tr button', t('change')));
  snapshot('settings inbox');
  await click(find(root, '.th-actions button', t('remindTest')));
  snapshot('settings remind toast');
  await click(find(root, '.th-sheet > button', t('backToTodo')));
  snapshot('back');
}

export async function walkOnboarding(root: Element, t: (key: string) => string, snapshot: Snapshot): Promise<void> {
  snapshot('onboarding inbox');
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  snapshot('onboarding inbox repos');
  await click(find(root, '.th-actions button', t('prevStep')));
  snapshot('onboarding server');
  await click(find(root, '.th-actions button', t('testConn')));
  snapshot('onboarding server tested');
  await type(find(root, 'input[type=password]'), 'token');
  await click(find(root, '.th-actions button', t('nextStep')));
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  snapshot('onboarding after save');
  await click(find(root, '.th-actions button', t('skip')));
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  snapshot('onboarding projects');
  await click(all(root, '.th-pick')[0]!);
  await click(all(root, '.th-pick')[1]!);
  snapshot('onboarding picked');
  await click(find(root, '.th-actions button', t('nextStep')));
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  snapshot('onboarding prepare');
  await click(find(root, '.th-tr button', t('showDetail')));
  snapshot('onboarding prepare detail');
}

const fire = (node: Element, name: string, extra: Record<string, unknown> = {}) => act(() => {
  const event = new window.Event(name, { bubbles: true, cancelable: true });
  for (const [prop, value] of Object.entries(extra)) Object.defineProperty(event, prop, { value });
  node.dispatchEvent(event);
});
const transfer = (files: File[] = []) => {
  const data: Record<string, string> = {};
  return { files, types: files.length ? ['Files'] : ['text/plain'], setData: (k: string, v: string) => { data[k] = v; }, getData: (k: string) => data[k] ?? '' };
};

/** 写操作、快捷键和拖放。 */
export async function walkActions(root: Element, t: (key: string) => string, snapshot: Snapshot): Promise<void> {
  const row = (id: string) => all(root, '.th-row').find((node) => node.dataset.key === id)!;
  const press = (value: string) => key(document.activeElement ?? document.body, value);
  const menuItem = (label: string) => {
    const items = all(find(root, '.th-menu'), 'button');
    const found = items.find((node) => node.textContent!.startsWith(label));
    if (!found) throw new Error(`菜单里没有 ${label}，有：${items.map((node) => node.textContent).join(' / ')}`);
    return click(found);
  };
  const navItem = (label: string) => click(all(find(root, '.th-nav'), '.th-item').find((node) => node.querySelector(':scope > span:not(.n)')?.textContent === label)!);

  // 快捷键和快速添加
  await navItem(t('today'));
  await press('n');
  snapshot('key n');
  await type(document.activeElement as HTMLElement, '新的一条');
  await act(() => (find(root, '.th-quick') as HTMLFormElement).requestSubmit());
  snapshot('quick submitted');
  await press('Escape');
  await press('/');
  snapshot('key slash');
  await press('Escape');
  await act(() => row('p#1').focus());
  await press('ArrowDown');
  snapshot('key down');
  await press('Enter');
  snapshot('key open detail');
  await act(() => row('p#2').focus());
  await press('ArrowDown');
  snapshot('key down with detail');
  await press('Escape');
  snapshot('key escape');

  // 完成、撤销、改日期
  await click(find(row('p#2'), '.th-check'));
  snapshot('completed toast');
  await click(find(root, '.th-float button', t('undo')));
  snapshot('undone');
  await click(find(row('p#1'), '.th-acts button'));
  await menuItem(t('tomorrow'));
  snapshot('date changed');
  await click(find(row('p#1'), '.th-acts button', `${t('askAi')}：事项 p-1`));
  snapshot('hand to ai');
  await click(find(row('inbox#5'), '.th-advice button'));
  snapshot('advice moved');

  // 详情里的写操作
  await click(row('p#1'));
  const detail = () => find(root, '.th-detail');
  const props = () => all(detail(), '.th-prop');
  const title = () => find(detail(), '.th-dtitle textarea');
  await act(() => title().focus());
  await type(title(), '改过的标题');
  await act(() => title().blur());
  snapshot('title saved');
  // 前面留下的正文草稿先取消。
  await click(find(detail(), '.th-actions button', t('cancel')));
  await click(all(detail(), '.checks input')[0]!);
  snapshot('step ticked');
  await click(find(detail(), '.th-h button', t('edit')));
  await type(find(detail(), 'textarea.th-ta'), '新正文');
  await click(find(detail(), '.th-actions button', t('save')));
  snapshot('body saved');
  await type(find(detail(), `textarea[aria-label="${t('addNote')}"]`), '记一笔');
  await click(find(detail(), '.th-actions button', t('addNoteButton')));
  snapshot('note added');
  const remove = () => find(detail(), '.th-file-line button.danger');
  await click(remove());
  snapshot('remove armed');
  await click(remove());
  snapshot('file removed');
  await click(props()[4]!);
  await menuItem('18:00');
  await click(props()[2]!);
  await click(all(find(root, '.th-menu'), '.th-days button')[2]!);
  await click(all(find(root, '.th-menu'), '.th-days-ok')[0]!);
  await click(props()[3]!);
  await menuItem(t('everyN_day').replace('{n}', '3'));
  await click(props()[5]!);
  await menuItem('P1');
  snapshot('props changed');
  await click(props()[4]!);
  await type(find(root, '.th-menu input[type=time]'), '07:30');
  snapshot('time typed');
  await key(find(root, '.th-menu input'), 'Enter');
  await click(find(detail(), '.th-dfoot button', t('askAi')));
  snapshot('ai from detail');

  // 附件：粘贴和拖入
  const file = () => new window.File(['x'], 'image.png', { type: 'image/png' });
  await fire(detail(), 'paste', { clipboardData: { files: [new window.File(['x'], '笔记.txt')] } });
  snapshot('pasted');
  await fire(detail(), 'dragover', { dataTransfer: transfer([file()]) });
  snapshot('dragging file');
  await fire(detail(), 'drop', { dataTransfer: transfer([new window.File(['x'], '拖入.txt')]) });
  snapshot('dropped');

  // 拖动条
  await key(find(detail(), '.th-resize'), 'ArrowLeft');
  snapshot('resized');
  await fire(find(detail(), '.th-resize'), 'dblclick');
  snapshot('resize reset');
  await click(find(detail(), '.th-dhead button', t('close')));

  // 批量
  await click(find(root, '.th-titlerow button', t('multi')));
  await click(row('p#1'));
  await click(row('p#3'));
  await click(find(root, '.th-float button', t('finish')));
  snapshot('batch done');

  // 看板拖动
  await navItem(t('all'));
  await click(find(root, '.th-seg button', t('boardView')));
  const data = transfer();
  await fire(all(root, '.th-card').find((node) => node.dataset.key === 'p#1')!, 'dragstart', { dataTransfer: data });
  const lane = all(root, '.th-lane')[1]!;
  await fire(lane, 'dragover', { dataTransfer: data });
  snapshot('lane over');
  await fire(lane, 'drop', { dataTransfer: data });
  snapshot('lane dropped');
  await click(find(root, '.th-seg button', t('list')));

  // 设置里的写操作
  await click(find(root, '.th-nav-foot button'));
  await click(all(root, '.th-switch')[0]!);
  await key(all(root, '.th-grip')[0]!, 'ArrowDown');
  const zone = find(root, '.th-sheet select') as HTMLSelectElement;
  await act(() => { zone.value = 'Asia/Tokyo'; zone.dispatchEvent(new window.Event('change', { bubbles: true })); });
  await type(all(root, 'input[type=time]')[0]!, '07:00');
  snapshot('daily time edited');
  await click(all(root, '.th-tr button').find((node) => node.textContent === t('save'))!);
  await click(all(root, '.th-switch[role=switch]').at(-1)!);
  await click(all(root, '.th-grip ~ button.th-btn')[0]!);
  const projectRemove = () => find(root, '.th-form button.danger');
  await click(projectRemove());
  await click(projectRemove());
  snapshot('settings changed');
  await click(find(root, '.th-sheet > button', t('backToTodo')));

  // 失败时的提示
  await navItem(t('today'));
  // 只让写操作失败，读取照常，否则清单会变成只读。
  const backend = globalThis.fetch;
  const failWrites = (answer: () => Promise<unknown>) => Object.assign(globalThis, {
    fetch: (input: URL, init?: RequestInit) => (String(input).includes('/api/action') ? answer() : backend(input, init)),
  });
  failWrites(async () => ({ ok: false, status: 409, json: async () => ({ error: '改过了' }) }));
  await click(find(row('p#2'), '.th-check'));
  snapshot('conflict toast');
  failWrites(async () => { throw new Error('断网'); });
  await click(find(row('p#2'), '.th-check'));
  snapshot('network toast');
  await click(find(root, '.th-float button', t('dismiss')));
  snapshot('dismissed');
}
