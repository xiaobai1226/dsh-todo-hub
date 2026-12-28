import assert from 'node:assert/strict';
import { test } from 'node:test';

let definition;
globalThis.window = { __ModuleLoader__: { load: (value) => { definition = value; } } };
await import('../client.js');
const React = { createElement: () => null };
const plugin = definition.factory(() => React);
const { parseMarkdown, parseInline, mondayOf, addDays, daysBetween, format } = plugin._test;

test('模块按包名注册', () => {
  assert.equal(definition.id, 'dsh-task-board');
  assert.deepEqual(plugin.inject, ['slots', 'layout', 'locale', 'uiWorkspace']);
});

test('勾选序号与 tasks.py 一致：跳过代码块里的勾选框', () => {
  const blocks = parseMarkdown('说明\n- [ ] 一\n```text\n- [ ] 代码里的\n```\n\n- [x] 二\r\n* [X] 三');
  const items = blocks.filter((b) => b.type === 'list').flatMap((b) => b.items);
  assert.deepEqual(items.map((i) => [i.index, i.text, i.checked]),
    [[0, '一', false], [1, '二', true], [2, '三', true]]);
  assert.equal(blocks.find((b) => b.type === 'code').text, '- [ ] 代码里的');
});

test('解析标题、表格、引用、分隔线和段落', () => {
  const blocks = parseMarkdown('## 标题\n| a | b |\n|---|---|\n| 1 | 2 |\n> 引用\n\n---\n第一行\n第二行\n1. 甲\n2. 乙');
  assert.deepEqual(blocks.map((b) => b.type), ['heading', 'table', 'quote', 'rule', 'paragraph', 'list']);
  assert.deepEqual(blocks[1].rows, [['a', 'b'], ['1', '2']]);
  assert.equal(blocks[5].ordered, true);
});

test('链接只认 http(s)', () => {
  const parts = parseInline('见 [文档](https://a.com/x) 和 <https://b.com>，以及 [坏的](javascript:alert(1)) `码` **重**');
  assert.deepEqual(parts.filter((p) => p.type === 'link').map((p) => p.href), ['https://a.com/x', 'https://b.com']);
  assert.ok(parts.some((p) => p.type === 'code' && p.text === '码'));
  assert.ok(parts.some((p) => p.type === 'strong' && p.text === '重'));
});

test('日期按自然日计算', () => {
  assert.equal(mondayOf('2027-01-03'), '2026-12-28');
  assert.equal(mondayOf('2026-12-28'), '2026-12-28');
  assert.equal(addDays('2026-12-28', 6), '2027-01-03');
  assert.equal(daysBetween('2026-12-28', '2026-12-27'), -1);
  assert.equal(format('{a}/{b}', { a: 1 }), '1/{b}');
});
