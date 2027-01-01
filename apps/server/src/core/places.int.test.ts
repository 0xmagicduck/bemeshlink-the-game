import { content } from '@bml/content';
import { type Pos, type Vec, ZONE_TILES, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { type Game, TestClient, startGame } from './testing.ts';
import type { World } from './world.ts';

/** What one may know: levels, rooms, and groups that move as one. */
let game: Game;
/** Where the gallery under the map crosses from process 0 to process 1. */
let border: Vec;
/** Zone of process 0 on the west side, its house and its ramp: see the generator. */
let middle: Vec;
const clients: TestClient[] = [];
const join = async (process: number, at: Pos): Promise<TestClient> => {
  const c = await TestClient.guest(game.ports[process]!, at);
  clients.push(c);
  if (at.level) {
    await c.command('tp', at.x, at.y, at.level);
    await c.until('level', () => c.pos.level === at.level);
  }
  return c;
};
const objectNear = (world: World, key: string, at: Pos): Pos => {
  const { id } = content.objects.need(key);
  for (let y = -12; y < 12; y++) for (let x = -12; x < 12; x++) if (world.tile(at.x + x, at.y + y, at.level)?.object === id) return { x: at.x + x, y: at.y + y, level: at.level };
  throw new Error(`no ${key}`);
};
/** Every id a client has been told, in any message. */
const told = (c: TestClient, id: number): boolean => JSON.stringify(c.log).includes(String(id));
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 600));

beforeAll(async () => {
  game = await startGame('places');
  const liege = lonLatToTile({ lon: 5.57, lat: 50.63 });
  const zone = zoneOf(zoneIdAt(liege.x, liege.y));
  const column = zone.x - (zone.x % 2);
  middle = { x: (column + 0.5) * ZONE_TILES, y: (zone.y + 0.5) * ZONE_TILES };
  border = { x: (column + 1) * ZONE_TILES, y: middle.y + 0.5 };
});
afterAll(async () => {
  await Promise.all(clients.map((c) => c.close()));
  await game.stop();
});

test('two players at the same x, y on two levels never learn about each other, across a process border either', async () => {
  // Those who go down arrive on the ground first: nobody must be there yet to see them.
  const below = await join(0, { ...border, x: border.x - 5.5, level: -1 });
  const eastBelow = await join(1, { ...border, x: border.x + 5.5, level: -1 });
  await eastBelow.until('see along the gallery', () => eastBelow.entities.has(below.id));
  await below.until('see along the gallery', () => below.entities.get(eastBelow.id)?.comps.pos?.level === -1);
  const above = await join(0, { ...below.pos, level: 0 });
  // The map may have put a tree there.
  await above.command('tp', below.pos.x, below.pos.y, 0);
  const world = game.cores[0]!.world;
  world.setTile({ x: Math.floor(below.pos.x), y: Math.floor(below.pos.y), level: 0, ground: content.grounds.need('meadow').id, object: 0 });
  world.place(world.players.get(above.id)!, { ...below.pos, level: 0 });
  const eastAbove = await join(1, { ...border, x: border.x + 5.5, level: 0 });
  await eastAbove.until('see on the ground', () => eastAbove.entities.has(above.id));
  below.send('talk', { text: 'ohe' });
  await eastBelow.next('talk');
  await settle();
  expect({ ...above.pos, level: -1 }).toEqual(below.pos);
  for (const [a, b] of [[above, below], [above, eastBelow], [eastAbove, below], [eastAbove, eastBelow]] as const) {
    expect(told(a, b.id) || told(b, a.id)).toBe(false);
  }
  await below.walk({ x: border.x + 3, y: border.y });
  await below.until('handed over', () => game.cores[1]!.world.players.has(below.id));
  expect(below.pos.level).toBe(-1);
  await settle();
  expect(told(eastAbove, below.id) || told(above, below.id)).toBe(false);
  expect(eastBelow.left).not.toContain(below.id);
});

test('a ramp leads to the level below, and its chunks replace those above', async () => {
  const c = await join(0, { ...middle, x: middle.x + 6, level: 0 });
  const witness = await join(0, { ...middle, x: middle.x + 6, y: middle.y + 4, level: 0 });
  await witness.until('see him', () => witness.entities.has(c.id));
  const ramp = objectNear(game.cores[0]!.world, 'stair-down', { ...middle, level: 0 });
  c.send('climb', { x: ramp.x + 5, y: ramp.y });
  expect((await c.next('toast')).text.key).toBe('error.tooFar');
  await c.walk({ x: ramp.x + 0.5, y: ramp.y + 0.5 });
  c.send('climb', { x: ramp.x, y: ramp.y });
  await c.until('underground', () => c.pos.level === -1);
  await c.next('chunk.drop');
  await witness.until('lose him', () => !witness.entities.has(c.id));
  c.send('climb', { x: ramp.x, y: ramp.y });
  await c.until('back', () => c.pos.level === 0 && witness.entities.has(c.id));
});

