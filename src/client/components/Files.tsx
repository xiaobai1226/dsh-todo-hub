// 附件清单和查看大图。
import { useEffect, useRef, useState } from 'react';
import { fileSize } from '../../shared/constants.ts';
import type { Asset, Task } from '../../shared/types.ts';
import { assetUrl, errorMessage } from '../api.ts';
import { IMAGE_NAME } from '../config.ts';
import { useApp } from '../context.ts';
import { ConfirmButton } from './forms.tsx';
import { icon } from './icon.tsx';

export interface ZoomImage {
  url: string;
  name: string;
}

/** 附件清单；onRemove 省略时只读。 */
export function Files({ assets, task, source, commentId, onZoom, onRemove, disabled }: {
  assets: Asset[] | undefined;
  task: Task;
  source: string;
  commentId?: number;
  onZoom: (image: ZoomImage) => void;
  onRemove?: ((asset: Asset) => void) | null;
  disabled?: boolean;
}) {
  const { store, t } = useApp();
  const [broken, setBroken] = useState<Record<number, boolean>>({});
  if (!assets?.length) return null;

  async function download(url: string, name: string): Promise<void> {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error || `HTTP ${response.status}`);
      const href = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = href;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(href), 10_000);
    } catch (error) {
      store.toast(t('downloadFailed', { reason: errorMessage(error) }), { tone: 'error' });
    }
  }

  return (
    <div className="th-files">
      {assets.map((asset) => {
        const url = assetUrl(task, asset, commentId);
        return (
          <div key={asset.id} className="th-file">
            {!IMAGE_NAME.test(asset.name) ? null : broken[asset.id] ? <div className="th-file-missing">{t('imageFailed', { source })}</div>
              : (
                <button type="button" className="th-preview" aria-label={t('viewImage', { name: asset.name })} onClick={() => onZoom({ url, name: asset.name })}>
                  <img src={url} alt={asset.name} loading="lazy" onError={() => setBroken((b) => ({ ...b, [asset.id]: true }))} />
                </button>
              )}
            <div className="th-file-line">
              {icon('clip', 13)}
              <span className="name" title={asset.name}>{asset.name}</span>
              <small>{fileSize(asset.size)}</small>
              <button type="button" className="th-btn small" onClick={() => download(url, asset.name)}>{t('download')}</button>
              {onRemove ? <ConfirmButton label={t('remove')} disabled={disabled} onConfirm={() => onRemove(asset)} /> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Zoom({ image, onClose }: { image: ZoomImage; onClose: () => void }) {
  const node = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    node.current?.focus();
    return () => before?.focus?.();
  }, []);
  return (
    <div
      ref={node} className="th-zoom" role="dialog" aria-label={image.name} tabIndex={-1} onClick={onClose}
      onKeyDown={(e) => {
        // 大图里没有别的可操作项，Tab 不能走到后面的详情。
        if (e.key === 'Tab') e.preventDefault();
        // Esc 只关大图，不能顺带关掉详情。
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
    >
      <img src={image.url} alt={image.name} />
    </div>
  );
}
