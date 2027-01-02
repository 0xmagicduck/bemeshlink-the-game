import { content } from '@bml/content';
import { type Pos, type ServerMessageName, type ServerMessages, type Vec, ZONE_TILES, chunkOf, regionOf, zoneIdAt, zoneOrigin } from '@bml/shared';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { ServerContext } from '../../core/api.ts';
import { createContext } from '../../core/context.ts';
import { ILLS } from '@bml/shared/rules/g-survival/index';
import { PUSH_TILES, TILE_LITRES } from '@bml/shared/rules/p-mines/index';
import { type Game, TestClient, plainWorld, startGame } from '../../core/testing.ts';
import { flowOf } from './air.ts';

/** Two processes, side by side; the border between them is the east side of every even column. These tests say themselves what current there is, whose land it is and who is at war: see `power.int.test.ts` for the real current. */
let game: Game;
let ada: TestClient;
const contexts: ServerContext[] = [];
const hurt: { target: number; kind: string; amount: number }[] = [];
const fed = { load: { drawW: 0, supplyW: 2000, solarW: 0, windW: 0 }, answer: false };
/** What the service of the clans would publish of a clan nobody founded. */
const clans = { publish: (topic: 'member' | 'war', key: number, value: unknown) => game.cores[0]!.bus.broadcast('replica', { topic, key: String(key), value }) };
const law: { owner?: number; /** First column of his land, everywhere otherwise */ from?: number; clan?: number; slot?: { startMinute: number; minutes: number } } = {};
const item = (key: string): number => content.items.need(key).id;
const ground = (key: string): number => content.grounds.need(key).id;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const base = zoneIdAt(4_200_000, 2_800_000) & ~1;
const zone = (n: number): number => base + n * 2;
const origin = (n: number): Vec => zoneOrigin(zone(n));
const tile = (x: number, y: number, level: number) => game.cores.map((c) => c.world.tile(x, y, level)).find((t) => t);
const key = (at: { x: number; y: number; level: number }): string | undefined => content.objects.byId(tile(at.x, at.y, at.level)?.object ?? 0)?.key;
const groundKey = (at: { x: number; y: number; level: number }): string | undefined => content.grounds.byId(tile(at.x, at.y, at.level)?.ground ?? 255)?.key;
const here = (c: TestClient): Pos => ({ x: Math.floor(c.pos.x), y: Math.floor(c.pos.y), level: c.pos.level });
const last = <K extends ServerMessageName>(c: TestClient, name: K): ServerMessages[K] | undefined => c.log.findLast((m) => m.name === name)?.data as ServerMessages[K] | undefined;
const all = <K extends ServerMessageName>(c: TestClient, name: K): ServerMessages[K][] => c.log.filter((m) => m.name === name).map((m) => m.data as ServerMessages[K]);
const core = (at: Vec) => game.cores.find((c) => c.world.zones.has(zoneIdAt(at.x, at.y)))!;

async function at(c: TestClient, pos: Pos): Promise<void> {
  await c.command('tp', pos.x, pos.y, pos.level);
  await c.until('there', () => c.pos.level === pos.level && Math.hypot(c.pos.x - pos.x, c.pos.y - pos.y) < 4);
}
/** What stands there, once it does: a command answers before its effect has crossed to the process of the zone. */
const built = (x: number, y: number, level: number) => ada.until('it stands', () => core({ x, y }).world.structuresAt(x, y, level)[0]);
/** One dig, to its end. Answers what refused it, if something did: a skill that grows says so too. */
async function dig(c: TestClient, x: number, y: number, way: 'side' | 'down' | 'up' = 'side'): Promise<string | undefined> {
  c.log.length = 0;
  c.send('dig.start', { x, y, way });
  const refused = (): string | undefined => all(c, 'toast').findLast((m) => m.level === 'warning')?.text.key;
  await c.until('an end to it', () => refused() || all(c, 'gather.state').some((s) => !s.active), 20_000);
  return refused();
}
const room = (x: number, y: number, w: number, h: number, level: number, floor: string): void => {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) core({ x, y }).world.setTile({ x: x + i, y: y + j, level, ground: ground(floor), object: 0 });
};
/** A clean gallery of 7 by 1 in the rock, and the player at its west end. */
async function gallery(c: TestClient, n: number, level: number, dx = 100, dy = 100): Promise<Vec> {
  const o = { x: origin(n).x + dx, y: origin(n).y + dy };
  await at(c, { ...o, level: 0 });
  room(o.x, o.y, 7, 1, level, content.grounds.need(['weathered-floor', 'shale-floor', 'sandstone-floor', 'limestone-floor', 'granite-floor'][-level - 1]!).key);
  await at(c, { x: o.x + 0.5, y: o.y + 0.5, level });
  return o;
}

beforeAll(async () => {
  game = await startGame('mines', 2, { BML_ZONE_IDLE_MS: '1500', BML_LINGER_MS: '0' }, async (c) => {
    await plainWorld(c);
    const ctx = createContext(c, 'g-survival');
    contexts.push(ctx);
    ctx.onEffect('damage', (e, { kind, amount }) => void hurt.push({ target: e.id, kind, amount }));
    c.hooks.answers.set('power', (({ entity }: { entity: number }) => (fed.answer ? { installation: entity, chargeWh: 0, capacityWh: 100, load: fed.load, at: ctx.clock.now() } : undefined)) as never);
    c.hooks.answers.set('claim', () => (law.owner === undefined ? undefined : { entity: 1, owner: law.owner, ...(law.clan && { clan: law.clan }) }));
    ctx.guard('tile.change', (p, { x }) => (law.owner !== undefined && law.owner !== p.id && x >= (law.from ?? 0) ? 'claim.notYours' : undefined));
  });
  ada = await TestClient.guest(game.ports[0]!, { x: origin(0).x + 100, y: origin(0).y + 100 });
}, 60_000);
afterAll(async () => {
  await ada?.close();
  await game?.stop();
});
beforeEach(() => {
  // What the test before did to her was real.
  contexts.find((c) => c.players.get(ada.id))!.effect(ada.id, 'heal', { amount: 1000, cures: Object.keys(ILLS) });
  hurt.length = 0;
  fed.answer = false;
  fed.load = { drawW: 0, supplyW: 2000, solarW: 0, windW: 0 };
  for (const k of Object.keys(law)) delete law[k as keyof typeof law];
});

