# dsh-todo-hub

DSH「待办」插件。结构和开发说明见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 本仓库是公开的

- 不写访问令牌、本机完整路径、私有服务器地址和他人数据。示例用 `test/host/fake-gitea.ts` 里的虚构数据。
- 维护者自己的开发待办放在私有仓库，不在本仓库的 Issues 里。本仓库的 Issues 只收外部反馈。
- 提交说明不写私有待办的编号（如 `Refs #12`），否则会链到这里无关的 Issue。只有处理本仓库的 Issue 时才引用。

## 开发

- `npm ci` 后用 `npm run check`（类型检查、构建、测试）验证。
- `lib/` 是构建产物，不提交。改完代码要重新打包安装才会在 DSH 里生效。
- 改了用户能看到的行为，同时更新 `README.md`、`README.en.md`、`docs/` 和 `CHANGELOG.md`。

## 发版

- 版本号同时改 `package.json` 和 `package-lock.json`，`CHANGELOG.md` 加对应一节。
- 推送 `v<版本号>` 标签后，`.github/workflows/release.yml` 自动测试、发布到 npm 并建 Release。
- 推送、打标签、发布到 npm 需要维护者明确同意。
