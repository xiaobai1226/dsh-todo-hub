// 「跟进」视图。
import type { Task } from '../../shared/types.ts';
import { useApp } from '../context.ts';
import type { ReadyState, Ui } from '../context.ts';
import type { Host } from '../host.ts';
import { followSections, matches, projectOf, yearDate } from '../model.ts';
import type { Filters } from '../model.ts';
import { dot, icon } from './icon.tsx';
import { CheckButton, Empty } from './TaskRow.tsx';
import { useDailyWatch } from './useDailyWatch.ts';

function FollowRow({ task, state, ui }: { task: Task; state: ReadyState; ui: Ui }) {
  const { t } = useApp();
  const project = projectOf(state.data, task.projectId);
  const follow = task.follow!;
  const activate = () => ui.open(task.key);
  return (
    <div
      className={`th-row${state.pending[task.key] ? ' pending' : ''}${ui.sel === task.key ? ' sel' : ''}`}
      tabIndex={0} data-key={task.key} onClick={activate}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); activate(); } }}
    >
      <CheckButton task={task} state={state} />
      <div className="th-body">
        <div className="th-name">{task.title}</div>
        <div className="th-meta">
          {project ? <span>{dot(project.color)}{project.name}</span> : null}
          <span className="th-tag">{follow.state || t('followNoState')}</span>
          <span>{follow.last ? t('followLast', { date: yearDate(follow.last.at, state.data.today), result: t(`follow_${follow.last.result}`) }) : t('followNever')}</span>
          <span>{follow.ended ? t(`followEnd_${follow.ended}`) : t('followNext', { date: yearDate(follow.next, state.data.today) })}</span>
        </div>
        {follow.last?.reason ? <div className="th-clamp" title={follow.last.reason}>{follow.last.reason}</div> : null}
      </div>
    </div>
  );
}

export function FollowList({ state, ui, filters, goSettings }: { state: ReadyState; ui: Ui; filters: Filters; goSettings: () => void }) {
  const { store, ctx, t } = useApp();
  const { data, daily } = state;
  const task_ = daily?.patrol;
  useDailyWatch(task_?.running);
  const sections = followSections(data.tasks.filter((x) => matches(x, filters)), Date.now());
  const due = data.follow?.due.length ?? 0;
  return (
    <>
      {sections.length && task_ && task_.state !== 'on' ? (
        <div className="th-banner" role="status">
          {icon('warn', 14)}
          <span>{t(task_.state === 'off' ? 'followOff' : 'followPaused')}</span>
          <button type="button" className="th-btn small" onClick={goSettings}>{t('followOffLink')}</button>
        </div>
      ) : null}
      {sections.length && task_?.state === 'on' ? (
        <div className="th-actions">
          <button type="button" className="th-btn small" disabled={task_.running || state.stale || !due} onClick={() => store.runDaily('patrol')}>{icon('refresh', 13)}{t('checkNow')}</button>
          <span className="th-meta" role="status">{task_.running ? t('checking_follow') : !due ? t('allChecked') : task_.next ? t('dailyNext', { time: new Date(task_.next).toLocaleString() }) : ''}</span>
          {task_.session ? <button type="button" className="th-btn small" onClick={() => ctx.uiWorkspace.openSession(task_.session as Parameters<Host['uiWorkspace']['openSession']>[0])}>{t('seeRun')}</button> : null}
        </div>
      ) : null}
      {sections.map((s) => (
        <section key={s.id} className="th-sec">
          <div className={`th-sec-head${s.id === 'failed' ? ' red' : ''}`}><h2>{t(`followGroup_${s.id}`)}</h2><span className="n">{s.tasks.length}</span></div>
          {s.tasks.map((task) => <FollowRow key={task.key} task={task} state={state} ui={ui} />)}
        </section>
      ))}
      {sections.length ? null : <Empty title={t('emptyFollow')} hint={t('emptyFollowHint')} />}
    </>
  );
}
