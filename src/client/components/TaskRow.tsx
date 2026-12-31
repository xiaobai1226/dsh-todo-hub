// 清单里的一条待办，以及按分组排列的清单。
import { useContext, useState } from 'react';
import type { Task, TaskStatus } from '../../shared/types.ts';
import { MenuContext, useApp } from '../context.ts';
import type { ReadyState, Ui } from '../context.ts';
import { hasNews, isOpen, projectOf, shortDate, writable } from '../model.ts';
import type { BriefAdvice, BriefItem, Section } from '../model.ts';
import { dot, icon } from './icon.tsx';
import type { IconName } from './icon.tsx';
import { CopyButton } from './Markdown.tsx';

export function CheckButton({ task, state }: { task: Task; state: ReadyState }) {
  const { t, actions } = useApp();
  const pending = state.pending[task.key];
  const closing = pending?.action === 'done' || pending?.action === 'wontdo';
  const on = closing || (!isOpen(task) && pending?.action !== 'reopen');
  const label = t(isOpen(task) ? 'markDone' : 'reopen');
  return (
    <button
      type="button" className={`th-check${on ? ' done' : ''}${task.priority === 'P0' || task.priority === 'P1' ? ' high' : ''}`}
      disabled={!!pending || !writable(state, task)} aria-label={`${label}：${task.title}`} title={label}
      onClick={(e) => { e.stopPropagation(); void actions.toggleDone(task); }}
    >
      {icon('check', 11)}
    </button>
  );
}

const STATUS_TONE: Partial<Record<TaskStatus, string>> = { doing: ' green', blocked: ' orange' };

function Meta({ task, state, showProject, showPlan, showDone }: {
  task: Task; state: ReadyState; showProject: boolean; showPlan: boolean; showDone: boolean;
}) {
  const { t, labels } = useApp();
  const project = projectOf(state.data, task.projectId);
  const { done, total } = task.checklist;
  const tone = STATUS_TONE[task.status] || '';
  return (
    <div className="th-meta">
      {showProject && project ? <span>{dot(project.color)}{project.name}</span> : null}
      {['doing', 'review', 'blocked', 'idea', 'wontdo', ...(showDone ? ['done'] : [])].includes(task.status)
        ? <span className={`th-tag${tone}`}>{t(`st_${task.status}`)}</span> : null}
      {showPlan && task.plan ? <span>{icon('plans', 12)}{task.plan.title}</span> : null}
      {task.priority === 'P0' || task.priority === 'P1' ? <span className="th-tag orange">{task.priority}</span> : null}
      {total ? <span>{icon('steps', 12)}{`${done}/${total}`}</span> : null}
      {task.repeat && isOpen(task) ? <span title={labels.repeatLabel(task.repeat)}>{icon('repeat', 12)}{labels.repeatLabel(task.repeat)}</span> : null}
      {task.remind && isOpen(task) ? <span title={t('remind')}>{icon('bell', 12)}{task.remind}</span> : null}
      {hasNews(task, Date.now()) ? <span className="th-tag green">{t('followChanged')}</span> : null}
      {task.follow && isOpen(task) ? <span title={`${t('follow')}：${labels.followSummary(task.follow, state.data.today)}`}>{icon('follow', 12)}{task.follow.state || labels.everyLabel(task.follow.every)}</span> : null}
      {task.by ? <span>{t(`by_${task.by}`)}</span> : null}
    </div>
  );
}

/** 可复制的文案：平时一行，点开看全文。 */
function CopyLine({ value }: { value: string }) {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <div className="th-copy" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="th-copy-text" aria-expanded={open} title={t(open ? 'fold' : 'unfold')} onClick={() => setOpen(!open)}>{value}</button>
      <CopyButton value={value} />
    </div>
  );
}

