import { content } from '@bml/content';
import { type Vec, ZONE_TILES, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { ServerContext } from './api.ts';
import { createContext } from './context.ts';
import type { Core } from './core.ts';
import { type Game, TestClient, startGame } from './testing.ts';

/** What the lots build on, tried with two of them at once. */
let game: Game;
let ctx: { west: Record<'d' | 'g', ServerContext>; east: ServerContext };
/** Middle of the gallery, on the border between process 0 and process 1. */
let border: Vec;
const clients: TestClient[] = [];
const [stone, wood] = ['stone', 'wood'].map((key) => content.items.need(key).id) as [number, number];
const [gallery, sand] = ['gallery', 'sand'].map((key) => content.grounds.need(key).id) as [number, number];
const join = async (process: number, at: Vec, level = 0): Promise<TestClient> => {
  const c = await TestClient.guest(game.ports[process]!, at);
  clients.push(c);
  if (level) {
    await c.command('tp', at.x, at.y, level);
    await c.until('level', () => c.pos.level === level);
  }
  return c;
};
const bagOf = (c: TestClient): number => [...c.containers].find(([, b]) => b.kind === 'bag')![0];
const crate = (core: Core, at: Vec, level: number, slots: { item: number; qty: number }[]): number =>
  core.spawn({ kind: 'structure', def: content.structures.need('crate').id, pos: { x: Math.floor(at.x) + 0.5, y: Math.floor(at.y) + 0.5, level }, containers: [{ kind: 'chest', slots: [...slots, undefined] }] }, 'g-survival')!.id;

beforeAll(async () => {
  game = await startGame('contracts');
  const liege = lonLatToTile({ lon: 5.57, lat: 50.63 });
  const zone = zoneOf(zoneIdAt(liege.x, liege.y));
  border = { x: (zone.x - (zone.x % 2) + 1) * ZONE_TILES, y: (zone.y + 0.5) * ZONE_TILES + 0.5 };
  const [west, east] = game.cores as [Core, Core];
  ctx = { west: { d: createContext(west, 'd-radio'), g: createContext(west, 'g-survival') }, east: createContext(east, 'g-survival') };
});
afterAll(async () => {
  await Promise.all(clients.map((c) => c.close()));
  await game.stop();
});

test('two lots answer the same intent, each for its own; what nobody takes is refused, and so is the chest of another', async () => {
  const asked: string[] = [];
  const own = (lot: string, item: number) => (p: { id: number }, d: { container: number; slot: number }): boolean => {
    asked.push(lot);
    return ctx.west.g.inventory.container(d.container)?.slots[d.slot]?.item === item && ctx.west.g.players.get(p.id) !== undefined;
  };
  ctx.west.d.use('inv.useOn', 200, own('d', stone));
  ctx.west.g.use('inv.useOn', 100, own('g', wood));
  const c = await join(0, { x: border.x - 60, y: border.y }, -1);
  const bag = bagOf(c);
  const slotOf = (item: number): number => c.containers.get(bag)!.slots.findIndex((s) => s?.item === item);
  await c.command('give', stone, 1);
  await c.until('stone', () => slotOf(stone) >= 0);
  const use = async (container: number, slot: number): Promise<string[]> => {
    asked.length = 0;
    c.send('inv.useOn', { container, slot, entity: c.id });
    c.send('container.open', { entity: c.id });
    // The answer to the second one comes after that to the first.
    await c.next('toast', (t) => t.text.key === 'error.nothingInside');
    return [...asked];
  };
  const refused = (): boolean => c.log.some((m) => m.name === 'toast' && (m.data as { text: { key: string } }).text.key === 'error.noUse');
  expect(await use(bag, slotOf(wood))).toEqual(['g']);
  expect(await use(bag, slotOf(stone))).toEqual(['g', 'd']);
  expect(refused()).toBe(false);
  const other = await join(0, { x: border.x - 62, y: border.y }, -1);
  expect(await use(bagOf(other), 0)).toEqual([]);
  expect(refused()).toBe(true);
  c.log.length = 0;
  c.send('build.toggle', { entity: c.id, on: true });
  await c.until('nobody', refused);
  expect(() => ctx.west.g.intent('inv.useOn' as never, () => undefined)).toThrow('already has a handler');
});

test('a lot may let a player fill a chest and not empty it, by a move, a swap or a drop; it hears what moved', async () => {
  const c = await join(0, { x: border.x - 80, y: border.y }, -1);
  const id = crate(game.cores[0]!, { x: border.x - 79, y: border.y }, -1, [{ item: stone, qty: 3 }]);
  const moved: unknown[] = [];
  const asked: unknown[] = [];
  let allowed = false;
  ctx.west.g.events.on('item.moved', (e) => void (e.player === c.id && moved.push(e)));
  ctx.west.g.guard('item.move', (p, from, to, stack) => {
    if (p.id !== c.id) return undefined;
    asked.push([from.kind, to?.kind, stack.item, stack.qty]);
    return from.kind === 'chest' && !allowed ? 'error.tooFar' : undefined;
  });
  await c.until('see it', () => c.entities.has(id));
  c.send('container.open', { entity: id });
  const [chest] = await c.until('open', () => [...c.containers].find(([, b]) => b.kind === 'chest'));
  const bag = bagOf(c);
  const from = c.containers.get(bag)!.slots.findIndex((s) => s?.item === wood);
  const veto = async (): Promise<void> => void (await c.next('toast', (t) => t.text.key === 'error.tooFar'));
  c.send('inv.move', { from: { container: chest, slot: 0 }, to: { container: bag, slot: 20 }, qty: 1 });
  await veto();
  c.send('inv.move', { from: { container: bag, slot: from }, to: { container: chest, slot: 0 }, qty: c.containers.get(bag)!.slots[from]!.qty });
  await veto();
  c.send('inv.drop', { container: chest, slot: 0, qty: 1 });
  await veto();
  expect(moved).toEqual([]);
  expect(game.cores[0]!.world.entities.get(id)!.containers[0]!.slots[0]).toEqual({ item: stone, qty: 3 });
  asked.length = 0;
  c.send('inv.move', { from: { container: bag, slot: from }, to: { container: bag, slot: 10 }, qty: 2 });
  c.send('inv.move', { from: { container: bag, slot: 10 }, to: { container: chest, slot: 1 }, qty: 2 });
  await c.until('put', () => c.containers.get(chest)!.slots[1]?.qty === 2);
  expect(asked).toEqual([['bag', 'chest', wood, 2]]);
  const [mine, box] = [{ entity: c.id, kind: 'bag' }, { entity: id, kind: 'chest' }];
  expect(moved).toEqual([{ player: c.id, from: mine, to: box, item: 'wood', qty: 2 }]);
  // The right is given while the chest is open.
  allowed = true;
  moved.length = 0;
  c.send('inv.move', { from: { container: chest, slot: 0 }, to: { container: bag, slot: from }, qty: 3 });
  await c.until('swapped', () => c.containers.get(bag)!.slots[from]?.item === stone);
  expect(moved).toMatchObject([{ from: box, to: mine, item: 'stone', qty: 3 }, { from: mine, to: box, item: 'wood' }]);
});

test('a player pushed while he stands still learns where he is', async () => {
  const c = await join(0, { x: border.x - 100, y: border.y }, -1);
  const p = ctx.west.g.players.get(c.id)!;
  ctx.west.g.entities.move(p, { x: p.pos.x + 2, y: p.pos.y });
  await c.until('pushed', () => Math.abs(c.pos.x - p.pos.x) < 0.01);
});

test('a module keeps its memory of a player through a change of process', async () => {
  const c = await join(0, { x: border.x - 3, y: border.y }, -1);
  const seen: string[] = [];
  const handed = { left: false, departed: false, dropped: false };
  ctx.west.g.events.on('player.left', ({ player }) => void (player === c.id && (handed.left = true)));
  ctx.west.g.events.on('player.departed', ({ player }) => {
    if (player !== c.id) return;
    handed.departed = true;
    // Undone here, hence in the copy that leaves.
    const p = ctx.west.g.players.get(player)!;
    ctx.west.g.data(p, () => ({ trade: 0 })).trade = 7;
    ctx.west.g.inventory.give(p, { item: stone, qty: 5 });
    ctx.west.g.inventory.drop(p.pos, [{ item: wood, qty: 9 }]);
    handed.dropped = true;
  });
  ctx.east.events.on('player.arrived', ({ player }) => void (player === c.id && seen.push(`arrived ${ctx.east.data(ctx.east.players.get(player)!, () => ({ trade: 0 })).trade}`)));
  ctx.east.events.on('player.entered', ({ player }) => void (player === c.id && seen.push('entered')));
  // Pushed well past the border: what is dropped at his feet still falls on this side.
  const pushed = ctx.west.g.players.get(c.id)!;
  expect(ctx.west.g.entities.move(pushed, { x: border.x + 2, y: pushed.pos.y })).toBe(true);
  await c.until('handed over', () => game.cores[1]!.world.players.has(c.id));
  expect(handed).toEqual({ left: false, departed: true, dropped: true });
  expect(seen).toEqual(['arrived 7']);
  expect(ctx.east.inventory.count(ctx.east.players.get(c.id)!, stone)).toBe(5);
});

test('what a service kept falls where its structure stood', async () => {
  const at = { x: Math.floor(border.x) - 119.5, y: border.y, level: -1 };
  await join(0, at, -1);
  ctx.east.mail({ zone: zoneIdAt(at.x, at.y) }, 'spill', { at, stacks: [{ item: stone, qty: 12 }] });
  await ctx.east.flush();
  await expect.poll(() => ctx.west.g.entities.near(at, 2, 'item').map((e) => e.comps.stack), { timeout: 10_000 }).toEqual([{ item: stone, qty: 12 }]);
});

test('a lot shapes a level under the changes of the players, in both processes, and reads places nobody has loaded', async () => {
  const pair = await startGame('refine');
  const live: string[] = [];
  const loaded = new Set<number>();
  const shaped = pair.cores.map((core) => {
    const p = createContext(core, 'p-mines');
    // A hall on the level below the gallery, with the sand of an old lake.
    p.terrain.refine(async (_zone, level, { ground, pois }) => {
      if (level !== -2) return;
      await new Promise((r) => setImmediate(r));
      for (let i = 0; i < ground.length; i++) if (Math.floor(i / ZONE_TILES) % 64 < 32) ground[i] = sand;
      pois.push({ kind: 'cave', x: 1, y: 1, level, radius: 5 });
    });
    p.zones.preload(async (zone) => {
      await p.db.query('SELECT pg_sleep(0.2)');
      loaded.add(zone);
    });
    p.zones.onLoad((z) => void live.push(`${loaded.has(z.id)}`));
    return p;
  });
  const [west, east] = pair.cores as [Core, Core];
  const hall = { x: border.x, y: border.y - ((border.y - 0.5) % 64) + 4.5 };
  const c = await TestClient.guest(pair.ports[0]!, { x: hall.x - 4, y: hall.y });
  const twin = await TestClient.guest(pair.ports[1]!, { x: hall.x + 4, y: hall.y });
  for (const [who, x] of [[c, hall.x - 4], [twin, hall.x + 4]] as const) {
    await who.command('tp', x, hall.y, -2);
    await who.until('hall', () => who.pos.level === -2);
  }
  expect(live.length).toBeGreaterThan(1);
  expect(new Set(live)).toEqual(new Set(['true']));
  const at = { x: Math.floor(hall.x) - 2, y: Math.floor(hall.y), level: -2 };
  const dug = { ...at, x: at.x + 1 };
  expect(west.world.setTile({ ...dug, ground: gallery })).toBe(true);
  await twin.until('seen from the neighbour', () => east.world.tile(dug.x, dug.y, -2)?.ground === gallery);
  expect(east.world.tile(at.x, at.y, -2)?.ground).toBe(sand);
  expect([...west.world.zones.values()].some((z) => z.pois.some((p) => p.kind === 'cave'))).toBe(true);
  await west.persistence.flush();
  west.reset('test');
  await c.next('welcome');
  await c.until('back in the hall', () => c.pos.level === -2 && west.world.tile(at.x, at.y, -2)?.ground === sand);
  expect(west.world.tile(dug.x, dug.y, -2)?.ground).toBe(gallery);

  const far = zoneIdAt(border.x + 40 * ZONE_TILES, border.y);
  const [deep, again, deeper] = await Promise.all([shaped[0]!.terrain.read(far, -2), shaped[0]!.terrain.read(far, -2), shaped[0]!.terrain.read(far, -3)]);
  // Lot P gives each depth its own rock.
  expect([deep.ground[0], content.grounds.byId(deeper.ground[0]!)?.rock !== undefined]).toEqual([sand, true]);
  expect(again).toBe(deep);
  expect(west.world.zones.has(far)).toBe(false);
  await Promise.all([c.close(), twin.close()]);
  await pair.stop();
});
