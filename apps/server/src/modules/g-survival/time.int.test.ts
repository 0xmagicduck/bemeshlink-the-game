import { content } from '@bml/content';
import { DAY_MS, type Vec, ZONE_TILES, zoneIdAt, zoneOrigin } from '@bml/shared';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import type { ServerContext } from '../../core/api.ts';
import type { TestClient } from '../../core/testing.ts';
import { PLANT, costOf, give, item, meadow, place, recipe, refusal, slotOf, wait } from './meadow.ts';

/** What time, a border between two zones, or somebody who tries everything, does to what players build. */
let world: Awaited<ReturnType<typeof meadow>>;
let ctx: ServerContext;
/** Minutes of the command `clock` in a day of the game. */
const DAY = DAY_MS / 60_000;
const person = (spot: Vec, kit?: Record<string, number>): Promise<TestClient> => world.person(spot, kit);
const merged = (...kits: Record<string, number>[]): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const kit of kits) for (const [k, n] of Object.entries(kit)) out[k] = (out[k] ?? 0) + n;
  return out;
};
/** East edge of the zone of the meadow, on a row of its own. */
const border = (row: number): Vec => ({ x: zoneOrigin(zoneIdAt(world.home.x, world.home.y)).x + ZONE_TILES - 1.5, y: world.home.y + row + 0.5 });
const loaded = (at2: Vec): boolean => [...ctx.zones.list()].some((z) => z.id === zoneIdAt(at2.x, at2.y));
/** Goes two zones further south, until nothing is left awake around here. */
async function leave(c: TestClient, from: Vec): Promise<void> {
  await c.command('tp', world.home.x + 200, from.y + ZONE_TILES * 2);
  await c.until('asleep', () => !loaded(from) && !loaded({ x: from.x + 20, y: from.y }), 30_000);
}
async function keep(c: TestClient, post: number, weeks: number): Promise<void> {
  await give(c, { wood: 20 * weeks, stone: 10 * weeks });
  for (let i = 0; i < weeks; i++) {
    const before = world.built(post).claim!.upkeepUntil;
    await wait(100);
    c.send('build.repair', { entity: post });
    await c.until('paid', () => world.built(post).claim!.upkeepUntil > before);
  }
}
/** Two looks at what wears out. */
const looks = (): Promise<void> => wait(11_000);

beforeAll(async () => {
  world = await meadow('lasting', { BML_ZONE_IDLE_MS: '1500', BML_LINGER_MS: '300' });
  ({ ctx } = world);
});
afterEach(() => world.empty());
afterAll(() => world.stop());

test('a wall kept for a month starts to wear the day its post goes, and a mended one the day it is mended', async () => {
  const c = await person(world.corner(0), merged(costOf('claim-post'), costOf('plank-wall'), costOf('wattle-fence'), { plank: 8, cord: 4 }));
  c.send('claim.acknowledge', {});
  const post = await place(c, 'claim-post', 1);
  const wall = await place(c, 'plank-wall', -2);
  await keep(c, post, 5);
  await c.until('protected', () => world.built(wall).kept === world.built(post).claim!.upkeepUntil);
  await c.command('clock', 1, 31 * DAY);
  await looks();
  expect(c.entities.get(wall)?.comps.build?.decay).toBe(0);
  c.send('build.remove', { entity: post });
  await c.until('gone', () => !c.entities.has(post));
  await c.until('on its own', () => world.built(wall).since !== undefined);
  expect(c.entities.get(wall)?.comps.build?.decay).toBe(0);
  await c.command('clock', 1, 15 * DAY);
  await c.until('worn', () => (c.entities.get(wall)?.comps.build?.decay ?? 0) >= 49, 22_000);
  c.send('build.repair', { entity: wall });
  await c.until('mended', () => c.entities.get(wall)!.comps.build!.decay === 0);
  await c.until('counted again', () => world.built(wall).since !== undefined);
  expect(c.entities.get(wall)?.comps.build?.decay).toBe(0);
  // Left alone to the end, it falls.
  await c.command('clock', 1, 31 * DAY);
  await c.until('fallen', () => !c.entities.has(wall), 22_000);
}, 180_000);

