// 添加或编辑一个数据来源连接。
import { useState } from 'react';
import type { InputHTMLAttributes } from 'react';
import type { Server, SettingsView } from '../../shared/types.ts';
import { api } from '../api.ts';
import { useApp, useStore } from '../context.ts';
import { ErrorText, Field, useTask } from './forms.tsx';
import { icon } from './icon.tsx';

export function ServerForm({ server, onSaved, onCancel, submitLabel }: {
  server?: Server;
  onSaved: (result: SettingsView & { savedId: string }) => void;
  onCancel?: () => void;
  submitLabel: string;
}) {
  const { store, t } = useApp();
  const { sources } = useStore().settings!;
  const [type, setType] = useState(server?.type ?? sources[0]!.type);
  const source = sources.find((x) => x.type === type)!;
  // 没改过名称时，跟着来源变。
  const [typed, setName] = useState<string | null>(server?.name ?? null);
  const name = typed ?? t('defaultServerName', { source: source.name });
  const [address, setUrl] = useState(server?.url ?? '');
  const url = source.url ?? address;
  const [token, setToken] = useState('');
  const [tested, setTested] = useState<{ login: string } | null>(null);
  const task = useTask();
  const body = { id: server?.id, type, url, token };
  const ready = name.trim() && url.trim() && (token.trim() || server);
  const input = (value: string, set: (value: string) => void, extra: InputHTMLAttributes<HTMLInputElement>) => (
    <input className="th-input" value={value} {...extra} onChange={(e) => { set(e.target.value); setTested(null); task.setError(null); }} />
  );
  const tokenPage = /^https?:\/\/[^/\s]+/.test(url) ? `${url.replace(/\/+$/, '')}${source.tokenPath}` : null;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) void task.run(async () => onSaved(await store.save('/servers/save', { ...body, name })));
      }}
    >
      {server ? null : (
        <div className="th-field">
          <span>{t('sourceType')}</span>
          <div className="th-seg" role="group" aria-label={t('sourceType')} style={{ width: 'fit-content' }}>
            {sources.map((x) => (
              <button
                key={x.type} type="button" aria-pressed={x.type === type} disabled={task.busy}
                // 换了来源，填过的令牌不能发到另一边。
                onClick={() => { if (x.type === type) return; setType(x.type); setToken(''); setTested(null); task.setError(null); }}
              >
                {x.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <Field label={t('serverName')}>{input(name, setName, { maxLength: 60 })}</Field>
      {source.url ? null : <Field label={t('serverUrl')}>{input(url, setUrl, { placeholder: 'https://git.example.com', autoFocus: !server, spellCheck: false })}</Field>}
      <Field label={t('token')}>{input(token, setToken, { type: 'password', autoComplete: 'off', placeholder: server ? t('tokenKeep') : '' })}</Field>
      <p className="th-help">
        {/* 来源种类由服务端决定，这里按已有的两种取说明。 */}
        {t(`tokenHelp_${type as 'gitea' | 'github'}`)}
        {' '}
        {tokenPage ? <a href={tokenPage} target="_blank" rel="noreferrer">{t('openTokenPage')}</a> : null}
      </p>
      <p className="th-help">{t('tokenStore')}</p>
      {url.trim().startsWith('http:') ? <div className="th-banner">{icon('warn', 14)}<span>{t('insecure')}</span></div> : null}
      <div className="th-actions">
        <button
          type="button" className="th-btn" disabled={task.busy || !url.trim() || (!token.trim() && !server)}
          onClick={() => task.run(async () => setTested(await api('/servers/test', body)))}
        >
          {t('testConn')}
        </button>
        {task.busy ? <span className="th-meta">{t('testing')}</span> : null}
        {tested ? <span className="th-ok">{icon('done')}{t('connected', { user: tested.login })}</span> : null}
        <span className="th-spacer" />
        {onCancel ? <button type="button" className="th-btn" onClick={onCancel}>{t('cancel')}</button> : null}
        <button type="submit" className="th-btn primary" disabled={task.busy || !ready}>{submitLabel}</button>
      </div>
      <ErrorText text={task.error} />
    </form>
  );
}