test('a shaft goes down with its notches, a gallery follows, ore comes out, and only from where hands and tools reach', async () => {
  const o = { x: origin(0).x + 60, y: origin(0).y + 60 };
  await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level: 0 });
  const g = here(ada);
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) core(g).world.setTile({ x: g.x + x, y: g.y + y, level: 0, ground: ground('meadow'), object: 0 });
  // By hand it is long: a quarter of a minute for the softest rock.
  ada.send('dig.start', { x: g.x + 1, y: g.y, way: 'down' });
  const slow = await ada.next('gather.state', (s) => s.active);
  expect(slow.endsAt - slow.startedAt).toBe(20_000);
  ada.send('dig.stop', {});
  await ada.next('gather.state', (s) => !s.active);
  await ada.command('give', item('steel-pickaxe'), 1);
  await ada.until('the pick', () => ada.count(item('steel-pickaxe')) === 1);
  expect(await dig(ada, g.x + 1, g.y, 'down')).toBeUndefined();
  expect([key({ ...g, x: g.x + 1 }), groundKey({ ...g, x: g.x + 1 })]).toEqual(['shaft', 'meadow']);
  ada.send('climb', { x: g.x + 1, y: g.y });
  await ada.until('down', () => ada.pos.level === -1);
  const d = here(ada);
  expect(key({ x: g.x + 1, y: g.y, level: -1 })).toBe('footholds');
  expect(groundKey({ x: d.x + 1, y: d.y, level: -1 })).toBe('weathered-rock');
  await ada.command('mine.test', 'vein', 'coal', 1, 0, 3);
  const before = ada.count(item('stone'));
  expect(await dig(ada, d.x + 1, d.y)).toBeUndefined();
  await ada.until('stone and coal', () => ada.count(item('stone')) === before + 1 && ada.count(item('coal')) > 0);
  // The rest of the vein shows in the walls of what is dug, and nowhere else.
  expect(key({ x: d.x + 2, y: d.y, level: -1 })).toBe('seam-coal');
  expect(key({ x: d.x + 3, y: d.y, level: -1 })).toBeUndefined();
  // Too far, behind rock, and in the open: nothing.
  expect(await dig(ada, d.x + 9, d.y)).toBe('error.tooFar');
  expect(await dig(ada, d.x + 2, d.y + 1)).toBe('error.tooFar');
  expect(await dig(ada, d.x, d.y)).toBe('mines.notRock');
  // A second level, and a way back up.
  expect(await dig(ada, d.x + 1, d.y, 'down')).toBeUndefined();
  ada.send('climb', { x: d.x + 1, y: d.y });
  await ada.until('deeper', () => ada.pos.level === -2);
  ada.send('climb', { x: d.x + 1, y: d.y });
  await ada.until('back', () => ada.pos.level === -1);
  // From below, a hole in the meadow.
  expect(await dig(ada, d.x + 1, d.y, 'up')).toBe('error.wayBlocked');
});

test('nobody upstairs is told what happens below, and what is dug is still there after a crash', async () => {
  const o = await gallery(ada, 0, -1);
  const bob = await TestClient.guest(game.ports[0]!, { x: o.x + 3, y: o.y + 3 });
  const eve = await TestClient.guest(game.ports[0]!, { x: o.x + 3, y: o.y + 3 });
  await at(eve, { x: o.x + 2.5, y: o.y + 0.5, level: -1 });
  await Promise.all([bob, eve].map((c) => c.until('quiet', () => !(c.log.length = 0))));
  expect(await dig(ada, o.x + 1, o.y - 1)).toBeUndefined();
  await eve.until('she sees the new tile', () => all(eve, 'tiles').some((t) => chunkOf(t.chunk).level === -1));
  await wait(300);
  expect(all(bob, 'tiles').filter((t) => chunkOf(t.chunk).level < 0)).toEqual([]);
  expect(all(bob, 'chunk').filter((t) => chunkOf(t.chunk).level < 0)).toEqual([]);
  expect(bob.log.filter((m) => m.name.startsWith('mine.') || m.name === 'effect')).toEqual([]);
  expect([bob.entities.has(ada.id), eve.entities.has(ada.id)]).toEqual([false, true]);
  const [stone, west] = [ada.count(item('stone')), core(o)];
  await west.persistence.flush();
  west.reset('test');
  await ada.next('welcome');
  await ada.until('the same hole', () => groundKey({ x: o.x + 1, y: o.y - 1, level: -1 }) === 'weathered-floor');
  expect(ada.count(item('stone'))).toBe(stone);
  await Promise.all([bob.close(), eve.close()]);
});

