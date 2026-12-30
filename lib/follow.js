// 跟进：等外部结果的待办，每 N 天查一次。纯函数，日期都是用户时区下的 YYYY-MM-DD。
// 存在正文隐藏标记的 follow 里：
// { every, next, until?, state?, last?: { at, result, reason? }, fails?, notice?: { at, kind }, ended? }
import { addDays, isDate } from './dates.js';
import { conflict, need } from './errors.js';

export const RESULTS = ['same', 'changed', 'failed'];
const NOTICES = ['changed', 'failed', 'expired'];
const ENDS = ['final', 'expired'];
/** 连续这么多次没查成就通知。 */
export const FAIL_LIMIT = 3;
/** 有变化后，在清单和「今天」里标出来的时长。 */
export const CHANGED_MS = 48 * 3_600_000;
const TEXT_MAX = 100;

const isEvery = (value) => Number.isInteger(value) && value >= 1 && value <= 365;

/** 状态和原因都是一行短文字，长内容写备注。 */
function shortText(value, label) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  need(text.length <= TEXT_MAX, `${label}最多 ${TEXT_MAX} 字，详细内容写在说明里`);
  return text;
}

/** 检查从标记里读出来的数据，不认识的字段丢掉。 */
export function parseFollow(value) {
  need(value && typeof value === 'object' && isEvery(value.every) && isDate(value.next), '跟进数据无效');
  const out = { every: value.every, next: value.next };
  if (value.until !== undefined) {
    need(isDate(value.until), '跟进数据无效');
    out.until = value.until;
  }
  if (value.state) out.state = shortText(value.state, '当前状态');
  if (value.last !== undefined) {
    need(isDate(value.last?.at) && RESULTS.includes(value.last.result), '跟进数据无效');
    out.last = { at: value.last.at, result: value.last.result };
    if (value.last.reason) out.last.reason = shortText(value.last.reason, '原因');
  }
  if (Number.isInteger(value.fails) && value.fails > 0) out.fails = value.fails;
  if (value.notice !== undefined) {
    need(Number.isSafeInteger(value.notice?.at) && NOTICES.includes(value.notice.kind), '跟进数据无效');
    out.notice = { at: value.notice.at, kind: value.notice.kind };
  }
  if (ENDS.includes(value.ended)) out.ended = value.ended;
  return out;
}

/** 新设或修改跟进。省略的字段保持原样；until 为 null 表示不限期。 */
export function buildFollow(spec, current, today) {
  need(spec && typeof spec === 'object', '跟进设置无效');
  const every = spec.every ?? current?.every;
  need(isEvery(every), '跟进频率应是 1 到 365 天');
  const out = { ...current, every };
  if (spec.until === null) delete out.until;
  else if (spec.until !== undefined) {
    need(isDate(spec.until), '跟进到期日应为 YYYY-MM-DD');
    need(spec.until >= today, '跟进到期日已经过了');
    out.until = spec.until;
  }
  if (spec.state !== undefined) {
    out.state = shortText(spec.state, '当前状态');
    if (!out.state) delete out.state;
  }
  const restart = !!current?.ended && (spec.every !== undefined || spec.until !== undefined);
  if (restart) {
    delete out.ended;
    delete out.notice;
    delete out.fails;
    if (out.until < today) delete out.until;
  }
  if (!current || restart || every !== current.every || out.until !== current.until) {
    // 今天查过就从今天往后排，没查过今天就查。
    const next = out.last ? addDays(out.last.at, every) : today;
    out.next = next > today ? next : today;
    if (out.until && out.next > out.until) out.next = out.until;
  }
  return parseFollow(out);
}

/** 记一次结果。返回 { follow, duplicate }；duplicate 表示今天已经记过同样的结果。 */
export function recordFollow(follow, { result, state, reason, final = false }, { today, now }) {
  need(RESULTS.includes(result), 'result 应为 same、changed 或 failed');
  const text = state === undefined ? undefined : shortText(state, '当前状态');
  const changed = result === 'changed';
  need(!changed || text, '有变化时要写当前状态');
  need(!final || changed, '只有 changed 才能是最终结果');
  if (follow.last?.at === today && follow.last.result === result
    && (!changed || (text === follow.state && (!final || follow.ended)))) {
    return { follow, duplicate: true };
  }
  if (follow.ended) throw conflict('这条已经停止跟进，要继续请重新设置频率');
  need(result !== 'same' || !text || !follow.state || text === follow.state, `状态和之前的「${follow.state}」不同，请用 changed`);

  const failed = result === 'failed';
  const out = { ...follow, last: { at: today, result } };
  if (text && !failed) out.state = text;
  if (failed && reason) out.last.reason = shortText(String(reason).slice(0, TEXT_MAX), '原因');
  const fails = failed ? (follow.fails ?? 0) + 1 : 0;
  if (fails) out.fails = fails;
  else delete out.fails;

  const next = addDays(today, failed ? 1 : follow.every);
  // 到期日当天一定查最后一次。
  out.next = follow.until && today < follow.until && next > follow.until ? follow.until : next;
  if (final) out.ended = 'final';
  else if (follow.until && today >= follow.until) out.ended = 'expired';

  if (changed) out.notice = { at: now, kind: 'changed' };
  else if (out.ended === 'expired') out.notice = { at: now, kind: 'expired' };
  else if (failed && fails % FAIL_LIMIT === 0) out.notice = { at: now, kind: 'failed' };
  return { follow: parseFollow(out), duplicate: false };
}

/** 一天最多查一次。 */
export const isFollowDue = (task, today) => task.state === 'open' && !!task.follow && !task.follow.ended
  && task.follow.next <= today && task.follow.last?.at !== today;

export const isFollowChanged = (task, now) => task.state === 'open' && task.follow?.notice?.kind === 'changed'
  && now - task.follow.notice.at < CHANGED_MS;

/** 正文里的「## 跟进」一节，到同级或更高级标题为止；代码块里的 # 不算标题。 */
export function followSection(body) {
  let fenced = false;
  let level = 0;
  const out = [];
  for (const line of String(body ?? '').split('\n')) {
    if (line.trimStart().startsWith('```')) fenced = !fenced;
    const heading = fenced ? null : /^(#{1,6})\s+(.*?)\s*$/.exec(line);
    if (level) {
      if (heading && heading[1].length <= level) break;
      out.push(line);
    } else if (heading && /^(跟进|Follow[- ]?up)$/i.test(heading[2])) level = heading[1].length;
  }
  return out.join('\n').trim();
}

const RESULT_TEXT = { same: '没变化', changed: '有变化', failed: '没查成' };

export function describeFollow(follow) {
  if (!follow) return '';
  const { every, until, state, last, fails, ended, next } = follow;
  return [
    every === 1 ? '跟进：每天' : `跟进：每 ${every} 天`,
    state ? `状态「${state}」` : '还没有状态',
    last ? `${last.at} ${RESULT_TEXT[last.result]}${last.reason ? `（${last.reason}）` : ''}` : '还没查过',
    fails > 1 ? `连续 ${fails} 次没查成` : '',
    ended ? (ended === 'final' ? '已有结果，停止跟进' : '已到期，停止跟进') : `下次 ${next}`,
    until && !ended ? `到 ${until} 为止` : '',
  ].filter(Boolean).join('，');
}
