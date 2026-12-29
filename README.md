# dsh-todo-hub · 待办

DSH 插件：清单、看板和方案，跨项目查看。数据是你自己 Gitea / Forgejo 上的工单和里程碑，页面和 AI 会话读写同一份。

## 依赖

- DSH `^0.4.0-rc.1`
- 一个 Gitea 或 Forgejo 服务器和访问令牌（Forgejo 按兼容接口实现，未实测）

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
| 重复规则和提醒时间 | 工单正文最后一行的隐藏标记 `<!-- todo-hub:meta {…} -->` |
| 已经弹过的提醒 | `$DSH_HOME/storages/dsh-todo-hub/reminded.json` |
| 上次读到的总览（离线用） | `$DSH_HOME/storages/dsh-todo-hub/overview.json` |

卸载插件不会删除以上任何内容。

## AI 工具

- `todo_hub_read`：今天、列表、详情、方案、项目。
- `todo_hub_write`：新建、编辑、改状态、勾选、备注、写结果、完成、跳过、重开、设重复和提醒、管理方案。

没指定项目时按会话目录判断。服务器、令牌和准备仓库只能在页面上操作。

## 结构

```
页面 client.js ─┐
                ├─ lib/service.js ─ lib/providers/gitea.js ─ Gitea
AI  lib/tools.js ┘        ├─ lib/board.js（今天分组、方案进度）
                          ├─ lib/repeat.js（重复规则和隐藏标记）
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