test('a roof too wide gives three signs, then comes down around people and chests, and is cleared by hand', async () => {
  const o = await gallery(ada, 0, -2, 200, 200);
  // Shale bears three tiles. Five by five, less one corner of rock.
  room(o.x, o.y, 5, 5, -2, 'shale-floor');
  core(o).world.setTile({ x: o.x + 2, y: o.y + 2, level: -2, ground: ground('shale'), object: 0 });
  await at(ada, { x: o.x + 2.5, y: o.y + 1.5, level: -2 });
  await ada.command('mine.test', 'place', 'plank-chest', 1, 0);
  await ada.command('mine.test', 'place', 'wooden-prop', -2, 1);
  const chest = await built(o.x + 3, o.y + 1, -2);
  const ctx = contexts[game.cores.indexOf(core(o))]!;
  ctx.inventory.add(ctx.inventory.of(chest, 'chest')!, { item: item('iron-ingot'), qty: 7 });
  // The prop on the west side carries it: she digs the pillar and nothing moves but dust.
  expect(await dig(ada, o.x + 2, o.y + 2)).toBeUndefined();
  await wait(1000);
  expect(all(ada, 'mine.warning').map((w) => w.sign)).toEqual(['dust']);
  await ada.command('mine.test', 'remove', '', -2, 1);
  ada.log.length = 0;
  await ada.command('clock', 8, 0);
  await ada.until('the fall', () => all(ada, 'mine.collapse').length, 20_000);
  await ada.command('clock', 1, 0);
  expect([...new Set(all(ada, 'mine.warning').map((w) => w.sign))]).toEqual(['creak', 'cracks']);
  expect(groundKey({ x: o.x + 2, y: o.y + 2, level: -2 })).toBe('fallen-rock');
  // She is hurt, not buried; the chest stands, and holds what it held.
  expect(hurt.some((h) => h.target === ada.id && h.kind === 'crush')).toBe(true);
  expect(groundKey(here(ada))).toBe('shale-floor');
  expect(hurt.some((h) => h.target === chest.id)).toBe(false);
  expect(ctx.inventory.count(chest, item('iron-ingot'))).toBe(7);
  const wall = [[2, 1], [1, 1], [2, 2]].map(([x, y]) => ({ x: o.x + x!, y: o.y + y!, level: -2 })).find((t) => groundKey(t) === 'fallen-rock')!;
  expect(await dig(ada, wall.x, wall.y)).toBeUndefined();
  expect(groundKey(wall)).toBe('shale-floor');
});

test('on the land of another, no digging at any depth; a war opens its tunnels during its hours; who is shut in always gets out', async () => {
  const o = await gallery(ada, 0, -1, 300, 300);
  law.owner = 999;
  law.clan = 7;
  expect(await dig(ada, o.x + 1, o.y + 1)).toBe('claim.notYours');
  // A war between the two clans, in its hours and then outside them.
  const now = contexts[0]!.clock.now();
  const minute = Math.floor(now / 60_000) % 1440;
  const war = (startMinute: number) => clans.publish('war', 1, { id: 1, a: 5, b: 7, startsAt: now - 1000, endsAt: now + 1e9, slot: { startMinute, minutes: 60 }, goal: 'raid' });
  clans.publish('member', ada.id, { clan: 5, role: 0, permissions: 0, rank: 0 });
  war((minute + 300) % 1440);
  await wait(500);
  expect(await dig(ada, o.x + 1, o.y + 1)).toBe('claim.notYours');
  war((minute + 1435) % 1440);
  await wait(500);
  expect(await dig(ada, o.x + 1, o.y + 1)).toBeUndefined();
  clans.publish('war', 1, undefined);
  await wait(500);
  // Walled in by a fall: rock that came down may always be dug out, and a hole made above one’s head.
  room(o.x, o.y, 7, 1, -1, 'weathered-rock');
  core(o).world.setTile({ x: o.x, y: o.y, level: -1, ground: ground('weathered-floor') });
  core(o).world.setTile({ x: o.x + 1, y: o.y, level: -1, ground: ground('fallen-rock') });
  await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level: -1 });
  expect(await dig(ada, o.x, o.y + 1)).toBe('claim.notYours');
  expect(await dig(ada, o.x + 1, o.y)).toBeUndefined();
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) core(o).world.setTile({ x: o.x + x, y: o.y + y, level: 0, ground: ground('meadow'), object: 0 });
  expect(await dig(ada, o.x, o.y, 'up')).toBeUndefined();
  expect(key({ ...o, level: 0 })).toBe('shaft');
  // Somebody has built a wall across the gallery: the rock above his own head, and no other.
  await at(ada, { x: o.x + 20, y: o.y + 20, level: 0 });
  const w = { x: o.x + 20, y: o.y };
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 3; x++) core(o).world.setTile({ x: w.x + x, y: w.y + y, level: 0, ground: ground('meadow'), object: 0 });
  room(w.x, w.y, 3, 1, -1, 'weathered-floor');
  core(o).world.setTile({ x: w.x + 2, y: w.y, level: -1, object: content.objects.need('footholds').id });
  await at(ada, { x: w.x + 0.5, y: w.y + 0.5, level: -1 });
  expect(await dig(ada, w.x, w.y, 'up')).toBe('claim.notYours');
  await ada.command('mine.test', 'place', 'plank-wall', 1, 0);
  expect(await dig(ada, w.x, w.y, 'up')).toBeUndefined();
});

