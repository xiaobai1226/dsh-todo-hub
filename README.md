# dsh-todo-hub · 待办

DSH 插件：清单、看板和方案，跨项目查看。数据是你自己 Gitea / Forgejo 或 GitHub 上的工单和里程碑，页面和 AI 会话读写同一份。

## 依赖

- DSH `^0.4.0-rc.1`
- Gitea、Forgejo 或 GitHub（github.com）的访问令牌，可以同时用几个
- 未实测：Forgejo 按兼容接口实现；GitHub 只用模拟服务测过，还没在真实仓库上验收。不支持自建的 GitHub Enterprise
- 每日巡查和每日简报需要 DSH 的定时任务；没有时其他功能照常

不需要 Python、`tea`、`gh` 或另装的 skill，流程说明随插件提供。

## 安装

先在本目录打出安装包（需要 Node 22.18 以上或 24.11 以上）：

```bash
npm ci
npm pack          # 生成 dsh-todo-hub-<版本>.tgz，打包前自动构建
```

再在「插件 → 添加插件」里输入这个 `.tgz` 的绝对路径；或让 DSH 里的 AI 执行 `plugin_manager` 的 `install_bundle`。升级时先卸载旧版再安装新包，数据不受影响。

安装包里是构建好的文件，用户不需要再构建。

## 第一次使用

点左侧「待办」，按四步走：

1. **连接账号**：选 Gitea 或 GitHub，填访问令牌。
   - Gitea：还要填地址。令牌在「设置 → 应用」生成，仓库访问范围选「全部」，权限选 `issue` 读写、`repository` 只读、`user` 只读。
   - GitHub：用 fine-grained token，只选需要的仓库，Issues 设为读写。一个令牌只管一个账号或组织，跨组织再加一个连接。
2. **选收件箱**：一个私有仓库，放不属于任何项目的待办。可跳过。
3. **选项目**：要管理的仓库，可关联本机目录。「交给 AI」在那里开会话，AI 在那个目录里默认读写这个项目。
4. **准备仓库**：缺标签的仓库，确认后新建标签。不改动已有工单。

之后从左下角「设置」或插件详情页修改。

## 数据放在哪

| 内容 | 位置 |
| --- | --- |
| 待办、方案、备注 | 所选来源的工单、里程碑、评论 |
| 服务器、项目、时区 | `$DSH_HOME/storages/dsh-todo-hub/settings.json` |
| 访问令牌 | DSH 凭据库 |
| 截止日期 | Gitea 用工单截止日期；GitHub 没有，存在下面的隐藏标记里 |
| 附件 | Gitea 工单附件；GitHub 不支持 |
| 重复规则、提醒时间和跟进 | 工单正文最后一行的隐藏标记 `<!-- todo-hub:meta {…} -->` |
| 已经弹过的提醒 | `$DSH_HOME/storages/dsh-todo-hub/reminded.json` |
| 巡查和简报对应的定时任务编号 | `$DSH_HOME/storages/dsh-todo-hub/patrol.json`、`brief-task.json` |
| 今日简报和周复盘 | 收件箱仓库里一条已关闭的工单「每日简报」：正文每天覆盖，周复盘是评论 |
| 上次读到的总览（离线用） | `$DSH_HOME/storages/dsh-todo-hub/overview.json` |

卸载插件不会删除以上任何内容。两个定时任务也会留下，卸载前先在设置里关掉。

## AI 工具

- `todo_hub_read`：今天、列表、详情、方案、项目、今天要跟进的、写简报要看的。
- `todo_hub_write`：新建、编辑、改状态、勾选、备注、写结果、完成、跳过、重开、设重复、提醒和跟进、记跟进结果、保存简报、管理方案。

没指定项目时按会话目录判断：写入和看详情认不出项目会要求指定；清单认不出就列全部。今天、方案、跟进和简报跨项目。服务器、令牌、准备仓库和定时任务开关只能在页面上操作。

## 流程说明 skill

插件带一个 `todo-hub` skill（`skill/SKILL.md`），写着记录需求和缺陷、开发、验收、版本的流程，做这类事时 AI 才加载。它只是说明，不做拦截；项目自己的 `AGENTS.md` 有不同要求时以项目为准。可以在插件管理里单独关掉。

## 每天自动做