/** focus、advice 是简报对这条待办的说明和建议。 */
export function Row({ task, state, ui, focus, advice }: {
  task: Task; state: ReadyState; ui: Ui; focus?: BriefItem; advice?: BriefAdvice;
}) {
  const { t, labels, actions } = useApp();
  const menu = useContext(MenuContext);
  const { picking, picked } = ui;
  const chosen = picked.has(task.key);
  const due = isOpen(task) ? labels.dueText(task.due, state.data.today) : { text: task.closed ? shortDate(task.closed) : '', tone: '' };
  const activate = () => (picking ? ui.toggle(task.key) : ui.open(task.key));
  const canWrite = writable(state, task) && !state.pending[task.key];
  const project = focus ? projectOf(state.data, task.projectId) : null;
  const steps = focus && isOpen(task) && !picking;
  const advised = advice && isOpen(task) && !picking;
  return (
    <div
      className={`th-row${focus ? ' focus' : ''}${focus || advised ? ' noted' : ''}${state.pending[task.key] ? ' pending' : ''}${isOpen(task) ? '' : ' closed'}${ui.sel === task.key || chosen ? ' sel' : ''}`}
      tabIndex={0} data-key={task.key} onClick={activate}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate();
        }
      }}
    >
      {picking
        ? <span className={`th-box${chosen ? ' on' : ''}`} role="checkbox" aria-checked={chosen} aria-label={t('selectItem', { title: task.title })}>{icon('check', 11)}</span>
        : <CheckButton task={task} state={state} />}
      <div className="th-body">
        <div className="th-name">{task.title}</div>
        {focus ? null : <Meta task={task} state={state} showProject={ui.showProject} showPlan={ui.showPlan} showDone={ui.searching} />}
      </div>
      {picking || !isOpen(task) ? null : (
        <div className="th-acts" onClick={(e) => e.stopPropagation()}>
          <button
            type="button" className="th-ib" disabled={!canWrite} title={t('changeDate')} aria-label={`${t('changeDate')}：${task.title}`}
            onClick={(e) => menu(e.currentTarget, labels.dateMenu(task.due, state.data.today, (due_) => actions.change(task, { due: due_ }), !!(task.repeat || task.remind)))}
          >
            {icon('cal', 14)}
          </button>
          <button
            type="button" className="th-ib" title={t('askAi')} aria-label={`${t('askAi')}：${task.title}`}
            disabled={!!state.pending[`ai:${task.key}`]} onClick={() => actions.handToAi(task, projectOf(state.data, task.projectId))}
          >
            {icon('spark', 14)}
          </button>
        </div>
      )}
      {due.text ? <span className={`th-date ${due.tone}`}>{due.text}</span> : null}
      {focus ? (
        <div className="th-under">
          <div className="th-reason">{project ? <span>{dot(project.color)}{project.name}</span> : null}{focus.reason}</div>
          {steps && focus.step ? <div><b>{t('briefStep')}</b>{focus.step}</div> : null}
          {steps && focus.copy ? <CopyLine value={focus.copy} /> : null}
        </div>
      ) : null}
      {advised ? (
        <div className="th-under th-advice">
          <span><b>{t('briefAdvice')}</b>{advice.reason}</span>
          <button
            type="button" className="th-btn small" disabled={!canWrite}
            onClick={(e) => { e.stopPropagation(); void (advice.wontdo ? actions.closeTask(task, 'wontdo') : actions.moveDue(task, advice.to!)); }}
          >
            {advice.wontdo ? t('wontdo') : t('moveTo', { date: shortDate(advice.to!) })}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export const Empty = ({ title, hint, mark }: { title: string; hint?: string | null; mark?: IconName }) => (
  <div className="th-empty">{mark ? icon(mark, 34) : null}<strong>{title}</strong>{hint}</div>
);

export function Sections({ sections, state, ui, limit, advice }: {
  sections: Section[]; state: ReadyState; ui: Ui; limit?: number; advice?: Map<string, BriefAdvice>;
}) {
  const { t, labels } = useApp();
  const [all, setAll] = useState(false);
  let budget = all || !limit ? Infinity : limit;
  const total = sections.reduce((n, s) => n + s.tasks.length, 0);
  const shown = sections.map((s) => {
    const tasks = s.tasks.slice(0, Math.max(0, budget));
    budget -= tasks.length;
    return { ...s, shownTasks: tasks };
  }).filter((s) => s.shownTasks.length);
  return (
    <>
      {shown.map((s) => (
        <section key={s.id} className="th-sec">
          <div className={`th-sec-head${s.tone ? ` ${s.tone}` : ''}`}>
            <h2>{labels.sectionTitle(s.title, state.data.today)}</h2>
            <span className="n">{s.tasks.length}</span>
          </div>
          {s.shownTasks.map((task) => <Row key={task.key} task={task} state={state} ui={ui} advice={advice?.get(task.key)} />)}
        </section>
      ))}
      {!all && limit && total > limit
        ? <div className="th-actions"><button type="button" className="th-btn small" onClick={() => setAll(true)}>{t('showMore', { n: total - limit })}</button></div>
        : null}
    </>
  );
}