test('a crash without a save takes the hole and its stone together, and whoever hangs up in the middle of a dig gets nothing', async () => {
  const o = await gallery(ada, 0, -1, 340, 300);
  // In reach of the three tiles to come.
  await at(ada, { x: o.x + 2.5, y: o.y + 0.5, level: -1 });
  const west = core(o);
  await west.persistence.flush();
  const before = ada.count(item('stone'));
  for (const x of [1, 2, 3]) {
    expect(await dig(ada, o.x + x, o.y - 1)).toBeUndefined();
    west.reset('test');
    await ada.next('welcome');
    await ada.until('the mine again', () => groundKey({ x: o.x, y: o.y, level: -1 }) !== undefined);
    await wait(300);
    const holes = [1, 2, 3].filter((n) => groundKey({ x: o.x + n, y: o.y - 1, level: -1 }) === 'weathered-floor').length;
    expect(ada.count(item('stone')) - before).toBe(holes);
  }
  const bob = await TestClient.guest(game.ports[0]!, { x: o.x + 3, y: o.y + 3 });
  await at(bob, { x: o.x + 5.5, y: o.y + 0.5, level: -1 });
  bob.send('dig.start', { x: o.x + 5, y: o.y + 1, way: 'side' });
  const { startedAt, endsAt } = await bob.next('gather.state', (s) => s.active);
  await bob.close();
  await ada.command('clock', 8, 0);
  await wait((endsAt - startedAt) / 8 + 500);
  await ada.command('clock', 1, 0);
  expect(groundKey({ x: o.x + 5, y: o.y + 1, level: -1 })).toBe('weathered-rock');
});

test('at the border of two processes: the neighbour’s rock waits for one more step, and nothing is given twice', async () => {
  const edge = origin(0).x + ZONE_TILES;
  const o = await gallery(ada, 0, -1, ZONE_TILES - 3, 400);
  const before = ada.count(item('stone'));
  expect(await dig(ada, edge - 1, o.y - 1)).toBeUndefined();
  await at(ada, { x: edge - 0.6, y: o.y + 0.5, level: -1 });
  expect(await dig(ada, edge, o.y)).toBe('error.acrossBorder');
  await ada.until('one stone', () => ada.count(item('stone')) === before + 1);
  // She leaves for the other side in the middle of a dig: it stops there.
  ada.log.length = 0;
  ada.send('dig.start', { x: edge - 2, y: o.y - 1, way: 'side' });
  await ada.next('gather.state', (s) => s.active);
  await ada.command('tp', edge + 40, o.y, 0);
  await ada.next('gather.state', (s) => !s.active);
  await wait(1500);
  expect(groundKey({ x: edge - 2, y: o.y - 1, level: -1 })).not.toBe('weathered-floor');
  expect(ada.count(item('stone'))).toBe(before + 1);
});

test('a drill left alone has worked when one comes back, until its bin is full; a spring has flooded the gallery', async () => {
  const o = await gallery(ada, 1, -3, 120, 120);
  await ada.command('mine.test', 'vein', 'ilmenite', 3, 1, 5);
  await ada.command('mine.test', 'place', 'mine-drill', 3, 0);
  await ada.command('mine.test', 'spring', '', 6, 0);
  await ada.until('it turns', () => last(ada, 'mine.drill')?.state === 'running', 10_000);
  const drill = core(o).world.structuresAt(o.x + 3, o.y, -3)[0]!.id;
  const vein = async (): Promise<number> => Number((await game.cores[0]!.db.query('SELECT remaining FROM mine_veins WHERE ore = $1 AND zone_id = $2 ORDER BY richness DESC LIMIT 1', [item('ilmenite'), zone(1)])).rows[0]?.remaining ?? 0);
  await Promise.all(game.cores.map((c) => c.persistence.flush()));
  const full = await vein();
  expect(full).toBeGreaterThan(40);
  await at(ada, { x: origin(0).x + 100, y: origin(0).y + 100, level: 0 });
  await ada.until('its zone sleeps', () => !game.cores.some((c) => c.world.zones.has(zone(1))), 20_000);
  await ada.command('clock', 1, 50);
  await at(ada, { x: o.x + 1.5, y: o.y + 0.5, level: -3 });
  await ada.until('the drill', () => (last(ada, 'mine.drill')?.stored ?? 0) >= 20, 15_000);
  const { stored } = last(ada, 'mine.drill')!;
  expect(stored).toBeLessThanOrEqual(21);
  const e = core(o).world.entities.get(drill)!;
  expect(e.containers[0]!.slots.reduce((n, s) => n + (s?.item === item('ilmenite') ? s.qty : 0), 0)).toBe(stored);
  await ada.until('wet feet', () => (last(ada, 'mine.air')?.water ?? 0) > 25, 15_000);
  await Promise.all(game.cores.map((c) => c.persistence.flush()));
  // What is in the bin is no longer in the rock.
  expect(await vein()).toBe(full - stored);
  // A pump, and the water goes down.
  await ada.command('mine.test', 'place', 'mine-pump', 1, 0);
  const high = last(ada, 'mine.air')!.water;
  await ada.command('clock', 1, 5);
  await ada.until('drier', () => last(ada, 'mine.air')!.water < high, 15_000);
  // Without power it stops, and says why.
  fed.answer = true;
  fed.load = { drawW: 800, supplyW: 0, solarW: 0, windW: 0 };
  await ada.until('no power', () => last(ada, 'mine.drill')?.state === 'noPower', 15_000);
});

