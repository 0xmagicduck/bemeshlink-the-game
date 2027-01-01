import { content } from '@bml/content';
import { type Pos, ZONE_TILES, distance, lonLatToTile, rng, zoneIdAt, zoneOf } from '@bml/shared';
import { type ChildProcess, spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Pool } from 'pg';
import { afterAll, beforeAll, expect, onTestFailed, test } from 'vitest';
import { freshDatabase, valkeyUrl } from '../../../../tools/ports.ts';
import { migrate, openDb } from './db.ts';
import { TestClient } from './testing.ts';

/**
 * Real processes, killed, frozen and restarted under players who never stop handling items. `BML_CHAOS_SEED` draws the
 * same disturbances at the same intervals, and the same dice for each player. It is not a replay: the network and the
 * scheduler decide what these fall on. A failure is read in the journal printed with it, a green run of its seed proves nothing.
 */
const SEED = Number(process.env.BML_CHAOS_SEED ?? Date.now() % 1_000_000);
const CHAOS_MS = Number(process.env.BML_CHAOS_MS ?? 30_000);
const PROCESSES = 3;
const PLAYERS = 10;
const ITEMS = ['stone', 'wood'].map((k) => content.items.need(k).id);
const EACH = 60;
type Dice = ReturnType<typeof rng>;
const pick = <T>(r: Dice, list: readonly T[]): T => list[Math.floor(r.next() * list.length)]!;
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const began = Date.now();
const journal: string[] = [];
const note = (what: string): void => void journal.push(`${((Date.now() - began) / 1000).toFixed(2)} s ${what}`);
const say = (what: string): void => {
  note(what);
  process.stdout.write(`chaos ${SEED}: ${what}\n`);
};

const liege = lonLatToTile({ lon: 5.57, lat: 50.63 });
const corner = zoneOf(zoneIdAt(liege.x, liege.y));
/** Places in the galleries where a zone of process 0 meets one of process 1. */
const SITES: Pos[] = [0, 2, 4].map((n) => ({ x: (corner.x - (corner.x % 2) + 1 + n) * ZONE_TILES, y: (corner.y + 0.5) * ZONE_TILES + 0.5, level: -1 }));

type Server = { child: ChildProcess; port: number };
let env: NodeJS.ProcessEnv;
let db: Pool;
let nextId = 1000;
const servers: (Server | undefined)[] = [];
const players: TestClient[] = [];
/** Proof that the plan did something. */
const done = { crossings: 0, reconnections: 0, changes: 0, rides: 0 };

async function start(index: number): Promise<void> {
  const child = spawn(process.execPath, [join(import.meta.dirname, 'chaos.server.ts')], { env: { ...env, BML_PROCESS_INDEX: String(index) }, stdio: ['ignore', 'pipe', 'pipe'] });
  createInterface({ input: child.stderr }).on('line', (line) => (process.env.BML_CHAOS_LOG ? say : note)(`[${index}] ${line}`));
  const port = await new Promise<number>((resolve, reject) => {
    child.once('exit', () => reject(new Error(`server ${index} stopped`)));
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (!line.startsWith('{')) return;
      const entry = JSON.parse(line) as { message?: string; msg?: string; port?: number; level: string };
      if (entry.port) resolve(entry.port);
      (entry.level !== 'info' && process.env.BML_CHAOS_LOG ? say : note)(`[${index}] ${line}`);
    });
  });
  servers[index] = { child, port };
}
async function end(index: number, signal: 'SIGKILL' | 'SIGTERM'): Promise<void> {
  const { child } = servers[index]!;
  servers[index] = undefined;
  const gone = new Promise((done) => child.once('exit', done));
  child.kill(signal);
  // Anything else would tell whoever restarts the processes that something was not saved.
  expect(await gone).toBe(signal === 'SIGTERM' ? 0 : null);
}
const port = (r: Dice): number => pick(r, servers.filter((s) => s !== undefined)).port;

