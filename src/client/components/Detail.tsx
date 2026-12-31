// 待办详情面板。
import { useContext, useEffect, useRef, useState } from 'react';
import type { CSSProperties, DragEvent, ReactNode } from 'react';
import type { TaskChanges } from '../../shared/api.ts';
import { UPLOAD_LIMIT } from '../../shared/constants.ts';
import type { Actor, Asset, Priority, Status, Task, TaskDetail } from '../../shared/types.ts';
import { api, errorMessage, uploadFile } from '../api.ts';
import { MenuContext, useApp } from '../context.ts';
import type { ReadyState } from '../context.ts';
import type { MenuSpec } from '../labels.ts';
import type { ListItem } from '../markdown.ts';
import { isOpen, projectOf, ref, sourceName, writable } from '../model.ts';
import { DetailResizer } from './DetailResizer.tsx';
import { Files, Zoom } from './Files.tsx';
import type { ZoomImage } from './Files.tsx';
import { dot, icon } from './icon.tsx';
import type { IconName } from './icon.tsx';
import { Markdown } from './Markdown.tsx';
import { CheckButton } from './TaskRow.tsx';

/** 属性表里的一行。 */
const prop = (label: string, node: ReactNode) => <><dt>{label}</dt><dd>{node}</dd></>;

export function Detail({ task, state, onClose, autoFocus, goSettings }: {
  task: Task; state: ReadyState; onClose: () => void; autoFocus: boolean; goSettings: () => void;
}) {
  const { store, t, labels, actions } = useApp();
  const menu = useContext(MenuContext);
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [titleDraft, setTitle] = useState<string | null>(null);
  // 草稿按待办保存，关掉详情或切到别的条目再回来还在。
  const [draft] = useState(() => store.drafts.get(task.key));
  const [bodyDraft, setBody] = useState<string | null>(draft?.body ?? null);
  const [note, setNote] = useState(draft?.note ?? '');
  const baseBody = useRef<string | undefined>(draft?.base);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (bodyDraft === null && !note) store.drafts.delete(task.key);
    else store.drafts.set(task.key, { body: bodyDraft, note, base: baseBody.current });
  }, [bodyDraft, note]);
  useEffect(() => { if (autoFocus) panel.current?.focus(); }, []);
  const following = isOpen(task) && !!task.follow && !task.follow.ended;
  useEffect(() => { if (following) void store.loadDaily(); }, [following]);
  const [clash, setClash] = useState(false);
  const [checks, setChecks] = useState<Record<number, boolean>>({});
  useEffect(() => {
    let live = true;
    setError(null);
    api(`/task?projectId=${encodeURIComponent(task.projectId)}&number=${task.number}`)
      .then((result) => {
        if (!live) return;
        setDetail(result);
        setChecks({});
      })
      .catch((e: unknown) => { if (live) setError(errorMessage(e)); });
    return () => { live = false; };
  }, [task.updated, attempt]);

  const project = projectOf(state.data, task.projectId);
  const source = sourceName(state.data, project);
  const pending = !!state.pending[task.key];
  const canWrite = writable(state, task);
  const canAttach = !!project?.supports?.attachments;
  const locked = !canWrite || pending;
  const open = isOpen(task);
  const current: Task = { ...task, updated: detail?.updated && task.updated && detail.updated > task.updated ? detail.updated : task.updated };
  const plans = state.data.plans.filter((p) => p.projectId === task.projectId && (p.state === 'open' || p.id === task.plan?.id));
  const due = labels.dueText(task.due, state.data.today);

  /** 保存文字；冲突时保留输入。 */
  const saveText = async (changes: TaskChanges, keep: (value: null) => void): Promise<boolean> => {
    const result = await actions.change(current, changes);
    if (result.error) {
      if (result.status === 409) setClash(true);
      setAttempt((n) => n + 1);
      return false;
    }
    setClash(false);
    keep(null);
    return true;
  };
  const saveTitle = () => {
    if (titleDraft === null) return;
    const value = titleDraft.replace(/\s*\n\s*/g, ' ').trim();
    if (!value || value === task.title) setTitle(null);
    else void saveText({ title: value }, setTitle);
  };
  const saveBody = () => {
    // 编辑期间正文被别处改过：先提示，再点一次才覆盖。
    if (baseBody.current !== undefined && detail!.body !== baseBody.current) {
      baseBody.current = detail!.body;
      setClash(true);
      return;
    }
    void saveText({ body: bodyDraft! }, setBody);
  };
  const toggle = async (item: ListItem & { index: number }, checked: boolean) => {
    setChecks((c) => ({ ...c, [item.index]: checked }));
    const result = await store.act(task.key, { ...ref(task), action: 'check', index: item.index, checked, expect: item.text });
    if (result.error) setChecks(({ [item.index]: _, ...rest }) => rest);
    setAttempt((n) => n + 1);
  };
  const [zoom, setZoom] = useState<ZoomImage | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const sendQueue = useRef<Promise<unknown>>(Promise.resolve());
  /** 一个个传；关掉详情后仍会传完，失败用提示告知。 */
  const addFiles = (files: Iterable<File>) => {
    for (const file of files) {
      sendQueue.current = sendQueue.current.then(async () => {
        // 粘贴的截图一律叫 image.png，换个能区分的名字。
        const name = file.name === 'image.png' || !file.name
          ? `${t('screenshot')} ${new Date().toLocaleString('sv').replaceAll(':', '')}.png` : file.name;
        if (file.size > UPLOAD_LIMIT) return store.toast(t('tooBig', { name }), { tone: 'error' });
        setSending(name);
        try {
          await uploadFile(ref(task), file, name);
        } catch (error) {
          store.toast(t('uploadFailed', { name, reason: errorMessage(error) }), { tone: 'error' });
        }
        setSending(null);
        setAttempt((n) => n + 1);
        await store.load(true);
        return undefined;
      });
    }
  };
  const removeFile = async (asset: Asset) => {
    await store.act(task.key, { ...ref(task), action: 'removeAsset', assetId: asset.id });
    setAttempt((n) => n + 1);
  };
  const hasFiles = (e: DragEvent) => canWrite && canAttach && [...e.dataTransfer.types].includes('Files');
  const addNote = async () => {
    const result = await store.act(task.key, { ...ref(task), action: 'note', text: note });
    if (result.error) return;
    setNote('');
    setAttempt((n) => n + 1);
  };
  const pickProp = (text: ReactNode, spec: () => MenuSpec, extra: { tone?: string; disabled?: boolean; icon?: IconName } = {}) => (
    <button
      type="button" className={`th-prop${extra.tone ? ` ${extra.tone}` : ''}`} disabled={locked || extra.disabled}
      onClick={(e) => menu(e.currentTarget, spec())}
    >
      {extra.icon ? icon(extra.icon, 14) : null}
      {text}
    </button>
  );
  const statusText = t(`st_${task.status || 'ready'}`);

  return (
    <aside
      className={`th-detail${dropping ? ' dropping' : ''}`} aria-label={task.title} ref={panel} tabIndex={-1} data-drop={t('dropNow')}
      style={state.detailWidth ? { '--detail-w': `${state.detailWidth}px` } as CSSProperties : undefined}
      // DSH 在整个页面上接拖放和粘贴；详情里的文件要拦下来，否则会同时进对话输入框。
      onDragEnter={(e) => { if (hasFiles(e)) e.stopPropagation(); }}
      onDragOver={(e) => { if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); setDropping(true); } }}
      onDragLeave={(e) => {
        if (hasFiles(e)) e.stopPropagation();
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setDropping(false);
        addFiles([...e.dataTransfer.files]);
      }}
      onPaste={(e) => {
        const files = [...(e.clipboardData?.files ?? [])];
        if (!files.length || !canWrite || !canAttach) return;
        e.preventDefault();
        e.stopPropagation();
        addFiles(files);
      }}
    >
      {zoom ? <Zoom image={zoom} onClose={() => setZoom(null)} /> : null}
      <DetailResizer panel={panel} />
      <div className="th-dhead">
        {dot(project?.color)}
        <span>{`${project?.name} · #${task.number}`}</span>
        <span className="th-spacer" />
        {task.url ? <a className="th-ib" href={task.url} target="_blank" rel="noreferrer" title={t('openSource', { source })} aria-label={t('openSource', { source })}>{icon('ext')}</a> : null}
        {open ? (
          <button
            type="button" className="th-ib" disabled={locked} title={t('more')} aria-label={t('more')}
            onClick={(e) => menu(e.currentTarget, labels.moreMenu(task, () => actions.skipOnce(current), () => actions.closeTask(current, 'wontdo')))}
          >
            {icon('more')}
          </button>
        ) : null}
        <button type="button" className="th-ib" aria-label={t('close')} title={t('close')} onClick={onClose}>{icon('close')}</button>
      </div>
      <div className="th-dbody">
        <div className="th-dtitle">
          <CheckButton task={current} state={state} />
          <textarea
            rows={1} aria-label={t('titleLabel')} value={titleDraft ?? task.title} disabled={!canWrite} maxLength={250}
            onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                e.stopPropagation();
                setTitle(null);
              }
            }}
          />
        </div>
        {clash ? <div className="th-banner" role="alert">{icon('warn', 14)}<span>{t('draftKept')}</span></div> : null}
        {!canWrite && !state.stale && project && !project.ready ? <div className="th-banner"><span>{t('readOnly')}</span></div> : null}
        <dl className="th-props">
          {prop(t('status'), pickProp(statusText, () => labels.choiceMenu<Status>(t('status'), labels.statusOptions(), (task.status || 'ready') as Status, (status) => actions.change(current, { status })), { disabled: !open }))}
          {prop(t('due'), pickProp(task.due ? (due.tone === 'red' && open ? t('overdueMark', { date: due.text }) : due.text) : t('addDate'),
            () => labels.dateMenu(task.due, state.data.today, (value) => actions.change(current, { due: value }), !!(task.repeat || task.remind)),
            { icon: 'cal', tone: due.tone === 'red' && open ? 'red' : '' }))}
          {prop(t('repeat'), pickProp(task.repeat ? labels.repeatLabel(task.repeat) : task.due ? t('repeatNone') : t('repeatNeedDate'),
            () => labels.repeatMenu(task, (repeat) => actions.change(current, { repeat }), () => actions.skipOnce(current)), { icon: 'repeat', disabled: !open || !task.due }))}
          {prop(t('follow'), pickProp(task.follow ? labels.everyLabel(task.follow.every) : t(task.repeat ? 'followNoRepeat' : 'followNone'),
            () => labels.followMenu(task.follow, (follow) => actions.change(current, { follow })), { icon: 'follow', disabled: !open || !!task.repeat }))}
          {task.follow ? prop('', <small className="th-help">{labels.followSummary(task.follow, state.data.today)}</small>) : null}
          {prop(t('remind'), pickProp(task.remind ?? (task.due ? t('remindNone') : t('repeatNeedDate')),
            () => labels.remindMenu(task.remind, (remind) => actions.change(current, { remind })), { icon: 'bell', disabled: !open || !task.due }))}
          {prop(t('priority'), pickProp(task.priority || t('none'),
            () => labels.choiceMenu<Priority | ''>(t('priority'), labels.priorityOptions(), task.priority, (p) => actions.change(current, { priority: p || null })), { icon: 'flag' }))}
          {prop(t('plan'), pickProp(task.plan?.title || t('none'),
            () => labels.choiceMenu<number | null>(t('plan'), [[null, t('noPlan')], ...plans.map((p): [number, string] => [p.id, p.title])], task.plan?.id ?? null, (id) => actions.change(current, { planId: id }))))}
          {prop(t('actor'), pickProp(t(`by_${task.by || 'none'}`),
            () => labels.choiceMenu<Actor | ''>(t('actor'), [['', t('by_none')], ['me', t('by_me')], ['ai', t('by_ai')], ['both', t('by_both')]], task.by, (by) => actions.change(current, { by: by || null }))))}
        </dl>
        {following && state.daily && state.daily.patrol.state !== 'on' ? (
          <div className="th-banner" role="status">
            {icon('warn', 14)}
            <span>{t(state.daily.patrol.state === 'off' ? 'followOff' : 'followPaused')}</span>
            <button type="button" className="th-btn small" onClick={goSettings}>{t('followOffLink')}</button>
          </div>
        ) : null}
        {following && detail && !/^#{1,6}\s+(跟进|Follow[- ]?up)\s*$/im.test(detail.body) ? <small className="th-help">{t('followHow')}</small> : null}
        {error ? (
          <div className="th-banner error" role="alert">
            <span>{error}</span>
            <button type="button" className="th-btn small" onClick={() => setAttempt((n) => n + 1)}>{t('retry')}</button>
          </div>
        ) : null}
        {!detail ? (error ? null : <div className="th-skel" aria-label={t('loading')} />) : (
          <>
            <div className="th-h">
              {t('description')}
              {bodyDraft === null ? <button type="button" className="th-btn small" disabled={locked} onClick={() => { baseBody.current = detail.body; setBody(detail.body); }}>{t('edit')}</button> : null}
            </div>
            {bodyDraft === null
              ? (detail.body ? <Markdown source={detail.body} disabled={locked} checks={checks} onCheck={canWrite ? toggle : null} />
                : <p className="th-meta">{t('noBody')}</p>)
              : (
                <>
                  <textarea
                    className="th-ta" rows={Math.min(20, Math.max(6, bodyDraft.split('\n').length + 1))} autoFocus={true}
                    aria-label={t('bodyLabel')} value={bodyDraft} onChange={(e) => setBody(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Escape') return;
                      e.stopPropagation();
                      if (bodyDraft === detail.body) setBody(null);
                      else e.currentTarget.blur();
                    }}
                  />
                  <div className="th-actions">
                    <button type="button" className="th-btn primary small" disabled={locked} onClick={saveBody}>{t('save')}</button>
                    <button type="button" className="th-btn small" onClick={() => { setBody(null); setClash(false); }}>{t('cancel')}</button>
                  </div>
                </>
              )}
            {canAttach ? (
              <>
                <div className="th-h">{t('attachments')}</div>
                <Files assets={detail.assets} task={task} source={source} onZoom={setZoom} onRemove={canWrite ? removeFile : null} disabled={locked} />
                <input
                  ref={picker} type="file" multiple={true} hidden={true}
                  onChange={(e) => { addFiles([...e.target.files!]); e.target.value = ''; }}
                />
                <div className="th-actions">
                  <button type="button" className="th-btn small" disabled={!canWrite} onClick={() => picker.current!.click()}>{icon('clip', 13)}{t('addFile')}</button>
                  <span className="th-meta" role="status">{sending ? t('uploading', { name: sending }) : t('dropHint')}</span>
                </div>
              </>
            ) : null}
            <div className="th-h">{t('notes')}</div>
            {detail.comments.map((c, key) => (
              <div key={key} className="th-note">
                <span className="th-avatar" aria-hidden={true}>{c.roll ? icon('repeat', 12) : c.ai ? 'AI' : (c.author[0] || '?').toUpperCase()}</span>
                <div>
                  <small>{`${c.report ? t('aiResult') : c.roll ? t('rollRecord') : c.ai ? t('aiAuthor') : c.author} · ${c.created ? new Date(c.created).toLocaleString() : ''}`}</small>
                  {c.body}
                  <Files assets={c.assets} task={task} source={source} commentId={c.id} onZoom={setZoom} />
                </div>
              </div>
            ))}
            <textarea
              className="th-ta" rows={2} placeholder={t('addNote')} aria-label={t('addNote')}
              value={note} disabled={!canWrite} onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } }}
            />
            {note.trim() ? (
              <div className="th-actions">
                <button type="button" className="th-btn small" disabled={locked} onClick={addNote}>{t('addNoteButton')}</button>
              </div>
            ) : null}
          </>
        )}
      </div>
      <div className="th-dfoot">
        {open ? <button type="button" className="th-btn primary" disabled={!!state.pending[`ai:${task.key}`]} onClick={() => actions.handToAi(task, project)}>{icon('spark', 14)}{t('askAi')}</button> : null}
        <button type="button" className="th-btn" disabled={locked} onClick={() => actions.toggleDone(current)}>{icon('check', 14)}{t(open ? 'finish' : 'reopen')}</button>
      </div>
    </aside>
  );
}
