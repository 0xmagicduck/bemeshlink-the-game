import { content } from '@bml/content';
import { type Goods, type ServerMessages, distance, lonLatToTile, rng } from '@bml/shared';
import { nearestTown, placeOfTown } from '@bml/shared/rules/n-economy/places';
import { type ChildProcess, spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Pool } from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { freshDatabase, valkeyUrl } from '../../../../../tools/ports.ts';
import { migrate, openDb } from '../../core/db.ts';
import { TestClient } from '../../core/testing.ts';

const [CELL, STONE] = ['charged-cell', 'stone'].map((k) => content.items.need(k).id) as [number, number];
const MARKET = (({ x, y }) => ({ x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5 }))(lonLatToTile({ lon: 5.57, lat: 50.63 }));
const HERE = placeOfTown(nearestTown(MARKET));
const PROCESSES = 3;
const MS = 30_000;
const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

const servers: { child: ChildProcess; port: number }[] = [];
let env: NodeJS.ProcessEnv;
let db: Pool;
async function start(index: number): Promise<void> {
  const child = spawn(process.execPath, [join(import.meta.dirname, '../../core/chaos.server.ts')], { env: { ...env, BML_PROCESS_INDEX: String(index) }, stdio: ['ignore', 'pipe', 'ignore'] });
  const port = await new Promise<number>((resolve, reject) => {
    child.once('exit', () => reject(new Error(`server ${index} stopped`)));
    createInterface({ input: child.stdout }).on('line', (line) => {
      const said = line.startsWith('{') ? (JSON.parse(line) as { port?: number }).port : undefined;
      if (said) resolve(said);
    });
  });
  servers[index] = { child, port };
}
async function stop(index: number, signal: 'SIGKILL' | 'SIGTERM'): Promise<void> {
  const { child } = servers[index]!;
  const gone = new Promise((done) => child.once('exit', done));
  child.kill(signal);
  await gone;
}
async function totals(): Promise<number[]> {
  const { rows } = await db.query<{ item: number; qty: number }>(`
    SELECT (s->>'item')::int AS item, sum((s->>'qty')::int)::int AS qty FROM (
      SELECT jsonb_array_elements(slots) AS s FROM containers
      UNION ALL SELECT data->'core'->'stack' FROM entities WHERE kind = 'item'
      UNION ALL SELECT jsonb_array_elements(payload->'stacks') FROM mail
    ) piles WHERE jsonb_typeof(s) = 'object' GROUP BY 1`);
  return [CELL, STONE].map((i) => rows.find((x) => x.item === i)?.qty ?? 0);
}
async function back(token: string): Promise<TestClient> {
  for (const until = Date.now() + 40_000; ; await wait(200)) {
    const c = new TestClient(servers[Math.floor(Math.random() * PROCESSES)]!.port);
    try {
      await Promise.race([c.hello(), wait(2000).then(() => Promise.reject(new Error('no answer')))]);
      c.token = token;
      c.send('session.resume', { token });
      await c.until('world', () => c.closed || c.log.some((m) => m.name === 'welcome'), 20_000);
      if (!c.closed) return c;
    } catch (e) {
      c.ws.terminate();
      if (Date.now() > until) throw e;
    }
  }
}

beforeAll(async () => {
  const url = await freshDatabase('test_economy_crash');
  env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: url, VALKEY_URL: valkeyUrl, BML_PREFIX: `test:crash:${crypto.randomUUID().slice(0, 8)}`, BML_TEST_MODE: '1', BML_PORT: '0', BML_FLUSH_MS: '300', BML_LEASE_MS: '2000', BML_LINGER_MS: '1000' };
  db = openDb(url);
  db.on('error', () => undefined);
  await migrate(db);
  await Promise.all(Array.from({ length: PROCESSES }, (_, i) => start(i)));
}, 60_000);
afterAll(async () => {
  for (const s of servers) s.child.kill('SIGKILL');
  await db?.end();
});