/** Everything that exists, wherever it is, in one look at the database. */
async function totals(): Promise<number[]> {
  const { rows } = await db.query<{ item: number; qty: number }>(`
    SELECT (s->>'item')::int AS item, sum((s->>'qty')::int)::int AS qty FROM (
      SELECT jsonb_array_elements(slots) AS s FROM containers
      UNION ALL SELECT data->'core'->'stack' FROM entities WHERE kind = 'item'
      UNION ALL SELECT jsonb_array_elements(payload->'stacks') FROM mail
    ) piles WHERE jsonb_typeof(s) = 'object' GROUP BY 1`);
  return ITEMS.map((item) => rows.find((x) => x.item === item)?.qty ?? 0);
}
async function build(kind: string, def: number, at: Pos, container: string, slots: unknown[]): Promise<void> {
  const [id, box] = [nextId++, nextId++];
  const zone = zoneIdAt(at.x, at.y);
  await db.query('INSERT INTO zones (id, epoch) VALUES ($1, 0) ON CONFLICT DO NOTHING', [zone]);
  await db.query('INSERT INTO entities (id, zone_id, kind, def, x, y, level) VALUES ($1, $2, $3, $4, $5, $6, $7)', [id, zone, kind, def, at.x, at.y, at.level]);
  await db.query("INSERT INTO containers (id, owner_kind, owner_id, kind, slots) VALUES ($1, 'entity', $2, $3, $4)", [box, String(id), container, JSON.stringify(slots)]);
}

/** Opens a socket again until it works: the process behind a port may have just died. */
async function connect(r: Dice, token: string): Promise<TestClient> {
  done.reconnections++;
  for (const until = Date.now() + 40_000; ; ) {
    const c = new TestClient(port(r));
    try {
      await Promise.race([c.hello(), pause(2000).then(() => Promise.reject(new Error('no answer')))]);
      c.token = token;
      c.send('session.resume', { token });
      await c.until('world', () => c.closed || c.log.some((m) => m.name === 'welcome'), 20_000);
      if (!c.closed) return c;
    } catch (e) {
      c.ws.terminate();
      if (Date.now() > until) throw e;
    }
    await pause(200);
  }
}
const own = (c: TestClient) => [...c.containers].filter(([, b]) => b.kind === 'bag' || b.kind === 'hotbar');
function full(r: Dice, c: TestClient): { container: number; slot: number; qty: number } | undefined {
  const all = own(c).flatMap(([container, b]) => b.slots.flatMap((s, slot) => (s ? [{ container, slot, qty: 1 + Math.floor(r.next() * s.qty) }] : [])));
  return all.length ? pick(r, all) : undefined;
}
const near = (c: TestClient, kind: string, tiles: number): number[] =>
  [...c.entities].filter(([, e]) => e.kind === kind && e.comps.pos && distance(e.comps.pos, c.pos) < tiles).map(([id]) => id);

