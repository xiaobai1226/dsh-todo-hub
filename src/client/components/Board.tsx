// 看板：按进度分列，拖动或菜单只改状态。
import { useContext, useState } from 'react';
import type { Task } from '../../shared/types.ts';
import { MenuContext, useApp } from '../context.ts';
import type { ReadyState, Ui } from '../context.ts';
import { COMPARE, hasNews, isOpen, laneOf, LANES, projectOf, shortDate, writable } from '../model.ts';
import type { Lane as LaneId } from '../model.ts';
import { dot, icon } from './icon.tsx';

function Card({ task, state, ui }: { task: Task; state: ReadyState; ui: Ui }) {
  const { t, labels, actions } = useApp();
  const menu = useContext(MenuContext);
  const project = projectOf(state.data, task.projectId);
  const due = isOpen(task) ? labels.dueText(task.due, state.data.today) : { text: task.closed ? shortDate(task.closed) : '', tone: '' };
  const locked = !writable(state, task) || !!state.pending[task.key];
  return (
    <article
      className={`th-card${state.pending[task.key] ? ' pending' : ''}${ui.sel === task.key ? ' sel' : ''}`}
      draggable={!locked} tabIndex={0} data-key={task.key}
      onDragStart={(e) => e.dataTransfer.setData('text/plain', task.key)}
      onClick={() => ui.open(task.key)}
      onKeyDown={(e) => { if (e.target === e.currentTarget && e.key === 'Enter') ui.open(task.key); }}
    >
      <div>{task.title}</div>
      <div className="th-meta">
        {ui.showProject && project ? <span>{dot(project.color)}{project.name}</span> : null}
        {due.text ? <span className={`th-date ${due.tone}`}>{due.text}</span> : null}
        {task.checklist.total ? <span>{icon('steps', 12)}{`${task.checklist.done}/${task.checklist.total}`}</span> : null}
        {task.repeat && isOpen(task) ? <span title={labels.repeatLabel(task.repeat)}>{icon('repeat', 12)}</span> : null}
        {hasNews(task, Date.now()) ? <span className="th-tag green">{t('followChanged')}</span> : null}
        {task.follow && isOpen(task) ? <span title={`${t('follow')}：${labels.followSummary(task.follow, state.data.today)}`}>{icon('follow', 12)}</span> : null}
        {task.priority === 'P0' || task.priority === 'P1' ? <span className="th-tag orange">{task.priority}</span> : null}
      </div>
      <button
        type="button" className="th-ib th-move" disabled={locked} title={t('move')} aria-label={`${t('move')}：${task.title}`}
        onClick={(e) => {
          e.stopPropagation();
          menu(e.currentTarget, labels.choiceMenu<LaneId | null>(t('move'), LANES.map((l) => [l, t(`st_${l}`)]), laneOf(task), (lane) => lane !== laneOf(task) && actions.moveTo(task, lane!)));
        }}
      >
        {icon('more', 14)}
      </button>
    </article>
  );
}

function Lane({ lane, tasks, state, ui }: { lane: LaneId; tasks: Task[]; state: ReadyState; ui: Ui }) {
  const { t, actions } = useApp();
  const [over, setOver] = useState(false);
  const [all, setAll] = useState(false);
  const limit = lane === 'done' ? 6 : 30;
  const shown = all ? tasks : tasks.slice(0, limit);
  const name = t(`st_${lane}`);
  return (
    <section
      className={`th-lane${over ? ' over' : ''}`} aria-label={name}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const task = state.data.tasks.find((x) => x.key === e.dataTransfer.getData('text/plain'));
        if (task && writable(state, task) && laneOf(task) !== lane) void actions.moveTo(task, lane);
      }}
    >
      <div className="th-lane-head">
        <span>{name}</span>
        <span className="n">{tasks.length}</span>
        {lane === 'done' ? null : (
          <button type="button" className="th-ib" aria-label={t('laneAdd', { name })} title={t('laneAdd', { name })} onClick={() => ui.quickInto(lane)}>
            {icon('plus', 14)}
          </button>
        )}
      </div>
      {shown.map((task) => <Card key={task.key} task={task} state={state} ui={ui} />)}
      {tasks.length ? null : <div className="th-meta">{t('laneEmpty')}</div>}
      {shown.length < tasks.length
        ? <div className="th-actions"><button type="button" className="th-btn small" onClick={() => setAll(true)}>{t('laneMore', { n: tasks.length - shown.length })}</button></div>
        : null}
    </section>
  );
}

export function Board({ tasks, state, ui }: { tasks: Task[]; state: ReadyState; ui: Ui }) {
  return (
    <div className="th-board">
      {LANES.map((lane) => {
        const list = tasks.filter((task) => laneOf(task) === lane)
          .sort(lane === 'done' ? (a, b) => (b.closedAt || '').localeCompare(a.closedAt || '') : COMPARE.due);
        return <Lane key={lane} lane={lane} tasks={list} state={state} ui={ui} />;
      })}
    </div>
  );
}
