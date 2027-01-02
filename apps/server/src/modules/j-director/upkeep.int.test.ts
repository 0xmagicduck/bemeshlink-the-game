import { content } from '@bml/content';
import { DAY_MS, type Pos, type ServerMessages, SEASON_MS, ZONE_TILES, haze, regionOf, zoneIdAt, zoneOrigin } from '@bml/shared';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { Entity, ServerContext } from '../../core/api.ts';
import { createContext } from '../../core/context.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';
import { CITIES } from './service.ts';

/** What the zones do when weeks go by. Brussels, its east side in the other process. */
let game: Game;
let ctx: ServerContext[];
let ada: TestClient;
const here = CITIES.find((c) => c.name === 'Bruxelles')!;
const at = (id: number): ServerContext => ctx.find((c) => c.players.get(id))!;
const object = (key: string): number => content.objects.need(key).id;
const item = (key: string): number => content.items.need(key).id;
const origin = zoneOrigin(here.zone);
/** Far from where Ada stands, one place each time: nobody looks, and nothing is in the way. */
let row = 0;
function places(n: number): Pos[] {
  const c = at(ada.id);
  const out: Pos[] = [];
  for (; out.length < n; row++) {
    const t = { x: origin.x + 40 + ((row * 6) % 420), y: origin.y + 20 + Math.floor(row / 70) * 6, level: 0 };
    if (Math.hypot(t.x - ada.pos.x, t.y - ada.pos.y) < 60 || c.ask('claim', t) || c.roomOf(t) || c.entities.near(t, 4).length) continue;
    let open = true;
    for (let i = 0; i < 9; i++) open &&= !c.tiles.blocked(t.x + (i % 3) - 1, t.y + Math.floor(i / 3) - 1, 0);
    if (open) out.push(t);
  }
  return out;
}
const standing = (key: string): Pos[] => {
  const c = at(ada.id);
  const out: Pos[] = [];
  for (let i = 0; i < ZONE_TILES ** 2; i++) {
    const t = { x: origin.x + (i % ZONE_TILES), y: origin.y + Math.floor(i / ZONE_TILES), level: 0 };
    if (c.tiles.get(t.x, t.y, 0)?.object === object(key)) out.push(t);
  }
  return out;
};
/** As lot G does: one piece, and the last one empties the place. */
function gather(key: string, t: Pos, last = true): void {
  const c = at(ada.id);
  if (last) c.tiles.set({ ...t, object: 0 });
  c.events.emit('object.gathered', { player: ada.id, object: key, at: { ...t, x: t.x + 0.5, y: t.y + 0.5 } });
}
function later(ms: number): void {
  const [next, real] = [ctx[0]!.clock.now() + ms, Date.now()];
  for (const core of game.cores) core.clock.set({ game: next, real, scale: 1 });
}
/** A round at once. Its effect goes through the bus, like its answer. */
async function round(c = ada): Promise<void> {
  await c.command('director', 'work');
  await new Promise((r) => setTimeout(r, 300));
}
const wall = (c: ServerContext, t: Pos, owner: number): Entity => {
  const def = content.structures.need('plank-wall');
  return c.entities.spawn({ kind: 'structure', def: def.id, pos: { x: Math.floor(t.x) + 0.5, y: Math.floor(t.y) + 0.5, level: 0 }, comps: { hp: { now: def.hp, max: def.hp }, build: { rot: 0, tier: 1, decay: 0, owner, access: 'owner' } } })!;
};

beforeAll(async () => {
  game = await startGame('upkeep', 2, { BML_ZONE_IDLE_MS: '600000', BML_LINGER_MS: '0' });
  ctx = game.cores.map((core) => createContext(core, 'j-director'));
  ada = await TestClient.guest(game.ports[0]!, { x: here.pos.x + 0.5, y: here.pos.y + 0.5 });
  await ada.command('director', 'station');
  await ada.until('beside the station', () => at(ada.id)?.entities.near(at(ada.id).players.get(ada.id)!.pos, 4, 'structure').length);
});
afterAll(() => game?.stop());

