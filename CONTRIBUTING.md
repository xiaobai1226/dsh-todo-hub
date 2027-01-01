# 参与开发

欢迎提 Issue 和 PR。较大的改动请先开 Issue 说一下打算怎么做。

*Issues and pull requests in English are welcome too.*

## 本地开发

需要 Node 22.18 以上或 24.11 以上。

```bash
npm ci
npm run check                                  # 类型检查 + 构建 + 测试
npm test                                       # 构建后跑 node --test
node test/host/fake-gitea.ts --serve 47821     # 带示例数据的假 Gitea，令牌 test-token
```

在 DSH 里试自己的改动：`npm pack` 打出 `.tgz`（打包前自动构建），在「插件 → 添加插件」里输入它的绝对路径；换新包前先卸载旧的，数据不受影响。设计稿在 `design/mockup.html`。

提 PR 前请让 `npm run check` 通过。行为有变化时补上测试。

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

页面打包格式由 `tsdown.config.ts` 决定，DSH 大版本升级时要先确认它还能加载。

## 约定

- 页面和后台的请求、返回类型写在 `src/shared/api.ts`，两边改接口时类型检查会一起报错。
- 「今天要做什么」只在 `src/server/board.ts` 判断，页面和 AI 不另算。
- 接口只允许 DSH 持有者访问；请求不跟随跳转，令牌只发给填写的地址。
- 写入后重新读取核对；内容在别处改过时拒绝覆盖。
- 类型只在编译时起作用；工单内容、配置文件和 AI 参数仍在运行时检查。
- 重复待办不关闭：改正文、日期和版本号在同一次请求里完成，重复点击不会多滚一期。绕过插件改正文时要保留最后那行标记。
- 勾选序号规则在 `src/shared/checklist.ts`，页面和后台共用。
- `src/server/tasks.ts` 只用统一字段，标签、里程碑等概念不出 `providers/`。
- GitHub 没有正文版本号，写入前只能比对更新时间。两台电脑几乎同时完成同一条重复待办时，有极小概率多滚一期。

## 定时任务和简报

- 巡查任务的指令只有一句「读 `view=follow` 并照做」，步骤写在 `src/server/follow.ts`，升级插件就会更新。简报同理，步骤在 `src/server/brief.ts`。
- 下次日期、失败次数和到期由 `src/server/follow.ts` 计算，AI 只报结果：没变化、有变化、没查成。
- 简报按 `owner/repo#编号` 引用待办，换电脑也对得上。写进正文前会转义 `#`、`@` 和链接，避免服务器每天记引用和提醒。和收件箱不在同一个来源的，引用里多记一个 `host`。
- 带简报标记的工单不进任何清单和计数。改期建议记着写简报时的日期，待办日期一变就不再显示。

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
