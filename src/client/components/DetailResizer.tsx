// 详情左边缘的拖动条。拖动中只改样式变量，松手才保存。
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { DETAIL_MAX, DETAIL_MIN } from '../../shared/constants.ts';
import { DETAIL_STEP } from '../config.ts';
import { useApp } from '../context.ts';
import { clampDetailWidth } from '../model.ts';

export function DetailResizer({ panel }: { panel: RefObject<HTMLElement | null> }) {
  const { store, t } = useApp();
  const [span, setSpan] = useState({ now: DETAIL_MIN, max: DETAIL_MAX });
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; width: number; next: number | null; onKey: (event: KeyboardEvent) => void } | null>(null);
  const pageWidth = () => panel.current!.closest('.th')!.clientWidth;
  const show = (width: number | null) => {
    if (width) panel.current!.style.setProperty('--detail-w', `${width}px`);
    else panel.current!.style.removeProperty('--detail-w');
  };
  const finish = (commit: boolean) => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    window.removeEventListener('keydown', current.onKey, true);
    setDragging(false);
    if (commit && current.next !== null) store.setDetailWidth(current.next);
    else show(store.getSnapshot().detailWidth);
  };
  useEffect(() => {
    const node = panel.current!;
    const measure = () => setSpan({ now: node.offsetWidth, max: clampDetailWidth(DETAIL_MAX, node.closest('.th')!.clientWidth) });
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    observer.observe(node.closest('.th')!);
    return () => {
      observer.disconnect();
      if (drag.current) window.removeEventListener('keydown', drag.current.onKey, true);
    };
  }, []);
  return (
    <div
      className={`th-resize${dragging ? ' dragging' : ''}`} role="separator" tabIndex={0}
      aria-orientation="vertical" aria-label={t('resizeDetail')} title={t('resizeDetail')}
      aria-valuenow={span.now} aria-valuemin={DETAIL_MIN} aria-valuemax={span.max}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        // 拖动中按 Esc 只取消拖动，不能顺带关掉详情。
        const onKey = (event: KeyboardEvent) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          finish(false);
        };
        window.addEventListener('keydown', onKey, true);
        drag.current = { x: e.clientX, width: panel.current!.offsetWidth, next: null, onKey };
      }}
      onPointerMove={(e) => {
        const current = drag.current;
        if (!current) return;
        const delta = current.x - e.clientX;
        if (current.next === null) {
          if (Math.abs(delta) < 3) return;
          setDragging(true);
        }
        current.next = clampDetailWidth(current.width + delta, pageWidth());
        show(current.next);
      }}
      onPointerUp={() => finish(true)}
      onPointerCancel={() => finish(false)}
      onLostPointerCapture={() => finish(false)}
      onDoubleClick={() => store.setDetailWidth(null)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const step = e.key === 'ArrowLeft' ? DETAIL_STEP : -DETAIL_STEP;
        store.setDetailWidth(clampDetailWidth(panel.current!.offsetWidth + step, pageWidth()));
      }}
    />
  );
}
