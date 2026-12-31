// 「今天」：清单上方和里面的今日简报。
import { useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { INBOX } from '../../shared/constants.ts';
import type { Task } from '../../shared/types.ts';
import { MenuContext, useApp } from '../context.ts';
import type { ReadyState, Ui } from '../context.ts';
import type { Host } from '../host.ts';
import { followNews, isOpen, mergeBrief, projectOf, shortDate, sourceName } from '../model.ts';
import type { BriefAdvice, BriefItem, Section } from '../model.ts';
import { icon } from './icon.tsx';
import type { IconName } from './icon.tsx';
import { Markdown } from './Markdown.tsx';
import { Empty, Row, Sections } from './TaskRow.tsx';
import { useDailyWatch } from './useDailyWatch.ts';

const FOLD_KEY = 'dsh-todo-hub.brief-folded';
const readFolded = () => { try { return window.localStorage.getItem(FOLD_KEY); } catch { return null; } };

const clockOf = (at: number | string) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** 「今天」：简报的重点排在最前，建议挂在对应的待办上。收起后就是普通清单。 */
export function Today({ state, ui, sections, goSettings }: { state: ReadyState; ui: Ui; sections: Section[]; goSettings: () => void }) {
  const { t } = useApp();
  const { data } = state;
  const [folded, setFolded] = useState(() => readFolded() === data.today);
  const fold = (next: boolean) => {
    setFolded(next);
    try { window.localStorage.setItem(FOLD_KEY, next ? data.today : ''); } catch { /* 存不下就只在这次收起 */ }
  };
  const { focus, rest, advice } = folded ? { focus: [], rest: sections, advice: undefined } : mergeBrief(sections, data);
  return (
    <>
      <BriefSection state={state} ui={ui} focus={focus} advice={advice} folded={folded} fold={fold} goSettings={goSettings} />
      {rest.length ? <Sections sections={rest} state={state} ui={ui} advice={advice} />
        : sections.length ? null : <Empty mark="done" title={t('todayDone')} hint={t('todayDoneHint')} />}
    </>
  );
}

/** 图标加一段说明的行。 */
const info = (name: IconName, key: string, body: ReactNode) => (
  <div key={key} className="th-info">{icon(name, 15)}<div className="th-body">{body}</div></div>
);

function BriefSection({ state, ui, focus, advice, folded, fold, goSettings }: {
  state: ReadyState;
  ui: Ui;
  focus: { item: BriefItem; task: Task }[];
  advice: Map<string, BriefAdvice> | undefined;
  folded: boolean;
  fold: (next: boolean) => void;
  goSettings: () => void;
}) {
  const { store, ctx, t } = useApp();
  const menu = useContext(MenuContext);
  const { data, daily } = state;
  const brief = data.brief;
  const task_ = daily?.brief;
  const [showReview, setShowReview] = useState<boolean | null>(null);
  useDailyWatch(task_?.running);
  if (!brief && !(task_ && task_.state !== 'off')) return null;

  const now = Date.now();
  const isToday = (at: string | null | undefined) => !!at && new Date(at).toDateString() === new Date(now).toDateString();
  const running = !!task_?.running;
  const failed = !brief && !running && task_?.state === 'on' && isToday(task_.lastRun);
  const status = running ? t(brief ? 'briefUpdating' : 'briefRunning')
    : brief ? t('briefAt', { time: clockOf(brief.at) })
      : failed ? '' : task_?.state !== 'on' ? t('briefStopped')
        : isToday(task_.next) ? t('briefNext', { time: clockOf(task_.next!) }) : t('briefIdle');
  const canRun = task_?.state === 'on';
  const run = () => store.runDaily('brief');
  const review = brief?.review;
  const reviewOpen = !!review && (showReview ?? review.date === data.today);
  const more = [
    ...brief && canRun && !running && !state.stale ? [{ label: t('briefRefresh'), onSelect: run }] : [],
    ...review ? [{ label: t('briefReview', { date: shortDate(review.date) }), checked: reviewOpen && !folded, onSelect: () => { setShowReview(folded || !reviewOpen); fold(false); } }] : [],
    ...review && brief!.url ? [{ label: t('oldReviews', { source: sourceName(state.data, projectOf(state.data, INBOX)) }), onSelect: () => { window.open(brief!.url!, '_blank', 'noreferrer'); } }] : [],
    ...task_?.session ? [{ label: t('seeRun'), onSelect: () => ctx.uiWorkspace.openSession(task_.session as Parameters<Host['uiWorkspace']['openSession']>[0]) }] : [],
    { label: t('settings'), onSelect: goSettings },
  ];

  const news = data.tasks.flatMap((x) => {
    const kind = followNews(x, now);
    return kind ? [[x, kind] as const] : [];
  });
  const empty = brief && !focus.length && !advice?.size && !brief.routine;

  return (
    <section className="th-sec" aria-label={t('briefName')}>
      <div className="th-sec-head">
        <h2>{t(focus.length ? 'briefFocus' : 'briefName')}</h2>
        {focus.length ? <span className="n">{focus.filter(({ task }) => isOpen(task)).length}</span> : null}
        <span className="th-spacer" />
        <span role="status">{focus.length ? `${t('briefName')} · ${status}` : status}</span>
        {!brief && canRun ? <button type="button" className="th-btn small" disabled={running || state.stale} onClick={run}>{t(failed ? 'briefRetry' : 'briefNow')}</button> : null}
        <button
          type="button" className="th-ib" title={t('more')} aria-label={t('more')}
          onClick={(e) => menu(e.currentTarget, { title: t('more'), groups: [{ items: more }] })}
        >
          {icon('more')}
        </button>
        {brief || news.length ? (
          <button
            type="button" className="th-ib th-fold" aria-expanded={!folded} title={t(folded ? 'unfoldBrief' : 'foldBrief')} aria-label={t(folded ? 'unfoldBrief' : 'foldBrief')}
            onClick={() => fold(!folded)}
          >
            {icon('left', 14)}
          </button>
        ) : null}
      </div>
      {folded ? null : (
        <>
          {failed ? info('warn', 'failed', t('briefFailed')) : null}
          {focus.map(({ task, item }) => <Row key={task.key} task={task} state={state} ui={ui} focus={item} advice={advice!.get(task.key)} />)}
          {news.map(([x, kind]) => info('follow', x.key, (
            <>
              <button type="button" className="th-title-btn" onClick={() => ui.open(x.key)}>{x.title}</button>
              <span className={`th-tag ${kind === 'changed' ? 'green' : 'orange'}`}>{t(kind === 'expired' ? 'followEnd_expired' : `follow_${kind}`)}</span>
              {' '}
              {[kind === 'changed' ? x.follow!.state : '', x.follow!.last?.reason].filter(Boolean).join(' · ')}
            </>
          )))}
          {brief?.routine ? info('repeat', 'routine', <><b>{t('briefRoutine')}</b>{brief.routine}</>) : null}
          {empty ? info('done', 'empty', t('briefEmpty')) : null}
          {reviewOpen ? info('all', 'review', <><b>{t('briefReview', { date: shortDate(review!.date) })}</b><Markdown source={review!.text} /></>) : null}
        </>
      )}
    </section>
  );
}
