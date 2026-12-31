import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { dateIn, endOfDay } from '../../src/shared/dates.ts';
import { createGiteaProvider } from '../../src/server/providers/gitea.ts';
import { createTasks } from '../../src/server/tasks.ts';
import type { Tasks } from '../../src/server/tasks.ts';
import type { ProviderOptions } from '../../src/server/providers/types.ts';
import { contract } from './contract.ts';
import { startFakeGitea } from './fake-gitea.ts';
import type { FakeGitea } from './fake-gitea.ts';

const repo = 'me/app';
const connect = (options: ProviderOptions) => createTasks(createGiteaProvider(options), options);

contract('Gitea', async ({ now }) => {
  const server = await startFakeGitea();
  const data = server.addRepo(repo);
  return {
    repo,
    tasks: connect({ url: server.url, token: server.token, timeZone: 'Asia/Shanghai', now }),
    writes: () => server.writes,
    labels: (number) => data.issues.get(number)!.labels.map((l) => l.name).sort(),
    body: (number) => data.issues.get(number)!.body,
    foreign: (number, name) => {
      const label = { id: 9000, name };
      data.labels.push(label);
      data.issues.get(number)!.labels.push(label);
    },
    breakComments: (on) => { server.fail = on ? /POST .*comments/ : null; },
    close: () => server.close(),
  };
});

let fake: FakeGitea;
let tasks: Tasks;
beforeEach(async () => {
  fake = await startFakeGitea();
  fake.addRepo(repo);
  tasks = connect({ url: fake.url, token: fake.token, timeZone: 'Asia/Shanghai' });
});
afterEach(() => fake.close());
const ready = () => tasks.prepare(repo, { apply: true });

test('分页按总数取全，即使服务器每页上限更小', async () => {
  await ready();
  fake.maxPage = 4;
  for (let i = 0; i < 11; i += 1) await tasks.create(repo, { title: `第 ${i} 条` });
  const data = await tasks.readRepo(repo);
  assert.equal(data.tasks.length, 11);
  assert.equal(data.ready, true);
});

test('错误信息能区分原因，且不带令牌', async () => {
  const bad = connect({ url: fake.url, token: 'wrong-secret', timeZone: 'UTC' });
  await assert.rejects(bad.user(), (error: Error & { kind?: string }) => error.kind === 'auth' && !error.message.includes('wrong-secret'));
  await ready();
  fake.readOnly = true;
  await assert.rejects(tasks.create(repo, { title: 'x' }), /缺少权限：write:issue/);
  await assert.rejects(tasks.readRepo('me/none'), { kind: 'not-found' });
  fake.redirect = true;
  await assert.rejects(tasks.user(), /跳转/);
  const offline = connect({ url: 'http://127.0.0.1:1', token: 'secret', timeZone: 'UTC' });
  await assert.rejects(offline.user(), { kind: 'network' });
});

test('用原生截止日期，正文里不写日期标记', async () => {
  await ready();
  const { number } = await tasks.create(repo, { title: 'x', body: '正文', due: '2026-12-29' });
  const issue = fake.repos.get(repo)!.issues.get(number)!;
  assert.deepEqual([issue.body, issue.due_date], ['正文', '2026-12-29T23:59:59+08:00']);
});

test('日期按时区换算', () => {
  assert.equal(endOfDay('2026-12-29', 'Asia/Shanghai'), '2026-12-29T23:59:59+08:00');
  assert.equal(endOfDay('2026-07-01', 'America/New_York'), '2026-07-01T23:59:59-04:00');
  assert.equal(endOfDay('2026-01-01', 'UTC'), '2026-01-01T23:59:59+00:00');
  assert.equal(dateIn('Asia/Shanghai', '2026-12-29T15:59:59Z'), '2026-12-29');
  assert.equal(dateIn('Asia/Shanghai', '2026-12-29T16:00:00Z'), '2026-12-30');
  assert.equal(dateIn('UTC', '0001-01-01T00:00:00Z'), null);
});
