// 服务器、项目和偏好。令牌不在这里，只在 DSH 凭据库。
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { AppError, conflict } from './errors.js';

const EMPTY = () => ({ version: 1, revision: 0, servers: [], projects: [], preferences: { timeZone: null } });

export const newId = (prefix) => `${prefix}${randomBytes(6).toString('hex')}`;

export function createSettings(file) {
  let queue = Promise.resolve();

  async function read() {
    let text;
    try {
      text = await readFile(file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return EMPTY();
      throw new AppError(`读不到配置文件：${error.code ?? error.message}`, 'settings');
    }
    let data = null;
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

  /** expected 是页面读到的版本号；不一致说明别处改过。null 表示不检查。 */
  function update(expected, change) {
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
