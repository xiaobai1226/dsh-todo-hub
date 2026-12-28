// 调用 project-tasks 的 tasks.py。参数按数组传递，不经过 shell。
import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const DEFAULT_SCRIPT = join(homedir(), '.agents/skills/project-tasks/scripts/tasks.py');

export class TaskError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

export function createRunner({ script = DEFAULT_SCRIPT, python = 'python3', timeout = 120_000 } = {}) {
  // 桌面应用继承的 PATH 可能不含 Homebrew。
  const env = { ...process.env, PATH: [process.env.PATH, '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']
    .filter(Boolean).join(':') };
  return (args, input) => new Promise((resolve, reject) => {
    const child = execFile(python, [script, ...args], { env, timeout, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout);
        const message = String(stderr).trim().split('\n').pop()?.replace(/^错误：/, '')
          || (error.killed ? '操作超时' : error.message);
        // tasks.py 的退出码：2 未接入，3 进行中，4 连不上 Gitea，5 内容冲突。
        reject(new TaskError(message, error.killed ? 4 : typeof error.code === 'number' ? error.code : 1));
      });
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? '');
  });
}
