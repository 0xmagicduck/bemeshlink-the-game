import { content } from '@bml/content';
import type { ServerMessages } from '@bml/shared';
import { type ChildProcess, spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Pool } from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { freshDatabase, valkeyUrl } from '../../../../../tools/ports.ts';
import { migrate, openDb } from '../../core/db.ts';
import { TestClient } from '../../core/testing.ts';

/** The real process, killed without warning between an answer and its reward. */
let env: NodeJS.ProcessEnv;
let db: Pool;
let server: ChildProcess | undefined;
async function start(): Promise<number> {
  server = spawn(process.execPath, [join(import.meta.dirname, '../../core/chaos.server.ts')], { env, stdio: ['ignore', 'pipe', 'ignore'] });
  const lines = createInterface({ input: server.stdout! });
  return new Promise((resolve, reject) => {
    server!.once('exit', () => reject(new Error('server stopped')));
    lines.on('line', (line) => {
      const port = line.startsWith('{') ? (JSON.parse(line) as { port?: number }).port : undefined;
      if (port) resolve(port);
    });
  });
}
const kill = async (): Promise<void> => {
  const gone = new Promise((done) => server!.once('exit', (_code, signal) => done(signal)));
  server!.kill('SIGKILL');
  expect(await gone).toBe('SIGKILL');
};
const list = (c: TestClient): ServerMessages['story.choices']['list'] => (c.log.findLast((m) => m.name === 'story.choices')?.data as ServerMessages['story.choices'] | undefined)?.list ?? [];

beforeAll(async () => {
  const database = await freshDatabase('test_story_kill');
  env = { ...process.env, DATABASE_URL: database, VALKEY_URL: valkeyUrl, BML_PREFIX: `test:story-kill:${crypto.randomUUID().slice(0, 8)}`, BML_TEST_MODE: '1', BML_PORT: '0', BML_PROCESS_INDEX: '0', BML_FLUSH_MS: '100', BML_LEASE_MS: '2000' };
  db = openDb(database);
  await migrate(db);
}, 60_000);
afterAll(async () => {
  server?.kill('SIGKILL');
  await db.end();
});

test('a crash keeps the story and its reward together: both, or none, and never twice', async () => {
  const story = content.stories.need('goat');
  const tallow = content.items.need('tallow').id;
  let port = await start();
  let ada = await TestClient.guest(port, { x: 4_300_200.5, y: 2_800_200.5 });
  await ada.command('story', 'done', 'first-night', 'name');
  await ada.command('give', content.items.need('hay').id, 5);
  await ada.command('give', content.items.need('rope').id, 1);
  await ada.command('story', 'start', 'goat');
  await ada.until('the way', () => ada.log.some((m) => m.name === 'notebook.entry' && (m.data as ServerMessages['notebook.entry']).text.key === 'story.goat.s2'), 30_000);
  await ada.command('story', 'go', 'goat');
  await ada.until('the question', () => list(ada).some((s) => s.story === story.id), 30_000);
  for (;;) if ((await db.query("SELECT 1 FROM players WHERE data->'o-story'->'run'->'goat'->>'asks' = 'true'")).rowCount) break;
  await kill();

  port = await start();
  ada = await TestClient.resume(port, ada.token);
  await ada.until('the same question', () => list(ada).some((s) => s.story === story.id && s.step === 's3'));
  ada.send('story.choose', { story: story.id, step: 's3', choice: 'lead' });
  await ada.until('the reward', () => ada.count(tallow) === 6);
  await kill();

  port = await start();
  ada = await TestClient.resume(port, ada.token);
  await ada.until('the choices', () => ada.log.some((m) => m.name === 'story.choices'));
  const before = list(ada).some((s) => s.story === story.id);
  expect(ada.count(tallow)).toBe(before ? 0 : 6);
  ada.send('story.choose', { story: story.id, step: 's3', choice: 'lead' });
  await ada.until('once', () => ada.count(tallow) === 6);
  await new Promise((r) => setTimeout(r, 1500));
  expect(ada.count(tallow)).toBe(6);
  await ada.close();
}, 120_000);
