import { content, tileSolid } from '@bml/content';
import { type Pos, type Vec, WORLD_ZONES, ZONE_TILES, indexInZone, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, onTestFinished, test } from 'vitest';
import { loadModules } from '../../core/context.ts';
import type { Core } from '../../core/core.ts';
import type { Hidden } from './hidden.ts';
import { sameMap } from './index.ts';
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

test('nobody appears in water, in a wall or in a closed room: not in town, not by a river', async () => {
  const points: [Vec, number, number][] = [[3, 3], [130, 260], [255, 255], [400, 90], [508, 508]].map(([dx, dy]) => [BRUSSELS, dx!, dy!]);
  // In the water of Amsterdam and of Ostend, where the core finds nothing solid.
  for (const city of [at(4.8952, 52.3702), at(2.9126, 51.2303)]) {
    const { ground } = await game.cores[0]!.terrain(zoneIdAt(city.x, city.y), 0);
    const wet = [...ground.keys()].filter((i) => ['shallows', 'surf'].includes(content.grounds.byId(ground[i]!)!.key));
    expect(wet.length).toBeGreaterThan(100);
    for (const k of [0.1, 0.5, 0.9]) {
      const i = wet[Math.floor(wet.length * k)]!;
      points.push([city, i % ZONE_TILES, Math.floor(i / ZONE_TILES)]);
    }
  }
  for (const [city, dx, dy] of points) {
    const cell = zoneOf(zoneIdAt(city.x, city.y));
    const c = await enter(0, { x: cell.x * ZONE_TILES + dx + 0.5, y: cell.y * ZONE_TILES + dy + 0.5 });
    await c.until('dry', () => stands(coreOf(c), c.pos));
    expect(coreOf(c).world.roomOf(c.pos)).toBe(0);
    expect(Math.hypot(c.pos.x - cell.x * ZONE_TILES - dx, c.pos.y - cell.y * ZONE_TILES - dy)).toBeLessThan(100);
  }
});

const ashore = (c: TestClient): Promise<unknown> => c.until('ashore', () => game.cores.some((k) => k.world.players.has(c.id) && stands(k, c.pos)), 40_000);
test('nobody is born between houses that meet at the edge of two zones, with no way out', async () => {
  // In Liège, one tile: three walls of its zone, and one of the zone to the north.
  const nook = { x: 4_323_896.5, y: 2_821_632.5 };
  const c = await enter(0, nook);
  const { world } = coreOf(c);
  expect([[0, 1], [1, 0], [-1, 0]].map(([dx, dy]) => world.blocked(Math.floor(nook.x) + dx!, Math.floor(nook.y) + dy!, 0))).toEqual([true, true, true]);
  await c.until('a place that leads somewhere', () => Math.hypot(c.pos.x - nook.x, c.pos.y - nook.y) > 1);
});
test('whoever is born at sea is brought ashore, even if he leaves before', async () => {
  const sailor = await enter(1, SEA);
  const { token } = sailor;
  await sailor.close();
  // Long enough for the avatar to be saved as it is.
  await expect.poll(() => game.cores.some((k) => k.world.players.has(sailor.id)), { timeout: 20_000 }).toBe(false);
  const again = await TestClient.resume(game.ports[1]!, token);
  clients.push(again);
  await ashore(again);
  expect(zoneIdAt(again.pos.x, again.pos.y)).not.toBe(zoneIdAt(SEA.x, SEA.y));
  // One who was saved on a rock by an older version, and is no newcomer any more.
  const core = coreOf(again);
  await core.players.teleport(core.world.players.get(again.id)!, { ...at(2.5, 51.45), level: 0 });
  await again.next('welcome');
  await ashore(again);
});