/** One player. Every gesture is sent without waiting for its effect, like a real client on a bad network. */
async function play(n: number, until: number): Promise<void> {
  const r = rng(SEED + n + 1);
  let dx = 127;
  let steps = 0;
  let side = 0;
  const gestures: (() => void | Promise<unknown>)[] = [
    () => { const from = full(r, players[n]!); if (from) players[n]!.send('inv.drop', from); },
    () => { for (const entity of near(players[n]!, 'item', 3).slice(0, 3)) players[n]!.send('inv.pickup', { entity }); },
    () => { const c = players[n]!; const id = near(c, pick(r, ['structure', 'vehicle', 'animal', 'corpse', 'corpse']), 3)[0]; if (id) c.send('container.open', { entity: id }); },
    () => {
      const c = players[n]!;
      const chests = [...c.containers].filter(([, b]) => b.kind !== 'bag' && b.kind !== 'hotbar' && b.kind !== 'gear');
      const from = full(r, c);
      if (!chests.length || !from) return;
      const [chest, b] = pick(r, chests);
      const slot = Math.floor(r.next() * b.slots.length);
      if (r.next() < 0.5) c.send('inv.move', { from, to: { container: chest, slot }, qty: from.qty });
      else if (b.slots[slot]) c.send('inv.move', { from: { container: chest, slot }, to: { container: from.container, slot: Math.floor(r.next() * 8) }, qty: b.slots[slot].qty });
    },
    () => { const c = players[n]!; const id = near(c, 'animal', 3)[0]; if (id) c.send('ride.mount', { entity: id }); },
    () => { const c = players[n]!; const [carrier, cart] = [near(c, 'animal', 3)[0], near(c, 'vehicle', 3)[0]]; if (carrier && cart) c.send('ride.hitch', { carrier, cart }); },
    () => players[n]!.send('ride.dismount', {}),
    () => { const from = full(r, players[n]!); if (from) players[n]!.send('admin.command', { name: 'mail', args: [String(pick(r, players).id), String(pick(r, ITEMS)), String(from.qty)] }); },
    () => { const c = players[n]!; const other = near(c, 'player', 20).find((id) => id !== c.id); if (other) c.send('admin.command', { name: 'trade', args: [String(other), String(pick(r, ITEMS)), String(1 + Math.floor(r.next() * 20))] }); },
    () => { if (r.next() < 0.3) players[n]!.send('admin.command', { name: 'die', args: [] }); },
    () => { const at = pick(r, SITES); if (r.next() < 0.3) players[n]!.send('admin.command', { name: 'tp', args: [String(at.x + r.next() * 12 - 6), String(at.y), String(at.level)] }); },
    async () => {
      if (r.next() > 0.25) return;
      const c = players[n]!;
      // A reload: the old socket closes before, or after the new one has come.
      if (r.next() < 0.5) c.ws.close();
      players[n] = await connect(r, c.token);
      c.ws.close();
    },
  ];
  while (Date.now() < until) {
    const c = players[n]!;
    if (c.closed) players[n] = await connect(r, c.token);
    if (--steps < 0) [steps, dx] = [10 + Math.floor(r.next() * 60), r.next() < 0.5 ? 127 : -127];
    // Around the border of the site, back and forth.
    const site = SITES.reduce((a, b) => (distance(a, c.pos) < distance(b, c.pos) ? a : b));
    if (side && side !== Math.sign(c.pos.x - site.x)) done.crossings++;
    side = Math.sign(c.pos.x - site.x);
    if (Math.abs(c.pos.x - site.x) > 12) dx = c.pos.x > site.x ? -127 : 127;
    players[n]!.step(dx, 0);
    if (r.next() < 0.2) await pick(r, gestures)();
    if (c.entities.get(c.id)?.comps.ride) done.rides++;
    if (c.log.length > 100) {
      done.changes += c.log.filter((m) => m.name === 'inv.slots').length;
      c.log.length = 0;
    }
    await pause(50);
  }
}
/** Kills, freezes and restarts, one process at a time: two others always answer. */
async function disturb(until: number): Promise<void> {
  const r = rng(SEED);
  while (Date.now() < until) {
    await pause(1500 + r.next() * 2500);
    const index = Math.floor(r.next() * PROCESSES);
    const how = pick(r, ['SIGKILL', 'SIGKILL', 'SIGKILL', 'SIGTERM', 'SIGSTOP'] as const);
    say(`${how} ${index}`);
    if (how === 'SIGSTOP') {
      // Longer than its leases: it wakes up believing it still owns everything.
      const { child } = servers[index]!;
      child.kill('SIGSTOP');
      await pause(4500);
      child.kill('SIGCONT');
      continue;
    }
    await end(index, how);
    await pause(r.next() * 1500);
    await start(index);
  }
}

