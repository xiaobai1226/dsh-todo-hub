// 所有数据来源的登记处。加一个来源：写适配器，在 SOURCES 里登记一行，再在页面文案里加 tokenHelp_<type>。
//
// 适配器只翻译接口，不写业务规则。repo 是 owner/repo，number 是数字编号，日期是 YYYY-MM-DD。
//
// 待办 item：{ number, title, body, state: 'open'|'closed', status, priority, type, by, wontdo, due,
//   plan: { id, title }|null, updated, closedAt, url, assets?, trusted?, native }
//   没有值的字段是空字符串，日期是 null。trusted=false 表示仓库外的人提的。native 由适配器自用。
// 方案 plan：{ id, title, description, state, due }
// 备注 comment：{ id, body, author, created, assets?, trusted? }
//
// 必须实现：
//   user() → { login }                      searchRepos(query) → [{ repo, private, archived, canWrite }]
//   repoInfo(repo) → { repo, private }      prepare(repo, { apply }) → [{ name, action }]，已就绪时为空
//   writable(repo) → 传给 create 和 save 的上下文；没准备好时抛 notReady(repo)
//   list(repo) → { ready, items, plans }    items(repo)、get(repo, number)
//   create(repo, fields, context) → number  save(repo, item, changes, context)，没提到的字段不动，null 表示清掉
//   comments(repo, number)、addComment(repo, number, body) → id、editComment(repo, id, body)、removeComment(repo, id)
//   plans(repo)、plan(repo, id)、createPlan(repo, fields) → id、savePlan(repo, id, fields)
// 声明：
//   nativeDue: true 表示有原生截止日期；否则不用处理 due，由 due-marker.js 存进正文
// 可选，不写就是不支持，页面不显示入口：
//   attachments: { upload(repo, number, { name, data }), read(repo, number, assetId, commentId), remove(repo, number, assetId) }
import { need } from '../errors.js';
import { gitea } from './gitea.js';
import { github } from './github.js';

const SOURCES = [gitea, github];

export const DEFAULT_TYPE = 'gitea';

export function sourceOf(type) {
  const source = SOURCES.find((s) => s.type === type);
  need(source, `不认识的数据来源「${type}」，可能需要升级插件`);
  return source;
}

/** 显示用的名称；类型不认识时原样返回，不影响其他来源。 */
export const sourceName = (type) => SOURCES.find((s) => s.type === type)?.name ?? type;

/** 给页面用：填表单、显示名称和链接。url 有值表示地址固定，不用填。 */
export const describeSources = () => SOURCES.map(({ type, name, url = null, tokenPath, newRepoPath }) => ({ type, name, url, tokenPath, newRepoPath }));
