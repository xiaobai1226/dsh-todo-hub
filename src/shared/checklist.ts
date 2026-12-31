// 正文里的勾选项；代码块里的不算。页面按这里的序号勾选，前后台共用这一套规则。
import type { ChecklistItem } from './types.ts';

export const CHECK_LINE = /^(\s*[-*] \[)([ xX])(\] )(.*)$/;

export function checklist(body: string | null | undefined): (ChecklistItem & { line: number })[] {
  const items: (ChecklistItem & { line: number })[] = [];
  let fenced = false;
  String(body ?? '').split('\n').forEach((raw, line) => {
    if (raw.trimStart().startsWith('```')) {
      fenced = !fenced;
      return;
    }
    const match = fenced ? null : CHECK_LINE.exec(raw.replace(/\r$/, ''));
    if (match) items.push({ index: items.length, line, checked: match[2] !== ' ', text: match[4]! });
  });
  return items;
}