test('a base across two zones stands, whichever side wakes up first', async () => {
  const edge = border(0);
  const c = await person(edge, merged(costOf('claim-post'), costOf('plank-wall')));
  c.send('claim.acknowledge', {});
  const wall = await place(c, 'plank-wall', -4);
  const post = await place(c, 'claim-post', 4);
  expect(zoneIdAt(ctx.entities.get(post)!.pos.x, edge.y)).not.toBe(zoneIdAt(ctx.entities.get(wall)!.pos.x, edge.y));
  await c.command('tp', edge.x + 3, edge.y + 1);
  await keep(c, post, 5);
  await leave(c, edge);
  await c.command('clock', 1, 31 * DAY);
  await c.command('tp', edge.x - 75, edge.y);
  await c.until('the side of the wall', () => loaded(edge));
  expect(loaded({ x: edge.x + 4, y: edge.y })).toBe(false);
  await looks();
  expect(ctx.entities.get(wall)?.comps.build?.decay).toBe(0);
}, 120_000);

test('an installation across two zones spends each hour once', async () => {
  const edge = border(60);
  const c = await person(edge, merged(costOf('lead-bank'), costOf('work-light'), costOf('work-light')));
  const bank = await place(c, 'lead-bank', -4);
  const lamp = await place(c, 'work-light', -2, 1);
  const other = await place(c, 'work-light', 3);
  c.send('build.toggle', { entity: other, on: false });
  await c.until('off', () => c.entities.get(other)?.comps.power?.on === false);
  expect(world.built(bank).links).toContain(lamp);
  world.built(bank).chargeWh = 1800;
  world.touch(bank);
  await leave(c, edge);
  await c.command('clock', 1, 30 * 60);
  await c.command('tp', edge.x - 75, edge.y);
  await c.until('the side of the bank', () => loaded(edge));
  expect(world.built(bank).chargeWh).toBeCloseTo(1200, -1);
  await c.command('tp', edge.x, edge.y);
  await c.until('the other side', () => ctx.entities.get(other));
  await wait(2500);
  expect(world.built(bank).chargeWh).toBeCloseTo(1200, -1);
}, 90_000);

test('a station is told again where its current comes from when the installation changes', async () => {
  const c = await person(world.corner(1), merged(costOf('lead-bank'), costOf('repeater')));
  const told: { id: number; power: { installation: number; capacityWh: number } }[] = [];
  const { services } = world.game.cores[0]!;
  const call = services.call.bind(services);
  const spy = vi.spyOn(services, 'call').mockImplementation((service, method, payload) => {
    if (method === 'node.set') told.push(payload as (typeof told)[number]);
    return call(service, method, payload);
  });
  const bank = await place(c, 'lead-bank', -4);
  const repeater = await place(c, 'repeater', 4);
  expect(world.built(repeater).links).toEqual([bank]);
  await c.until('of the bank', () => told.findLast((n) => n.id === repeater)?.power.installation === bank);
  c.send('build.remove', { entity: bank });
  await c.until('gone', () => !ctx.entities.get(bank));
  await c.until('on its own', () => told.findLast((n) => n.id === repeater)?.power.installation === repeater, 3000);
  expect(told.findLast((n) => n.id === repeater)!.power.capacityWh).toBe(300);
  spy.mockRestore();
});