test('whoever finds his place taken does not go through the wall of a neighbour', async () => {
  const c = await enter(0, { x: BRUSSELS.x + 30, y: BRUSSELS.y + 30 });
  await c.until('dry', () => stands(coreOf(c), c.pos));
  const core = coreOf(c);
  const [x, y] = [Math.floor(c.pos.x), Math.floor(c.pos.y)];
  const [floor, wall] = [content.grounds.need('floorboards').id, content.objects.need('house-wall').id];
  // Two closets side by side in thick walls: the closest free tile from the one on the left is in the other.
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 4; dx++) core.world.setTile({ x: x + dx, y: y + dy, level: 0, ground: floor, object: dy === 0 && (dx === 0 || dx === 2) ? 0 : wall });
  const other = core.world.roomOf({ x: x + 2, y, level: 0 });
  expect(other).toBeGreaterThan(0);
  const back = async (): Promise<TestClient> => {
    const { token } = c;
    await clients.at(-1)!.close();
    await expect.poll(() => core.world.players.has(c.id), { timeout: 20_000 }).toBe(false);
    clients.push(await TestClient.resume(game.ports[0]!, token));
    return clients.at(-1)!;
  };
  // A closed room of his own does not put him out.
  const home = await back();
  await new Promise((r) => setTimeout(r, 500));
  expect([Math.floor(home.pos.x), Math.floor(home.pos.y)]).toEqual([x, y]);
  // What he finds on his place: a barrel, or the wall itself, from which one could slip into the room beside.
  for (const [dx, object] of [[0, content.objects.need('barrel').id], [1, wall]] as const) {
    core.world.place(core.world.players.get(c.id)!, { x: x + dx + 0.5, y: y + 0.5, level: 0 });
    core.world.setTile({ x: x + dx, y, level: 0, object });
    const out = await back();
    await out.until('free', () => stands(coreOf(out), out.pos));
    expect(coreOf(out).world.roomOf(out.pos)).toBe(0);
  }
});

test('in the middle of an ocean, one goes where the game starts, and the ocean is not drawn', async () => {
  const count = async (): Promise<number> => Number((await game.cores[0]!.db.query('SELECT count(*) AS n FROM world_hidden')).rows[0].n);
  const before = await count();
  const crew = await Promise.all([0, 1, 2].map((k) => enter(k % 2, { x: at(-40, 40).x + k, y: at(-40, 40).y })));
  await Promise.all(crew.map(ashore));
  for (const c of crew) expect(Math.hypot(c.pos.x - BRUSSELS.x, c.pos.y - BRUSSELS.y)).toBeLessThan(200);
  // The zones around the one where they were born, and around Brussels: seen, not searched.
  expect((await count()) - before).toBeLessThan(25);
});

test('many zones asked at once all have their crates', async () => {
  const core = game.cores[0]!;
  const { x, y } = zoneOf(zoneIdAt(at(4.8357, 45.764).x, at(4.8357, 45.764).y));
  // Even columns belong to this process.
  const ids = Array.from({ length: 20 }, (_, k) => zoneIdAt((x - (x % 2) + 2 * ((k % 5) - 2)) * ZONE_TILES, (y + Math.floor(k / 5) - 2) * ZONE_TILES));
  const def = content.structures.need('forgotten-crate').id;
  // An idle zone leaves after a while, with its crates: counted from the start, since the first may be gone before the last is there.
  const seen: Record<number, number> = {};
  const count = (): typeof seen => {
    for (const id of ids) seen[id] = Math.max(seen[id] ?? 0, [...core.world.entities.values()].filter((e) => e.def === def && e.zone === id && !e.ghost).length);
    return seen;
  };
  const counting = setInterval(count, 50);
  onTestFinished(() => clearInterval(counting));
  await Promise.all(ids.map((id) => core.zones.ensure(id)));
  const { rows } = await core.db.query<{ zone_id: string; hidden: Hidden }>('SELECT zone_id, hidden FROM world_hidden WHERE zone_id = ANY($1)', [ids]);
  expect(rows).toHaveLength(20);
  const wanted = Object.fromEntries(rows.map((r) => [Number(r.zone_id), r.hidden.crates.filter(([level]) => level === 0).length]));
  // The draw is secret, so never the same: enough to count, not how many.
  expect(Object.values(wanted).filter((n) => n > 5).length).toBeGreaterThan(0);
  await expect.poll(count, { timeout: 20_000, interval: 50 }).toEqual(wanted);
});

