// 重复规则和正文里的隐藏标记。纯函数，日期都是用户时区下的 YYYY-MM-DD。
// 标记是正文最后一行：<!-- todo-hub:meta {"repeat":{…},"remind":"09:00","follow":{…}} -->
// 没有原生截止日期的来源还会在里面存 due，见 due-marker.js。
import { addDays, daysBetween, isDate } from './dates.js';
import { need } from './errors.js';
import { CHECK_LINE } from './checklist.js';
import { parseFollow } from './follow.js';

export const UNITS = ['day', 'week', 'month', 'year'];
/** 完成或跳过一次时写的记录评论。 */
export const DONE_MARK = '<!-- todo-hub:done -->';

const META_LINE = /^<!-- todo-hub:meta (\{.*\}) -->$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const WEEKDAY = '一二三四五六日';

/** 周一是 1，周日是 7。 */
export const weekdayOf = (date) => ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
const mondayOf = (date) => addDays(date, 1 - weekdayOf(date));
const partsOf = (date) => date.split('-').map(Number);

/** 从某年某月起第 offset 个月的第 day 天；超出月末取月末。 */
function inMonth(year, month, offset, day) {
  const first = new Date(Date.UTC(year, month - 1 + offset, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, last))).toISOString().slice(0, 10);
}

export const isTime = (value) => typeof value === 'string' && TIME.test(value);

/** 检查并整理一条规则（不含起始日）。days：按周是 1–7，按月是 1–31。 */
export function parseSpec(spec) {
  need(spec && typeof spec === 'object', '重复规则无效');
  const { unit, every = 1 } = spec;
  need(UNITS.includes(unit), '重复单位应为 day、week、month 或 year');
  need(Number.isInteger(every) && every >= 1 && every <= 999, '重复间隔应是 1 到 999 的整数');
  const out = { every, unit };
  const max = unit === 'week' ? 7 : unit === 'month' ? 31 : 0;
  if (spec.days !== undefined && spec.days !== null) {
    need(Array.isArray(spec.days), '重复日子应是数组');
    if (spec.days.length) {
      need(max, '只有按周和按月重复才能指定日子');
      need(spec.days.every((d) => Number.isInteger(d) && d >= 1 && d <= max), unit === 'week' ? '星期应是 1（周一）到 7（周日）' : '日期应是 1 到 31');
      out.days = [...new Set(spec.days)].sort((a, b) => a - b);
    }
  }
  return out;
}

/** 晚于 after 的第一个符合规则的日期。 */
export function nextDate(repeat, after) {
  const { every, unit, days, anchor } = repeat;
  // 起始日本身也算数，所以下限最早是它的前一天。
  const floor = after < anchor ? addDays(anchor, -1) : after;
  const [ay, am, ad] = partsOf(anchor);
  const [fy, fm] = partsOf(floor);
  if (unit === 'day') return addDays(anchor, (Math.floor(daysBetween(anchor, floor) / every) + 1) * every);
  if (unit === 'week') {
    const wanted = days ?? [weekdayOf(anchor)];
    const start = mondayOf(anchor);
    for (let date = addDays(floor, 1); ; date = addDays(date, 1)) {
      if ((daysBetween(start, mondayOf(date)) / 7) % every === 0 && wanted.includes(weekdayOf(date))) return date;
    }
  }
  if (unit === 'month') {
    const wanted = days ?? [ad];
    for (let offset = Math.floor(((fy - ay) * 12 + fm - am) / every) * every; ; offset += every) {
      const hit = wanted.map((day) => inMonth(ay, am, offset, day)).sort().find((date) => date > floor);
      if (hit) return hit;
    }
  }
  for (let offset = Math.floor((fy - ay) / every) * every; ; offset += every) {
    const date = inMonth(ay + offset, am, 0, ad);
    if (date > floor) return date;
  }
}