test('a workshop drinks as long as it works, not until somebody comes back', async () => {
  const c = await person(world.corner(2), merged(costOf('lead-bank'), costOf('electronics-bench')));
  const bank = await place(c, 'lead-bank', -4);
  const bench = await place(c, 'electronics-bench', 2);
  world.built(bank).chargeWh = 1800;
  world.built(bench).jobs = [{ recipe: 'small-parts', times: 1, unitMs: 34_000, startedAt: ctx.clock.now(), by: c.id }];
  world.touch(bench);
  // The radio is told when it stops too.
  const { load } = ctx.ask('power', { entity: bench })!;
  expect([load.drawW, load.fuel]).toEqual([0, [{ w: -40, until: expect.any(Number) as number }]]);
  await leave(c, world.corner(2));
  await c.command('clock', 1, 20 * 60);
  await c.command('tp', world.corner(2).x, world.corner(2).y);
  await c.until('awake', () => ctx.entities.get(bank) && c.entities.has(bank));
  expect(world.built(bank).chargeWh).toBeGreaterThan(1795);
  expect(ctx.entities.get(bench)!.containers.find((b) => b.kind === 'station')!.slots[0]).toMatchObject({ item: item('small-parts') });
  // Without current it does not advance, and takes no more than there is.
  world.built(bank).chargeWh = 0.1;
  const now = ctx.clock.now();
  world.built(bench).jobs = [{ recipe: 'small-parts', times: 2, unitMs: 34_000, startedAt: now, by: c.id }];
  world.touch(bench);
  await leave(c, world.corner(2));
  await c.command('clock', 1, 20 * 60);
  await c.command('tp', world.corner(2).x, world.corner(2).y);
  await c.until('awake', () => ctx.entities.get(bank) && c.entities.has(bank));
  expect(world.built(bank).chargeWh).toBe(0);
  expect(world.built(bench).jobs).toMatchObject([{ times: 2 }]);
}, 90_000);

test('batteries and sets come back as they were: nothing is charged by taking it apart', async () => {
  const c = await person(world.corner(3), merged(costOf('lead-bank'), costOf('radio-bench'), { 'solar-cell': 1, 'charge-controller': 1, 'lithium-cell': 3 }));
  const stacks = (key: string) => ctx.players.get(c.id)!.containers.flatMap((b) => b.slots.flatMap((s, slot) => (s?.item === item(key) ? [{ b, slot, s }] : [])));
  for (const { b, slot } of stacks('lead-battery')) ctx.inventory.patch(b, slot, { load: 0 });
  const bank = await place(c, 'lead-bank', -4);
  expect(world.built(bank).chargeWh).toBe(0);
  world.built(bank).chargeWh = 750;
  c.send('build.remove', { entity: bank });
  await c.until('back', () => c.count(item('lead-battery')) === 3);
  expect(stacks('lead-battery').reduce((wh, { s }) => wh + (s.load ?? 6000) * s.qty, 0)).toBe(7500);

  await c.command('survival.test', 'skill', 'radio', 1e6);
  ctx.inventory.give(ctx.players.get(c.id)!, { item: item('mesh-companion'), qty: 1, load: 1, ref: 424242, tint: 3 });
  const bench = await place(c, 'radio-bench', 2);
  c.send('craft.queue', { recipe: recipe('solar-companion'), times: 1, station: bench });
  await c.until('taken', () => !stacks('mesh-companion').length);
  c.send('craft.cancel', { station: bench, index: 0 });
  await c.until('back', () => stacks('mesh-companion').length);
  expect(stacks('mesh-companion')[0]!.s).toEqual({ item: item('mesh-companion'), qty: 1, load: 1, ref: 424242, tint: 3 });

  await give(c, merged(costOf('repeater'), costOf('ridge-repeater')));
  for (const { b, slot } of [...stacks('lead-battery'), ...stacks('lithium-pack')]) ctx.inventory.patch(b, slot, { load: 0 });
  const repeater = await place(c, 'repeater', 0, 3);
  world.built(repeater).chargeWh = 0.01;
  await wait(260);
  c.send('build.upgrade', { entity: repeater });
  const better = await c.until('better', () => [...c.entities].find(([, e]) => (e.comps.hp?.max ?? 0) >= 700)?.[0]);
  expect(world.built(better).chargeWh).toBeLessThan(1);
});

