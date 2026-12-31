// 首次引导：连接账号、选收件箱、选项目、准备仓库。
import { useState } from 'react';
import type { ReactNode } from 'react';
import { INBOX } from '../../shared/constants.ts';
import type { RepoHit } from '../../shared/types.ts';
import { api } from '../api.ts';
import { useApp } from '../context.ts';
import type { OnboardingState, State } from '../store.ts';
import { ErrorText, useTask } from './forms.tsx';
import { icon } from './icon.tsx';
import { PrepareRow, RepoPicker, useWorkspaces, WorkspaceSelect } from './RepoPicker.tsx';
import { ServerForm } from './ServerForm.tsx';

interface Picked {
  name: string;
  workspace: string;
  private: boolean;
}

export function Onboarding({ state, onDone }: { state: State; onDone: () => void }) {
  const { store, t } = useApp();
  const settings = state.settings!;
  const saved: OnboardingState = state.onboarding || {};
  const step = saved.step ?? (settings.servers.length ? 2 : 1);
  const serverId = saved.serverId ?? settings.servers[0]?.id;
  const server = settings.servers.find((s) => s.id === serverId);
  const go = (next: number) => store.set({ onboarding: { ...saved, step: next, serverId } });
  const workspaces = useWorkspaces();
  const inbox = settings.projects.find((p) => p.id === INBOX);
  const [inboxRepo, setInbox] = useState<Pick<RepoHit, 'repo' | 'private'> | null>(inbox ? { repo: inbox.repo, private: true } : null);
  const [picked, setPicked] = useState<Map<string, Picked>>(new Map());
  const [needs, setNeeds] = useState<Record<string, number>>({});
  const task = useTask();
  const names = [t('step1'), t('step2'), t('step3'), t('step4')];
  const actions = (...children: ReactNode[]) => <div className="th-actions">{children}</div>;
  const back = (to: number) => <button key="back" type="button" className="th-btn" onClick={() => go(to)}>{t('prevStep')}</button>;
  const spacer = () => <span key="spacer" className="th-spacer" />;
  const primary = (label: string, onClick: () => void, disabled: boolean) =>
    <button key="primary" type="button" className="th-btn primary" disabled={disabled || task.busy} onClick={onClick}>{label}</button>;

  const saveInbox = () => task.run(async () => {
    await store.save('/projects/save', { inbox: true, serverId, repo: inboxRepo!.repo, name: t('inbox') });
    go(3);
  });
  const saveProjects = () => task.run(async () => {
    for (const [repo, value] of picked) {
      await store.save('/projects/save', { serverId, repo, name: value.name, workspace: value.workspace });
      setPicked((map) => { const next = new Map(map); next.delete(repo); return next; });
    }
    go(4);
  });
  const toggleRepo = (r: RepoHit) => setPicked((map) => {
    const next = new Map(map);
    if (!next.delete(r.repo)) {
      const name = r.repo.split('/')[1]!;
      const match = workspaces.find((w) => w.path.split('/').pop()!.toLowerCase() === name.toLowerCase());
      next.set(r.repo, { name, workspace: match?.path ?? '', private: r.private });
    }
    return next;
  });
  const edit = (repo: string, patch: Partial<Picked>) => setPicked((map) => new Map(map).set(repo, { ...map.get(repo)!, ...patch }));
  const finish = () => task.run(async () => {
    for (const project of state.settings!.projects) {
      if (needs[project.id]) await api('/projects/prepare', { projectId: project.id, apply: true });
    }
    onDone();
  });

  let body: ReactNode;
  if (step === 1) {
    body = <ServerForm server={server} submitLabel={t('nextStep')} onSaved={(result) => store.set({ onboarding: { step: 2, serverId: result.savedId } })} />;
  } else if (step === 2) {
    body = (
      <>
        <p style={{ marginBottom: 12 }}>{t('inboxHelp')}</p>
        <RepoPicker
          serverId={serverId} server={server} multi={false} picked={new Set(inboxRepo ? [inboxRepo.repo] : [])} onToggle={setInbox}
          taken={new Set(settings.projects.filter((p) => p.id !== INBOX && p.serverId === serverId).map((p) => p.repo.toLowerCase()))}
        />
        {inboxRepo && !inboxRepo.private ? <div className="th-banner">{icon('warn', 14)}<span>{t('publicWarn')}</span></div> : null}
        {actions(back(1), spacer(), <button key="skip" type="button" className="th-btn" onClick={() => go(3)}>{t('skip')}</button>, primary(t('nextStep'), saveInbox, !inboxRepo))}
        <ErrorText text={task.error} />
      </>
    );
  } else if (step === 3) {
    const taken = new Set(settings.projects.filter((p) => p.serverId === serverId).map((p) => p.repo.toLowerCase()));
    const added = settings.projects.filter((p) => p.id !== INBOX).length;
    body = (
      <>
        <RepoPicker serverId={serverId} server={server} multi={true} picked={new Set(picked.keys())} onToggle={toggleRepo} taken={taken} />
        {picked.size ? (
          <div className="th-table" style={{ marginTop: 10 }}>
            {[...picked].map(([repo, value]) => (
              <div key={repo} className="th-tr">
                <div className="th-body">
                  <small>{repo}</small>
                  <input className="th-input" value={value.name} maxLength={60} aria-label={`${t('displayName')}：${repo}`} onChange={(e) => edit(repo, { name: e.target.value })} />
                </div>
                <WorkspaceSelect value={value.workspace} workspaces={workspaces} label={`${t('localDir')}：${repo}`} onChange={(workspace) => edit(repo, { workspace })} />
              </div>
            ))}
          </div>
        ) : null}
        {[...picked.values()].some((x) => !x.private) ? <div className="th-banner">{icon('warn', 14)}<span>{t('publicWarn')}</span></div> : null}
        <p className="th-help">{t('dirHelp')}</p>
        {actions(back(2), spacer(), <span key="count" className="th-meta">{t('pickedCount', { n: picked.size + added })}</span>,
          primary(t('nextStep'), saveProjects, !(picked.size + added + (inbox ? 1 : 0))))}
        <ErrorText text={task.error} />
      </>
    );
  } else {
    const projects = settings.projects;
    const checked = projects.every((p) => needs[p.id] !== undefined);
    const work = projects.some((p) => needs[p.id]);
    body = (
      <>
        <p style={{ marginBottom: 12 }}>{t('prepareHelp')}</p>
        <div className="th-table">
          {projects.map((p) => <PrepareRow key={p.id} project={p} onState={(id, n) => setNeeds((x) => ({ ...x, [id]: n }))} />)}
        </div>
        {actions(back(3), spacer(),
          work || !checked ? <button key="later" type="button" className="th-btn" onClick={onDone}>{t('later')}</button> : null,
          primary(t(work ? 'start' : 'finishNow'), finish, !checked && !work))}
        <ErrorText text={task.error} />
      </>
    );
  }

  return (
    <div className="th-page">
      <div className="th-sheet">
        <h1>{t('welcome')}</h1>
        <p className="th-lead">{t('welcomeLead')}</p>
        <div className="th-steps">
          {names.map((n, i) => (
            <div key={n} className={i + 1 < step ? 'past' : undefined} aria-current={i + 1 === step ? 'step' : undefined}>{`${i + 1}　${n}`}</div>
          ))}
        </div>
        <div className="th-panel">{body}</div>
      </div>
    </div>
  );
}
