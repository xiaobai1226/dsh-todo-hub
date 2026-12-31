// 依赖翻译函数的文字：日期、重复、跟进，以及各个弹出菜单的内容。
import { addDays, daysBetween, mondayOf, weekdayOf } from '../shared/dates.ts';
import type { Follow, FollowSpec, Plan, Priority, Repeat, RepeatSpec, RepeatUnit, Status, Task } from '../shared/types.ts';
import type { Translate } from './i18n.ts';
import { repeatText, yearDate } from './model.ts';
import type { RepeatLike, SectionTitle } from './model.ts';

export interface MenuItem {
  label: string | number;
  hint?: string;
  checked?: boolean;
  onSelect: () => void;
}
export interface DaysSpec {
  options: [number, string | number][];
  submitLabel: string;
  value: number[];
  onSelect: (days: number[]) => void;
}
export interface MenuGroup {
  title?: string;
  items: MenuItem[];
  date?: { value: string | null | undefined; onSelect: (date: string) => void };
  time?: { value: string | null | undefined; onSelect: (time: string) => void };
  days?: DaysSpec;
}
export interface MenuSpec {
  title: string;
  groups: MenuGroup[];
}

export function createLabels(t: Translate) {
  // 星期名按周日起排列。
  const weekdayNames = (): string[] => t('weekdays').split(',');
  const weekdayName = (iso: string) => weekdayNames()[weekdayOf(iso) % 7];
  const longDate = (iso: string): string => t('dateLong', { m: Number(iso.slice(5, 7)), d: Number(iso.slice(8, 10)), w: weekdayName(iso) });

  function dueText(due: string | null | undefined, today: string): { text: string; tone: string } {
    if (!due) return { text: '', tone: '' };
    const diff = daysBetween(today, due);
    const text = diff === 0 ? t('today') : diff === 1 ? t('tomorrow') : diff === -1 ? t('yesterday')
      : diff > 1 && diff < 7 ? t('weekday', { w: weekdayName(due) })
        : yearDate(due, today);
    return { text, tone: diff < 0 ? 'red' : diff === 0 ? 'today' : '' };
  }

  const sectionTitle = (title: SectionTitle, today: string): string => {
    if (!Array.isArray(title)) return title;
    if (title[0] !== 'day') return t(title[0]);
    const date = title[1];
    const full = date.slice(0, 4) === today.slice(0, 4) ? longDate(date) : `${date.slice(0, 4)} · ${longDate(date)}`;
    return daysBetween(today, date) === 1 ? `${t('tomorrow')} · ${full}` : full;
  };

  const dateMenu = (value: string | null | undefined, today: string, onSelect: (date: string | null) => void, hasRules?: boolean): MenuSpec => {
    const monday = addDays(mondayOf(today), 7);
    const option = (label: string, date: string): MenuItem => ({ label, hint: longDate(date), checked: value === date, onSelect: () => onSelect(date) });
    const items = [option(t('today'), today), option(t('tomorrow'), addDays(today, 1)), option(t('nextMonday'), monday)];
    if (value) items.push({ label: t(hasRules ? 'clearDateAll' : 'clearDate'), onSelect: () => onSelect(null) });
    return { title: t('date'), groups: [{ items, date: { value, onSelect } }] };
  };

  const repeatLabel = (repeat: RepeatLike | null | undefined): string => repeatText(repeat, t, weekdayNames());

  /** 页面只设间隔 1；「每 3 个月」这类由 AI 工具设置。 */
  const repeatMenu = (task: { repeat: Repeat | null }, onSelect: (spec: RepeatSpec | null) => void, onSkip: () => void): MenuSpec => {
    const current = task.repeat;
    const picked = (unit: RepeatUnit) => current?.every === 1 && current.unit === unit;
    // 已经是这个单位时再点一次什么都不改，避免把多选的日子丢掉。
    const option = (unit: RepeatUnit): MenuItem => ({ label: t(`every_${unit}`), checked: picked(unit), onSelect: () => { if (!picked(unit)) onSelect({ unit }); } });
    const weekdays = weekdayNames();
    // 只带出已经设好的日子；预先勾上当天，容易在不知情时多出一天。
    const days = (unit: RepeatUnit, title: string, submitLabel: string, options: DaysSpec['options']): MenuGroup => ({
      title,
      items: [],
      days: { options, submitLabel, value: current?.unit === unit && current.days ? current.days : [], onSelect: (value) => onSelect({ unit, every: current?.unit === unit ? current.every : 1, days: value }) },
    });
    return {
      title: t('repeat'),
      groups: [
        { items: [
          ...current ? [{ label: t('skipOnce'), onSelect: onSkip }] : [],
          { label: t('repeatNone'), checked: !current, onSelect: () => onSelect(null) },
          ...(['day', 'week', 'month', 'year'] as const).map(option),
        ] },
        days('week', t('pickWeekdays'), t('repeatByWeek'), [1, 2, 3, 4, 5, 6, 7].map((d) => [d, weekdays[d % 7]!])),
        days('month', t('pickMonthDays'), t('repeatByMonth'), Array.from({ length: 31 }, (_, i) => [i + 1, i + 1])),
      ],
    };
  };

  const remindMenu = (value: string | null | undefined, onSelect: (remind: string | null) => void): MenuSpec => {
    const options: [string | null, string][] = [[null, t('remindNone')], ['09:00', '09:00'], ['12:00', '12:00'], ['18:00', '18:00'], ['21:00', '21:00']];
    return {
      title: t('remind'),
      groups: [{
        items: options.map(([id, label]) => ({ label, checked: id === (value ?? null), onSelect: () => onSelect(id) })),
        time: { value, onSelect },
      }],
    };
  };

  const everyLabel = (every: number): string => repeatText({ every, unit: 'day' }, t, weekdayNames());

  /** 页面给常用频率；其他间隔和到期日由 AI 工具设置。 */
  const followMenu = (follow: Follow | null, onSelect: (spec: FollowSpec | null) => void): MenuSpec => ({
    title: t('follow'),
    groups: [{
      items: [{ label: t('followNone'), checked: !follow, onSelect: () => { if (follow) onSelect(null); } },
        ...[...new Set([1, 3, 7, ...(follow ? [follow.every] : [])])].sort((a, b) => a - b).map((every) => ({
          label: follow?.ended ? t('followResume', { every: everyLabel(every) }) : everyLabel(every),
          checked: !follow?.ended && follow?.every === every,
          onSelect: () => { if (follow?.ended || follow?.every !== every) onSelect({ every }); },
        }))],
    }],
  });

  const followSummary = (follow: Follow, today: string): string => [
    follow.state || t('followNoState'),
    follow.last ? `${t('followLast', { date: yearDate(follow.last.at, today), result: t(`follow_${follow.last.result}`) })}${follow.last.reason ? `（${follow.last.reason}）` : ''}` : t('followNever'),
    follow.ended ? t(`followEnd_${follow.ended}`) : t('followNext', { date: yearDate(follow.next, today) }),
    follow.until && !follow.ended ? t('followUntil', { date: yearDate(follow.until, today) }) : '',
  ].filter(Boolean).join(' · ');

  const choiceMenu = <T,>(title: string, options: [T, string][], value: T | undefined, onSelect: (id: T) => void): MenuSpec => ({
    title,
    groups: [{ items: options.map(([id, label]) => ({ label, checked: id === value, onSelect: () => onSelect(id) })) }],
  });

  const priorityOptions = (): [Priority | '', string][] => [['', t('none')], ['P0', 'P0'], ['P1', 'P1'], ['P2', 'P2'], ['P3', 'P3']];
  const statusOptions = (): [Status, string][] => (['ready', 'doing', 'review', 'blocked', 'idea'] as const).map((s) => [s, t(`st_${s}`)]);

  function planTime(plan: Plan): string {
    if (!plan.due) return '';
    const date = t('planDue', { date: t('monthDay', { m: Number(plan.due.slice(5, 7)), d: Number(plan.due.slice(8, 10)) }) });
    const daysLeft = plan.daysLeft!;
    const rest = daysLeft > 0 ? t('daysLeft', { n: daysLeft }) : daysLeft === 0 ? t('lastDay') : t('expired', { n: -daysLeft });
    return `${date} · ${rest}`;
  }

  /** 弹出菜单里的「跳过这次」「不做」。 */
  const moreMenu = (task: Task, onSkip: () => void, onWontdo: () => void): MenuSpec => ({
    title: t('more'),
    groups: [{ items: [
      ...task.repeat ? [{ label: t('skipOnce'), onSelect: onSkip }] : [],
      { label: t('wontdo'), onSelect: onWontdo },
    ] }],
  });

  return {
    weekdayNames, longDate, dueText, sectionTitle, dateMenu, repeatLabel, repeatMenu, remindMenu, everyLabel,
    followMenu, followSummary, choiceMenu, priorityOptions, statusOptions, planTime, moreMenu,
  };
}

export type Labels = ReturnType<typeof createLabels>;
