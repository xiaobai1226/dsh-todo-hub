// 设置页里的各种行和表单。
import { useEffect, useState } from 'react';
import type { DailyName, Project, Server, SettingsView, WorkspaceChoice } from '../../shared/types.ts';
import { api } from '../api.ts';
import { useApp } from '../context.ts';
import type { State } from '../store.ts';
import { ConfirmButton, ErrorText, Field, useTask } from './forms.tsx';
import { icon } from './icon.tsx';
import { PrepareRow, RepoPicker, WorkspaceSelect } from './RepoPicker.tsx';
import { ServerForm } from './ServerForm.tsx';

export function ServerRow({ server, state }: { server: SettingsView['servers'][number]; state: State }) {
  const { store, t } = useApp();
  const [editing, setEditing] = useState(false);
  const [tested, setTested] = useState<object | null>(null);
  const task = useTask();
  const projects = (state.data?.projects || []).filter((p) => p.serverId === server.id);
  const authFailed = projects.some((p) => p.errorKind === 'auth');
  const offline = !authFailed && projects.some((p) => p.errorKind === 'network');
  return (
    <>
      <div className="th-tr">
        <div className="th-body">
          {server.name}
          <small>{[server.url, server.user && t('account', { user: server.user }), t(server.tokenSet ? 'tokenSet' : 'tokenMissing')].filter(Boolean).join(' · ')}</small>
        </div>
        {authFailed ? <span className="th-tag red">{t('tokenBad')}</span> : offline ? <span className="th-tag orange">{t('unreachable')}</span>
          : tested ? <span className="th-ok">{icon('done', 14)}{t('ok')}</span> : null}
        <button type="button" className="th-btn small" disabled={task.busy} onClick={() => task.run(async () => { setTested(null); setTested(await api('/servers/test', { id: server.id })); })}>{t('test')}</button>
        <button type="button" className="th-btn small" aria-expanded={editing} onClick={() => setEditing(!editing)}>{t('editServer')}</button>
        <ConfirmButton label={t('remove')} disabled={task.busy} onConfirm={() => task.run(() => store.save('/servers/remove', { id: server.id }))} />
        {task.error ? <div style={{ width: '100%' }}><ErrorText text={task.error} /></div> : null}
      </div>
      {editing ? (
        <div className="th-form">
          <ServerForm server={server} submitLabel={t('save')} onSaved={() => { setEditing(false); setTested(null); }} onCancel={() => setEditing(false)} />
        </div>
      ) : null}
    </>
  );
}

