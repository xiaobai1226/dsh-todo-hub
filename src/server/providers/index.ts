// 所有数据来源的登记处。加一个来源：写适配器（实现 types.ts 里的 Provider），在 SOURCES 里登记一行，
// 再在页面文案里加 tokenHelp_<type>。
import type { SourceInfo } from '../../shared/types.ts';
import { need } from '../errors.ts';
import { gitea } from './gitea.ts';
import { github } from './github.ts';
import type { Source } from './types.ts';

const SOURCES: Source[] = [gitea, github];

export const DEFAULT_TYPE = 'gitea';

export function sourceOf(type: string): Source {
  const source = SOURCES.find((s) => s.type === type);
  need(source, `不认识的数据来源「${type}」，可能需要升级插件`);
  return source;
}

/** 显示用的名称；类型不认识时原样返回，不影响其他来源。 */
export const sourceName = (type: string): string => SOURCES.find((s) => s.type === type)?.name ?? type;

/** 给页面用：填表单、显示名称和链接。url 有值表示地址固定，不用填。 */
export const describeSources = (): SourceInfo[] =>
  SOURCES.map(({ type, name, url = null, tokenPath, newRepoPath }) => ({ type, name, url, tokenPath, newRepoPath }));
