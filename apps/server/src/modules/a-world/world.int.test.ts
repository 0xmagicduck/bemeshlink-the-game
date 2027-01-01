import { content, tileSolid } from '@bml/content';
import { type Pos, type Vec, WORLD_ZONES, ZONE_TILES, indexInZone, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { loadModules } from '../../core/context.ts';
import type { Core } from '../../core/core.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';

/** The real world, generated in its thread by two processes. */
let game: Game;
const clients: TestClient[] = [];
const enter = async (process: number, at: Vec): Promise<TestClient> => {
  const c = await TestClient.guest(game.ports[process]!, at);
  clients.push(c);
  return c;
};
const at = (lon: number, lat: number): Vec => lonLatToTile({ lon, lat });
const BRUSSELS = at(4.3517, 50.8466);
const SEA = at(2.75, 51.35);

beforeAll(async () => {
  game = await startGame('world', 2, {}, loadModules);
});
afterAll(async () => {
  await Promise.all(clients.map((c) => c.close()));
  await game.stop();
});
const stands = (core: Core, p: Pos): boolean => {
  const t = core.world.tile(Math.floor(p.x), Math.floor(p.y), p.level);
  return !!t && !tileSolid(t.ground, t.object) && !content.grounds.byId(t.ground)!.water;
};
const coreOf = (c: TestClient): Core => game.cores.find((k) => k.world.players.has(c.id))!;

test('both processes give the same zone, ores and caves included, and what is hidden is saved once', async () => {
  const [a, b] = game.cores as [Core, Core];
  const zone = zoneIdAt(BRUSSELS.x, BRUSSELS.y + 2 * ZONE_TILES);
  for (const level of [0, -1, -2, 1]) {
    const [p, q] = await Promise.all([a.terrain(zone, level), b.terrain(zone, level)]);
    expect(Buffer.compare(p.ground, q.ground)).toBe(0);
    expect(p.objects).toEqual(q.objects);
    expect(p.pois).toEqual(q.pois);
  }
  const { rows } = await a.db.query('SELECT hidden FROM world_hidden WHERE zone_id = $1', [zone]);
  expect(rows).toHaveLength(1);
});

test('nobody appears in water, in a wall or in a closed room: not in town, not at sea', async () => {
  const cell = zoneOf(zoneIdAt(BRUSSELS.x, BRUSSELS.y));
  for (const [dx, dy] of [[3, 3], [130, 260], [255, 255], [400, 90], [508, 508]] as const) {
    const c = await enter(0, { x: cell.x * ZONE_TILES + dx, y: cell.y * ZONE_TILES + dy });
    const core = coreOf(c);
    expect(stands(core, c.pos)).toBe(true);
    expect(core.world.roomOf(c.pos)).toBe(0);
  }
  const sailor = await enter(1, SEA);
  await sailor.until('ashore', () => game.cores.some((k) => k.world.players.has(sailor.id) && stands(k, sailor.pos)), 40_000);
  expect(zoneIdAt(sailor.pos.x, sailor.pos.y)).not.toBe(zoneIdAt(SEA.x, SEA.y));
});

test('crates wait in the houses, filled once, and a player outside is told nothing of them', async () => {
  const c = await enter(0, BRUSSELS);
  const core = coreOf(c);
  const def = content.structures.need('forgotten-crate').id;
  const crates = () => [...core.world.entities.values()].filter((e) => e.def === def && !e.ghost && e.zone === zoneIdAt(BRUSSELS.x, BRUSSELS.y));
  await expect.poll(() => crates().length).toBeGreaterThan(10);
  const ids = crates().map((e) => e.id).toSorted();
  expect(crates().some((e) => e.containers[0]!.slots.some(Boolean))).toBe(true);
  // Shut in a room, out of the sight of who stands in the street.
  for (const e of crates()) if (core.world.roomOf(e.pos)) expect(c.entities.has(e.id)).toBe(false);
  await core.persistence.flush();
  core.reset('test');
  await c.next('welcome');
  await expect.poll(() => crates().map((e) => e.id).toSorted()).toEqual(ids);
});

test('a cave opens on the surface, and one comes back from it', async () => {
  const c = await enter(0, { x: BRUSSELS.x, y: BRUSSELS.y });
  const [x, y] = (await c.command('find', 'cave', -1, BRUSSELS.x, BRUSSELS.y)).map(Number) as [number, number];
  await c.command('tp', x + 1.5, y + 0.5);
  await c.until('at the mouth', () => Math.abs(c.pos.x - x) < 4 && Math.abs(c.pos.y - y) < 4);
  c.send('climb', { x, y });
  await c.until('below', () => c.pos.level === -1);
  c.send('climb', { x, y });
  await c.until('back', () => c.pos.level === 0);
});

test('the overview map: pictures with a cache, its attribution, and refusals', async () => {
  const url = `http://127.0.0.1:${game.ports[0]}/api/a-world/map`;
  const about = (await (await fetch(url)).json()) as { maxzoom: number; attribution: { text: string; url: string } };
  expect(about).toMatchObject({ maxzoom: 14, attribution: { text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' } });
  const { x, y } = zoneOf(zoneIdAt(BRUSSELS.x, BRUSSELS.y));
  const first = await fetch(`${url}/14/${x}/${y}.png`);
  expect([first.status, first.headers.get('content-type')]).toEqual([200, 'image/png']);
  expect(first.headers.get('cache-control')).toContain('public');
  const bytes = Buffer.from(await first.arrayBuffer());
  // The same from the other process, where nobody stands there: it does not depend on who plays.
  const other = await fetch(`http://127.0.0.1:${game.ports[1]}/api/a-world/map/14/${x}/${y}.png`);
  expect(Buffer.compare(bytes, Buffer.from(await other.arrayBuffer()))).toBe(0);
  expect((await fetch(`${url}/14/${x}/${y}.png`, { headers: { 'if-none-match': first.headers.get('etag')! } })).status).toBe(304);
  for (const bad of ['15/0/0.png', '3/8/0.png', '3/0/8.png', '3/0/0.jpg', 'x/0/0.png', '3/0', '-1/0/0.png', `14/${WORLD_ZONES}/0.png`]) expect((await fetch(`${url}/${bad}`)).status, bad).toBe(404);
});

test('generation leaves the tick alone', async () => {
  const core = game.cores[0]!;
  core.tickTimes.length = 0;
  let late = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    late = Math.max(late, performance.now() - last - 10);
    last = performance.now();
  }, 10);
  const zone = zoneOf(zoneIdAt(at(4.872, 50.4674).x, at(4.872, 50.4674).y));
  await Promise.all([0, 1, 2, 3].map((k) => core.terrain(zoneIdAt((zone.x - 1 + (k % 2)) * ZONE_TILES, (zone.y - (k >> 1)) * ZONE_TILES), 0)));
  clearInterval(timer);
  // A machine busy with other things may be late by itself: far from the second these four zones take.
  expect(late).toBeLessThan(150);
  expect(Math.max(...core.tickTimes, 0)).toBeLessThan(100);
});

test('a broken map does not keep the game from starting', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'bml-broken-'));
  const file = join(folder, 'map.pmtiles');
  writeFileSync(file, 'PMTiles, or so it says');
  const other = await startGame('broken', 1, { BML_MAP_FILE: file }, loadModules);
  const terrain = await other.cores[0]!.terrain(zoneIdAt(BRUSSELS.x, BRUSSELS.y), 0);
  expect(terrain.ground[indexInZone(BRUSSELS.x | 0, BRUSSELS.y | 0)]).not.toBe(0);
  await other.stop();
  rmSync(folder, { recursive: true });
});