test('a death is counted once: by the report of lot H, not by its event too', async () => {
  const c = at(ada.id);
  const holder = game.cores.find((core) => core.services.held().includes('director'))!;
  const force = async (): Promise<number> => {
    await holder.persistence.flush();
    const { rows } = await holder.db.query<{ value: { regions: [number, { got: { mutes?: number } }][] } }>("SELECT value FROM world_state WHERE key = 'j-director'");
    return rows[0]!.value.regions.find(([id]) => id === regionOf(zoneIdAt(ada.pos.x, ada.pos.y)))![1].got.mutes ?? 0;
  };
  const before = await force();
  for (let n = 0; n < 10; n++) c.events.emit('mob.killed', { mob: 'mast-cutter', boss: false, killer: ada.id, at: { ...ada.pos } });
  c.service('director').cast('report', { zone: here.zone, counts: { 'killed:mast-cutter': 10 } });
  await round();
  await new Promise((r) => setTimeout(r, 3500));
  expect(await force()).toBe(before + 10);
});
test('a deposit opens elsewhere once, when it is empty, however many pieces it gave', async () => {
  const c = at(ada.id);
  for (const t of standing('ore-iron')) c.tiles.set({ ...t, object: 0 });
  const [ore] = places(1) as [Pos];
  c.tiles.set({ ...ore, object: object('ore-iron') });
  for (let n = 0; n < 3; n++) gather('ore-iron', ore, false);
  later(8 * DAY_MS);
  await round();
  expect(standing('ore-iron')).toEqual([ore]);
  gather('ore-iron', ore);
  later(8 * DAY_MS);
  await vi.waitFor(async () => {
    await round();
    expect(standing('ore-iron')).toHaveLength(1);
  }, 20_000);
  expect(standing('ore-iron')).not.toEqual([ore]);
});
test('what comes back waits for a passer-by to leave, and gives up only to somebody who built', async () => {
  const c = at(ada.id);
  const [alone, beast, built] = places(3) as [Pos, Pos, Pos];
  for (const t of [alone, beast, built]) {
    c.tiles.set({ ...t, object: object('street-cabinet') });
    gather('street-cabinet', t);
  }
  const mob = c.entities.spawn({ kind: 'mob', def: content.mobs.list[0]!.id, pos: { x: beast.x + 1.5, y: beast.y + 0.5, level: 0 }, comps: { hp: { now: 9, max: 9 } }, persistent: false })!;
  const e = wall(c, built, ada.id);
  const there = (): boolean[] => [alone, beast, built].map((t) => c.tiles.get(t.x, t.y, 0)!.object === object('street-cabinet'));
  later(1.5 * SEASON_MS);
  await round();
  expect(there()).toEqual([true, false, false]);
  c.entities.remove(mob);
  c.entities.remove(e);
  later(DAY_MS);
  await round();
  expect(there()).toEqual([true, true, false]);
});
test('what has its own time to grow belongs to lot G: nothing here brings it back', async () => {
  const c = at(ada.id);
  const [tree] = places(1) as [Pos];
  c.tiles.set({ ...tree, object: object('tree') });
  gather('tree', tree);
  const left = standing('tree').length;
  later(1.5 * SEASON_MS);
  await round();
  expect(standing('tree')).toHaveLength(left);
  expect(c.tiles.get(tree.x, tree.y, 0)!.object).toBe(0);
});
test('a cupboard fills again with the season, in the shut house where it stands', async () => {
  const c = at(ada.id);
  let inside: Pos | undefined;
  for (let i = 0; !inside && i < ZONE_TILES ** 2; i++) {
    const t = { x: origin.x + (i % ZONE_TILES), y: origin.y + Math.floor(i / ZONE_TILES), level: 0 };
    if (Math.hypot(t.x - ada.pos.x, t.y - ada.pos.y) > 40 && c.roomOf(t) && !c.tiles.get(t.x, t.y, 0)?.object && !c.tiles.blocked(t.x, t.y, 0) && !c.entities.near({ ...t, x: t.x + 0.5, y: t.y + 0.5 }, 2).length) inside = t;
  }
  c.tiles.set({ ...inside!, object: object('kitchen-cupboard') });
  gather('kitchen-cupboard', inside!);
  later(8 * DAY_MS);
  await round();
  expect(c.tiles.get(inside!.x, inside!.y, 0)!.object).toBe(0);
  later(1.5 * SEASON_MS);
  await round();
  expect(c.tiles.get(inside!.x, inside!.y, 0)!.object).toBe(object('kitchen-cupboard'));
});
test('a battery given in excess comes back as it was', async () => {
  const c = at(ada.id);
  const me = c.players.get(ada.id)!;
  for (let n = 0; n < 5; n++) c.inventory.give(me, { item: item('lead-battery'), qty: 1, load: 1, wear: 7 });
  await ada.until('five batteries', () => ada.count(item('lead-battery')) === 5);
  // In one burst: none has reached the director when the last one leaves.
  for (const [container, b] of ada.containers) b.slots.forEach((s, slot) => s?.item === item('lead-battery') && ada.send('city.contribute', { city: here.id, container, slot, qty: 1 }));
  // Its components only show what one sees of it.
  const ground = (): object[] => [...game.cores[ctx.indexOf(c)]!.world.entities.values()].flatMap((e) => (e.kind === 'item' && e.def === item('lead-battery') ? [(e.data.core as { stack: object }).stack] : []));
  await ada.until('the other three at my feet', () => ground().length === 3);
  for (const s of ground()) expect(s).toMatchObject({ load: 1, wear: 7 });
});
test('an owner who lives on the other side of a border keeps his wall up', async () => {
  const west = ctx.find((c) => [...c.zones.list()].some((z) => z.id === here.zone))!;
  const edge = origin.x + ZONE_TILES;
  const bob = await TestClient.guest(game.ports[1]!, { x: edge + 20.5, y: here.pos.y + 0.5 });
  await bob.until('the other process', () => at(bob.id) && at(bob.id) !== west);
  const t = { x: edge - 2, y: Math.floor(bob.pos.y), level: 0 };
  const [his, lost] = [wall(west, t, bob.id), wall(west, { ...t, y: t.y + 3 }, 1)];
  const hurt = vi.fn();
  for (const c of ctx) c.onEffect('damage', hurt);
  await bob.until('he sees it', () => at(bob.id).entities.get(his.id)?.ghost);
  const days = content.structures.need('plank-wall').decayDays!;
  for (let n = 0; n < 4; n++) {
    later((days * DAY_MS) / 2);
    await round(bob);
    await round();
  }
  expect([his, lost].map((e) => e.comps.build!.decay)).toEqual([0, 100]);
  expect(hurt).not.toHaveBeenCalledWith(expect.objectContaining({ id: his.id }), expect.anything());
  // The ground takes the other one, a little at each round.
  await round();
  expect(hurt).toHaveBeenCalledWith(expect.objectContaining({ id: lost.id }), expect.objectContaining({ direct: true }));
  for (const e of [his, lost]) west.entities.remove(e);
  await bob.close();
});
test('a wall that is looked after is not written again at each round', async () => {
  const c = at(ada.id);
  const me = c.players.get(ada.id)!.pos;
  const e = wall(c, { ...me, x: me.x + 6, y: me.y + 6 }, ada.id);
  const core = game.cores[ctx.indexOf(c)]!;
  await round();
  await core.persistence.flush();
  const version = async (): Promise<string> => (await core.db.query<{ v: string }>('SELECT xmin::text AS v FROM entities WHERE id = $1', [e.id])).rows[0]!.v;
  const before = await version();
  for (let n = 0; n < 3; n++) await round();
  await core.persistence.flush();
  expect(await version()).toBe(before);
  // A day later, it is: the date must stay good to a day.
  later(1.5 * DAY_MS);
  await round();
  await core.persistence.flush();
  expect(await version()).not.toBe(before);
  c.entities.remove(e);
});
test('the Veil is remembered by a process that starts once it is over', async () => {
  await ada.command('director', 'event', 'blackout');
  const veil = await ada.next('world.event', (e: ServerMessages['world.event']) => e.event === content.events.need('blackout').id);
  await ada.command('director', 'end', 'blackout');
  await ada.next('world.event.end', (e) => e.id === veil.id);
  await Promise.all(game.cores.map((core) => core.persistence.flush()));
  const during = haze.at(veil.startsAt, here.pos.x, here.pos.y);
  expect(during).toBeGreaterThan(0.3);
  // The service starts again from PostgreSQL, and the process with it: nothing of it is left in memory.
  await game.cores[1]!.stop();
  await game.cores[0]!.stop();
  await game.start(0);
  await vi.waitFor(() => expect(haze.at(veil.startsAt, here.pos.x, here.pos.y)).toBe(during), 20_000);
  expect(haze.at(ctx[0]!.clock.now() + DAY_MS, here.pos.x, here.pos.y)).toBe(0);
  await game.start(1);
}, 90_000);
