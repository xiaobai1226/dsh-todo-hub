// 正文里的勾选项；代码块里的不算。页面的勾选序号规则必须与这里一致。
export const CHECK_LINE = /^(\s*[-*] \[)([ xX])(\] )(.*)$/;

export function checklist(body) {
  const items = [];
  let fenced = false;
  String(body ?? '').split('\n').forEach((raw, line) => {
    if (raw.trimStart().startsWith('```')) {
      fenced = !fenced;
      return;
    }
    const match = fenced ? null : CHECK_LINE.exec(raw.replace(/\r$/, ''));
    if (match) items.push({ index: items.length, line, checked: match[2] !== ' ', text: match[4] });
  });
  return items;
}
