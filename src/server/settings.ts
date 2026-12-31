// 服务器、项目和偏好。令牌不在这里，只在 DSH 凭据库。
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Settings } from '../shared/types.ts';
import { AppError, conflict, messageOf } from './errors.ts';

const EMPTY = (): Settings => ({ version: 1, revision: 0, servers: [], projects: [], preferences: { timeZone: null } });

export const newId = (prefix: string): string => `${prefix}${randomBytes(6).toString('hex')}`;

export interface SettingsStore {
  read(): Promise<Settings>;
  /** expected 是页面读到的版本号；不一致说明别处改过。null 表示不检查。 */
  update(expected: number | null, change: (current: Settings) => Settings | void | Promise<Settings | void>): Promise<Settings>;
}

export function createSettings(file: string): SettingsStore {
  let queue: Promise<unknown> = Promise.resolve();

  async function read(): Promise<Settings> {
    let text: string;
    try {
      text = await readFile(file, 'utf8');
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') return EMPTY();
      throw new AppError(`读不到配置文件：${code ?? messageOf(error)}`, 'settings');
    }
    let data: Partial<Settings> | null = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    if (data?.version !== 1 || !Array.isArray(data.servers) || !Array.isArray(data.projects)) {
      throw new AppError(`配置文件损坏或版本不认识，没有改动它：${file}`, 'settings');
    }
    return { ...EMPTY(), ...data };
  }

  function update(...[expected, change]: Parameters<SettingsStore['update']>): Promise<Settings> {
    const task = queue.then(async () => {
      const current = await read();
      if (expected !== null && expected !== current.revision) {
        throw conflict('设置在别处改过了，已刷新，请再改一次');
      }
      const next = (await change(structuredClone(current))) ?? current;
      next.revision = current.revision + 1;
      await mkdir(dirname(file), { recursive: true });
      await writeFile(`${file}.tmp`, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
      await rename(`${file}.tmp`, file);
      return next;
    });
    queue = task.catch(() => {});
    return task;
  }

  return { read, update };
}