test('building the same thing again teaches nothing, whatever it is and whatever it became', async () => {
  const c = await person(world.corner(4), merged(costOf('handcart'), ...[1, 2, 3].flatMap(() => [costOf('plank-wall'), costOf('brick-wall')])));
  const xp = (skill: string): number => world.mind(c.id).xp[skill] ?? 0;
  const back = async (id: number): Promise<void> => {
    await wait(100);
    c.send('build.remove', { entity: id });
    await c.until('gone', () => !ctx.entities.get(id));
  };
  await back(await place(c, 'handcart', 2));
  const wheels = xp('crafting');
  expect(wheels).toBeGreaterThan(0);
  await back(await place(c, 'handcart', 2));
  expect(xp('crafting')).toBe(wheels);
  const round = async (): Promise<void> => {
    const wall = await place(c, 'plank-wall', 2);
    await wait(260);
    c.send('build.upgrade', { entity: wall });
    await back(await c.until('better', () => [...c.entities].find(([id, e]) => id > wall && (e.comps.hp?.max ?? 0) >= 500)?.[0]));
  };
  await round();
  const walls = xp('building');
  await round();
  await round();
  expect(xp('building')).toBe(walls);
});

test('a guest who may no longer use a bed does not wake up in it, near or far', async () => {
  const spot = world.corner(5);
  const c = await person(spot, { hay: 20, stick: 20, cord: 20, plank: 20, rag: 20, wood: 20 });
  const bed = content.structures.list.find((d) => d.category === 'bed' && d.cost.length && (d.tier ?? 1) === 1)!;
  await give(c, costOf(bed.key));
  const id = await place(c, bed.key, 1);
  const guest = await person({ x: spot.x, y: spot.y + 1 });
  const choose = async (): Promise<void> => {
    c.send('build.access', { entity: id, access: 'everyone' });
    await guest.until('open to all', () => guest.entities.get(id)?.comps.build?.access === 'everyone');
    guest.send('home.set', { entity: id });
    await guest.next('home.state', (h) => h.chosen === id);
  };
  await choose();
  await guest.command('tp', spot.x - 150, spot.y);
  await guest.command('survival.test', 'die', 'cold');
  expect((await guest.next('death')).bases.map((b) => b.id)).toEqual([id]);
  c.send('build.access', { entity: id, access: 'owner' });
  await c.until('his alone', () => c.entities.get(id)?.comps.build?.access === 'owner');
  await wait(5200);
  guest.send('respawn', { at: 'base', base: id });
  await refusal(guest, 'death.noBase');
  guest.send('respawn', { at: 'here' });
  await guest.until('up', () => guest.entities.get(guest.id)?.comps.hp?.now === 60);
  // The same, once the zone of the bed sleeps.
  await guest.command('tp', spot.x, spot.y + 1);
  await guest.until('back', () => guest.entities.has(id));
  await choose();
  await guest.command('tp', spot.x, spot.y + ZONE_TILES * 2);
  await guest.command('survival.test', 'die', 'cold');
  expect((await guest.next('death')).bases.map((b) => b.id)).toEqual([id]);
  c.send('build.access', { entity: id, access: 'owner' });
  await c.until('his alone', () => c.entities.get(id)?.comps.build?.access === 'owner');
  await leave(c, spot);
  await wait(5200);
  guest.send('respawn', { at: 'base', base: id });
  await refusal(guest, 'death.noBase');
}, 120_000);

test('what rests is not written again, and a claim is found without looking at every wall', async () => {
  const c = await person(world.corner(6), merged(costOf('lead-bank'), costOf('claim-post'), ...Array.from({ length: 6 }, () => costOf('work-light'))));
  c.send('claim.acknowledge', {});
  const post = await place(c, 'claim-post', 0, -3);
  const ids = [await place(c, 'lead-bank', -4)];
  for (let i = 0; i < 6; i++) ids.push(await place(c, 'work-light', (i % 3) - 1, 1 + Math.floor(i / 3)));
  for (const id of ids.slice(1)) c.send('build.toggle', { entity: id, on: false });
  await c.until('dark', () => ids.slice(1).every((id) => c.entities.get(id)?.comps.power?.on === false));
  await wait(1500);
  const core = world.game.cores[0]!;
  const save = vi.spyOn(core.world, 'save');
  await wait(3500);
  expect(save.mock.calls.filter(([e]) => ids.includes(e.id))).toEqual([]);
  save.mockRestore();
  const near = vi.spyOn(core.world, 'near');
  for (let i = 0; i < 300; i++) expect(ctx.ask('claim', { ...c.pos, x: c.pos.x + (i % 5) })?.entity).toBe(post);
  expect(near.mock.calls.length).toBeLessThan(10);
  near.mockRestore();
});