test('a crate whose place was taken by a tree stands beside it', async () => {
  const [a, b] = game.cores as [Core, Core];
  const { x, y } = zoneOf(zoneIdAt(at(4.8357, 45.764).x, at(4.8357, 45.764).y));
  const zone = zoneIdAt((x - (x % 2) + 8) * ZONE_TILES, y * ZONE_TILES);
  // Drawn by the other process, so that this one reads what is written here.
  const { ground, objects } = await b.terrain(zone, 0);
  const solid = (i: number): boolean => tileSolid(ground[i]!, objects[i]!);
  const tree = [...objects.keys()].find((i) => i > ZONE_TILES * 9 && objects[i] && solid(i) && !solid(i + ZONE_TILES) && !content.grounds.byId(ground[i]!)!.cover)!;
  await a.db.query("UPDATE world_hidden SET hidden = jsonb_set(hidden, '{crates}', $2) WHERE zone_id = $1", [zone, JSON.stringify([[0, tree % ZONE_TILES, Math.floor(tree / ZONE_TILES), 'crate-house']])]);
  await a.zones.ensure(zone);
  const def = content.structures.need('forgotten-crate').id;
  const crates = (): number[] => [...a.world.entities.values()].filter((e) => e.def === def && e.zone === zone && !e.ghost).map((e) => indexInZone(Math.floor(e.pos.x) % ZONE_TILES, Math.floor(e.pos.y) % ZONE_TILES));
  await expect.poll(crates, { timeout: 10_000 }).toEqual([tree + ZONE_TILES]);
});

test('a world drawn from another map, or another seed, is noticed', async () => {
  const { db } = game.cores[0]!;
  const { print } = (await db.query<{ print: string }>('SELECT print FROM world_map')).rows[0]!;
  expect(await sameMap(db, print)).toBe(true);
  expect(await sameMap(db, 'another')).toBe(false);
  // The first map stays the good one.
  expect(await sameMap(db, print)).toBe(true);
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
  const names = await fetch(`${url}/11/${x >> 3}/${y >> 3}.json`);
  expect(names.headers.get('content-type')).toBe('application/json');
  expect(await names.json()).toContainEqual(expect.objectContaining({ fr: 'Bruxelles', en: 'Brussels', kind: 'city' }));
  // Many readers of the same page: one drawing. Too many pages at once: told to come back, and nothing breaks.
  expect((await Promise.all(Array.from({ length: 150 }, () => fetch(`${url}/12/${x >> 2}/${y >> 2}.png`).then((r) => r.status)))).every((s) => s === 200)).toBe(true);
  const crowd = await Promise.all(Array.from({ length: 130 }, (_, k) => fetch(`${url}/12/${k}/9.png`).then((r) => r.status)));
  expect(new Set(crowd)).toEqual(new Set([200, 503]));
  for (const bad of ['15/0/0.png', '3/8/0.png', '3/0/8.png', '3/0/0.jpg', 'x/0/0.png', '3/0', '-1/0/0.png', `14/${WORLD_ZONES}/0.png`]) expect((await fetch(`${url}/${bad}`)).status, bad).toBe(404);
});

test('generation leaves the tick alone', async () => {
  const core = game.cores[0]!;
  // What this thread computes in one go, not how late it is: on a busy machine it is late because others run.
  const spent = () => { const { user, system } = process.threadCpuUsage(); return (user + system) / 1000; };
  let longest = 0;
  let last = spent();
  const timer = setInterval(() => {
    const now = spent();
    longest = Math.max(longest, now - last);
    last = now;
  }, 10);
  const zone = zoneOf(zoneIdAt(at(4.872, 50.4674).x, at(4.872, 50.4674).y));
  await Promise.all([0, 1, 2, 3].map((k) => core.terrain(zoneIdAt((zone.x - 1 + (k % 2)) * ZONE_TILES, (zone.y - (k >> 1)) * ZONE_TILES), 0)));
  clearInterval(timer);
  // Well over a second when these four zones are generated here. What a lot adds to one (`refine`) takes about 5 ms in the
  // game once warm, and ten times that here, where the test runner wraps every import.
  expect(longest).toBeLessThan(300);
});

test('a broken map does not keep the game from starting', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'bml-broken-'));
  const file = join(folder, 'map.pmtiles');
  writeFileSync(file, 'PMTiles, or so it says');
  // Or the folder, given in the place of the file.
  for (const path of [file, folder]) {
    const other = await startGame('broken', 1, { BML_MAP_FILE: path }, loadModules);
    const terrain = await other.cores[0]!.terrain(zoneIdAt(BRUSSELS.x, BRUSSELS.y), 0);
    expect(terrain.ground[indexInZone(BRUSSELS.x | 0, BRUSSELS.y | 0)]).not.toBe(0);
    await other.stop();
  }
  rmSync(folder, { recursive: true });
});