test('air thins out away from the shaft, a fan brings it back, gas and a naked flame meet once', async () => {
  const o = await gallery(ada, 0, -2, 40, 420);
  room(o.x, o.y, 70, 1, -2, 'shale-floor');
  core(o).world.setTile({ x: o.x, y: o.y, level: -2, object: content.objects.need('footholds').id });
  await at(ada, { x: o.x + 60.5, y: o.y + 0.5, level: -2 });
  const poor = await ada.until('thin air', () => last(ada, 'mine.air')?.oxygen, 10_000);
  expect(poor).toBeLessThan(50);
  // A natural cave breathes through its cracks, and a gallery dug from it breathes there.
  core(o).world.setTile({ x: o.x + 62, y: o.y, level: -2, ground: ground('gallery') });
  contexts[game.cores.indexOf(core(o))]!.events.emit('structure.changed', { entity: 0 });
  await ada.until('air of the cave', () => last(ada, 'mine.air')!.oxygen > 55, 10_000);
  core(o).world.setTile({ x: o.x + 62, y: o.y, level: -2, ground: ground('shale-floor') });
  await ada.command('mine.test', 'place', 'mine-fan', 2, 0);
  await ada.until('wind', () => last(ada, 'mine.air')!.oxygen > 90, 10_000);
  ada.log.length = 0;
  await ada.command('mine.test', 'gas', '', 1, 0);
  await ada.until('a smell', () => (last(ada, 'mine.air')?.gas ?? 0) > 25, 10_000);
  await wait(1500);
  expect(all(ada, 'effect')).toEqual([]);
  await ada.command('give', item('torch'), 1);
  await ada.until('the blast', () => all(ada, 'effect').some((e) => e.key === 'mine.blast'), 10_000);
  expect(hurt.some((h) => h.target === ada.id && h.kind === 'explosion')).toBe(true);
  await ada.until('nothing left', () => last(ada, 'mine.air')!.gas === 0, 10_000);
});

test('a cage takes people and carts to the levels dug under it, rails carry the cart, and the sorter files what it holds', async () => {
  const o = { x: origin(0).x + 320, y: origin(0).y + 60 };
  await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level: 0 });
  for (let x = -1; x <= 12; x++) for (let y = -1; y <= 2; y++) core(o).world.setTile({ x: o.x + x, y: o.y + y, level: 0, ground: ground('meadow'), object: 0 });
  room(o.x, o.y, 3, 1, -1, 'weathered-floor');
  await ada.command('mine.test', 'place', 'mine-lift', 1, 0);
  // Nobody has been down since the server started: the cage waits for the first who goes.
  await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level: -1 });
  const cages = core(o).world.structuresAt(o.x + 1, o.y, -1);
  expect(cages).toHaveLength(1);
  const lift = await built(o.x + 1, o.y, 0);
  await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level: 0 });
  ada.log.length = 0;
  ada.send('lift.go', { entity: lift.id, level: 0 });
  expect((await ada.next('toast')).text.key).toBe('mines.liftNowhere');
  // All the way down: as far as it was dug.
  ada.send('lift.go', { entity: lift.id, level: -15 });
  await ada.until('down', () => ada.pos.level === -1);
  // From below she calls it with the cage she sees there.
  await ada.until('the cage below', () => ada.entities.has(cages[0]!.id));
  ada.send('lift.go', { entity: cages[0]!.id, level: 0 });
  await ada.until('up', () => ada.pos.level === 0);
  // The cage hangs from the gear: without it, there is no cage.
  for (let x = 2; x <= 11; x++) await ada.command('mine.test', 'place', x === 9 ? 'ore-sorter' : 'mine-rail', x, 1);
  await ada.command('mine.test', 'place', 'plank-chest', 9, 2);
  await at(ada, { x: o.x + 2.5, y: o.y + 0.5, level: 0 });
  await ada.command('give', item('mine-cart-kit'), 1);
  const [container, slot] = await ada.until('the kit', () => [...ada.containers].flatMap(([id, c]) => c.slots.flatMap((s, i) => (s?.item === item('mine-cart-kit') ? [[id, i] as const] : [])))[0]);
  ada.send('inv.useAt', { container, slot, x: o.x + 3, y: o.y });
  expect((await ada.next('toast')).text.key).toBe('mines.needsRail');
  ada.send('inv.useAt', { container, slot, x: o.x + 3, y: o.y + 1 });
  const cart = await ada.until('the cart', () => [...ada.entities].find(([, e]) => e.kind === 'vehicle')?.[0]);
  const [ctx, entity] = [contexts[game.cores.indexOf(core(o))]!, core(o).world.entities.get(cart)!];
  ctx.inventory.add(ctx.inventory.of(entity, 'vehicle')!, { item: item('coal'), qty: 30 });
  ada.send('cart.push', { entity: cart, dir: 0 });
  const chest = await built(o.x + 9, o.y + 2, 0);
  await ada.until('sorted', () => ctx.inventory.count(chest, item('coal')) === 30, 10_000);
  expect(ctx.inventory.count(entity, item('coal'))).toBe(0);
  expect(Math.floor(entity.pos.x)).toBe(o.x + 9);
  await ada.command('mine.test', 'remove', '', -1, 0);
  expect(core(o).world.structuresAt(o.x + 1, o.y, -1)).toHaveLength(0);
});

test('instruments give directions and never a place', async () => {
  await gallery(ada, 0, -2, 420, 330);
  ada.log.length = 0;
  ada.send('prospect', {});
  expect((await ada.next('toast')).text.key).toBe('mines.noInstrument');
  await ada.command('mine.test', 'vein', 'silver', 15, 0, 4);
  await ada.command('give', item('prospecting-hammer'), 1);
  await ada.until('the hammer', () => ada.count(item('prospecting-hammer')) === 1);
  ada.send('prospect', {});
  const { readings } = await ada.next('prospect.result');
  const silver = readings.find((r) => r.ore === item('silver') && r.richness === 4)!;
  expect(silver.depth).toBe('here');
  expect(Math.min(silver.dir, 256 - silver.dir)).toBeLessThanOrEqual(silver.spread);
  expect(Object.keys(silver).toSorted()).toEqual(['depth', 'dir', 'ore', 'richness', 'spread']);
});

