import { content } from '@bml/content';
import { Reader, type Vec, lonLatToTile, snapshot, zoneIdAt } from '@bml/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { readConfig } from './config.ts';
import { migrate } from './db.ts';
import { writeSnapshot } from './interest.ts';
import { Fenced } from './persist.ts';
import { type Game, TestClient, startGame } from './testing.ts';
import { Ent, PlayerEnt, World } from './world.ts';

let game: Game;
const at: Vec = lonLatToTile({ lon: 5.57, lat: 50.63 });
const stone = content.items.need('stone').id;

beforeAll(async () => {
  game = await startGame('fencing', 1);
});
afterAll(() => game.stop());

test('the flush of a stale owner is refused, and the process starts again from the database', async () => {
  const core = game.cores[0]!;
  const c = await TestClient.guest(game.ports[0]!, at);
  await c.command('give', stone, 3);
  await core.persistence.flush();
  // Another process takes the zone: it raises the epoch without this one noticing.
  await core.db.query('UPDATE zones SET epoch = epoch + 1 WHERE id = $1', [zoneIdAt(at.x, at.y)]);
  const ghostItems = 50;
  const player = core.world.players.get(c.id)!;
  core.inventory.api.give(player, { item: stone, qty: ghostItems });
  await expect(core.persistence.flush()).rejects.toBeInstanceOf(Fenced);
  const { rows } = await core.db.query<{ slots: ({ item: number; qty: number } | null)[] }>("SELECT slots FROM containers WHERE owner_kind = 'player' AND owner_id = $1", [String(c.id)]);
  expect(rows.flatMap((r) => r.slots).reduce((n, s) => n + (s?.item === stone ? s.qty : 0), 0)).toBe(3);
  // Same socket, state of the last valid save.
  await c.next('welcome');
  await c.until('back to what was saved', () => core.world.players.has(c.id) && c.count(stone) === 3);
  expect(c.closed).toBe(false);
  await c.close();
});

test('a player adopted elsewhere cannot be written by the former owner', async () => {
  const core = game.cores[0]!;
  const c = await TestClient.guest(game.ports[0]!, { x: at.x + 10, y: at.y });
  await core.db.query('UPDATE players SET epoch = epoch + 1, x = 1 WHERE id = $1', [c.id]);
  core.world.save(core.world.players.get(c.id)!);
  await expect(core.persistence.flush()).rejects.toBeInstanceOf(Fenced);
  expect((await core.db.query('SELECT x FROM players WHERE id = $1', [c.id])).rows[0]).toEqual({ x: 1 });
  await c.close();
});

test('a zone is saved when it empties, and learns how long it slept', async () => {
  const slept: number[] = [];
  const short = await startGame('sleep', 1, { BML_ZONE_IDLE_MS: '300', BML_LINGER_MS: '0' });
  const core = short.cores[0]!;
  const zone = zoneIdAt(at.x, at.y);
  core.hooks.zoneLoad.push((z, elapsed) => void (z.id === zone && slept.push(elapsed)));
  const c = await TestClient.guest(short.ports[0]!, at);
  core.world.setTile({ x: Math.floor(at.x), y: Math.floor(at.y), level: 0, ground: content.grounds.need('sand').id });
  await c.close();
  await c.until('zone unloaded', () => !core.world.zones.has(zone));
  await new Promise((r) => setTimeout(r, 1000));
  const back = await TestClient.resume(short.ports[0]!, c.token);
  expect(core.world.tile(Math.floor(at.x), Math.floor(at.y), 0)?.ground).toBe(content.grounds.need('sand').id);
  expect(slept[0]).toBe(0);
  expect(slept[1]).toBeGreaterThanOrEqual(1000);
  await back.close();
  await short.stop();
});

test('another process takes over the players and the services of a dead one', async () => {
  const pair = await startGame('takeover', 1);
  const c = await TestClient.guest(pair.ports[0]!, at);
  await c.command('give', stone, 2);
  await pair.cores[0]!.persistence.flush();
  const second = await pair.start(1);
  await pair.cores[0]!.stop();
  const back = await TestClient.resume(pair.ports[1]!, c.token);
  await back.until('items', () => back.count(stone) === 2);
  await back.until('service', () => second.services.held().includes('radio'));
  await back.close();
  await second.stop();
  pair.cores = [];
});

