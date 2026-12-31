// 弹出菜单和里面的日期、时间、多选控件。
import { Fragment, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useApp } from '../context.ts';
import type { MenuSpec } from '../labels.ts';
import { icon } from './icon.tsx';

/** 在日历里点选直接生效；手动输入的要按回车或点确定，避免输到一半就提交。 */
function DateField({ value, onSubmit }: { value: string | null | undefined; onSubmit: (date: string) => void }) {
  const { t } = useApp();
  const [draft, setDraft] = useState(value || '');
  const typed = useRef(false);
  const complete = (v: string) => /^(19|2\d)\d\d-\d\d-\d\d$/.test(v);
  return (
    <div className="th-datefield">
      <input
        type="date" aria-label={t('pickDate')} value={draft}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            const typedValue = e.currentTarget.value;
            if (complete(typedValue)) onSubmit(typedValue);
          } else if (e.key.length === 1 || e.key.startsWith('Arrow')) {
            typed.current = true;
            e.stopPropagation();
          }
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          if (!typed.current && complete(e.target.value)) onSubmit(e.target.value);
        }}
      />
      <button type="button" disabled={!complete(draft) || draft === value} onClick={() => onSubmit(draft)}>{t('confirm')}</button>
    </div>
  );
}

function TimeField({ value, onSubmit }: { value: string | null | undefined; onSubmit: (time: string) => void }) {
  const { t } = useApp();
  const [draft, setDraft] = useState(value || '');
  const ready = /^\d\d:\d\d$/.test(draft);
  return (
    <div className="th-datefield">
      <input
        type="time" aria-label={t('remindTime')} value={draft} onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (ready) onSubmit(draft);
          } else if (e.key.startsWith('Arrow')) e.stopPropagation();
        }}
      />
      <button type="button" disabled={!ready || draft === value} onClick={() => onSubmit(draft)}>{t('confirm')}</button>
    </div>
  );
}

/** 星期或日期多选，点确定才提交。 */
function DaysField({ options, value, submitLabel, onSubmit }: {
  options: [number, string | number][];
  value: number[];
  submitLabel: string;
  onSubmit: (days: number[]) => void;
}) {
  const [picked, setPicked] = useState(value);
  const flip = (day: number) => setPicked((list) => (list.includes(day) ? list.filter((d) => d !== day) : [...list, day].sort((a, b) => a - b)));
  return (
    <>
      <div className="th-days">
        {options.map(([day, label]) => (
          <button key={day} type="button" aria-pressed={picked.includes(day)} onClick={() => flip(day)}>{label}</button>
        ))}
      </div>
      <button type="button" className="th-days-ok" disabled={!picked.length} onClick={() => onSubmit(picked)}>{submitLabel}</button>
    </>
  );
}

type OpenMenu = MenuSpec & { anchor: Element; left: number; top: number; above: number };

/** 整个面板同时只开一个菜单，按触发元素定位在面板内。 */
export function useMenu(root: RefObject<HTMLDivElement | null>) {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const open = (anchor: Element, spec: MenuSpec) => {
    if (!anchor || !root.current) return;
    const box = root.current.getBoundingClientRect();
    const at = anchor.getBoundingClientRect();
    setMenu({ ...spec, anchor, left: at.left - box.left, top: at.bottom - box.top + 4, above: at.top - box.top - 4 });
  };
  const close = (refocus?: boolean) => {
    if (refocus) (menu?.anchor as HTMLElement | undefined)?.focus?.();
    setMenu(null);
  };
  useEffect(() => {
    const node = ref.current;
    if (!menu || !node || !root.current) return undefined;
    const box = root.current.getBoundingClientRect();
    // 超出面板时往回收或翻到上面。
    node.style.left = `${Math.max(8, Math.min(menu.left, box.width - node.offsetWidth - 8))}px`;
    if (menu.top + node.offsetHeight > box.height - 8) {
      node.style.top = `${Math.max(8, menu.above - node.offsetHeight)}px`;
    }
    node.querySelector<HTMLElement>('button,input')?.focus();
    const outside = (e: PointerEvent) => {
      if (!node.contains(e.target as Node) && !menu.anchor.contains(e.target as Node)) setMenu(null);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [menu]);
  const element = menu ? (
    <div
      ref={ref} className="th-menu" role="menu" aria-label={menu.title} style={{ left: menu.left, top: menu.top }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close(true);
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const items = [...ref.current!.querySelectorAll<HTMLElement>('button,input')];
          const index = items.indexOf(document.activeElement as HTMLElement);
          items[(index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
        }
      }}
    >
      {menu.groups.map((group, g) => (
        <Fragment key={g}>
          {group.title ? <div className="th-menu-title">{group.title}</div> : null}
          {group.items.map((item, i) => (
            <button
              key={i} type="button" role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={item.checked === undefined ? undefined : !!item.checked}
              onClick={() => { close(true); item.onSelect(); }}
            >
              <span className="tick">{item.checked ? icon('check', 13) : null}</span>
              {item.label}
              {item.hint ? <span className="hint">{item.hint}</span> : null}
            </button>
          ))}
          {group.date ? (
            <DateField value={group.date.value} onSubmit={(date) => { close(true); group.date!.onSelect(date); }} />
          ) : null}
          {group.time ? (
            <TimeField value={group.time.value} onSubmit={(time) => { close(true); group.time!.onSelect(time); }} />
          ) : null}
          {group.days ? (
            <DaysField {...group.days} onSubmit={(days) => { close(true); group.days!.onSelect(days); }} />
          ) : null}
        </Fragment>
      ))}
    </div>
  ) : null;
  return { open, close, element, isOpen: !!menu };
}