export function ProjectForm({ project, settings, workspaces, onClose, inbox }: {
  project?: Project;
  settings: SettingsView;
  workspaces: WorkspaceChoice[];
  onClose: () => void;
  inbox?: boolean;
}) {
  const { store, t } = useApp();
  const [serverId, setServer] = useState<string | undefined>(project?.serverId ?? settings.servers[0]?.id);
  const [repo, setRepo] = useState<{ repo: string; private: boolean } | null>(project ? { repo: project.repo, private: true } : null);
  const [name, setName] = useState(project?.name ?? (inbox ? t('inbox') : ''));
  const [color, setColor] = useState(project?.color);
  const [workspace, setWorkspace] = useState(project?.workspace ?? '');
  const [changing, setChanging] = useState(!project);
  const task = useTask();
  const server: Server | undefined = settings.servers.find((s) => s.id === serverId);
  const taken = new Set(settings.projects.filter((p) => p.id !== project?.id && p.serverId === serverId).map((p) => p.repo.toLowerCase()));
  const submit = () => task.run(async () => {
    await store.save('/projects/save', {
      id: project?.id, inbox, serverId, repo: repo!.repo, name: name.trim() || repo!.repo.split('/')[1], color, workspace,
    });
    onClose();
  });
  return (
    <div className="th-form">
      {settings.servers.length > 1 ? (
        <Field label={t('chooseServer')}>
          <select className="th-input" value={serverId} onChange={(e) => { setServer(e.target.value); setRepo(null); setChanging(true); }}>
            {settings.servers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
      ) : null}
      <div className="th-field">
        <span>{t('repoLabel')}</span>
        {changing ? (
          <RepoPicker
            serverId={serverId} server={server} multi={false} picked={new Set(repo ? [repo.repo] : [])} taken={taken}
            onToggle={(r) => { setRepo(r); if (!project && !inbox) setName(r.repo.split('/')[1]!); }}
          />
        ) : (
          <div className="th-actions" style={{ marginTop: 0 }}>
            <span>{repo!.repo}</span>
            <button type="button" className="th-btn small" onClick={() => setChanging(true)}>{t('change')}</button>
          </div>
        )}
      </div>
      {repo && !repo.private ? <div className="th-banner">{icon('warn', 14)}<span>{t('publicWarn')}</span></div> : null}
      <>
        {inbox ? null : <Field label={t('displayName')}><input className="th-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></Field>}
        <div className="th-field">
          <span>{t('localDir')}</span>
          <WorkspaceSelect value={workspace} workspaces={workspaces} onChange={setWorkspace} label={t('localDir')} />
          <small>{t('dirHelp')}</small>
        </div>
        {project && !inbox ? (
          <div className="th-field">
            <span>{t('color')}</span>
            <div className="th-swatches">
              {settings.colors.map((c, i) => (
                <button
                  key={c} type="button" className="th-swatch" style={{ background: c }} aria-label={t('colorNames').split(',')[i]} title={t('colorNames').split(',')[i]} aria-pressed={color === c} onClick={() => setColor(c)}
                />
              ))}
            </div>
          </div>
        ) : null}
      </>
      <div className="th-actions">
        {project ? <ConfirmButton label={t('remove')} disabled={task.busy} onConfirm={() => task.run(async () => { await store.save('/projects/remove', { id: project.id }); onClose(); })} /> : null}
        <span className="th-spacer" />
        <button type="button" className="th-btn" onClick={onClose}>{t('cancel')}</button>
        <button type="button" className="th-btn primary" disabled={task.busy || !repo} onClick={submit}>{t(project ? 'save' : 'add')}</button>
      </div>
      <ErrorText text={task.error} />
    </div>
  );
}

/** 仓库缺标签时，在项目下面给预览和确认。 */
export function PreparePanel({ project }: { project: Project }) {
  const { store, t } = useApp();
  const [needs, setNeeds] = useState<number | null>(null);
  const task = useTask();
  return (
    <div className="th-form">
      <p className="th-help">{t('prepareHelp')}</p>
      <div className="th-table" style={{ marginTop: 8 }}><PrepareRow project={project} onState={(_, n) => setNeeds(n)} /></div>
      {needs ? (
        <div className="th-actions">
          <button
            type="button" className="th-btn primary small" disabled={task.busy}
            onClick={() => task.run(async () => {
              await api('/projects/prepare', { projectId: project.id, apply: true });
              await store.load(true);
              store.toast(t('prepared'));
            })}
          >
            {t('prepare')}
          </button>
        </div>
      ) : null}
      <ErrorText text={task.error} />
    </div>
  );
}

function DailyRow({ name, state }: { name: DailyName; state: State }) {
  const { store, t } = useApp();
  const entry = state.daily![name];
  const task = useTask();
  const [time, setTime] = useState<string | null>(null);
  const on = entry.state === 'on';
  const value = time ?? entry.time ?? '';
  const ready = /^\d\d:\d\d$/.test(value);
  const blocked = name === 'brief' && !state.daily!.inbox && !on;
  const status = !entry.available ? t('dailyUnavailable') : blocked ? t('dailyNeedInbox') : entry.state === 'archived' ? t('dailyIsArchived')
    : entry.state === 'paused' ? t('dailyIsPaused') : !on ? t('dailyIsOff')
      : [entry.running ? t('dailyRunning') : entry.next ? t('dailyNext', { time: new Date(entry.next).toLocaleString() }) : '', entry.time ? '' : t('dailyCustom')].filter(Boolean).join(' · ');
  const save = (body: { enabled: boolean; time?: string }) => task.run(async () => { await store.saveDaily({ name, ...body }); setTime(null); });
  const label = t(`daily_${name}`);
  return (
    <div className="th-tr">
      {icon(name === 'brief' ? 'spark' : 'follow')}
      <div className="th-body">{label}<small>{t(`dailyHelp_${name}`)}</small><small>{status}</small></div>
      <input
        type="time" className="th-input th-time" aria-label={t('dailyTime', { name: label })} value={value} disabled={task.busy || !entry.available || blocked}
        onChange={(e) => setTime(e.target.value)}
      />
      {on && time !== null && time !== entry.time
        ? <button type="button" className="th-btn small" disabled={task.busy || !ready} onClick={() => save({ enabled: true, time })}>{t('save')}</button>
        : null}
      <button
        type="button" className="th-switch" role="switch" aria-checked={on} aria-label={label}
        disabled={task.busy || !entry.available || blocked}
        onClick={() => save(on ? { enabled: false } : { enabled: true, ...(ready ? { time: value } : {}) })}
      />
      {task.error ? <div style={{ width: '100%' }}><ErrorText text={task.error} /></div> : null}
    </div>
  );
}

export function DailySettings({ state }: { state: State }) {
  const { store, t } = useApp();
  const { daily, dailyError, settings } = state;
  useEffect(() => { void store.loadDaily(); }, [settings!.revision]);
  return (
    <>
      <div className="th-set-h"><span>{t('daily')}</span></div>
      <p className="th-help">{t('dailyHelp')}</p>
      {daily ? <div className="th-table"><DailyRow name="patrol" state={state} /><DailyRow name="brief" state={state} /></div>
        : dailyError ? null : <div className="th-skel" />}
      <ErrorText text={dailyError ? t('dailyFailed', { reason: dailyError }) : null} />
    </>
  );
}
