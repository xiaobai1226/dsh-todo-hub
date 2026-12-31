// 底部浮动条：多选时批量操作，平时显示提示。
import { useContext } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import type { BatchOp } from '../../shared/api.ts';
import type { Priority, Status } from '../../shared/types.ts';
import { MenuContext, useApp } from '../context.ts';
import type { ReadyState, Ui } from '../context.ts';
import { ref } from '../model.ts';
import { icon } from './icon.tsx';

export function FloatBar({ state, ui }: { state: ReadyState; ui: Ui }) {
  const { store, t, labels } = useApp();
  const menu = useContext(MenuContext);
  const { toast } = state;
  if (ui.picking) {
    const tasks = state.data.tasks.filter((x) => ui.picked.has(x.key));
    const busy = !!state.pending.batch;
    const run = async (op: BatchOp) => {
      const items = tasks.map((x) => ({ ...ref(x), ifUpdated: x.updated }));
      await store.batch(items, op, new Map(tasks.map((x) => [x.key, x.title])));
      ui.stopPicking();
    };
    const button = (label: string, lead: ReactNode, onClick: (e: MouseEvent<HTMLButtonElement>) => void) => (
      <button type="button" disabled={busy || !tasks.length} onClick={onClick}>{lead}{label}</button>
    );
    return (
      <div className="th-float" role="toolbar">
        <span>{t('selected', { n: tasks.length })}</span>
        {button(t('date'), icon('cal', 14), (e) => menu(e.currentTarget, labels.dateMenu(null, state.data.today, (due) => run({ due }))))}
        {button(t('priority'), icon('flag', 14), (e) => menu(e.currentTarget, labels.choiceMenu<Priority | ''>(t('priority'), labels.priorityOptions(), undefined, (p) => run({ priority: p || null }))))}
        {button(t('status'), null, (e) => menu(e.currentTarget, labels.choiceMenu<Status>(t('status'), labels.statusOptions(), undefined, (status) => run({ status }))))}
        {button(t('finish'), icon('check', 14), () => run({ done: true }))}
        <button type="button" aria-label={t('exitMulti')} title={t('exitMulti')} onClick={ui.stopPicking}>{icon('close', 14)}</button>
      </div>
    );
  }
  if (!toast) return null;
  return (
    <div className={`th-float${toast.tone === 'error' ? ' error' : ''}`} role={toast.tone === 'error' ? 'alert' : 'status'}>
      <span>{toast.message}</span>
      {toast.action ? <button type="button" onClick={toast.action}>{toast.actionLabel}</button> : null}
      {toast.tone === 'error' ? <button type="button" onClick={store.dismiss}>{t('dismiss')}</button> : null}
    </div>
  );
}
