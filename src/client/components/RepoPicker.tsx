// 选仓库、选本机目录、预览准备仓库要做的改动。引导和设置共用。
import { useEffect, useState } from 'react';
import type { LabelChange, Project, RepoHit, Server, WorkspaceChoice } from '../../shared/types.ts';
import { api } from '../api.ts';
import { useApp, useStore } from '../context.ts';
import { ErrorText, useTask } from './forms.tsx';
import { icon } from './icon.tsx';

/** 仓库列表。picked 是已选仓库名的集合；taken 里的不显示。 */
export function RepoPicker({ serverId, server, picked, onToggle, multi, taken }: {
  serverId: string | undefined;
  server: Server | undefined;
  picked: Set<string>;
  onToggle: (repo: RepoHit) => void;
  multi: boolean;
  taken?: Set<string>;
}) {
  const { t } = useApp();
  const [query, setQuery] = useState('');
  const [repos, setRepos] = useState<RepoHit[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const task = useTask();
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      void task.run(async () => {
        const result = await api(`/repos?serverId=${encodeURIComponent(serverId!)}&q=${encodeURIComponent(query)}`);
        if (live) setRepos(result.repos);
      });
    }, query ? 300 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [serverId, query, attempt]);
  const source = useStore().settings!.sources.find((x) => x.type === server?.type);
  const shown = (repos || []).filter((r) => !taken?.has(r.repo.toLowerCase()) && !r.archived);
  return (
    <div>
      <input className="th-input" value={query} placeholder={t('searchRepo')} aria-label={t('searchRepo')} onChange={(e) => setQuery(e.target.value)} />
      {!repos && !task.error ? <div className="th-skel" /> : (
        <div className="th-table th-repos">
          {shown.map((r) => {
            const on = picked.has(r.repo);
            return (
              <button key={r.repo} type="button" className="th-tr th-pick" role={multi ? 'checkbox' : 'radio'} aria-checked={on} onClick={() => onToggle(r)}>
                {multi ? <span className={`th-box${on ? ' on' : ''}`}>{icon('check', 11)}</span> : <span className={`th-radio${on ? ' on' : ''}`} />}
                <span className="th-body">{r.repo}</span>
                <span className={`th-tag${r.private ? '' : ' orange'}`}>{t(r.private ? 'private' : 'public')}</span>
              </button>
            );
          })}
          {shown.length ? null : <div className="th-tr th-meta">{t('noRepo')}</div>}
        </div>
      )}
      <p className="th-help">
        {source ? <a href={`${server!.url}${source.newRepoPath}`} target="_blank" rel="noreferrer">{t('newRepo', { source: source.name })}</a> : null}
        {'　'}
        <button type="button" className="th-link" onClick={() => setAttempt((n) => n + 1)}>{t('reload')}</button>
      </p>
      <ErrorText text={task.error} />
    </div>
  );
}

export function WorkspaceSelect({ value, workspaces, onChange, label }: {
  value: string; workspaces: WorkspaceChoice[]; onChange: (path: string) => void; label: string;
}) {
  const { t } = useApp();
  const options = workspaces.some((w) => w.path === value) || !value ? workspaces : [{ path: value, title: value }, ...workspaces];
  return (
    <select className="th-input" value={value} aria-label={label} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('noLocalDir')}</option>
      {options.map((w) => <option key={w.path} value={w.path}>{w.title === w.path ? w.path : `${w.title} — ${w.path}`}</option>)}
    </select>
  );
}

export function useWorkspaces(): WorkspaceChoice[] {
  const [list, setList] = useState<WorkspaceChoice[]>([]);
  useEffect(() => {
    let live = true;
    api('/workspaces').then((r) => { if (live) setList(r.workspaces); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return list;
}

/** 准备仓库的预览行；onState 回传要改几处。 */
export function PrepareRow({ project, onState }: { project: Project; onState: (id: string, count: number) => void }) {
  const { t } = useApp();
  const [changes, setChanges] = useState<LabelChange[] | null>(null);
  const [open, setOpen] = useState(false);
  const task = useTask();
  useEffect(() => {
    void task.run(async () => {
      const result = await api('/projects/prepare', { projectId: project.id, apply: false });
      setChanges(result.changes);
      onState(project.id, result.changes.length);
    });
  }, []);
  return (
    <div className="th-tr">
      <div className="th-body">
        {project.repo}
        <small>{task.error ? task.error : !changes ? t('checking') : changes.length ? t('willCreate', { n: changes.length }) : t('isReady')}</small>
        {open && changes ? <small>{changes.map((c) => c.name).join('、')}</small> : null}
      </div>
      {changes?.length ? <button type="button" className="th-link" aria-expanded={open} onClick={() => setOpen(!open)}>{t(open ? 'hideDetail' : 'showDetail')}</button>
        : changes ? <span className="th-ok">{icon('done')}</span> : null}
    </div>
  );
}
