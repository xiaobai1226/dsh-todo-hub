// 线条图标和项目色点。写成函数而不是组件，调用处直接得到元素。
const ICONS = {
  board: 'M4 5.5h16v13H4zM8 10l1.5 1.5L12.5 8.5M15 10h2M8 15h9', inbox: 'M4 13l2.5-8h11L20 13v6H4zM4 13h5l1 2h4l1-2h5',
  today: 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4M12 13v4', upcoming: 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4M9 15h6M13 13l2 2-2 2',
  all: 'M9 7h11M9 12h11M9 17h11M4 7h1M4 12h1M4 17h1', idea: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5.9 1.2.9 2.1h5.2c0-.9.3-1.6.9-2.1A6 6 0 0 0 12 3z',
  done: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.5l2.8 2.8L16 10', plans: 'M5 21V4h12l-2 4 2 4H5',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1',
  plus: 'M12 5v14M5 12h14', search: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM16 16l4 4', filter: 'M4 6h16M7 12h10M10 18h4',
  sort: 'M8 5v14M5 16l3 3 3-3M16 19V5M13 8l3-3 3 3', multi: 'M4 6h7v7H4zM15 8h5M15 16h5M5.5 17.5l2 2 3.5-4',
  check: 'M5 12.5l4.5 4.5L19 7.5', close: 'M6 6l12 12M18 6L6 18', spark: 'M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z',
  cal: 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4', flag: 'M5 21V4h13l-3 4.5L18 13H5', ext: 'M14 5h5v5M19 5l-8 8M18 14v5H5V6h5',
  more: 'M5 12h.01M12 12h.01M19 12h.01', menu: 'M4 7h16M4 12h16M4 17h16', steps: 'M5 5h14v14H5zM8.5 12l2.5 2.5 4.5-5',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', warn: 'M12 4l9 16H3zM12 10v4M12 17h.01', grip: 'M9 7h.01M15 7h.01M9 12h.01M15 12h.01M9 17h.01M15 17h.01',
  refresh: 'M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5', left: 'M15 6l-6 6 6 6',
  clip: 'M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4L14.5 7',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0',
  follow: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  repeat: 'M17 4l3 3-3 3M20 7H7a3 3 0 0 0-3 3v1M7 20l-3-3 3-3M4 17h13a3 3 0 0 0 3-3v-1',
} as const;

export type IconName = keyof typeof ICONS;

export const icon = (name: IconName, size = 16) => (
  <svg
    width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={name === 'more' || name === 'grip' ? 2.6 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden={true}
  >
    <path d={ICONS[name]} />
  </svg>
);

export const dot = (color: string | undefined) => <i className="th-dot" style={{ background: color }} />;