test('a vein that gives its last ore opens another one elsewhere in the region', async () => {
  const o = await gallery(ada, 0, -4, 420, 420);
  const { db, persistence } = core(o);
  const ctx = contexts[game.cores.indexOf(core(o))]!;
  const letters = async (): Promise<number[]> => (await db.query<{ target: string }>("SELECT target FROM mail WHERE type = 'mine.vein'")).rows.map((r) => Number(r.target.slice('zone:'.length)));
  // Drawn by chance: one that sleeps, to see it wait.
  let there: number | undefined;
  while (there === undefined) {
    ctx.events.emit('mine.exhausted', { ore: item('ilmenite'), at: { ...o, level: -5 } });
    await persistence.flush();
    there = (await letters()).find((z) => !game.cores.some((g) => g.world.zones.has(z)));
  }
  expect([there === zone(0), regionOf(there)]).toEqual([false, regionOf(zone(0))]);
  // It waits for the first who goes there.
  const veins = async (): Promise<number> => (await db.query('SELECT 1 FROM mine_veins WHERE zone_id = $1 AND ore = $2 AND level = -5', [there, item('ilmenite')])).rows.length;
  expect(await veins()).toBe(0);
  const c = zoneOrigin(there);
  await at(ada, { x: c.x + 200.5, y: c.y + 200.5, level: 0 });
  await wait(1000);
  // From the surface nobody knows what was dug there: it is opened when its level wakes.
  expect(await veins()).toBe(0);
  await at(ada, { x: c.x + 200.5, y: c.y + 200.5, level: -5 });
  await expect.poll(async () => (await Promise.all(game.cores.map((g) => g.persistence.flush())), veins()), { timeout: 10_000 }).toBeGreaterThan(0);
  expect(await letters()).not.toContain(there);
});

const water = (c: TestClient): number => last(c, 'mine.air')?.water ?? 0;
test('a pump that stops after a day lets the water in little by little, one that starts takes as long, and it holds back what it can', async () => {
  const o = await gallery(ada, 0, -2, 40, 20);
  room(o.x, o.y, 20, 3, -2, 'shale-floor');
  const springs = [[10, 1], [3, 2], [5, 2], [12, 2], [15, 0], [18, 2]] as const;
  await ada.command('mine.test', 'spring', '', 10, 1);
  await ada.command('mine.test', 'place', 'mine-pump', 1, 1);
  await wait(6000);
  await ada.command('clock', 1, 1440);
  await wait(6000);
  expect(water(ada)).toBe(0);
  await ada.command('mine.test', 'remove', '', 1, 1);
  await wait(7000);
  expect(water(ada)).toBeLessThan(5);
  await ada.command('clock', 1, 1440);
  await ada.until('a full gallery', () => water(ada) === 90, 10_000);
  await ada.command('mine.test', 'place', 'mine-pump', 1, 1);
  await wait(7000);
  expect(water(ada)).toBeGreaterThan(80);
  // It empties it in the end, and five springs more are too many for it.
  await ada.command('clock', 1, 240);
  await ada.until('a dry gallery', () => water(ada) === 0, 10_000);
  for (const [dx, dy] of springs.slice(1)) await ada.command('mine.test', 'spring', '', dx, dy);
  await wait(6000);
  const flow = springs.reduce((sum, [dx, dy]) => sum + flowOf({ x: o.x + dx, y: o.y + dy, level: -2 }), 0) - 120;
  expect(flow).toBeGreaterThan(40);
  await ada.command('clock', 1, 10);
  await ada.until('the water rises', () => water(ada) > 5, 10_000);
  expect(Math.abs(water(ada) - (flow * 10 * 100) / (60 * TILE_LITRES))).toBeLessThan(6);
}, 90_000);

test('a mine that slept with a pump stopped just before is not flooded since the day the pump started', async () => {
  const o = await gallery(ada, 2, -2, 200, 200);
  room(o.x, o.y, 20, 3, -2, 'shale-floor');
  await ada.command('mine.test', 'spring', '', 10, 1);
  await ada.command('mine.test', 'place', 'mine-pump', 1, 1);
  await wait(6000);
  await ada.command('clock', 1, 1440);
  await ada.command('mine.test', 'remove', '', 1, 1);
  await at(ada, { x: origin(0).x + 100, y: origin(0).y + 100, level: 0 });
  await ada.until('its zone sleeps', () => !game.cores.some((c) => c.world.zones.has(zone(2))), 20_000);
  ada.log.length = 0;
  await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level: -2 });
  await ada.until('the air', () => last(ada, 'mine.air'), 10_000);
  await wait(6000);
  expect(water(ada)).toBeLessThan(10);
}, 60_000);

test('a fan that loses its current leaves the gallery without air, and nobody has to dig to find out', async () => {
  const o = await gallery(ada, 0, -2, 40, 470);
  room(o.x, o.y, 90, 1, -2, 'shale-floor');
  fed.answer = true;
  await ada.command('mine.test', 'place', 'mine-fan', 2, 0);
  await ada.until('wind', () => (last(ada, 'mine.air')?.oxygen ?? 0) > 90, 10_000);
  fed.load = { drawW: 100, supplyW: 0, solarW: 0, windW: 0 };
  await ada.until('no more air', () => last(ada, 'mine.air')!.oxygen < 20, 12_000);
  fed.load = { drawW: 0, supplyW: 2000, solarW: 0, windW: 0 };
  await ada.until('wind again', () => last(ada, 'mine.air')!.oxygen > 90, 12_000);
}, 60_000);

