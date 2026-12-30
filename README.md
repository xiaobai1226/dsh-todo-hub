# dsh-todo-hub · 待办

DSH 插件：清单、看板和方案，跨项目查看。数据是你自己 Gitea / Forgejo 上的工单和里程碑，页面和 AI 会话读写同一份。

## 依赖

- DSH `^0.4.0-rc.1`
- 一个 Gitea 或 Forgejo 服务器和访问令牌（Forgejo 按兼容接口实现，未实测）
- 每日巡查和每日简报需要 DSH 的定时任务；没有时其他功能照常

不需要 Python、`tea` 或任何 skill。

## 安装

「插件 → 添加插件」里输入本目录的绝对路径；或让 DSH 里的 AI 执行 `plugin_manager` 的 `install_bundle`。

## 第一次使用

点左侧「待办」，按四步走：

1. **连接 Gitea**：名称、地址、访问令牌。令牌在 Gitea「设置 → 应用」生成，仓库访问范围选「全部」，权限选 `issue` 读写、`repository` 只读、`user` 只读。
2. **选收件箱**：一个私有仓库，放不属于任何项目的待办。可跳过。
3. **选项目**：要管理的仓库，可关联本机目录（「交给 AI」用）。
4. **准备仓库**：缺标签的仓库，确认后新建标签。不改动已有工单。

之后从左下角「设置」或插件详情页修改。

## 数据放在哪

| 内容 | 位置 |
| --- | --- |
| 待办、方案、备注 | Gitea 工单、里程碑、评论 |
| 服务器、项目、时区 | `$DSH_HOME/storages/dsh-todo-hub/settings.json` |
| 访问令牌 | DSH 凭据库 |
| 附件 | Gitea 工单附件 |
| 重复规则、提醒时间和跟进 | 工单正文最后一行的隐藏标记 `<!-- todo-hub:meta {…} -->` |
| 已经弹过的提醒 | `$DSH_HOME/storages/dsh-todo-hub/reminded.json` |
| 巡查和简报对应的定时任务编号 | `$DSH_HOME/storages/dsh-todo-hub/patrol.json`、`brief-task.json` |
| 今日简报和周复盘 | 收件箱仓库里一条已关闭的工单「每日简报」：正文每天覆盖，周复盘是评论 |
| 上次读到的总览（离线用） | `$DSH_HOME/storages/dsh-todo-hub/overview.json` |

卸载插件不会删除以上任何内容。两个定时任务也会留下，卸载前先在设置里关掉。

## AI 工具

- `todo_hub_read`：今天、列表、详情、方案、项目、今天要跟进的、写简报要看的。
- `todo_hub_write`：新建、编辑、改状态、勾选、备注、写结果、完成、跳过、重开、设重复、提醒和跟进、记跟进结果、保存简报、管理方案。

没指定项目时按会话目录判断。服务器、令牌、准备仓库和定时任务开关只能在页面上操作。

## 每天自动做

- 巡查和简报任务默认放进 `default-workspace`（没有时用第一个工作区）。工作区在自动化任务页改，模型在对应会话里换；定时任务本身没有模型选项。
- 正文写一节 `## 跟进`，说明去哪查、什么算变化；频率、到期日和当前状态存在隐藏标记里。
- 巡查任务的指令只有一句「读 `view=follow` 并照做」，步骤写在 `lib/follow.js`，升级插件就会更新。简报同理，步骤在 `lib/brief.js`。
- 简报按 `owner/repo#编号` 引用待办，换电脑也对得上。写进正文前会转义 `#`、`@` 和链接，避免 Gitea 每天记引用和提醒。
- 带简报标记的工单不进任何清单和计数。改期建议记着写简报时的日期，待办日期一变就不再显示。
- 下次日期、失败次数和到期由 `lib/follow.js` 计算，AI 只报结果：没变化、有变化、没查成。
- 巡查只查和记录，不提交、不回复、不标完成。能查什么取决于会话里有哪些工具，例如查邮件要有邮件工具。

## 结构

```
页面 client.js ─┐
                ├─ lib/service.js ─ lib/providers/gitea.js ─ Gitea
AI  lib/tools.js ┘        ├─ lib/board.js（今天分组、方案进度）
                          ├─ lib/repeat.js（重复规则和隐藏标记）
                          ├─ lib/follow.js（跟进规则）
                          ├─ lib/brief.js（今日简报的检查和存取格式）
                          ├─ lib/daily.js（每天自动做，调用 DSH 定时任务）
                          └─ lib/settings.js（配置）
```

- 「今天要做什么」只在 `lib/board.js` 判断，页面和 AI 不另算。
- 接口只允许 DSH 持有者访问；请求不跟随跳转，令牌只发给填写的地址。
- 写入后重新读取核对；内容在别处改过时拒绝覆盖。
- 重复待办不关闭：改正文、日期和版本号在同一次请求里完成，重复点击不会多滚一期。绕过插件改正文时要保留最后那行标记。
- 页面的勾选序号规则必须与 `lib/checklist.js` 一致，改一边要改另一边。
- 接别的数据源：实现 `lib/providers/gitea.js` 的同一组方法。

## 开发

```bash
npm test                                  # node --test，无第三方依赖
node test/fake-gitea.js --serve 47821     # 带示例数据的假 Gitea，令牌 test-token
```

设计稿在 `design/mockup.html`。

## 参考

交互思路参考了 [Super Kanban](https://github.com/topmindspace/dsh-super-kanban)、[dsh-kanban](https://github.com/GooDAnDReaDY/dsh-kanban)（均为 MIT）和 [dsh-web](https://github.com/zhu1090093659/dsh-web) 的同步设置，代码为独立编写。
