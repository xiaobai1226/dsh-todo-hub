// 日期一律按用户时区理解；Gitea 存的是时刻，这里做双向换算。
export function systemTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export function isTimeZone(value) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isDate(value) {
  return typeof value === 'string' && DATE.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
}

function parts(timeZone, instant) {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  return Object.fromEntries(format.formatToParts(new Date(instant)).map((p) => [p.type, p.value]));
}

/** 时刻 → 该时区的 YYYY-MM-DD。Gitea 用很早的年份表示“没有”。 */
export function dateIn(timeZone, value) {
  if (!value) return null;
  const instant = typeof value === 'number' ? value : Date.parse(value);
  if (Number.isNaN(instant) || new Date(instant).getUTCFullYear() < 1971) return null;
  const p = parts(timeZone, instant);
  return `${p.year}-${p.month}-${p.day}`;
}

function offsetMinutes(timeZone, instant) {
  const p = parts(timeZone, instant);
  const local = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((local - Math.floor(instant / 1000) * 1000) / 60_000);
}

/** 该时区某天某个钟点对应的时刻（毫秒）。 */
export function instantAt(date, time, timeZone) {
  const [y, m, d] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  const offset = offsetMinutes(timeZone, guess - offsetMinutes(timeZone, guess) * 60_000);
  return guess - offset * 60_000;
}

/** 某天结束时刻，带该时区的偏移。Gitea 按偏移里的日期记截止日，不能换成 UTC。 */
export function endOfDay(date, timeZone) {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 23, 59, 59);
  const offset = offsetMinutes(timeZone, guess - offsetMinutes(timeZone, guess) * 60_000);
  const sign = offset < 0 ? '-' : '+';
  const abs = Math.abs(offset);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date}T23:59:59${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

const dayNumber = (date) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);

export const addDays = (date, n) => new Date((dayNumber(date) + n) * 86_400_000).toISOString().slice(0, 10);