test('a roof over the border of two processes falls once, each side its own, and hurts nobody twice', async () => {
  const edge = origin(0).x + ZONE_TILES;
  const o = { x: edge - 3, y: origin(0).y + 250 };
  await ada.command('give', item('steel-pickaxe'), 1);
  const bob = await TestClient.guest(game.ports[1]!, { x: edge + 20, y: o.y });
  await at(bob, { x: edge + 3.5, y: o.y + 3.5, level: -2 });
  await at(ada, { x: edge - 1.5, y: o.y + 1.5, level: -2 });
  room(edge - 3, o.y, 3, 7, -2, 'shale-floor');
  core({ x: edge - 1, y: o.y }).world.setTile({ x: edge - 1, y: o.y + 3, level: -2, ground: ground('shale'), object: 0 });
  room(edge, o.y, 7, 7, -2, 'shale-floor');
  await wait(1500);
  ada.log.length = bob.log.length = 0;
  hurt.length = 0;
  expect(await dig(ada, edge - 1, o.y + 3)).toBeUndefined();
  await ada.command('clock', 8, 0);
  await bob.until('the fall', () => all(bob, 'mine.collapse').length, 20_000);
  // Ten times what the signs last, in the time of the game.
  await wait(20_000);
  await ada.command('clock', 1, 0);
  const fallen = (x0: number, w: number): number => Array.from({ length: w * 7 }, (_, i) => groundKey({ x: x0 + (i % w), y: o.y + Math.floor(i / w), level: -2 })).filter((g) => g === 'fallen-rock').length;
  expect(fallen(edge, 7)).toBeGreaterThan(20);
  const falls = all(bob, 'mine.collapse').length;
  expect(falls).toBeLessThan(4);
  expect(hurt.filter((h) => h.target === bob.id && h.kind === 'crush').length).toBeLessThanOrEqual(falls);
  await bob.close();
}, 90_000);

test('a dig tells nothing of what somebody keeps on a level one does not see, and never closes a way that was there', async () => {
  const o = { x: origin(0).x + 400, y: origin(0).y + 60 };
  await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level: -1 });
  await ada.command('mine.test', 'place', 'plank-chest', 1, 0);
  await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level: 0 });
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 4; x++) core(o).world.setTile({ x: o.x + x, y: o.y + y, level: 0, ground: ground('meadow'), object: 0 });
  await wait(300);
  law.owner = 999;
  for (const [dx, dy] of [[0, 0], [1, 0], [1, 1]] as const) expect(await dig(ada, o.x + dx, o.y + dy, 'down')).toBe('claim.notYours');
  delete law.owner;
  // Where he may dig, it takes the whole work to learn that something is in the way.
  await ada.command('clock', 8, 0);
  expect(await dig(ada, o.x + 1, o.y, 'down')).toBe('error.wayBlocked');
  expect(all(ada, 'gather.state').some((s) => s.active)).toBe(true);
  // An incline that goes on below: the shaft would have taken its place.
  const mouth = { x: o.x + 1, y: o.y + 1, level: -1 };
  core(o).world.setTile({ ...mouth, ground: ground('weathered-floor'), object: content.objects.need('mine-mouth').id });
  expect(await dig(ada, mouth.x, mouth.y, 'down')).toBe('error.wayBlocked');
  // And when nobody has been down since the zone woke.
  await at(ada, { x: origin(4).x + 100, y: origin(4).y + 100, level: 0 });
  await ada.until('its zone sleeps', () => !game.cores.some((c) => c.world.zones.has(zone(0))), 30_000);
  await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level: 0 });
  expect(key(mouth)).toBeUndefined();
  expect(await dig(ada, mouth.x, mouth.y, 'down')).toBe('error.wayBlocked');
  expect(key(mouth)).toBe('mine-mouth');
  await ada.command('clock', 1, 0);
}, 90_000);

test('shut in under a base where nothing opens above, one goes on through the full rock, and never into a room of theirs', async () => {
  const o = await gallery(ada, 0, -1, 440, 100);
  room(o.x, o.y, 7, 1, -1, 'weathered-rock');
  room(o.x, o.y, 1, 1, -1, 'weathered-floor');
  // A room of the neighbour, one tile of rock further east.
  room(o.x + 2, o.y, 1, 1, -1, 'weathered-floor');
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) core(o).world.setTile({ x: o.x + x, y: o.y + y, level: 0, ground: ground('meadow'), object: 0 });
  law.owner = 999;
  await ada.command('clock', 8, 0);
  expect(await dig(ada, o.x - 1, o.y)).toBe('claim.notYours');
  await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level: 0 });
  await ada.command('mine.test', 'place', 'plank-chest', 0, 0);
  await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level: -1 });
  expect(await dig(ada, o.x, o.y, 'up')).toBe('error.wayBlocked');
  expect(await dig(ada, o.x + 1, o.y)).toBe('claim.notYours');
  // His own chest above his head, and the neighbour next door: that is no way in.
  law.from = o.x + 1;
  expect(await dig(ada, o.x + 1, o.y)).toBe('claim.notYours');
  core(o).world.setTile({ x: o.x + 2, y: o.y, level: -1, ground: ground('weathered-rock') });
  expect(await dig(ada, o.x + 1, o.y)).toBe('claim.notYours');
  delete law.from;
  expect(await dig(ada, o.x - 1, o.y)).toBeUndefined();
  // From there the sky is free again: up, and no longer sideways.
  ada.send('move', { seq: 1e6, dx: 0, dy: 0, run: false });
  await at(ada, { x: o.x - 0.5, y: o.y + 0.5, level: -1 });
  expect(await dig(ada, o.x - 2, o.y)).toBe('claim.notYours');
  expect(await dig(ada, o.x - 1, o.y, 'up')).toBeUndefined();
  await ada.command('clock', 1, 0);
}, 60_000);

