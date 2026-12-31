// 主视图：导航、页头、清单或看板、详情。
import { useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { INBOX } from '../../shared/constants.ts';
import { MenuContext, useApp } from '../context.ts';
import type { ReadyState, Ui } from '../context.ts';
import type { MenuGroup, MenuSpec } from '../labels.ts';
import { isActive, matches, planKey, sectionsFor } from '../model.ts';
import type { Filters, Sort } from '../model.ts';
import { Board } from './Board.tsx';
import { Detail } from './Detail.tsx';
import { FloatBar } from './FloatBar.tsx';
import { FollowList } from './Follow.tsx';
import { icon } from './icon.tsx';
import { Nav } from './Nav.tsx';
import { PlanDetail, PlanSummary } from './Plans.tsx';
import { QuickAdd } from './QuickAdd.tsx';
import type { Preset } from './QuickAdd.tsx';
import { Empty, Sections } from './TaskRow.tsx';
import { Today } from './Today.tsx';

export function Workspace({ state, root, goSettings }: { state: ReadyState; root: RefObject<HTMLDivElement | null>; goSettings: () => void }) {
  const { store, t, labels } = useApp();
  const menu = useContext(MenuContext);
  const { data } = state;
  const [view, setView] = useState('today');
  const [modes, setModes] = useState<Record<string, string>>({}); // 清单/看板按视图各记各的
  const [sel, setSel] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [navOpen, setNavOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<Filters>({});
  const [sort, setSort] = useState<Sort>('due');
  const [openPlanKey, setPlan] = useState<string | null>(null);
  const [preset, setPreset] = useState<Preset | null>(null);
  const quickRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const { focus } = state;
    if (!focus) return;
    go(focus.view ?? view);
    if (focus.key) {
      focusDetail.current = true;
      setSel(focus.key);
    }
    store.set({ focus: null });
  }, [state.focus]);

  const project = data.projects.find((p) => p.id === view);
  const known = project || ['today', 'upcoming', 'all', 'idea', 'done', 'plans', 'follow'].includes(view);
  useEffect(() => { if (!known) setView('today'); }, [known]);
  useEffect(() => { void store.loadDaily(); }, [view, state.fetchedAt]);
  const plan = view === 'plans' && openPlanKey ? data.plans.find((p) => planKey(p) === openPlanKey) : null;
  const searching = !!query.trim();
  const canBoard = !searching && (view === 'all' || (project && view !== INBOX) || !!plan);
  const modeKey = plan ? openPlanKey! : view;
  const mode = modes[modeKey] ?? 'list';
  const setMode = (next: string) => setModes((m) => ({ ...m, [modeKey]: next }));
  const isBoard = canBoard && mode === 'board';
  const task = sel ? data.tasks.find((x) => x.key === sel) : null;

  const stopPicking = () => { setPicking(false); setPicked(new Set()); };
  const headRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const focusDetail = useRef(false);
  const rowOf = (key: string | null) => root.current?.querySelector<HTMLElement>(`.th-row[data-key="${key}"],.th-card[data-key="${key}"]`);
  const closeDetail = () => {
    const key = sel;
    setSel(null);
    setTimeout(() => rowOf(key)?.focus(), 0);
  };
  // 详情盖在清单上时，清单和导航不可操作，Tab 只在详情里走。
  useEffect(() => {
    const nodes = () => [headRef.current, scrollRef.current, root.current?.querySelector<HTMLElement>('.th-nav')].filter((node): node is HTMLElement => !!node);
    const apply = () => {
      const overlay = !!scrimRef.current && getComputedStyle(scrimRef.current).display !== 'none';
      for (const node of nodes()) node.inert = overlay;
      const panel = root.current?.querySelector('.th-detail');
      if (!panel) return;
      if (overlay) {
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
      } else {
        panel.removeAttribute('role');
        panel.removeAttribute('aria-modal');
      }
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(root.current!);
    return () => {
      observer.disconnect();
      for (const node of nodes()) node.inert = false;
    };
  }, [sel, !!task]);
  const go = (id: string) => {
    setView(id);
    setSel(null);
    setPlan(null);
    setQuery('');
    setFilters({});
    setPreset(null);
    setNavOpen(false);
    stopPicking();
  };

  const ui: Ui = {
    sel, picking, picked, searching,
    showProject: searching || !(project || view === 'all' || view === 'idea'),
    showPlan: !project && !plan,
    open: (key) => { focusDetail.current = true; setSel(key); },
    openPlan: (key) => { setPlan(key); setSel(null); },
    toggle: (key) => setPicked((s) => {
      const next = new Set(s);
      if (!next.delete(key)) next.add(key);
      return next;
    }),
    stopPicking,
    quickInto: (status) => {
      setPreset({ status, planId: plan?.id });
      quickRef.current?.focus();
    },
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const node = root.current;
      if (!node || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement;
      if (target !== document.body && !node.contains(target)) return;
      if (e.key === 'Escape') {
        if (menu.isOpen) menu.close(true);
        else if (sel) closeDetail();
        else if (picking) stopPicking();
        else if (navOpen) setNavOpen(false);
        else return;
        e.preventDefault();
        return;
      }
      if (target.closest?.('input,textarea,select,[contenteditable],[role=menu]')) return;
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        quickRef.current?.focus();
      } else if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        // 焦点在详情内部时，方向键留给详情滚动。
        if (target.closest?.('.th-detail') && !target.classList.contains('th-detail')) return;
        const rows = [...node.querySelectorAll<HTMLElement>('.th-row,.th-card')];
        if (!rows.length) return;
        e.preventDefault();
        const active = document.activeElement?.closest?.<HTMLElement>('.th-row,.th-card') ?? rows.find((r) => r.dataset.key === sel);
        const index = rows.indexOf(active!);
        const next = rows[Math.max(0, Math.min(rows.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1)))]!;
        next.focus();
        if (sel) {
          focusDetail.current = false;
          setSel(next.dataset.key!);
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const HEAD: Record<string, [string | undefined, string]> = {
    today: [t('today'), labels.longDate(data.today)], upcoming: [t('upcoming'), t('upcomingSub')], all: [t('all'), t('allSub')],
    idea: [t('idea'), t('ideaSub')], done: [t('done'), t('doneSub')], plans: [plan ? plan.title : t('plans'), t('plansSub')],
    [INBOX]: [t('inbox'), t('inboxSub', { repo: project?.repo })], follow: [t('followView'), t('followSub')],
  };
  const sections = sectionsFor(view, data, { filters, sort, query });
  const filtered = Object.values(filters).some(Boolean);
  let [title, sub] = HEAD[view] || [project?.name, t('projectSub', { repo: project?.repo, dir: project?.workspace || t('noDir') })];
  if (searching) [title, sub] = [t('searchResult'), t('searchSub', { n: sections.reduce((n, x) => n + x.tasks.length, 0) })];
  else if (view === 'today') {
    const size = (id: string) => sections.find((x) => x.id === id)?.tasks.length ?? 0;
    if (size('overdue') + size('today')) sub = `${sub} · ${t('todaySummary', { overdue: size('overdue'), today: size('today') })}`;
  } else if (view === 'all' && filters.undated) sub = t('onlyUndated');
  const setFilter = (name: keyof Filters, value: string) => setFilters((f) => ({ ...f, [name]: value }));
  const filterMenu = (): MenuSpec => {
    const group = (name: keyof Filters, label: string, options: [string, string][]): MenuGroup => ({
      title: label,
      items: ([['', t('any')], ...options] as [string, string][]).map(([id, text]) => ({ label: text, checked: (filters[name] || '') === id, onSelect: () => setFilter(name, id) })),
    });
    const groups: MenuGroup[] = [];
    if (!project) groups.push(group('project', t('project'), data.projects.map((p) => [p.id, p.name])));
    groups.push(group('undated', t('date'), [['yes', t('noDate')]]));
    groups.push(group('priority', t('priority'), ['P0', 'P1', 'P2', 'P3'].map((p) => [p, p])));
    groups.push(group('type', t('type'), (['feature', 'bug', 'task'] as const).map((x) => [x, t(`type_${x}`)])));
    groups.push(group('by', t('actor'), (['me', 'ai', 'both'] as const).map((x) => [x, t(`by_${x}`)])));
    return { title: t('filter'), groups };
  };

  let content: ReactNode;
  if (searching) {
    content = sections.length ? <Sections sections={sections} state={state} ui={ui} limit={100} /> : <Empty title={t('noMatch', { query: query.trim() })} />;
  } else if (view === 'follow') {
    content = <FollowList state={state} ui={ui} filters={filters} goSettings={goSettings} />;
  } else if (view === 'plans') {
    const open = data.plans.filter((p) => p.state === 'open');
    content = plan ? <PlanDetail plan={plan} state={state} ui={{ ...ui, showProject: false }} mode={mode} filters={filters} />
      : open.length ? open.map((p) => <button key={planKey(p)} type="button" className="th-plan" onClick={() => ui.openPlan(planKey(p))}><PlanSummary plan={p} state={state} /></button>)
        : <Empty title={t('emptyPlans')} hint={t('emptyPlansHint')} />;
  } else if (isBoard) {
    const scope = data.tasks.filter((x) => (view === 'all' || x.projectId === view) && matches(x, filters));
    content = <Board tasks={scope} state={state} ui={{ ...ui, showProject: view === 'all' }} />;
  } else {
    const undated = data.tasks.filter((x) => isActive(x) && !x.due).length;
    content = (
      <>
        {view === 'today' && !filtered ? <Today key={data.today} state={state} ui={ui} sections={sections} goSettings={goSettings} />
          : sections.length ? <Sections key={view} sections={sections} state={state} ui={ui} limit={view === 'done' ? 60 : 0} />
            : filtered ? <Empty title={t('emptyFiltered')} />
              : <Empty title={t('emptyHere')} hint={project?.ready && !project.error ? t('emptyProject') : view === 'idea' ? t('emptyIdea') : null} />}
        {view === 'today' && undated && !filtered ? (
          <div className="th-hint">
            {icon('cal')}
            <span>{t('undated', { n: undated })}</span>
            <span className="th-spacer" />
            <button type="button" className="th-link" onClick={() => { go('all'); setFilters({ undated: 'yes' }); }}>{t('arrange')}</button>
          </div>
        ) : null}
      </>
    );
  }

  const failing = data.projects.filter((p) => p.error);
  const unready = data.projects.filter((p) => !p.error && !p.ready);
  const banner = (key: string, text: string, label: string | null, onClick: (() => void) | null, error?: boolean) => (
    <div key={key} className={`th-banner${error ? ' error' : ''}`} role="status">
      {icon('warn', 14)}
      <span>{text}</span>
      {label ? <button type="button" className="th-btn small" onClick={onClick!}>{label}</button> : null}
    </div>
  );

  return (
    <>
      <Nav state={state} view={view} navOpen={navOpen} go={go} goSettings={goSettings} />
      {navOpen ? <div className="th-scrim" onClick={() => setNavOpen(false)} /> : null}
      <div className={`th-main${isBoard ? ' wide' : ''}`}>
        <header className="th-head" ref={headRef}>
          <div className="th-col">
            <div className="th-titlerow">
              <button type="button" className="th-ib only-narrow" aria-label={t('openNav')} onClick={() => setNavOpen(true)}>{icon('menu')}</button>
              <div className="th-titles"><h1>{title}</h1><div className="th-sub">{sub}</div></div>
              <label className="th-search">
                {icon('search', 14)}
                <input
                  ref={searchRef} value={query} placeholder={t('search')} aria-label={t('search')} onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setQuery(''); e.currentTarget.blur(); } }}
                />
                <span className="th-kbd" aria-hidden={true}>/</span>
              </label>
              <button type="button" className={`th-ib${filtered ? ' on' : ''}`} title={t('filter')} aria-label={t('filter')} onClick={(e) => menu(e.currentTarget, filterMenu())}>{icon('filter')}</button>
              <button
                type="button" className="th-ib" title={t('sort')} aria-label={t('sort')}
                onClick={(e) => menu(e.currentTarget, labels.choiceMenu<Sort>(t('sort'), (['due', 'priority', 'updated'] as const).map((s): [Sort, string] => [s, t(`sort_${s}`)]), sort, setSort))}
              >
                {icon('sort')}
              </button>
              {isBoard || view === 'follow' || (view === 'plans' && !plan) ? null : (
                <button
                  type="button" className={`th-ib${picking ? ' on' : ''}`} title={t('multi')} aria-label={t('multi')} aria-pressed={picking}
                  onClick={() => { if (picking) stopPicking(); else { setPicking(true); setSel(null); } }}
                >
                  {icon('multi')}
                </button>
              )}
              <button type="button" className="th-ib" title={t('refresh')} aria-label={t('refresh')} disabled={state.loading} onClick={() => store.load(true)}>{icon('refresh')}</button>
              {canBoard ? (
                <div className="th-seg">
                  {(['list', 'board'] as const).map((m) => (
                    <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); stopPicking(); }}>{t(m === 'list' ? 'list' : 'boardView')}</button>
                  ))}
                </div>
              ) : null}
            </div>
            {view === 'done' || view === 'plans' || view === 'follow' ? null : <QuickAdd state={state} view={view} preset={preset} inputRef={quickRef} />}
            {filtered ? <div className="th-actions"><button type="button" className="th-btn small" onClick={() => setFilters({})}>{icon('close', 12)}{t('clearFilters')}</button></div> : null}
          </div>
        </header>
        <div className="th-scroll" ref={scrollRef}>
          <div className="th-col">
            {state.stale ? banner('stale', t(state.errorKind === 'network' ? 'stale' : 'staleReason', {
              time: state.fetchedAt ? new Date(state.fetchedAt).toLocaleString() : '', reason: state.error,
            }), t(state.errorKind === 'network' ? 'retry' : 'openSettings'), state.errorKind === 'network' ? () => store.load(true) : goSettings,
            state.errorKind === 'auth') : null}
            {failing.map((p) => banner(p.id, t('projectFailed', { name: p.name, reason: p.error }), t('openSettings'), goSettings, p.errorKind === 'auth'))}
            {unready.length && !state.stale ? banner('unready', `${unready.map((p) => p.name).join('、')}：${t('readOnly')}`, t('goPrepare'), goSettings) : null}
            {content}
          </div>
        </div>
        <FloatBar state={state} ui={ui} />
      </div>
      {task ? <div className="th-scrim detail" ref={scrimRef} onClick={closeDetail} /> : null}
      {task ? <Detail key={task.key} task={task} state={state} onClose={closeDetail} autoFocus={focusDetail.current} goSettings={goSettings} /> : null}
    </>
  );
}
