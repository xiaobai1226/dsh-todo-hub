// 设置页。
import { Fragment, useRef, useState } from 'react';
import { INBOX } from '../../shared/constants.ts';
import type { Project } from '../../shared/types.ts';
import { COMMON_ZONES } from '../config.ts';
import { useApp } from '../context.ts';
import type { State } from '../store.ts';
import { ErrorText, Field, useTask } from './forms.tsx';
import { dot, icon } from './icon.tsx';
import { useWorkspaces } from './RepoPicker.tsx';
import { ServerForm } from './ServerForm.tsx';
import { DailySettings, PreparePanel, ProjectForm, ServerRow } from './SettingsRows.tsx';

export function Settings({ state, onBack }: { state: State; onBack: (() => void) | null }) {
  const { store, t, reminder } = useApp();
  const { settings } = state;
  const [adding, setAdding] = useState<'server' | 'project' | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const workspaces = useWorkspaces();
  const task = useTask();
  const zones = useRef(typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []);
  if (!settings) return null;
  const projects = settings.projects.filter((p) => p.id !== INBOX);
  const inbox = settings.projects.find((p) => p.id === INBOX);
  const live = (id: string) => state.data?.projects.find((p) => p.id === id);
  const serverName = (id: string) => settings.servers.find((s) => s.id === id)?.name;
  const move = (id: string, to: number) => {
    const ids = projects.map((p) => p.id).filter((x) => x !== id);
    ids.splice(Math.max(0, Math.min(to, ids.length)), 0, id);
    void task.run(() => store.save('/projects/order', { ids: inbox ? [INBOX, ...ids] : ids }));
  };
  const heading = (label: string, target?: 'project') => (
    <div className="th-set-h">
      <span>{label}</span>
      {target ? <button type="button" className="th-btn small" disabled={!settings.servers.length} onClick={() => setAdding(adding === target ? null : target)}>{icon('plus', 14)}{t('add')}</button> : null}
    </div>
  );
  const needsPrepare = (p: Project) => live(p.id) && !live(p.id)!.error && !live(p.id)!.ready;

  return (
    <div className="th-page">
      <div className="th-sheet">
        {onBack ? <button type="button" className="th-btn small" style={{ marginBottom: 16 }} onClick={onBack}>{icon('left', 13)}{t('backToTodo')}</button> : null}
        <h1>{t('settings')}</h1>
        <p className="th-lead">{t('settingsLead')}</p>
        <ErrorText text={task.error} />

        <div className="th-set-h">
          <span>{t('servers')}</span>
          <button type="button" className="th-btn small" onClick={() => setAdding(adding === 'server' ? null : 'server')}>{icon('plus', 14)}{t('add')}</button>
        </div>
        {settings.servers.length || adding === 'server' ? (
          <div className="th-table">
            {settings.servers.map((s) => <ServerRow key={s.id} server={s} state={state} />)}
            {adding === 'server' ? <div className="th-form"><ServerForm submitLabel={t('add')} onSaved={() => setAdding(null)} onCancel={() => setAdding(null)} /></div> : null}
          </div>
        ) : <p className="th-help">{t('addServerFirst')}</p>}

        {heading(t('projects'), 'project')}
        {projects.length || adding === 'project' ? (
          <div className="th-table">
            {projects.map((p, index) => (
              <Fragment key={p.id}>
                <div
                  className="th-tr"
                  onDragOver={(e) => { if (drag) e.preventDefault(); }}
                  onDrop={(e) => { e.preventDefault(); if (drag && drag !== p.id) move(drag, index); setDrag(null); }}
                >
                  <button
                    type="button" className="th-grip" draggable={true} aria-label={t('reorder', { name: p.name })} title={t('reorder', { name: p.name })}
                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', p.id); setDrag(p.id); }} onDragEnd={() => setDrag(null)}
                    onKeyDown={(e) => {
                      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                      e.preventDefault();
                      move(p.id, index + (e.key === 'ArrowUp' ? -1 : 1));
                    }}
                  >
                    {icon('grip')}
                  </button>
                  {dot(p.color)}
                  <div className="th-body">
                    {p.name}
                    <small>{[p.repo, settings.servers.length > 1 && serverName(p.serverId), p.workspace || t('noDir')].filter(Boolean).join(' · ')}</small>
                  </div>
                  {live(p.id)?.error ? <span className="th-tag red">{live(p.id)!.error}</span> : null}
                  <button
                    type="button" className="th-switch" role="switch" aria-checked={p.enabled !== false} aria-label={t('enabled', { name: p.name })}
                    disabled={task.busy} onClick={() => task.run(() => store.save('/projects/save', { id: p.id, enabled: p.enabled === false }))}
                  />
                  <button type="button" className="th-btn small" aria-expanded={editing === p.id} onClick={() => setEditing(editing === p.id ? null : p.id)}>{t('edit')}</button>
                </div>
                {editing === p.id ? <ProjectForm project={p} settings={settings} workspaces={workspaces} onClose={() => setEditing(null)} /> : null}
                {needsPrepare(p) ? <PreparePanel project={p} /> : null}
              </Fragment>
            ))}
            {adding === 'project' ? <ProjectForm settings={settings} workspaces={workspaces} onClose={() => setAdding(null)} /> : null}
          </div>
        ) : null}
        <p className="th-help">{t('removeNote')}</p>

        {heading(t('inbox'))}
        <div className="th-table">
          <div className="th-tr">
            {icon('inbox')}
            <div className="th-body">{inbox ? inbox.repo : t('noInbox')}{inbox ? <small>{serverName(inbox.serverId)}</small> : null}</div>
            <button type="button" className="th-btn small" disabled={!settings.servers.length} onClick={() => setEditing(editing === INBOX ? null : INBOX)}>{t(inbox ? 'change' : 'choose')}</button>
          </div>
          {editing === INBOX ? <ProjectForm inbox={true} project={inbox} settings={settings} workspaces={workspaces} onClose={() => setEditing(null)} /> : null}
          {inbox && needsPrepare(inbox) ? <PreparePanel project={inbox} /> : null}
        </div>

        {heading(t('remindSection'))}
        <p className="th-help">{t('remindHelp')}</p>
        <div className="th-actions">
          <button type="button" className="th-btn small" onClick={() => store.toast(t(reminder.test()))}>{icon('bell', 13)}{t('remindTest')}</button>
        </div>

        <DailySettings state={state} />

        {heading(t('preferences'))}
        <Field label={t('timeZone')} help={<small>{t('zoneHelp')}</small>}>
          <select
            className="th-input" value={settings.preferences.timeZone ?? ''} disabled={task.busy}
            onChange={(e) => task.run(() => store.save('/preferences', { timeZone: e.target.value || null }))}
          >
            <option value="">{t('followSystem', { zone: settings.systemTimeZone })}</option>
            <optgroup label={t('commonZones')}>{COMMON_ZONES.map((z) => <option key={z} value={z}>{z}</option>)}</optgroup>
            <optgroup label={t('allZones')}>{zones.current.filter((z) => !COMMON_ZONES.includes(z)).map((z) => <option key={z} value={z}>{z}</option>)}</optgroup>
          </select>
        </Field>
      </div>
    </div>
  );
}