/** Nothing is in memory only: whatever dies, and whenever, each thing is in one place, and a pay is given once. */
test('processes killed under sales and contracts: not one cell is lost or paid twice', { timeout: MS + 120_000 }, async () => {
  const seed = Number(process.env.BML_CHAOS_SEED ?? Date.now() % 1_000_000);
  const r = rng(seed);
  const people: TestClient[] = [];
  for (const i of [0, 1]) {
    const c = await TestClient.guest(servers[i]!.port, MARKET);
    for (const item of [CELL, STONE]) await c.command('give', item, 90);
    await c.command('tp', MARKET.x + i, MARKET.y);
    await c.until('at the market', () => distance(c.pos, MARKET) < 2);
    people.push(c);
  }
  await people[0]!.command('radio.test', 'place', 'market-stall', 1, 2);
  const stall = await people[1]!.until('the stall', () => [...people[1]!.entities].find(([, e]) => e.kind === 'structure')?.[0]);
  await wait(1500);
  const expected = await totals();
  expect(Math.min(...expected)).toBeGreaterThanOrEqual(180);

  const until = Date.now() + MS;
  const done: Record<string, number> = { killed: 0 };
  const papers = new Map<number, string>();
  const g = (item: number, most: number): Goods[] => [{ item, qty: r.int(1, most) }];
  const play = async (n: number): Promise<void> => {
    let shown: ServerMessages['stall.state'] | undefined;
    while (Date.now() < until) {
      if (people[n]!.closed) people[n] = await back(people[n]!.token);
      const c = people[n]!;
      for (const m of c.log.splice(0)) {
        if (m.name === 'stall.state') shown = m.data as never;
        if (m.name === 'contract.state') papers.set((m.data as { id: number }).id, (m.data as { state: string }).state);
        if (m.name === 'toast') done[(m.data as ServerMessages['toast']).text.key] = (done[(m.data as ServerMessages['toast']).text.key] ?? 0) + 1;
      }
      const contract = [...papers.keys()][r.int(0, Math.max(papers.size - 1, 0))] ?? 1;
      const box = [...c.containers].find(([, b]) => b.kind === 'stall');
      const [mine, theirs] = [[...c.containers].filter(([, b]) => b.kind === 'bag'), [...c.containers].filter(([, b]) => b.kind === 'takings')].map((all) => all.flatMap(([container, b]) => b.slots.flatMap((s, slot) => (s ? [{ container, slot, qty: r.int(1, s.qty) }] : []))));
      const gestures: (() => unknown)[] = n === 0 ? [
        () => c.send('stall.open', { entity: stall }),
        () => c.send('stall.offer', { entity: stall, ...(shown?.offers[3] && { offer: shown.offers[3].id }), sale: { give: g(STONE, 4)[0]!, price: g(CELL, 4) } }),
        () => box && mine![0] && c.send('inv.move', { from: mine![r.int(0, mine!.length - 1)]!, to: { container: box[0], slot: r.int(0, 7) }, qty: 10 }),
        () => theirs![0] && c.send('inv.move', { from: theirs![0], to: { container: mine![0]?.container ?? 0, slot: r.int(8, 15) }, qty: theirs![0].qty }),
        () => c.send('contract.offer', { entity: stall, terms: { t: 'delivery', goods: g(STONE, 5), to: HERE }, pay: g(CELL, 5), deposit: r.chance(0.5) ? g(CELL, 3) : [], hours: 1 }),
      ] : [
        () => c.send('stall.open', { entity: stall }),
        () => shown?.offers.length && c.send('stall.buy', { entity: stall, offer: shown.offers[r.int(0, shown.offers.length - 1)]!.id, times: 1, revision: shown.revision }),
        () => c.send('contract.sign', { contract }),
        () => c.send('contract.prove', { contract }),
      ];
      for (const act of [gestures[r.int(0, gestures.length - 1)]!, () => c.send('contract.collect', { contract }), () => r.chance(0.1) && c.send('contract.cancel', { contract })]) act();
      await wait(40);
    }
  };
  const count = async (): Promise<void> => {
    for (; Date.now() < until; await wait(200)) expect(await totals()).toEqual(expected);
  };
  const kill = async (): Promise<void> => {
    for (; Date.now() < until; await wait(1500 + r.next() * 1500)) {
      const index = r.int(0, PROCESSES - 1);
      await stop(index, 'SIGKILL');
      done.killed!++;
      await start(index);
    }
  };
  await Promise.all([count(), kill(), play(0), play(1)]);
  process.stdout.write(`economy crash ${seed}: ${JSON.stringify(Object.fromEntries(Object.entries(done).toSorted((a, b) => b[1] - a[1])))}\n`);
  for (const what of ['stall.bought', 'economy.contract.done', 'economy.contract.collected']) expect(done[what] ?? 0, what).toBeGreaterThan(0);
  expect(done.killed).toBeGreaterThan(5);
  await Promise.all(servers.map((_, i) => stop(i, 'SIGTERM')));
  expect(await totals()).toEqual(expected);
});
