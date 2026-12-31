// 正文和备注的显示，带复制按钮。
import { useState } from 'react';
import { useApp } from '../context.ts';
import { parseInline, parseMarkdown } from '../markdown.ts';
import type { ListItem } from '../markdown.ts';
import { icon } from './icon.tsx';

const inline = (text: string) => parseInline(text).map((part, key) => {
  if (part.type === 'code') return <code key={key}>{part.text}</code>;
  if (part.type === 'strong') return <strong key={key}>{part.text}</strong>;
  if (part.type === 'link') return <a key={key} href={part.href} target="_blank" rel="noreferrer">{part.text}</a>;
  return part.text;
});

export function CopyButton({ value }: { value: string }) {
  const { store, t } = useApp();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button" className="th-ib" title={t(copied ? 'copied' : 'copy')} aria-label={t('copy')}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          store.toast(t('copyFailed'), { tone: 'error' });
        }
      }}
    >
      {icon(copied ? 'check' : 'copy', 14)}
    </button>
  );
}

export function Markdown({ source, onCheck, disabled, checks }: {
  source: string;
  onCheck?: ((item: ListItem & { index: number }, checked: boolean) => void) | null;
  disabled?: boolean;
  /** 刚点过、还没读回来的勾选状态。 */
  checks?: Record<number, boolean>;
}) {
  return (
    <div className="th-md">
      {parseMarkdown(source).map((block, key) => {
        if (block.type === 'heading') return <h3 key={key}>{inline(block.text)}</h3>;
        if (block.type === 'paragraph') return <p key={key}>{inline(block.text)}</p>;
        if (block.type === 'quote') return <blockquote key={key}>{inline(block.text)}</blockquote>;
        if (block.type === 'rule') return <hr key={key} />;
        if (block.type === 'code') {
          return <div key={key} className="th-code"><CopyButton value={block.text} /><pre>{block.text}</pre></div>;
        }
        if (block.type === 'table') {
          return (
            <table key={key}>
              <tbody>
                {block.rows.map((row, r) => {
                  const Cell = r === 0 ? 'th' : 'td';
                  return <tr key={r}>{row.map((cell, c) => <Cell key={c}>{inline(cell)}</Cell>)}</tr>;
                })}
              </tbody>
            </table>
          );
        }
        const allChecks = block.items.every((item) => item.index !== undefined);
        const List = block.ordered ? 'ol' : 'ul';
        return (
          <List key={key} className={allChecks ? 'checks' : undefined}>
            {block.items.map((item, n) => {
              if (item.index === undefined) return <li key={n}>{inline(item.text)}</li>;
              const checked = checks?.[item.index] ?? item.checked;
              return (
                <li key={n}>
                  <label className={checked ? 'on' : undefined}>
                    <input type="checkbox" checked={checked} disabled={disabled || !onCheck} onChange={(e) => onCheck?.(item as ListItem & { index: number }, e.target.checked)} />
                    <span>{inline(item.text)}</span>
                  </label>
                </li>
              );
            })}
          </List>
        );
      })}
    </div>
  );
}
