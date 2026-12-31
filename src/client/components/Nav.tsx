// 左侧导航。
import type { ReactNode } from 'react';
import { INBOX } from '../../shared/constants.ts';
import { useApp } from '../context.ts';
import type { ReadyState } from '../context.ts';
import { navCounts } from '../model.ts';
import { dot, icon } from './icon.tsx';

export function Nav({ state, view, navOpen, go, goSettings }: {
  state: ReadyState; view: string; navOpen: boolean; go: (id: string) => void; goSettings: () => void;
}) {
  const { t } = useApp();
  const { data } = state;
  const counts = navCounts(data, Date.now());
  const news = counts.followNews ? t(counts.follow ? 'followNavNews' : 'followNavEnded', { n: counts.follow, m: counts.followNews }) : null;
  // mark 是橙色圆点的说明；有圆点时，即使数量为 0 也要显示。
  const item = (id: string, lead: ReactNode, label: string, n?: number, red?: boolean, mark?: string | null) => (
    <button key={id} type="button" className="th-item" aria-current={view === id ? 'page' : undefined} onClick={() => go(id)}>
      {lead}
      <span>{label}</span>
      {n || mark ? (
        <span className={`n${red ? ' red' : ''}`} title={mark || (red ? t('dueCountHint') : undefined)}>
          {mark ? <i className="th-news" role="img" aria-label={mark} /> : null}
          {n || null}
        </span>
      ) : null}
    </button>
  );
  const inbox = data.projects.find((p) => p.id === INBOX);
  return (
    <nav className={`th-nav${navOpen ? ' open' : ''}`} aria-label={t('title')}>
      <div className="th-nav-title">{t('title')}</div>
      {inbox ? item(INBOX, icon('inbox'), t('inbox'), counts.projects[INBOX]) : null}
      {item('today', icon('today'), t('today'), counts.today, true)}
      {item('upcoming', icon('upcoming'), t('upcoming'), counts.upcoming)}
      {item('all', icon('all'), t('all'), counts.all)}
      {item('idea', icon('idea'), t('idea'), counts.idea)}
      {item('done', icon('done'), t('done'))}
      {item('plans', icon('plans'), t('plans'), counts.plans)}
      {item('follow', icon('follow'), t('followView'), counts.follow, false, news)}
      <div className="th-nav-head">
        <span>{t('projects')}</span>
        <button type="button" aria-label={t('addProject')} title={t('addProject')} onClick={goSettings}>{icon('plus', 14)}</button>
      </div>
      {data.projects.filter((p) => p.id !== INBOX).map((p) => item(p.id, dot(p.color), p.name, counts.projects[p.id]))}
      <div className="th-nav-foot">
        <button type="button" className="th-item" onClick={goSettings}>{icon('gear')}<span>{t('settings')}</span></button>
      </div>
    </nav>
  );
}