beforeAll(async () => {
  const url = await freshDatabase('test_chaos');
  env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: url, VALKEY_URL: valkeyUrl, BML_PREFIX: `test:chaos:${crypto.randomUUID().slice(0, 8)}`, BML_TEST_MODE: '1', BML_ZONE_ASSIGNMENT: 'parity', BML_PORT: '0', BML_FLUSH_MS: '300', BML_LEASE_MS: '3000', BML_LINGER_MS: '1000', BML_ZONE_IDLE_MS: '1000', BML_REBALANCE_MS: '1500' };
  db = openDb(url);
  db.on('error', () => undefined);
  await migrate(db);
  for (const site of SITES) {
    for (const dx of [-3, 3]) {
      const at = { ...site, x: site.x + dx + 0.5 };
      await build('structure', content.structures.need('crate').id, { ...at, y: at.y - 1 }, 'chest', [...ITEMS.map((item) => ({ item, qty: 20 })), ...Array(6).fill(null)]);
      await build('animal', content.animals.need('horse').id, at, 'bag', Array(4).fill(null));
      await build('vehicle', content.vehicles.need('handcart').id, at, 'vehicle', Array(4).fill(null));
    }
  }
  await Promise.all(Array.from({ length: PROCESSES }, (_, i) => start(i)));
}, 60_000);
afterAll(async () => {
  for (const s of servers) s?.child.kill('SIGKILL');
  await db.end();
});

test('kills, freezes, handoffs and reconnections: nobody stays frozen, and not one item is lost or copied', { timeout: CHAOS_MS + 150_000 }, async () => {
  onTestFailed(() => void process.stdout.write(`chaos ${SEED}, the journal:\n${journal.join('\n')}\n`));
  for (let n = 0; n < PLAYERS; n++) {
    const site = SITES[n % SITES.length]!;
    const c = await TestClient.guest(servers[n % PROCESSES]!.port, site);
    for (const item of ITEMS) await c.command('give', item, EACH);
    await c.command('tp', site.x + n - 4.5, site.y, site.level);
    players.push(c);
  }
  // All is saved after two flushes; the rest of the game only moves it.
  await pause(1500);
  const expected = await totals();
  expect(expected.every((n) => n >= EACH * PLAYERS + SITES.length * 2 * 20)).toBe(true);

  const until = Date.now() + CHAOS_MS;
  const watch = (async () => {
    while (Date.now() < until) {
      // Each transaction moves both sides of a transfer: the sum is right at every instant, not only at the end.
      expect(await totals()).toEqual(expected);
      await pause(300);
    }
  })();
  await Promise.all([watch, disturb(until), ...players.map((_, n) => play(n, until))]);
  const { rows: [corpses] } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM entities WHERE kind = 'corpse'");
  say(`calm ${JSON.stringify({ ...done, deaths: corpses!.n })}`);
  expect(corpses!.n).toBeGreaterThan(0);

  // Sockets left open must come back by themselves.
  await Promise.all(players.map(async (c, n) => {
    if (c.closed) c = players[n] = await connect(rng(SEED), c.token);
    await c.alive(30_000).catch((e: Error) => Promise.reject(new Error(`player ${n} is frozen: ${e.message}`)));
  }));
  await pause(1000);
  const shown = new Map(players.map((c) => [c.id, ITEMS.map((item) => own(c).reduce((sum, [, b]) => sum + b.slots.reduce((a, s) => a + (s?.item === item ? s.qty : 0), 0), 0))]));
  await Promise.all(players.map((c) => c.close()));
  await Promise.all(servers.map((_, i) => end(i, 'SIGTERM')));
  expect(await totals()).toEqual(expected);
  // What each one saw in his bag is what was saved.
  for (const [id, counts] of shown) {
    const { rows } = await db.query<{ item: number; qty: number }>("SELECT (s->>'item')::int AS item, sum((s->>'qty')::int)::int AS qty FROM containers, jsonb_array_elements(slots) s WHERE owner_kind = 'player' AND owner_id = $1 AND jsonb_typeof(s) = 'object' GROUP BY 1", [String(id)]);
    expect(ITEMS.map((item) => rows.find((x) => x.item === item)?.qty ?? 0)).toEqual(counts);
  }
});
