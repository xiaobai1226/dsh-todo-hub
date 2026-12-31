// 正文和备注用到的那部分 Markdown，解析成块和行内片段，由组件画出来。
import { CHECK_LINE } from '../shared/checklist.ts';

export interface ListItem {
  text: string;
  checked?: boolean;
  /** 勾选项的序号，与服务端 checklist() 一致；普通列表项没有。 */
  index?: number;
}

export type Block =
  | { type: 'code'; text: string }
  | { type: 'heading'; text: string }
  | { type: 'quote'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'rule' }
  | { type: 'table'; rows: string[][] }
  | { type: 'list'; ordered: boolean; items: ListItem[] };

export type Inline =
  | { type: 'text' | 'code' | 'strong'; text: string }
  | { type: 'link'; text: string; href: string };

export function parseMarkdown(source: string | null | undefined): Block[] {
  const lines = String(source || '').split('\n').map((line) => line.replace(/\r$/, ''));
  const blocks: Block[] = [];
  let checkIndex = 0;
  let i = 0;
  const isFence = (line: string) => line.trimStart().startsWith('```');
  const isItem = (line: string) => /^\s*([-*]|\d+\.) /.test(line);
  const isRow = (line: string) => /^\s*\|.*\|\s*$/.test(line);
  const cells = (line: string) => line.trim().slice(1, -1).split('|').map((cell) => cell.trim());
  while (i < lines.length) {
    const line = lines[i]!;
    if (isFence(line)) {
      const code: string[] = [];
      for (i += 1; i < lines.length && !isFence(lines[i]!); i += 1) code.push(lines[i]!);
      i += 1;
      blocks.push({ type: 'code', text: code.join('\n') });
    } else if (!line.trim()) {
      i += 1;
    } else if (/^#{1,6} /.test(line)) {
      blocks.push({ type: 'heading', text: line.replace(/^#+ /, '') });
      i += 1;
    } else if (/^\s*---+\s*$/.test(line)) {
      blocks.push({ type: 'rule' });
      i += 1;
    } else if (isRow(line)) {
      const rows: string[][] = [];
      for (; i < lines.length && isRow(lines[i]!); i += 1) {
        if (!/^[\s|:-]+$/.test(lines[i]!)) rows.push(cells(lines[i]!));
      }
      blocks.push({ type: 'table', rows });
    } else if (isItem(line)) {
      const items: ListItem[] = [];
      const ordered = /^\s*\d+\./.test(line);
      for (; i < lines.length && isItem(lines[i]!); i += 1) {
        const check = CHECK_LINE.exec(lines[i]!);
        if (check) {
          items.push({ text: check[4]!, checked: check[2] !== ' ', index: checkIndex });
          checkIndex += 1;
        } else {
          items.push({ text: lines[i]!.replace(/^\s*([-*]|\d+\.) /, '') });
        }
      }
      blocks.push({ type: 'list', ordered, items });
    } else if (line.startsWith('>')) {
      const quote: string[] = [];
      for (; i < lines.length && lines[i]!.startsWith('>'); i += 1) quote.push(lines[i]!.replace(/^> ?/, ''));
      blocks.push({ type: 'quote', text: quote.join('\n') });
    } else {
      const paragraph: string[] = [];
      for (; i < lines.length && lines[i]!.trim() && !isFence(lines[i]!) && !isItem(lines[i]!)
        && !isRow(lines[i]!) && !/^(#{1,6} |>)/.test(lines[i]!) && !/^\s*---+\s*$/.test(lines[i]!); i += 1) {
        paragraph.push(lines[i]!);
      }
      blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
    }
  }
  return blocks;
}

/** 行内语法；链接只认 http(s)。 */
export function parseInline(text: string): Inline[] {
  const pattern = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[[^\]]+\]\(https?:\/\/[^\s)]+\))|(<https?:\/\/[^\s>]+>)|(https?:\/\/[^\s<>）」，。]+)/g;
  const parts: Inline[] = [];
  let last = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match.index > last) parts.push({ type: 'text', text: text.slice(last, match.index) });
    const token = match[0];
    if (match[1]) parts.push({ type: 'code', text: token.slice(1, -1) });
    else if (match[2]) parts.push({ type: 'strong', text: token.slice(2, -2) });
    else if (match[3]) {
      const [, label, href] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)!;
      parts.push({ type: 'link', text: label!, href: href! });
    } else {
      const href = match[4] ? token.slice(1, -1) : token;
      parts.push({ type: 'link', text: href, href });
    }
    last = match.index + token.length;
  }
  if (last < text.length) parts.push({ type: 'text', text: text.slice(last) });
  return parts;
}
