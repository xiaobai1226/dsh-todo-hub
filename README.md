# dsh-task-board · 推进台

DSH 插件：一处看所有项目的方案、待办和进度。数据是 Gitea 工单与里程碑，页面和 AI 会话读写同一份。

## 依赖

- DSH `^0.4.0-rc.1`
- `python3`（3.9 以上）和已登录的 `tea` CLI
- `project-tasks` skill，默认位置 `~/.agents/skills/project-tasks`（含项目登记表 `projects.json`）

## 安装

让 DSH 里的 AI 执行 `plugin_manager` 的 `install_bundle`，目标是本目录的绝对路径；或在「插件 → 添加插件」里输入本目录。

脚本或 Python 不在默认位置时，在 profile 的 `cordis.patch.yml` 覆盖：

```yaml
- id: task-board
  config:
    script: /path/to/tasks.py
    python: /usr/bin/python3
```

## 结构

```
页面 client.js ── /dsh-task-board/api ── lib/http.js ── lib/service.js ── lib/runner.js ── tasks.py ── Gitea
```

- 「今天要做什么」只在 `tasks.py` 的总览里判断，页面不另算。
- 接口只允许 DSH 持有者访问，只开放固定的几种操作；参数按数组传给脚本，不经过 shell。
- 上次成功读到的总览缓存在 `$DSH_HOME/storages/dsh-task-board/overview.json`。
- 页面的勾选序号规则必须与 `tasks.py` 的 `checklist()` 一致，改一边要改另一边。

## 开发

```bash
npm test          # node --test，无第三方依赖
```

本插件的待办记在本仓库的工单里。

## 参考

交互思路参考了 [Super Kanban](https://github.com/topmindspace/dsh-super-kanban) 和 [dsh-kanban](https://github.com/GooDAnDReaDY/dsh-kanban)（均为 MIT），代码为独立编写。