test('durable mail: items reach an absent player once', async () => {
  const core = game.cores[0]!;
  const c = await TestClient.guest(game.ports[0]!, { x: at.x, y: at.y + 10 });
  await c.close();
  await c.until('avatar gone', () => !core.world.players.has(c.id));
  core.mailbox.send({ player: c.id }, 'items', { stacks: [{ item: stone, qty: 9 }], reason: { key: 'test.mail', params: [] } });
  await core.persistence.flush();
  const back = await TestClient.resume(game.ports[0]!, c.token);
  await back.until('mail', () => back.count(stone) === 9);
  await new Promise((r) => setTimeout(r, 1500));
  expect(back.count(stone)).toBe(9);
  expect((await core.db.query('SELECT 1 FROM mail')).rowCount).toBe(0);
  await back.close();
});

test('migrations run once, and the database has no column for a real position', async () => {
  const { db } = game.cores[0]!;
  expect(await migrate(db)).toEqual([]);
  const { rows } = await db.query<{ column_name: string }>("SELECT column_name FROM information_schema.columns WHERE table_schema = 'public'");
  expect(rows.length).toBeGreaterThan(100);
  expect(rows.filter((r) => /(^|_)(lat|latitude|lon|lng|longitude|gps|geo)(_|$)/.test(r.column_name))).toEqual([]);
});

test('test mode refuses to start in production', () => {
  const env = { DATABASE_URL: 'x', VALKEY_URL: 'x', BML_TEST_MODE: '1' };
  expect(() => readConfig({ ...env, NODE_ENV: 'production' })).toThrow('BML_TEST_MODE');
  expect(readConfig({ ...env, BML_TEST_MODE: '0', NODE_ENV: 'production' }).testMode).toBe(false);
});

test('the snapshot written by hand is the one the protocol declares', () => {
  const world = new World();
  const p = new PlayerEnt(5, 'player', 0, { x: 10, y: 10, level: -2 }, {});
  world.add(p);
  world.set(p, { name: 'Ada', flags: 2 });
  const known = new Set([9]);
  const view = { known, chunks: [p.chunk], reset: false, ghosts: true };
  const read = (bytes: Uint8Array | undefined) => snapshot.read(new Reader(bytes!));
  const first = read(writeSnapshot(world, 3, { ...view, self: { seq: 4, pos: p.pos, speed: 4 } }));
  expect(first).toMatchObject({ tick: 3, self: { seq: 4, pos: { x: 10, y: 10, level: -2 } }, enter: [{ id: 5, kind: 'player', comps: { name: 'Ada', flags: 2 } }], leave: [9] });
  world.endTick();
  expect(writeSnapshot(world, 4, view)).toBeUndefined();
  world.set(p, { dir: 7 });
  expect(read(writeSnapshot(world, 5, view))).toMatchObject({ enter: [], change: [{ id: 5, comps: { dir: 7 } }], leave: [] });
});

test('a crowd of things larger than the lists of the protocol arrives over several ticks', () => {
  const world = new World();
  const all = Array.from({ length: 9000 }, (_, i) => new Ent(i + 1, 'item', 1, { x: 1, y: 1, level: 0 }, {}));
  for (const e of all) world.add(e);
  const view = { known: new Set<number>(), chunks: [all[0]!.chunk], reset: false, ghosts: true };
  const tick = (n: number) => snapshot.read(new Reader(writeSnapshot(world, n, view)!));
  const seen = [1, 2, 3].map((n) => tick(n).enter.length);
  expect([seen, view.known.size]).toEqual([[4096, 4096, 808], 9000]);
  world.endTick();
  for (const e of all) world.set(e, { stage: 1 });
  expect([tick(4).change.length, view.known.size]).toEqual([4096, 4096]);
  world.endTick();
  expect(tick(5).enter[0]?.comps.stage).toBe(1);
  for (const e of all) world.remove(e);
  expect([6, 7].map((n) => tick(n).leave.length).reduce((a, b) => a + b)).toBe(4096 * 2);
});