test('an instrument hears the first rock from the surface and the one across the border, says when it is flat, and repeats itself around a place', async () => {
  const edge = origin(1).x + ZONE_TILES;
  const sound = async (): Promise<ServerMessages['prospect.result'] | string> => {
    await wait(3100);
    ada.log.length = 0;
    ada.send('prospect', {});
    return ada.until('an answer', () => last(ada, 'prospect.result') ?? last(ada, 'toast')?.text.key);
  };
  for (const [container, { slots }] of ada.containers) for (const [slot, s] of slots.entries()) if (s) ada.send('inv.drop', { container, slot, qty: s.qty });
  const spot = { x: Math.floor((edge - 12) / 4) * 4, y: origin(1).y + 300 };
  // On the other side: the vein, and somebody to put it there.
  await at(ada, { x: edge + 10.5, y: spot.y + 2.5, level: -1 });
  await ada.command('mine.test', 'vein', 'silver', 0, 0, 5);
  await at(ada, { x: spot.x + 0.5, y: spot.y + 0.5, level: 0 });
  await ada.command('give', item('prospecting-hammer'), 1);
  await ada.until('the hammer', () => ada.count(item('prospecting-hammer')) === 1);
  const silver = (r: Awaited<ReturnType<typeof sound>>) => (typeof r === 'string' ? undefined : r.readings.find((v) => v.ore === item('silver')));
  const first = silver(await sound());
  expect(first).toMatchObject({ richness: 5, depth: 'below' });
  await at(ada, { x: spot.x + 3.5, y: spot.y + 3.2, level: 0 });
  await wait(300);
  expect(silver(await sound())).toEqual(first);
  const [container, slot] = [...ada.containers].flatMap(([id, c]) => c.slots.flatMap((s, i) => (s?.item === item('prospecting-hammer') ? [[id, i] as const] : [])))[0]!;
  ada.send('inv.drop', { container, slot, qty: 1 });
  const ctx = contexts.find((c) => c.players.get(ada.id))!;
  ctx.inventory.give(ctx.players.get(ada.id)!, { item: item('ore-detector'), qty: 1, load: 0 });
  expect(await sound()).toBe('mines.flat');
}, 60_000);

test('a cart whose push ends on the sorter is emptied there', async () => {
  const o = { x: origin(0).x + 440, y: origin(0).y + 440 };
  await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level: 0 });
  for (let x = -1; x <= 12; x++) for (let y = -1; y <= 2; y++) core(o).world.setTile({ x: o.x + x, y: o.y + y, level: 0, ground: ground('meadow'), object: 0 });
  for (let x = 0; x <= PUSH_TILES; x++) await ada.command('mine.test', 'place', x === PUSH_TILES ? 'ore-sorter' : 'mine-rail', x, 1);
  await ada.command('mine.test', 'place', 'plank-chest', PUSH_TILES, 2);
  const chest = await built(o.x + PUSH_TILES, o.y + 2, 0);
  const ctx = contexts[game.cores.indexOf(core(o))]!;
  const cart = ctx.entities.spawn({ kind: 'vehicle', def: content.vehicles.need('mine-cart').id, pos: { x: o.x + 0.5, y: o.y + 1.5, level: 0 }, comps: { hp: { now: 300, max: 300 } }, containers: [{ kind: 'vehicle', slots: 24 }] })!;
  ctx.inventory.add(ctx.inventory.of(cart, 'vehicle')!, { item: item('coal'), qty: 30 });
  await ada.until('the cart', () => ada.entities.has(cart.id));
  ada.send('cart.push', { entity: cart.id, dir: 0 });
  await ada.until('sorted', () => ctx.inventory.count(chest, item('coal')) === 30, 10_000);
});

test('whoever tries ids gets the same answer for a far machine and for nothing; a cage says where it goes from here', async () => {
  const o = { x: origin(0).x + 200, y: origin(0).y + 60 };
  await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level: 0 });
  for (let x = -1; x <= 4; x++) for (let y = -1; y <= 2; y++) core(o).world.setTile({ x: o.x + x, y: o.y + y, level: 0, ground: ground('meadow'), object: 0 });
  for (const level of [-1, -2]) {
    await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level });
    room(o.x, o.y, 3, 1, level, level === -1 ? 'weathered-floor' : 'shale-floor');
  }
  await at(ada, { x: o.x + 0.5, y: o.y + 0.5, level: 0 });
  for (const [key, dx] of [['mine-lift', 1], ['rail-switch', 2], ['mine-pump', 3]] as const) await ada.command('mine.test', 'place', key, dx, 0);
  const [lift, turnout, pump] = (await Promise.all([1, 2, 3].map((dx) => built(o.x + dx, o.y, 0)))).map((e) => e.id) as [number, number, number];
  const stages = (): (number | undefined)[] => [0, -1, -2].map((level) => core(o).world.structuresAt(o.x + 1, o.y, level)[0]?.comps.stage);
  expect(stages()).toEqual([2, 0, 0]);
  for (const [level, seen] of [[-15, [0, 0, 3]], [-1, [0, 1, 0]]] as const) {
    const from = core(o).world.structuresAt(o.x + 1, o.y, ada.pos.level)[0]!.id;
    await ada.until('the cage', () => ada.entities.has(from));
    ada.send('lift.go', { entity: from, level });
    await ada.until('there', () => ada.pos.level === Math.max(level, -2), 15_000);
    expect(stages()).toEqual(seen);
  }
  await at(ada, { x: o.x + 200.5, y: o.y + 300.5, level: 0 });
  const answer = async (send: () => void): Promise<string> => {
    ada.log.length = 0;
    send();
    return (await ada.next('toast')).text.key;
  };
  for (const [there, none] of [[lift, 'lift.go'], [turnout, 'rail.switch'], [pump, 'build.toggle']] as const) {
    const ask = (entity: number) => answer(() => (none === 'lift.go' ? ada.send(none, { entity, level: 0 }) : none === 'rail.switch' ? ada.send(none, { entity, dir: 0 }) : ada.send(none, { entity, on: false })));
    expect(await ask(there)).toBe(await ask(987_654_321));
  }
}, 60_000);
