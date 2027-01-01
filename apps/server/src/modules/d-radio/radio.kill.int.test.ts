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
import { chain } from './air.fixture.ts';

/** The real process, killed without warning while a message waits on a repeater. */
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
async function person(port: number, at: { x: number; y: number }): Promise<TestClient> {
  const c = await TestClient.guest(port, at);
  await c.command('give', content.items.need('mesh-companion').id, 1);
  await set(c);
  return c;
}
const views = (c: TestClient): ServerMessages['radio.nodes']['nodes'] => (c.log.findLast((m) => m.name === 'radio.nodes')?.data as ServerMessages['radio.nodes'] | undefined)?.nodes ?? [];
const set = (c: TestClient): Promise<number> => c.until('the set', () => views(c).find((n) => n.role === 'companion')?.id);

beforeAll(async () => {
  const database = await freshDatabase('test_radio_kill');
  env = { ...process.env, DATABASE_URL: database, VALKEY_URL: valkeyUrl, BML_PREFIX: `test:radio-kill:${crypto.randomUUID().slice(0, 8)}`, BML_TEST_MODE: '1', BML_PORT: '0', BML_PROCESS_INDEX: '0', BML_FLUSH_MS: '100', BML_LEASE_MS: '2000' };
  db = openDb(database);
  await migrate(db);
}, 60_000);
afterAll(async () => {
  server?.kill('SIGKILL');
  await db.end();
});

test('a message on its way arrives although the process that carried it was killed', async () => {
  const [west, ridge, east] = chain(1, 1);
  let port = await start();
  const ada = await person(port, ridge!);
  await ada.command('weather', 'clear', 0);
  await ada.command('radio.test', 'place', 'repeater');
  await ada.until('the repeater', () => views(ada).some((n) => n.role === 'repeater'));
  await ada.command('tp', west!.x, west!.y);
  const bob = await person(port, east!);
  await new Promise((r) => setTimeout(r, 2500));
  ada.send('radio.send', { node: await set(ada), ref: 1, to: { t: 'channel', channel: 1 }, text: 'tenez bon, nous arrivons avec des cordes, des vivres et deux lampes' });
  await ada.until('it is saved on its way', () => ada.log.some((m) => m.name === 'radio.progress'));
  for (;;) if ((await db.query("SELECT 1 FROM radio_flights WHERE flight->'p'->>'ref' = '1'")).rowCount) break;
  const gone = new Promise((done) => server!.once('exit', (_code, signal) => done(signal)));
  server!.kill('SIGKILL');
  expect(await gone).toBe('SIGKILL');
  expect(bob.log.some((m) => m.name === 'radio.message')).toBe(false);

  port = await start();
  const [, back] = await Promise.all([TestClient.resume(port, ada.token), TestClient.resume(port, bob.token)]);
  const heard = await back.next('radio.message');
  expect(heard).toMatchObject({ hops: 1, text: [{ t: 'said', v: 'tenez bon, nous arrivons avec des cordes, des vivres et deux lampes' }] });
}, 90_000);
