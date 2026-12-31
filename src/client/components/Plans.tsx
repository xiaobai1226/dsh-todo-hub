// 方案：清单上的摘要和单个方案的页面。
import { useState } from 'react';
import { addDays, mondayOf } from '../../shared/dates.ts';
import type { Plan } from '../../shared/types.ts';
import { useApp } from '../context.ts';
import type { ReadyState, Ui } from '../context.ts';
import { COMPARE, isOpen, matches, projectOf, shortDate } from '../model.ts';
import type { Filters, Section } from '../model.ts';
import { Board } from './Board.tsx';
import { dot, icon } from './icon.tsx';
import { Markdown } from './Markdown.tsx';
import { Sections } from './TaskRow.tsx';

export function PlanSummary({ plan, state }: { plan: Plan; state: ReadyState }) {
  const { t, labels } = useApp();
  const project = projectOf(state.data, plan.projectId);
  return (
    <>
      <span className="th-planhead">{dot(project?.color)}{plan.title}<small>{[project?.name, labels.planTime(plan)].filter(Boolean).join(' · ')}</small></span>
      <span className="th-bar" role="progressbar" aria-label={plan.title} aria-valuemin={0} aria-valuemax={plan.total} aria-valuenow={plan.done}>
        <i style={{ width: `${plan.total ? (plan.done / plan.total) * 100 : 0}%` }} />
      </span>
      <span className="th-meta">
        <span>{`${plan.done} / ${plan.total}`}</span>
        {plan.next ? <span>{t('next', { title: plan.next.title })}</span> : null}
        {plan.overdue ? <span className="th-tag red">{t('overdueCount', { n: plan.overdue })}</span> : null}
        {plan.blocked ? <span className="th-tag orange">{t('blockedCount', { n: plan.blocked })}</span> : null}
      </span>
    </>
  );
}

export function PlanDetail({ plan, state, ui, mode, filters }: { plan: Plan; state: ReadyState; ui: Ui; mode: string; filters: Filters }) {
  const { t } = useApp();
  const [showDone, setShowDone] = useState(false);
  const [showGoal, setShowGoal] = useState(false);
  const tasks = state.data.tasks.filter((x) => x.projectId === plan.projectId && x.plan?.id === plan.id
    && x.status !== 'wontdo' && matches(x, filters));
  const listed = tasks.filter((x) => showDone || isOpen(x));
  const weeks = [...new Set(listed.map((x) => (x.due ? mondayOf(x.due) : '')))].sort((a, b) => (a || '9').localeCompare(b || '9'));
  const sections: Section[] = weeks.map((week) => ({
    id: week || 'none', title: week ? `${shortDate(week)} – ${shortDate(addDays(week, 6))}` : t('noDate'),
    tasks: listed.filter((x) => (x.due ? mondayOf(x.due) : '') === week).sort(COMPARE.due),
  }));
  return (
    <>
      <div className="th-actions">
        <button type="button" className="th-btn small" onClick={() => ui.openPlan(null)}>{icon('left', 13)}{t('back')}</button>
        {plan.description ? <button type="button" className="th-btn small" aria-expanded={showGoal} onClick={() => setShowGoal(!showGoal)}>{t('planGoal')}</button> : null}
        <span className="th-spacer" />
        {mode === 'list' ? <label className="th-meta"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />{t('showDone')}</label> : null}
      </div>
      <div className="th-plan"><PlanSummary plan={plan} state={state} /></div>
      {showGoal ? <Markdown source={plan.description} /> : null}
      {mode === 'board' ? <Board tasks={tasks} state={state} ui={ui} /> : <Sections sections={sections} state={state} ui={ui} />}
    </>
  );
}
