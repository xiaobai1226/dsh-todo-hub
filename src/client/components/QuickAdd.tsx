// 清单顶部的快速添加。
import { useContext, useEffect, useRef, useState } from 'react';
import type { FocusEvent, FormEvent, ReactNode, RefObject } from 'react';
import { INBOX } from '../../shared/constants.ts';
import type { Priority, Status } from '../../shared/types.ts';
import { MenuContext, useApp } from '../context.ts';
import type { ReadyState } from '../context.ts';
import type { MenuSpec } from '../labels.ts';
import { dot, icon } from './icon.tsx';

/** 从看板某一列或方案里点「新建」时带过来的默认值。 */
export interface Preset {
  status?: Status;
  planId?: number;
}

interface Values {
  due: string | null;
  projectId: string | null;
  priority: Priority | '';
  planId: number | null;
}

export function QuickAdd({ state, view, preset, inputRef }: {
  state: ReadyState; view: string; preset: Preset | null; inputRef: RefObject<HTMLInputElement | null>;
}) {
  const { store, t, labels } = useApp();
  const menu = useContext(MenuContext);
  const targets = state.data.projects.filter((p) => p.ready && !p.error);
  // 正在看某个项目而它不可写时，不能悄悄改存到别处。
  const viewing = state.data.projects.find((p) => p.id === view);
  const fallback = viewing ? targets.find((p) => p.id === view) : targets.find((p) => p.id === INBOX) || targets[0];
  const defaults: Values = { due: view === 'today' ? state.data.today : null, projectId: null, priority: '', planId: null };
  const [title, setTitle] = useState('');
  const [focused, setFocused] = useState(false);
  const [choosing, setChoosing] = useState(false);
  useEffect(() => { if (!menu.isOpen) setChoosing(false); }, [menu.isOpen]);
  const [values, setValues] = useState(defaults);
  const pressing = useRef(false);
  // 点别处时等这次点击结束再收起，否则清单在按下和松开之间上移，点击会落到别的行。
  useEffect(() => {
    const down = () => { pressing.current = true; };
    const up = () => { pressing.current = false; };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointerup', up, true);
    };
  }, []);
  const blur = (e: FocusEvent<HTMLFormElement>) => {
    const form = e.currentTarget;
    if (form.contains(e.relatedTarget)) return;
    if (!pressing.current) setFocused(false);
    else document.addEventListener('pointerup', () => setTimeout(() => {
      if (!form.contains(document.activeElement)) setFocused(false);
    }, 0), { once: true });
  };
  useEffect(() => { setValues({ ...defaults, planId: preset?.planId ?? null }); }, [view, preset]);
  const project = targets.find((p) => p.id === values.projectId) || fallback;
  const plans = project ? state.data.plans.filter((p) => p.projectId === project.id && p.state === 'open') : [];
  const plan = plans.find((p) => p.id === values.planId);
  const busy = !!state.pending.create;
  const disabled = !project || state.stale;
  const status: Status = view === 'idea' ? 'idea' : preset?.status || 'ready';
  const due = values.due ? labels.dueText(values.due, state.data.today).text : null;
  const patch = (next: Partial<Values>) => {
    setValues((v) => ({ ...v, ...next }));
    inputRef.current?.focus(); // 选完回到输入框，回车就是保存
  };
  const expanded = focused || title || choosing;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || disabled || busy) return;
    const input = { title: title.trim(), status, due: values.due || undefined, priority: values.priority || undefined, planId: plan?.id };
    const result = await store.act('create', { action: 'create', projectId: project!.id, input }, { quiet: true });
    if (result.error) return;
    setTitle('');
    setValues({ ...defaults, projectId: values.projectId, planId: preset?.planId ?? null });
    store.toast(project!.id === view ? t('created') : t('createdIn', { name: project!.name }));
  }

  const chip = (label: ReactNode, set: boolean, spec: () => MenuSpec, lead: ReactNode) => (
    <button
      type="button" className={`th-chip${set ? ' set' : ''}`} disabled={disabled}
      // 点芯片时不让输入框失焦，芯片才不会消失。
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => { setChoosing(true); menu(e.currentTarget, spec()); }}
    >
      {lead}
      {label}
    </button>
  );

  return (
    <form
      className="th-quick" onSubmit={submit}
      onFocus={() => setFocused(true)}
      onBlur={blur}
    >
      <div className="th-quick-line">
        {icon('plus')}
        <input
          ref={inputRef} value={title} maxLength={250} disabled={disabled} onChange={(e) => setTitle(e.target.value)}
          placeholder={t(!project ? (viewing ? (viewing.error ? 'quickError' : 'quickNotReady') : 'quickNone') : status === 'idea' ? 'quickIdea' : 'quick')} aria-label={t('quick')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault();
            if (e.key === 'Escape') {
              e.stopPropagation();
              setTitle('');
              e.currentTarget.blur();
            }
          }}
        />
        {disabled ? null : <span className="th-kbd" aria-hidden={true}>N</span>}
      </div>
      {expanded && project ? (
        <div className="th-chips">
          {chip(due || t('date'), !!values.due, () => labels.dateMenu(values.due, state.data.today, (value) => patch({ due: value })), icon('cal', 12))}
          {chip(project.name, false, () => labels.choiceMenu(t('project'), targets.map((p): [string, string] => [p.id, p.name]), project.id, (id) => patch({ projectId: id, planId: null })), dot(project.color))}
          {chip(values.priority || t('priority'), !!values.priority, () => labels.choiceMenu<Priority | ''>(t('priority'), labels.priorityOptions(), values.priority, (priority) => patch({ priority })), icon('flag', 12))}
          {plans.length ? chip(plan?.title || t('plan'), !!plan, () => labels.choiceMenu<number | null>(t('plan'), [[null, t('noPlan')], ...plans.map((p): [number, string] => [p.id, p.title])], plan?.id ?? null, (planId) => patch({ planId })), icon('plans', 12)) : null}
          {status !== 'ready' && status !== 'idea' ? <span className="th-tag">{t(`st_${status}`)}</span> : null}
          <span className="th-spacer" />
          <button type="submit" className="th-btn primary small" disabled={!title.trim() || busy} onMouseDown={(e) => e.preventDefault()}>{t('addTask')}</button>
        </div>
      ) : null}
    </form>
  );
}