- 巡查和简报任务默认放进 `default-workspace`（没有时用第一个工作区）。工作区在自动化任务页改，模型在对应会话里换；定时任务本身没有模型选项。
- 正文写一节 `## 跟进`，说明去哪查、什么算变化；频率、到期日和当前状态存在隐藏标记里。
- 巡查任务的指令只有一句「读 `view=follow` 并照做」，步骤写在 `src/server/follow.ts`，升级插件就会更新。简报同理，步骤在 `src/server/brief.ts`。
- 简报按 `owner/repo#编号` 引用待办，换电脑也对得上。写进正文前会转义 `#`、`@` 和链接，避免服务器每天记引用和提醒。和收件箱不在同一个来源的，引用里多记一个 `host`。
- 带简报标记的工单不进任何清单和计数。改期建议记着写简报时的日期，待办日期一变就不再显示。
- 下次日期、失败次数和到期由 `src/server/follow.ts` 计算，AI 只报结果：没变化、有变化、没查成。
- 巡查只查和记录，不提交、不回复、不标完成。能查什么取决于会话里有哪些工具，例如查邮件要有邮件工具。

## 结构

全部用 TypeScript 写，页面是 React 组件（TSX），用 DSH 页面提供的 React。没有运行时依赖。

```
页面 src/client/ ─┐
                  ├─ src/server/service.ts ─ tasks.ts（业务规则）─ providers/ ─┬─ gitea.ts
AI  server/tools.ts ┘        │                                                 └─ github.ts
                             ├─ board.ts（今天分组、方案进度）
                             ├─ repeat.ts（重复规则和隐藏标记）
                             ├─ follow.ts（跟进规则）
                             ├─ brief.ts（今日简报的检查和存取格式）
                             ├─ daily.ts（每天自动做，调用 DSH 定时任务）
                             └─ settings.ts（配置）

src/index.ts      后台入口
src/skill.ts      流程 skill 入口；正文在 skill/SKILL.md，在 cordis.patch.yml 里单独一行
src/shared/       前后台共用：数据类型、接口约定（api.ts）、日期、勾选规则、排序、常量
src/client/       页面：index.tsx 注册入口，store.ts、api.ts、model.ts 等逻辑，components/ 组件，
                  locales/ 中英文文案，styles.css 样式
lib/              构建产物，不进 Git
```

- 页面和后台的请求、返回类型写在 `src/shared/api.ts`，两边改接口时类型检查会一起报错。
- 「今天要做什么」只在 `src/server/board.ts` 判断，页面和 AI 不另算。
- 接口只允许 DSH 持有者访问；请求不跟随跳转，令牌只发给填写的地址。
- 写入后重新读取核对；内容在别处改过时拒绝覆盖。
- 类型只在编译时起作用；工单内容、配置文件和 AI 参数仍在运行时检查。
- 重复待办不关闭：改正文、日期和版本号在同一次请求里完成，重复点击不会多滚一期。绕过插件改正文时要保留最后那行标记。
- 勾选序号规则在 `src/shared/checklist.ts`，页面和后台共用。
- `src/server/tasks.ts` 只用统一字段，标签、里程碑等概念不出 `providers/`。
- GitHub 没有正文版本号，写入前只能比对更新时间。两台电脑几乎同时完成同一条重复待办时，有极小概率多滚一期。

## 接一个新来源

适合「`owner/repo` + 数字编号」的工单系统，例如 GitLab、Gitee。接口约定是 `src/server/providers/types.ts` 里的 `Provider` 接口，漏写方法会直接编译报错。

1. 写 `src/server/providers/<名称>.ts`，只翻译接口。标签的读写用现成的 `labels.ts`，请求用 `http.ts`。
2. 在 `src/server/providers/index.ts` 的 `SOURCES` 里加一行。
3. 在 `src/client/locales/` 的中英文文案里各加一条 `tokenHelp_<type>`。
4. 在测试里调用 `test/host/contract.ts` 的 `contract()`，全部通过才算接好。

来源缺功能时：

| 情况 | 怎么做 |
| --- | --- |
| 没有截止日期 | 不写 `nativeDue`，由 `src/server/due-marker.ts` 存进正文 |
| 没有附件 | 不写 `attachments`，页面不显示入口，接口返回不支持 |
| 其余方法 | 都要实现 |

## 开发

需要 Node 22.18 以上或 24.11 以上。

```bash
npm ci
npm run check                                  # 类型检查 + 构建 + 测试
npm test                                       # 构建后跑 node --test
node test/host/fake-gitea.ts --serve 47821     # 带示例数据的假 Gitea，令牌 test-token
```

改完代码要构建（`npm run build`）并重新打包安装才能在 DSH 里生效。

设计稿在 `design/mockup.html`。

## 参考

交互思路参考了 [Super Kanban](https://github.com/topmindspace/dsh-super-kanban)、[dsh-kanban](https://github.com/GooDAnDReaDY/dsh-kanban)（均为 MIT）和 [dsh-web](https://github.com/zhu1090093659/dsh-web) 的同步设置，代码为独立编写。