test('a plant built over grows again once the place is free', async () => {
  const { x, y } = zoneOrigin(zoneIdAt(world.home.x, world.home.y));
  const plant = { x: x + PLANT.x, y: y + PLANT.y };
  const c = await person({ x: plant.x - 1.5, y: plant.y + 0.5 }, costOf('wattle-fence'));
  const there = (): string | undefined => content.objects.byId(ctx.tiles.get(plant.x, plant.y, 0)?.object ?? 0)?.key;
  expect(there()).toBe('pebbles');
  const fence = await place(c, 'wattle-fence', 2);
  expect(there()).toBeUndefined();
  await c.command('clock', 1, 3 * DAY);
  await wait(5500);
  expect(there()).toBeUndefined();
  c.send('build.remove', { entity: fence });
  await c.until('grown again', () => there() === 'pebbles', 12_000);
}, 60_000);

test('whoever tries numbers learns nothing about what he does not see', async () => {
  const spot = world.corner(1);
  const c = await person({ x: spot.x, y: spot.y + 100 }, costOf('plank-chest'));
  const chest = await place(c, 'plank-chest', 1);
  const spy = await person({ x: spot.x, y: spot.y + 220 }, { bandage: 1 });
  const answers = async (entity: number): Promise<(string | undefined)[]> => {
    const said = (): number => spy.log.filter((m) => m.name === 'toast').length;
    const from = said();
    const asks = [
      () => spy.send('build.remove', { entity }), () => spy.send('build.repair', { entity }), () => spy.send('build.label', { entity, label: 'x' }), () => spy.send('build.upgrade', { entity }),
      () => spy.send('build.access', { entity, access: 'everyone' }), () => spy.send('claim.share', { entity, player: c.id, on: true }), () => spy.send('power.link', { from: entity, to: entity + 1, on: true }),
      () => spy.send('power.crank', { entity, on: true }), () => spy.send('home.set', { entity }), () => spy.send('rest', { on: true, entity }), () => spy.send('craft.queue', { recipe: recipe('plank'), times: 1, station: entity }),
      () => spy.send('craft.collect', { station: entity }), () => spy.send('build.toggle', { entity, on: true }), () => spy.send('inv.useOn', { ...slotOf(spy, 'bandage'), entity }),
    ];
    for (const [i, ask] of asks.entries()) {
      ask();
      await spy.until(`answer ${i}`, () => said() > from + i);
    }
    return spy.log.filter((m) => m.name === 'toast').slice(from).map((m) => (m.data as { text: { key: string } }).text.key);
  };
  expect(await answers(chest)).toEqual(await answers(2_000_000_000));
  expect(await answers(c.id)).toEqual(await answers(2_000_000_000));
});

test('one is told whether a bag fell: a second fall with empty hands leaves none', async () => {
  const c = await person({ x: world.corner(2).x, y: world.corner(2).y + 100 }, { stone: 5 });
  await c.command('survival.test', 'die', 'cold');
  expect((await c.next('death')).bag).toBe(true);
  await wait(5200);
  c.send('respawn', { at: 'here' });
  await c.until('up', () => c.entities.get(c.id)?.comps.hp?.now === 60);
  await c.command('survival.test', 'die', 'cold');
  expect((await c.next('death')).bag).toBe(false);
});