test('a closed house tells nothing outside: no player, item, chest or voice, until its door opens', async () => {
  const core = game.cores[0]!;
  const inside = await join(0, { ...middle, level: 0 });
  // One is never born in a house: walk in, here by a command.
  await inside.command('tp', middle.x, middle.y);
  await inside.until('in the house', () => core.world.roomOf(inside.pos) > 0);
  const room = core.world.roomOf(inside.pos);
  expect(room).toBeGreaterThan(0);
  const crate = core.spawn({ kind: 'structure', def: content.structures.need('crate').id, pos: { x: Math.floor(inside.pos.x) + 1.5, y: inside.pos.y, level: 0 }, containers: [{ kind: 'chest', slots: 4 }] }, 'g-survival')!;
  await inside.command('give', content.items.need('stone').id, 1);
  core.inventory.drop(inside.pos, [{ item: content.items.need('stone').id, qty: 1 }]);
  const [item] = await inside.until('item', () => [...inside.entities].find(([, e]) => e.kind === 'item'));
  const door = objectNear(core.world, 'door-closed', { ...middle, level: 0 });
  const way = door.y > middle.y ? 1 : -1;
  const outside = await join(0, { x: door.x + 0.5, y: door.y + 0.5 + 2 * way, level: 0 });
  inside.send('talk', { text: 'secret' });
  await inside.next('talk');
  // Reaching through the wall fails as well.
  outside.send('inv.pickup', { entity: item });
  expect((await outside.next('toast')).text.key).toBe('error.gone');
  await settle();
  for (const id of [inside.id, item, crate.id]) expect(told(outside, id)).toBe(false);
  expect(told(inside, outside.id)).toBe(false);

  await inside.walk({ x: door.x + 0.5, y: door.y + 0.5 - 1.2 * way });
  outside.send('door.toggle', { x: door.x, y: door.y });
  await outside.until('see him', () => outside.entities.has(inside.id) && inside.entities.has(outside.id));
  outside.send('door.toggle', { x: door.x, y: door.y });
  await outside.until('see him no more', () => !outside.entities.has(inside.id) && !inside.entities.has(outside.id));
});

test('a mount, its two riders and its cart cross a border together, at full speed, once', async () => {
  const [west, east] = game.cores as [Game['cores'][0], Game['cores'][0]];
  const start: Pos = { x: border.x - 12, y: border.y, level: -1 };
  const driver = await join(0, start);
  const passenger = await join(0, start);
  const horse = west.spawn({ kind: 'animal', def: content.animals.need('horse').id, pos: start, containers: [{ kind: 'bag', slots: [{ item: content.items.need('wood').id, qty: 5 }] }] }, 'r-animals', { trust: 80 })!;
  const cart = west.spawn({ kind: 'vehicle', def: content.vehicles.need('handcart').id, pos: start, containers: [{ kind: 'vehicle', slots: [{ item: content.items.need('stone').id, qty: 7 }] }] }, 'g-survival')!;
  await driver.until('see them', () => driver.entities.has(horse.id) && driver.entities.has(cart.id));
  driver.send('ride.mount', { entity: horse.id });
  passenger.send('ride.mount', { entity: horse.id });
  driver.send('ride.hitch', { carrier: horse.id, cart: cart.id });
  await driver.until('ready', () => driver.entities.get(horse.id)?.comps.carrier?.tows === cart.id);
  await passenger.until('behind', () => passenger.entities.get(passenger.id)?.comps.ride?.seat === 1);
  // A passenger does not steer.
  passenger.step(0, 127);
  const ids = [driver.id, passenger.id, horse.id, cart.id];
  const started = Date.now();
  for (const [x, from, to] of [[border.x + 8, west, east], [border.x - 8, east, west], [border.x + 8, west, east]] as const) {
    await driver.walk({ x, y: border.y });
    await driver.until('all there', () => ids.every((id) => to.world.entities.get(id)?.ghost === false));
    expect(ids.every((id) => from.world.entities.get(id)?.ghost !== false)).toBe(true);
  }
  expect(Date.now() - started).toBeLessThan(15_000);
  await passenger.until('carried along', () => Math.abs(passenger.pos.x - driver.pos.x) < 0.01);
  expect(east.world.entities.get(horse.id)!.data).toEqual({ 'r-animals': { trust: 80 } });
  expect([horse.id, cart.id].map((id) => east.world.entities.get(id)!.containers[0]!.slots[0]?.qty)).toEqual([5, 7]);
  await east.persistence.flush();
  const { rows } = await east.db.query<{ zone_id: number }>('SELECT zone_id FROM entities WHERE id = ANY($1)', [[horse.id, cart.id]]);
  expect(rows.map((r) => r.zone_id)).toEqual(Array(2).fill(zoneIdAt(border.x + 8, border.y)));

  driver.send('ride.dismount', {});
  await driver.until('on foot', () => !driver.entities.get(driver.id)?.comps.ride);
  await passenger.close();
  await driver.until('the seat is free', () => east.world.entities.get(horse.id)!.comps.carrier!.riders.every((id) => !id));
});
