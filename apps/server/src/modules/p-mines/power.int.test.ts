import { content } from '@bml/content';
import { type ServerMessages, zoneIdAt } from '@bml/shared';
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import type { TestClient } from '../../core/testing.ts';
import { costOf, give, item, last, meadow, place, slotOf, wait } from '../g-survival/meadow.ts';

/** The machines of a mine on the real current of lot G: built by hand, plugged by themselves, fed with coal. */
let world: Awaited<ReturnType<typeof meadow>>;
beforeAll(async () => void (world = await meadow('mines_power', { BML_ZONE_IDLE_MS: '1500', BML_LINGER_MS: '300' })), 60_000);
afterEach(() => world.empty());
afterAll(() => world.stop());

/** Hours an engine of two kilowatts turns on so many shovels. */
const hoursOf = (coal: number): number => (coal * content.items.need('coal').fuelWh!) / content.structures.need('engine-generator').power!.supplyW!;
const merged = (...kits: Record<string, number>[]): Record<string, number> => kits.reduce((all, kit) => ({ ...all, ...Object.fromEntries(Object.entries(kit).map(([k, n]) => [k, n + (all[k] ?? 0)])) }), {});
/** Somebody at the west end of a wide gallery, two rows of it, with what these cost. */
async function miner(corner: number, level: number, ...keys: string[]): Promise<TestClient> {
  const c = await world.person(world.corner(corner), merged(...keys.map(costOf), { 'steel-pickaxe': 1 }));
  const { x, y } = c.pos;
  const go = async (to: number): Promise<void> => {
    await c.command('tp', x, y, to);
    await c.until('there', () => c.pos.level === to);
  };
  await go(level - 1);
  await c.command('mine.test', 'room', 'sandstone-floor', 2, 1);
  await go(level);
  await c.command('mine.test', 'room', 'sandstone-floor', 8, 3);
  await wait(300);
  return c;
}
async function feed(c: TestClient, engine: number, coal: number): Promise<void> {
  await give(c, { coal });
  c.send('inv.useOn', { ...slotOf(c, 'coal'), entity: engine });
  await c.until('in the tank', () => c.count(item('coal')) === 0);
}
const drillOf = (c: TestClient): ServerMessages['mine.drill'] | undefined => last(c, 'mine.drill');

test('fan, pump, drill and cage stand still without current, turn on coal, draw what they say, and stop with the last shovel', async () => {
  const c = await miner(0, -3, 'engine-generator', 'mine-fan', 'mine-pump', 'mine-drill', 'mine-lift');
  const engine = await place(c, 'engine-generator', 1, 1);
  const fan = await place(c, 'mine-fan', 2, 0);
  const pump = await place(c, 'mine-pump', 3, 0);
  const lift = await place(c, 'mine-lift', 1, 0);
  await c.command('mine.test', 'vein', 'silver', 4, -1, 5);
  await c.command('mine.test', 'spring', '', 0, 1, 50);
  // At arm's length only from a step further.
  await c.command('tp', c.pos.x + 2, c.pos.y, -3);
  await wait(300);
  const drill = await place(c, 'mine-drill', 2, 0);
  const machines = [fan, pump, lift, drill];
  const fed = (on: boolean): Promise<unknown> => c.until(`current: ${on}`, () => machines.every((id) => c.entities.get(id)?.comps.power?.supplied === on), 10_000);
  await fed(false);
  await c.until('no current', () => drillOf(c)?.state === 'noPower', 10_000);
  await c.until('still', () => c.entities.get(fan)?.comps.stage !== 1 && c.entities.get(pump)?.comps.stage !== 1);
  const bad = await c.until('the air of a closed pocket', () => last(c, 'mine.air'));
  expect(bad.oxygen).toBeLessThan(50);
  c.log.length = 0;
  c.send('lift.go', { entity: lift, level: -4 });
  expect((await c.next('toast', (t) => t.level === 'warning')).text.key).toBe('mines.noPower');

  await feed(c, engine, 10);
  await fed(true);
  await c.until('it drills', () => drillOf(c)?.state === 'running', 10_000);
  await c.until('wind', () => (last(c, 'mine.air')?.oxygen ?? 0) > 90, 10_000);
  await c.until('the pump turns', () => c.entities.get(pump)?.comps.stage === 1, 10_000);
  const water = await c.until('water', () => last(c, 'mine.air')!.water);
  const draws = async (watts: number): Promise<void> => {
    c.send('power.info', { entity: engine });
    await c.until(`${watts} W`, () => { const i = last(c, 'power.info'); if (i?.drawW === watts) return true; c.send('power.info', { entity: engine }); return false; }, 10_000);
  };
  const watts = (...keys: string[]): number => keys.reduce((n, k) => n + content.structures.need(k).power!.drawW!, 0);
  await draws(watts('mine-fan', 'mine-pump', 'mine-drill', 'mine-lift'));
  // What one switches off down here no longer weighs on the engine.
  c.send('build.toggle', { entity: drill, on: false });
  await c.until('off', () => drillOf(c)?.state === 'off', 10_000);
  await draws(watts('mine-fan', 'mine-pump', 'mine-lift'));
  c.send('build.toggle', { entity: drill, on: true });
  await c.until('on', () => drillOf(c)?.state === 'running', 10_000);

  // The water is counted again a moment after what was switched: an hour skipped in between would be lost.
  await wait(1500);
  await c.command('clock', 1, 40);
  await c.until('the water goes down', () => last(c, 'mine.air')!.water < water, 15_000);
  await c.command('tp', c.pos.x - 1, c.pos.y, -3);
  await wait(300);
  c.send('lift.go', { entity: lift, level: -4 });
  await c.until('down', () => c.pos.level === -4, 15_000);
  const below = await c.until('the cage below', () => [...c.entities].find(([, e]) => e.kind === 'structure' && e.comps.stage === 3)?.[0]);
  c.send('lift.go', { entity: below, level: -3 });
  await c.until('up', () => c.pos.level === -3, 15_000);

  await c.command('clock', 1, hoursOf(10) * 60);
  await fed(false);
  await c.until('the drill waits', () => drillOf(c)?.state === 'noPower', 10_000);
  await c.until('no more wind', () => last(c, 'mine.air')!.oxygen < 50, 10_000);
}, 120_000);

test('a drill left alone works as long as its coal lasts, neither less nor more', async () => {
  const c = await miner(4, -3, 'engine-generator', 'mine-drill');
  const engine = await place(c, 'engine-generator', 1, 1);
  await c.command('mine.test', 'vein', 'silver', 2, -1, 5);
  await place(c, 'mine-drill', 2, 0);
  await feed(c, engine, 10);
  await c.until('it drills', () => drillOf(c)?.state === 'running', 10_000);
  const from = { ...c.pos };
  await c.command('tp', world.corner(0).x + 2000, from.y, 0);
  await c.until('asleep', () => ![...world.ctx.zones.list()].some((z) => z.id === zoneIdAt(from.x, from.y)), 30_000);
  await c.command('clock', 1, hoursOf(10) * 60 * 5);
  c.log.length = 0;
  await c.command('tp', from.x, from.y, -3);
  const { stored } = await c.until('what it did', () => (drillOf(c)?.state === 'noPower' ? drillOf(c) : undefined), 20_000);
  const all = Math.floor((hoursOf(10) * 3600) / content.structures.need('mine-drill').drill!.secondsPerOre);
  expect(all).toBe(24);
  expect(stored).toBeGreaterThanOrEqual(all - 1);
  expect(stored).toBeLessThanOrEqual(all);
}, 90_000);