test('traps, fuel, engines and carts', async () => {
  const hurt: { target: number; amount: number; kind: string }[] = [];
  ctx.onEffect('damage', (target, { amount, kind }) => void hurt.push({ target: target.id, amount, kind }));
  const spot = { x: world.corner(3).x, y: world.corner(3).y + 100 };
  const c = await person(spot, merged(costOf('spike-trap'), costOf('wood-gas-generator'), costOf('work-light'), { wood: 10 }));
  const pit = await place(c, 'spike-trap', 1);
  await c.until('armed', () => c.entities.get(pit)?.comps.open === true, 12_000);
  const walk = setInterval(() => c.step(127, 0), 50);
  await c.until('caught', () => hurt.some((h) => h.target === c.id && h.kind === 'pierce' && h.amount === 30)).finally(() => clearInterval(walk));
  await c.until('sprung', () => c.entities.get(pit)?.comps.open === false);

  await c.command('tp', spot.x, spot.y + 6);
  const generator = await place(c, 'wood-gas-generator', 2);
  const lamp = await place(c, 'work-light', -2);
  await c.until('dark', () => c.entities.get(lamp)?.comps.power?.supplied === false);
  c.send('inv.useOn', { ...slotOf(c, 'wood'), entity: generator });
  await c.until('lit', () => c.entities.get(lamp)?.comps.power?.supplied === true);
  // A log makes 800 W for three minutes: with those one starts with, all are gone in an hour.
  await c.command('clock', 1, 60);
  await c.until('out of wood', () => c.entities.get(lamp)?.comps.power?.supplied === false);

  await c.command('tp', spot.x, spot.y + 20);
  await give(c, merged(costOf('moped'), { 'stale-petrol': 1 }));
  const moped = await place(c, 'moped', 1);
  await c.until('empty', () => c.entities.get(moped)?.comps.carrier?.energy === 0);
  c.send('inv.useOn', { ...slotOf(c, 'stale-petrol'), entity: moped });
  await c.until('half full', () => c.entities.get(moped)?.comps.carrier?.energy === 50);
  const tank = world.built(moped).tankWh!;
  c.send('ride.mount', { entity: moped });
  await c.until('on it', () => c.entities.get(c.id)?.comps.ride?.carrier === moped);
  const from = c.pos.y;
  const ride = setInterval(() => c.step(0, 127), 50);
  await c.until('on the road', () => c.pos.y > from + 8).finally(() => clearInterval(ride));
  await c.until('it drinks', () => world.built(moped).tankWh! < tank);
  c.send('ride.dismount', {});

  await c.command('tp', spot.x, spot.y + 40);
  await give(c, merged(costOf('handcart'), costOf('cargo-bike')));
  const cart = await place(c, 'handcart', 1);
  c.send('ride.mount', { entity: cart });
  await c.until('at the handles', () => c.entities.get(c.id)?.comps.ride?.carrier === cart);
  const start = c.pos.y;
  const push = setInterval(() => c.step(0, 127), 50);
  await c.until('it moves', () => ctx.entities.get(cart)!.pos.y > start + 3).finally(() => clearInterval(push));
  c.send('ride.dismount', {});
  await c.until('let go', () => !c.entities.get(c.id)?.comps.ride);
  const bike = await place(c, 'cargo-bike', -2);
  c.send('ride.hitch', { carrier: bike, cart });
  await c.until('hitched', () => ctx.entities.get(bike)!.comps.carrier?.tows === cart);
}, 120_000);

test('who passes by learns whose land it is, not when it lapses', async () => {
  const spot = { x: world.corner(4).x, y: world.corner(4).y + 100 };
  const c = await person(spot, costOf('claim-post'));
  c.send('claim.acknowledge', {});
  const post = await place(c, 'claim-post', 1);
  const passer = await person({ x: spot.x - 6, y: spot.y });
  for (const [who, builds] of [[c, true], [passer, false]] as const) {
    who.send('claim.info', { entity: post });
    const info = await who.next('claim.info', (i) => i.builds === builds);
    expect([info.radius > 0, info.owner !== '', info.upkeepUntil > 0]).toEqual([true, true, builds]);
  }
});