/** 以 date 起建规则。date 不在所选日子里时，起始日顺延到最近的一个。 */
export function buildRepeat(spec, date) {
  const rule = parseSpec(spec);
  if (!rule.days && rule.unit === 'week') rule.days = [weekdayOf(date)];
  if (!rule.days && rule.unit === 'month') rule.days = [partsOf(date)[2]];
  const anchor = rule.days ? nextDate({ ...rule, every: 1, anchor: date }, addDays(date, -1)) : date;
  return { ...rule, anchor, at: anchor };
}

/** 本次做完或跳过后的下一个日期：晚于「原定日期和今天中较晚者」。 */
export const followingDate = (repeat, today) => nextDate(repeat, repeat.at > today ? repeat.at : today);

/** 完成记录的文字。 */
export const rollNote = ({ from, to, skipped, done, total }) =>
  `${DONE_MARK}\n${from} 这次${skipped ? '已跳过' : '已完成'}${!skipped && total ? `（步骤 ${done}/${total}）` : ''}，下次 ${to}。`;

const hasMeta = (meta) => !!(meta?.repeat || meta?.remind || meta?.follow || meta?.due);

function readMeta(json) {
  try {
    const value = JSON.parse(json);
    const meta = {};
    if (value.repeat !== undefined) {
      const { anchor, at } = value.repeat;
      if (!isDate(anchor) || !isDate(at)) return null;
      meta.repeat = { ...parseSpec(value.repeat), anchor, at };
    }
    if (value.remind !== undefined) {
      if (!isTime(value.remind)) return null;
      meta.remind = value.remind;
    }
    if (value.follow !== undefined) meta.follow = parseFollow(value.follow);
    if (value.due !== undefined) {
      if (!isDate(value.due)) return null;
      meta.due = value.due;
    }
    return hasMeta(meta) ? meta : null;
  } catch {
    return null;
  }
}

/** 正文拆成给人看的部分和标记。标记损坏时原样当正文。 */
export function splitBody(raw) {
  const text = String(raw ?? '');
  const lines = text.split('\n');
  let last = lines.length - 1;
  while (last >= 0 && !lines[last].trim()) last -= 1;
  const match = last >= 0 ? META_LINE.exec(lines[last].trim()) : null;
  const meta = match ? readMeta(match[1]) : null;
  if (!meta) return { body: text, meta: null };
  return { body: lines.slice(0, last).join('\n').trimEnd(), meta };
}

export function joinBody(body, meta) {
  if (!hasMeta(meta)) return body;
  // 状态是自由文字，尖括号转义后不会提前结束注释。
  const json = JSON.stringify(meta).replace(/[<>]/g, (c) => (c === '<' ? '\\u003c' : '\\u003e'));
  const line = `<!-- todo-hub:meta ${json} -->`;
  const head = String(body ?? '').trimEnd();
  return head ? `${head}\n\n${line}` : line;
}

/** 把正文里的勾选项全部取消（代码块里的不动）。 */
export function uncheckAll(body) {
  let fenced = false;
  return String(body ?? '').split('\n').map((line) => {
    if (line.trimStart().startsWith('```')) {
      fenced = !fenced;
      return line;
    }
    if (fenced || !CHECK_LINE.test(line.replace(/\r$/, ''))) return line;
    return line.replace(/\[[xX]\]/, '[ ]');
  }).join('\n');
}

export function describeRepeat(repeat) {
  if (!repeat) return '';
  const { every, unit, days } = repeat;
  const week = days?.map((d) => WEEKDAY[d - 1]).join('、');
  const month = days?.join('、');
  if (every === 1) {
    if (unit === 'week') return week ? `每周${week}` : '每周';
    if (unit === 'month') return month ? `每月 ${month} 号` : '每月';
    return unit === 'day' ? '每天' : '每年';
  }
  if (unit === 'week') return `每 ${every} 周${week ? `（周${week}）` : ''}`;
  if (unit === 'month') return `每 ${every} 个月${month ? `（${month} 号）` : ''}`;
  return unit === 'day' ? `每 ${every} 天` : `每 ${every} 年`;
}
