// 面板的根和注册给 DSH 的几个视图。
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BADGE_POLL, PAGE_POLL } from '../config.ts';
import { AppContext, MenuContext, useApp, useStore } from '../context.ts';
import type { App, ReadyState } from '../context.ts';
import css from '../styles.css?inline';
import { icon } from './icon.tsx';
import { useMenu } from './Menu.tsx';
import { Onboarding } from './Onboarding.tsx';
import { Settings } from './Settings.tsx';
import { Workspace } from './Workspace.tsx';

function Root({ embedded }: { embedded?: boolean }) {
  const { store, ctx, t } = useApp();
  const state = useStore();
  const [screen, setScreen] = useState<'main' | 'settings'>('main');
  const [, setLocaleTick] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const menu = useMenu(root);
  useEffect(() => store.poll(PAGE_POLL), []);
  useEffect(() => ctx.locale.subscribe(() => setLocaleTick((n) => n + 1)), []);
  useEffect(() => { void store.loadSettings(); }, []);
  useEffect(() => { void store.loadLayout(); }, []);
  const { data, settings, onboarding } = state;
  // 从通知点进来时，先离开设置页。
  useEffect(() => { if (state.focus) setScreen('main'); }, [state.focus]);
  // 进了引导就走完（或主动结束），中途保存第一个项目不能把页面切走。
  const needsSetup = !embedded && data && !data.configured && settings;
  useEffect(() => { if (needsSetup && !onboarding) store.set({ onboarding: {} }); }, [needsSetup, onboarding]);
  const goSettings = () => { void store.loadSettings(); setScreen('settings'); };

  let body: ReactNode;
  if (embedded || screen === 'settings') {
    body = settings ? <Settings state={state} onBack={embedded ? null : () => setScreen('main')} />
      : state.settingsError ? (
        <div className="th-page">
          <div className="th-banner error">
            <span>{state.settingsError}</span>
            <button type="button" className="th-btn small" onClick={() => store.loadSettings()}>{t('retry')}</button>
          </div>
          {embedded ? null : <button type="button" className="th-btn small" onClick={() => setScreen('main')}>{t('back')}</button>}
        </div>
      ) : <div className="th-page"><div className="th-skel" /></div>;
  } else if (onboarding && settings) {
    // 先读到最新数据再离开引导，否则旧数据会让页面又回到引导。
    body = <Onboarding state={state} onDone={async () => { await store.load(true); store.set({ onboarding: null }); }} />;
  } else if (data?.configured) {
    body = <Workspace state={state as ReadyState} root={root} goSettings={goSettings} />;
  } else {
    body = (
      <div className="th-page">
        <div className="th-sheet">
          {state.stale ? (
            <div className="th-banner error" role="alert">
              {icon('warn', 14)}
              <span>{t('staleEmpty', { reason: state.error })}</span>
              <button type="button" className="th-btn small" onClick={() => store.load(true)}>{t('retry')}</button>
              <button type="button" className="th-btn small" onClick={goSettings}>{t('openSettings')}</button>
            </div>
          ) : [0, 1, 2].map((i) => <div key={i} className="th-skel" />)}
        </div>
      </div>
    );
  }

  const floating = embedded || screen !== 'main' || onboarding ? state.toast : null;
  return (
    <MenuContext.Provider value={Object.assign(menu.open.bind(null), { isOpen: menu.isOpen, close: menu.close })}>
      <div className={`th${embedded ? ' embedded' : ''}`} ref={root}>
        <style>{css}</style>
        {body}
        {floating ? <div className={`th-float${floating.tone === 'error' ? ' error' : ''}`} role="status"><span>{floating.message}</span></div> : null}
        {menu.element}
      </div>
    </MenuContext.Provider>
  );
}

function Badge() {
  const { store } = useApp();
  const state = useStore();
  useEffect(() => store.poll(BADGE_POLL), []);
  const count = state.data?.badge || 0;
  if (!count) return null;
  return (
    <span
      style={{
        minWidth: 16, height: 16, padding: '0 4px', borderRadius: 999, fontSize: 11, lineHeight: '16px',
        textAlign: 'center', display: 'inline-block',
        color: 'color-mix(in srgb, var(--dsw-alias-state-error-primary) 75%, var(--dsw-alias-label-primary))',
        background: 'color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, transparent)',
      }}
    >
      {count}
    </span>
  );
}

/** 插件生效期间固定的几个组件，注册到各个插槽。 */
export function createViews(app: App) {
  return {
    Page: () => <AppContext.Provider value={app}><Root /></AppContext.Provider>,
    ConfigView: ({ view }: { view: string }) => (view === 'summary' ? app.t('configSummary') : <AppContext.Provider value={app}><Root embedded={true} /></AppContext.Provider>),
    PanelIcon: ({ size }: { size: number }) => icon('board', size),
    NavBadge: () => <AppContext.Provider value={app}><Badge /></AppContext.Provider>,
  };
}
