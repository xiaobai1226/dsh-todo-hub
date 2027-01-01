# dsh-todo-hub · To-do

[中文](README.md)

A to-do plugin for DeepSeek Harness (DSH). **Your to-dos are the issues in your own GitHub / Gitea repositories, and you and the AI edit the same ones.**

Lists, a board and plans across projects on one page. In any session, ask the AI to add, finish or reschedule a to-do.

![Today](.github/images/today.png)

## Features

- Today, upcoming, ideas, completed, board, and milestone-based plans
- Repeating to-dos and system notifications
- Follow-ups: let the AI check on reviews, appeals or tickets and tell you when something changes
- Daily brief: up to three priorities and date suggestions; you decide what to change
- Workflow: ask the AI to work on #12; it goes to review and is closed only when you accept it

## Install

Requires DSH 0.4.x. In **Plugins → Add plugin**, enter `dsh-todo-hub`. Or download the `.tgz` from [Releases](https://github.com/xiaobai1226/dsh-todo-hub/releases) and enter its absolute path.

Then open **To-do** in the sidebar. The first visit walks you through connecting an account, picking a private inbox repository and choosing projects.

- GitHub: use a fine-grained token limited to the repositories you need, with Issues read and write.
- Gitea: enter the server URL; the token needs `issue` read/write, `repository` read and `user` read.

## Privacy and cost

- To-dos are issues, milestones and comments in the repositories you choose. **To-dos in a public repository are visible to everyone.**
- Tokens are kept in the DSH credential store and sent only to the server you entered. The plugin has no server of its own and collects nothing.
- When the AI reads or writes to-dos, that content goes to the model provider you use in DSH.
- The daily check and daily brief are **off by default**. When on, each runs the AI once a day and uses tokens.

Turn both off under **Settings → Done daily** before uninstalling. Uninstalling deletes neither your issues nor local data.

## Limitations

- DSH 0.4.x only.
- The page is available in English and Chinese, but **error messages, AI tool descriptions and the workflow skill are in Chinese only**.
- GitHub support has only been tested against a mock server, not a real repository yet. Forgejo is untested.
- So far used on macOS only.
- GitHub Enterprise Server is not supported. Attachments work with Gitea only.

## Contributing

Issues and pull requests in English are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) (Chinese) and [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
