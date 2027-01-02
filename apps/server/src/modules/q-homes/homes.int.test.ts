import { content } from '@bml/content';
import { HOME_RIGHT, type Vec, ZONE_TILES, lonLatToTile, tileKey, zoneIdAt, zoneOf } from '@bml/shared';
import { WIRE_TILES } from '@bml/shared/rules/g-survival/index';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Ent, PlayerEnt } from '../../core/world.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';

/** Homes, played by clients without a screen. Lot G builds, takes down and keeps the land. */
let game: Game;
let middle: Vec;
const clients: TestClient[] = [];
const [item, structure, ground, object] = [content.items, content.structures, content.grounds, content.objects].map((c) => (key: string) => c.need(key).id) as [(k: string) => number, (k: string) => number, (k: string) => number, (k: string) => number];
const world = () => game.cores[0]!.world;
const me = (c: TestClient): PlayerEnt => world().players.get(c.id)!;
const settle = (ms = 400): Promise<void> => new Promise((r) => setTimeout(r, ms));
const give = (c: TestClient, key: string, qty = 1): void => void expect(game.cores[0]!.inventory.api.give(me(c), { item: item(key), qty })).toBe(0);
const has = (c: TestClient, key: string): number => game.cores[0]!.inventory.api.count(me(c), item(key));
const at = (x: number, y: number, level = 0): Ent[] => world().structuresAt(x, y, level);
const one = (x: number, y: number, key: string, level = 0): Ent | undefined => at(x, y, level).find((e) => e.def === structure(key));
/** The next refusal: what a skill teaches is told the same way. */
const toast = async (c: TestClient): Promise<string> => (await c.next('toast', (t) => t.level === 'warning')).text.key;
/** A hand puts one thing down at a time: lot G ignores what comes faster. */
const PLACE_MS = 90;
const go = async (c: TestClient, x: number, y: number, level = 0): Promise<void> => {
  world().place(me(c), { x: x + 0.5, y: y + 0.5, level });
  me(c).reset = true;
  await c.until('there', () => c.pos.level === level && Math.hypot(c.pos.x - x - 0.5, c.pos.y - y - 0.5) < 0.6);
};

/** Sown in all seasons, and a lamp on a wire. */
const CROP = 'leek-crop';
const LAMP = content.structures.list.find((s) => s.category === 'light' && s.power)!.key;
let plots = 0;
/** A player on a lawn of his own, far from the others. */
async function settler(name?: string): Promise<{ c: TestClient; x: number; y: number }> {
  const [x, y] = [middle.x - 200 + (plots % 8) * 50, middle.y - 150 + Math.floor(plots / 8) * 50];
  plots++;
  // He comes first: his zone has to be there to be mown.
  const c = await guest({ x: x - 2, y: y - 2 }, name);
  for (let dy = -4; dy < 20; dy++) for (let dx = -4; dx < 24; dx++) world().setTile({ x: x + dx, y: y + dy, level: 0, ground: ground('meadow'), object: 0 });
  await go(c, x - 2, y - 2);
  return { c, x, y };
}
async function guest(where: Vec, name?: string): Promise<TestClient> {
  const c = await TestClient.guest(game.ports[0]!, where, name);
  clients.push(c);
  // He has read what a claim post tells of real addresses.
  c.send('claim.acknowledge', {});
  await go(c, where.x, where.y);
  return c;
}
async function put(c: TestClient, key: string, x: number, y: number, rot = 0): Promise<Ent> {
  const level = c.pos.level;
  const piece = content.items.list.find((i) => i.places === key);
  for (const { item: i, qty } of piece ? [{ item: piece.key, qty: 1 }] : content.structures.need(key).cost) give(c, i, qty);
  await settle(PLACE_MS);
  c.send('build.place', { structure: structure(key), x, y, rot });
  return c.until(`${key} at ${x}, ${y}`, () => one(x, y, key, level)).catch((e: Error) => {
    throw new Error(`${e.message}: ${c.log.filter((m) => m.name === 'toast').map((m) => JSON.stringify(m.data)).at(-1)}`);
  });
}
/** Walls around `w` by `h` tiles, a door in the south wall, and a roof. He stands inside. */
async function house(c: TestClient, x: number, y: number, w: number, h: number): Promise<void> {
  await go(c, x + Math.floor(w / 2), y + Math.floor(h / 2), c.pos.level);
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) {
    const edge = !dx || !dy || dx === w - 1 || dy === h - 1;
    if (edge) await put(c, dy === h - 1 && dx === 1 ? 'plank-door' : 'plank-wall', x + dx, y + dy);
  }
  for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < h; dy++) await put(c, 'thatch-roof', x + dx, y + dy);
}
/** All that exists of some things: in bags, in chests, on the ground, and in what was built. */
function total(...keys: string[]): Record<string, number> {
  const out = Object.fromEntries(keys.map((k) => [k, 0]));
  const add = (id: number, qty: number): void => {
    const key = content.items.byId(id)?.key ?? '';
    if (key in out) out[key]! += qty;
  };
  for (const e of world().entities.values()) {
    if (e.kind === 'item') add(e.comps.stack!.item, e.comps.stack!.qty);
    for (const c of e.containers) for (const s of c.slots) if (s) add(s.item, s.qty);
    const def = e.kind === 'structure' ? content.structures.byId(e.def) : undefined;
    const piece = def && content.items.list.find((i) => i.places === def.key);
    if (piece) add(piece.id, 1);
  }
  for (const zone of world().zones.values()) for (const { item: id } of Object.values((zone.data['q-homes'] as { laid?: Record<string, { item: number }> } | undefined)?.laid ?? {})) add(id, 1);
  return out;
}

beforeAll(async () => {
  game = await startGame('homes', 1);
  const liege = lonLatToTile({ lon: 5.57, lat: 50.63 });
  const zone = zoneOf(zoneIdAt(liege.x, liege.y));
  middle = { x: (zone.x + 0.5) * ZONE_TILES, y: (zone.y + 0.5) * ZONE_TILES };
});
afterAll(async () => {
  await Promise.all(clients.map((c) => c.close()));
  await game.stop();
});

test('a stair under a roof opens a floor, which one builds, furnishes and climbs to; the roof that carries it cannot go', async () => {
  const { c, x, y } = await settler();
  await house(c, x, y, 5, 5);
  await put(c, 'plank-stair', x + 3, y + 1);
  await c.until('floor above', () => world().zones.get(zoneIdAt(x, y))!.changes.get(tileKey(x + 1, y + 1, 1))?.ground === ground('plank-floor'));
  c.send('climb', { x: x + 3, y: y + 1 });
  await c.until('upstairs', () => c.pos.level === 1);
  // A roof beside the house makes the floor larger, and nothing stands where there is no floor.
  give(c, 'plank', 50);
  give(c, 'cord', 10);
  await settle(PLACE_MS);
  c.send('build.place', { structure: structure('plank-wall'), x: x + 5, y: y + 1, rot: 0 });
  expect(await toast(c)).toBe('home.no.floor');
  const chest = await put(c, 'plank-chest', x + 1, y + 1);
  c.send('climb', { x: x + 3, y: y + 1 });
  await c.until('down again', () => c.pos.level === 0);
  c.send('build.remove', { entity: one(x + 1, y + 1, 'thatch-roof')!.id });
  expect(await toast(c)).toBe('home.no.above');
  // Burnt down, the floor holds as long as something stands on it, then it goes.
  game.cores[0]!.emit('structure.destroyed', { entity: one(x + 1, y + 1, 'thatch-roof')!.id, structure: 'thatch-roof' });
  expect(world().tile(x + 1, y + 1, 1)?.ground).toBe(ground('plank-floor'));
  game.cores[0]!.emit('structure.destroyed', { entity: chest.id, structure: 'plank-chest' });
  await c.until('floor gone', () => world().tile(x + 1, y + 1, 1)?.ground === 0);
  // And a roof laid beside an upper floor makes it larger.
  await put(c, 'thatch-roof', x + 5, y + 2);
  expect(world().tile(x + 5, y + 2, 1)?.ground).toBe(ground('plank-floor'));
});

test('a hatch digs a cellar under the lawn, warm all year, with its way back', async () => {
  const { c, x, y } = await settler();
  await go(c, x, y);
  await put(c, 'cellar-hatch', x + 1, y);
  await c.until('dug', () => world().zones.get(zoneIdAt(x, y))!.changes.get(tileKey(x + 1, y, -1))?.object === object('steps-up'));
  c.send('climb', { x: x + 1, y });
  await c.until('down', () => c.pos.level === -1);
  const { room } = await c.next('home.room', (d) => d.room?.tiles === 9);
  expect(room!.celsius).toBeGreaterThan(10);
  c.send('climb', { x: x + 1, y });
  await c.until('back', () => c.pos.level === 0);
});

test('editing moves with what it holds, turns, and undoes each step; nothing is made and nothing is lost', async () => {
  const { c, x, y } = await settler();
  await house(c, x, y, 7, 5);
  c.send('home.edit', { on: true });
  expect(await c.next('home.edit', (d) => d.on)).toEqual({ on: true, undo: 0 });
  give(c, 'madder-dye', 2);
  give(c, 'parquet', 5);
  const watched = ['farm-chest', 'parquet', 'madder-dye', 'stone', 'plank'];
  const key = content.structures.list.find((s) => s.furniture?.use === 'store' && s.furniture.style === 'farm')!.key;
  const long = content.structures.list.find((s) => s.furniture && s.size.w === 2 && s.solid && !s.slots)!.key;
  const chest = await put(c, key, x + 2, y + 1);
  watched[0] = key;
  game.cores[0]!.inventory.api.add(chest.containers[0]!, { item: item('stone'), qty: 7 });
  const before = total(...watched, long);
  const steps = (n: number) => c.next('home.edit', (d) => d.undo === n);
  await steps(1);

  c.send('home.move', { entity: chest.id, x: x + 4, y: y + 1, rot: 1 });
  await steps(2);
  expect([one(x + 2, y + 1, key), one(x + 4, y + 1, key)?.containers[0]!.slots[0]?.qty]).toEqual([undefined, 7]);
  c.send('home.move', { entity: chest.id, x: x + 1, y: y + 3, rot: 0 });
  expect(await toast(c)).toBe('home.no.wayOut');
  // Full, it is not taken back, and the step stays.
  c.send('home.paint', { entity: one(x, y + 1, 'plank-wall')!.id, paint: { tint: 1, pattern: 2 } });
  await steps(3);
  expect(has(c, 'madder-dye')).toBe(1);
  c.send('home.cover', { item: item('parquet'), tiles: [{ x: x + 1, y: y + 1 }, { x: x + 2, y: y + 1 }] });
  await steps(4);
  expect([world().tile(x + 1, y + 1, 0)?.ground, has(c, 'parquet')]).toEqual([ground('parquet'), 3]);
  const wall = one(x + 3, y, 'plank-wall')!;
  // A wall is fixed: it is taken down, not carried.
  c.send('home.move', { entity: wall.id, x: x + 3, y: y + 1, rot: 0 });
  expect(await toast(c)).toBe('home.no.fixed');

  for (const n of [3, 2, 1]) {
    c.send('home.undo', {});
    await steps(n);
  }
  expect([world().tile(x + 1, y + 1, 0)?.ground, has(c, 'parquet'), has(c, 'madder-dye')]).toEqual([ground('meadow'), 5, 2]);
  expect(one(x, y + 1, 'plank-wall')!.comps.paint).toEqual({ tint: 0, pattern: 0 });
  expect(one(x + 2, y + 1, key)?.id).toBe(chest.id);
  c.send('home.undo', {});
  expect(await toast(c)).toBe('home.no.full');
  expect(total(...watched, long)).toEqual(before);

  // Taken down by hand, then put back by undoing, with its look.
  const table = await put(c, long, x + 3, y + 3);
  c.send('home.paint', { entity: table.id, paint: { tint: 1, pattern: 0 } });
  await c.until('painted', () => table.comps.paint?.tint === 1);
  const withTable = total(long);
  c.send('build.remove', { entity: table.id });
  await c.until('removed', () => !one(x + 3, y + 3, long));
  c.send('home.undo', {});
  const again = await c.until('back', () => one(x + 3, y + 3, long));
  expect(again.comps.paint).toEqual({ tint: 1, pattern: 0 });
  // The older steps follow it under its new number.
  c.send('home.undo', {});
  await c.until('plain', () => one(x + 3, y + 3, long)!.comps.paint?.tint === 0);
  expect(total(long)).toEqual(withTable);
});

test('a raid and the years take what stands; going back never brings it twice, and a fallen claim keeps no key', async () => {
  const { c, x, y } = await settler();
  const claim = await put(c, 'claim-post', x + 1, y - 2);
  await house(c, x, y, 7, 5);
  c.send('home.edit', { on: true });
  await c.next('home.edit', (d) => d.on);
  const store = content.structures.list.find((s) => s.furniture?.use === 'store' && s.size.w === 1)!.key;
  const seat = content.structures.list.find((s) => s.furniture?.use === 'sit' && s.size.w === 1 && !s.slots)!.key;
  const chest = await put(c, store, x + 2, y + 1);
  game.cores[0]!.inventory.api.add(chest.containers[0]!, { item: item('stone'), qty: 9 });
  c.send('home.move', { entity: chest.id, x: x + 4, y: y + 1, rot: 0 });
  await c.next('home.edit', (d) => d.undo === 2);
  const chair = await put(c, seat, x + 2, y + 3);
  const before = total('stone', store, seat);
  // Burst open: what it held lies there, the piece itself is lost.
  game.cores[0]!.emit('structure.destroyed', { entity: chest.id, structure: store });
  game.cores[0]!.emit('structure.destroyed', { entity: chair.id, structure: seat });
  await c.until('burst', () => !world().entities.has(chest.id) && !world().entities.has(chair.id));
  const after = { stone: before.stone!, [store]: before[store]! - 1, [seat]: before[seat]! - 1 };
  expect(total('stone', store, seat)).toEqual(after);
  for (const left of [2, 1, 0]) {
    c.send('home.undo', {});
    expect(await toast(c)).toBe('error.gone');
    await c.next('home.edit', (d) => d.undo === left);
  }
  expect(total('stone', store, seat)).toEqual(after);
  const other = await guest({ x: x - 2, y: y + 1 }, 'Voisin');
  await go(c, x - 2, y + 2);
  c.send('home.rights', { claim: claim.id, who: { t: 'player', id: other.id }, rights: 15 });
  await c.next('home.rights', (d) => d.list.length > 0);
  await settle(1200);
  game.cores[0]!.emit('structure.destroyed', { entity: claim.id, structure: 'claim-post' });
  await settle(1500);
  expect((await game.cores[0]!.db.query('SELECT 1 FROM home_rights WHERE claim_id = $1', [claim.id])).rowCount).toBe(0);
});

test('nobody touches the home of another; a right given in person opens, and is taken back', async () => {
  const { c, x, y } = await settler('Hote');
  await go(c, x + 2, y - 1);
  const claim = await put(c, 'claim-post', x + 1, y - 2);
  await house(c, x, y, 5, 5);
  const seat = content.structures.list.find((s) => s.furniture?.use === 'sit' && s.size.w === 1)!.key;
  const chest = await put(c, 'plank-chest', x + 3, y + 1);
  const sofa = await put(c, seat, x + 1, y + 1);
  const other = await guest({ x: x + 1, y: y + 6 }, 'Invite');
  const stranger = await guest({ x: x + 2, y: y + 6 }, 'Passant');
  const door = one(x + 1, y + 4, 'plank-door')!;
  const tryDoor = async (who: TestClient): Promise<string> => {
    const on = !door.comps.open;
    who.send('build.toggle', { entity: door.id, on });
    return who.until('door', () => (!!door.comps.open === on ? 'opens' : who.log.some((m) => m.name === 'toast') && 'refused'));
  };
  expect(await tryDoor(other)).toBe('refused');
  await other.next('toast');
  other.send('home.rights', { claim: claim.id, who: { t: 'player', id: other.id }, rights: 15 });
  expect(await toast(other)).toBe('home.no.owner');
  // From inside a closed room, he does not see who waits outside.
  c.send('home.rights', { claim: claim.id, who: { t: 'player', id: other.id }, rights: HOME_RIGHT.enter | HOME_RIGHT.use });
  expect(await toast(c)).toBe('home.no.here');
  await go(c, x + 1, y + 5);
  c.send('home.rights', { claim: claim.id, who: { t: 'player', id: other.id }, rights: HOME_RIGHT.enter | HOME_RIGHT.use });
  expect((await c.next('home.rights', (d) => d.list.length > 0)).list[0]).toMatchObject({ name: 'Invite', rights: 3 });
  expect(await tryDoor(other)).toBe('opens');
  expect(await tryDoor(stranger)).toBe('refused');
  await go(other, x + 2, y + 2);
  other.send('container.open', { entity: chest.id });
  expect(await toast(other)).toBe('build.notYours');
  other.send('home.move', { entity: sofa.id, x: x + 2, y: y + 1, rot: 0 });
  expect(await toast(other)).toBe('home.no.right');
  c.send('home.rights', { claim: claim.id, who: { t: 'player', id: other.id }, rights: 15 });
  await c.next('home.rights', (d) => d.list[0]?.rights === 15);
  // He may take down what his host built there, but not the post that makes it a home.
  const shelf = await put(c, seat, x + 3, y + 3);
  other.send('build.remove', { entity: shelf.id });
  await c.until('taken down by the guest', () => !world().entities.has(shelf.id));
  await go(other, x + 2, y - 1);
  other.send('build.remove', { entity: claim.id });
  expect(await toast(other)).toBe('build.notYours');
  await go(other, x + 2, y + 2);
  other.send('home.edit', { on: true });
  other.send('home.move', { entity: sofa.id, x: x + 2, y: y + 1, rot: 0 });
  await c.until('moved by the guest', () => Math.floor(sofa.pos.x) === x + 2);
  give(other, 'madder-dye');
  other.send('home.paint', { entity: sofa.id, paint: { tint: 1, pattern: 0 } });
  await c.until('painted by the guest', () => sofa.comps.paint?.tint === 1);
  await settle(1200);
  const saved = await game.cores[0]!.db.query('SELECT who_id, rights FROM home_rights WHERE claim_id = $1', [claim.id]);
  expect(saved.rows).toEqual([{ who_id: String(other.id), rights: 15 }].map((r) => ({ ...r, who_id: expect.anything() })));
  c.send('home.rights', { claim: claim.id, who: { t: 'player', id: other.id }, rights: 0 });
  await c.next('home.rights', (d) => !d.list.length);
  // What he did in the house is not his to undo any more.
  while (other.log.some((m) => m.name === 'toast')) await other.next('toast');
  other.send('home.undo', {});
  expect(await toast(other)).toBe('home.no.right');
  expect(sofa.comps.paint?.tint).toBe(1);
  await go(other, x + 1, y + 6);
  while (other.log.some((m) => m.name === 'toast')) await other.next('toast');
  expect(await tryDoor(other)).toBe('refused');
});

test('a closed room tells nothing to who stands outside: neither people, nor chests, nor comfort', async () => {
  const { c, x, y } = await settler();
  await house(c, x, y, 5, 5);
  const chest = await put(c, 'plank-chest', x + 3, y + 1);
  game.cores[0]!.inventory.api.add(chest.containers[0]!, { item: item('stone'), qty: 2 });
  const spy = await guest({ x: x + 2, y: y + 6 });
  await spy.until('see the wall', () => spy.entities.has(one(x, y + 4, 'plank-wall')!.id));
  for (const [dx, dy] of [[-1, 2], [2, -1], [5, 2], [2, 5]] as const) {
    await go(spy, x + dx, y + dy);
    await settle(300);
  }
  spy.send('container.open', { entity: chest.id });
  spy.send('home.notes', { entity: chest.id });
  spy.send('home.move', { entity: chest.id, x: x + 2, y: y + 1, rot: 0 });
  await settle();
  // As themselves: the walls say whose they are, not that he is there.
  const secrets = [c.id, chest.id, chest.containers[0]!.id].map((id) => `"id":${id},`);
  expect(spy.log.filter((m) => m.name !== 'toast' && m.name !== 'chunk' && secrets.some((id) => JSON.stringify(m.data).includes(id))).map((m) => `${m.name} ${JSON.stringify(m.data).slice(0, 300)}`)).toEqual([]);
  expect(spy.entities.has(chest.id) || spy.entities.has(c.id)).toBe(false);
  expect(spy.log.some((m) => m.name === 'home.room' && (m.data as { room?: unknown }).room)).toBe(false);
});

test('whoever tries the tiles of a closed room, or numbers, learns nothing of what it holds', async () => {
  const { c, x, y } = await settler();
  await house(c, x, y, 7, 5);
  const inside = [await put(c, 'plank-chest', x + 5, y + 1), await put(c, 'paraffin-lamp', x + 5, y + 3), await put(c, 'writing-slope', x + 1, y + 1)];
  await go(c, x + 3, y + 2);
  const spy = await guest({ x: x + 3, y: y + 6 });
  const own = await put(spy, 'plank-chest', x + 3, y + 7);
  const answers = new Map<string, string[]>();
  const tries = async (what: string, send: () => void): Promise<void> => {
    send();
    answers.set(what, [...(answers.get(what) ?? []), await toast(spy)]);
  };
  for (let dy = 1; dy < 4; dy++) for (let dx = 1; dx < 6; dx++) await tries('tiles', () => spy.send('home.move', { entity: own.id, x: x + dx, y: y + dy, rot: 0 }));
  expect(new Set(answers.get('tiles'))).toEqual(new Set(['home.no.unseen']));
  // By a plan too, which says why its first piece has no place.
  spy.send('home.edit', { on: true });
  await spy.next('home.plans');
  spy.send('home.plan.save', { name: 'Coffre', x: x + 3, y: y + 7, w: 1, h: 1 });
  const { list } = await spy.next('home.plans');
  await spy.next('toast');
  for (const [dx, dy] of [[3, 2], [5, 1], [2, 2]] as const) await tries('plan', () => spy.send('home.plan.apply', { plan: list[0]!.id, x: x + dx, y: y + dy, rot: 0 }));
  expect(new Set(answers.get('plan'))).toEqual(new Set(['home.no.unseen']));
  for (const id of [...inside.map((e) => e.id), c.id, 4_000_000_000]) {
    await tries('move', () => spy.send('home.move', { entity: id, x: x + 3, y: y + 8, rot: 0 }));
    await tries('notes', () => spy.send('home.notes', { entity: id }));
    await tries('toggle', () => spy.send('build.toggle', { entity: id, on: true }));
  }
  for (const what of ['move', 'notes', 'toggle']) expect(new Set(answers.get(what)).size, what).toBe(1);
  // At home, one lays what one likes where one likes, from the street too.
  await go(c, x + 3, y + 6);
  c.send('home.move', { entity: inside[0]!.id, x: x + 4, y: y + 1, rot: 0 });
  expect(await toast(c)).toBe('error.gone');
  const mine = await put(c, 'milking-stool', x + 5, y + 6);
  c.send('home.move', { entity: mine.id, x: x + 4, y: y + 1, rot: 0 });
  await c.until('carried in', () => one(x + 4, y + 1, 'milking-stool'));
});

test('the way down stays while there is a stair: its roof does not come off, and a raid locks nobody in upstairs', async () => {
  const { c, x, y } = await settler();
  await house(c, x, y, 5, 5);
  const stair = await put(c, 'plank-stair', x + 3, y + 1);
  const steps = (): number | undefined => world().tile(x + 3, y + 1, 1)?.object;
  await c.until('steps', () => steps() === object('steps-down'));
  c.send('climb', { x: x + 3, y: y + 1 });
  await c.until('upstairs', () => c.pos.level === 1);
  await go(c, x + 1, y + 3, 1);
  const other = await guest({ x: x + 2, y: y + 2 });
  world().set(stair, { build: { ...stair.comps.build!, owner: other.id } });
  const roof = one(x + 3, y + 1, 'thatch-roof')!;
  world().set(roof, { build: { ...roof.comps.build!, owner: other.id } });
  other.send('build.remove', { entity: roof.id });
  expect(await toast(other)).toBe('home.no.stairUnder');
  game.cores[0]!.emit('structure.destroyed', { entity: roof.id, structure: 'thatch-roof' });
  await settle(200);
  expect([world().tile(x + 3, y + 1, 1)?.ground, steps()]).toEqual([ground('plank-floor'), object('steps-down')]);
  await put(other, 'thatch-roof', x + 3, y + 1);
  await go(c, x + 3, y + 1, 1);
  c.send('climb', { x: x + 3, y: y + 1 });
  await c.until('down', () => c.pos.level === 0);
  // Everything burns but the corner where he stands: he comes down with it.
  await go(c, x + 1, y + 3, 1);
  game.cores[0]!.emit('structure.destroyed', { entity: stair.id, structure: 'plank-stair' });
  for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 5; dx++) game.cores[0]!.emit('structure.destroyed', { entity: one(x + dx, y + dy, 'thatch-roof')!.id, structure: 'thatch-roof' });
  await c.until('on the ground', () => c.pos.level === 0);
});

test('a stair and a hatch that were taken down go back where they were, by undoing as by hand', async () => {
  const { c, x, y } = await settler();
  await house(c, x, y, 5, 5);
  const hatch = await put(c, 'cellar-hatch', x + 1, y + 1);
  await c.until('dug', () => world().zones.get(zoneIdAt(x, y))!.changes.get(tileKey(x + 1, y + 1, -1))?.object === object('steps-up'));
  c.send('climb', { x: x + 1, y: y + 1 });
  await c.until('in the cellar', () => c.pos.level === -1);
  c.send('climb', { x: x + 1, y: y + 1 });
  await c.until('back', () => c.pos.level === 0);
  const stair = await put(c, 'plank-stair', x + 3, y + 1);
  await c.until('steps', () => world().tile(x + 3, y + 1, 1)?.object === object('steps-down'));
  c.send('home.edit', { on: true });
  for (const [e, key, dx] of [[stair, 'plank-stair', 3], [hatch, 'cellar-hatch', 1]] as const) {
    c.send('build.remove', { entity: e.id });
    await c.until('gone', () => !one(x + dx, y + 1, key));
    c.send('home.undo', {});
    const back = await c.until('undone', () => one(x + dx, y + 1, key));
    c.send('build.remove', { entity: back.id });
    await c.until('gone again', () => !one(x + dx, y + 1, key));
    await put(c, key, x + dx, y + 1);
  }
});

test('who looks through the window takes nothing off the floor; a guest who arranges carries nothing off the land', async () => {
  const { c, x, y } = await settler();
  await house(c, x, y, 5, 5);
  c.send('build.remove', { entity: one(x + 2, y + 4, 'plank-wall')!.id });
  await c.until('a hole', () => !one(x + 2, y + 4, 'plank-wall'));
  await put(c, 'shutter-window', x + 2, y + 4);
  give(c, 'parquet', 3);
  const tiles = [1, 2, 3].map((dy) => ({ x: x + 2, y: y + dy }));
  c.send('home.cover', { item: item('parquet'), tiles });
  await c.until('laid', () => world().tile(x + 2, y + 3, 0)?.ground === ground('parquet'));
  const other = await guest({ x: x + 2, y: y + 5 });
  give(other, 'plank-floor');
  for (const what of [0, item('plank-floor')]) {
    other.send('home.cover', { item: what, tiles: [tiles[2]!] });
    expect(['home.no.right', 'error.tooFar']).toContain(await toast(other));
  }
  // Inside, with his hands, it is still not his.
  await go(other, x + 2, y + 2);
  other.send('home.cover', { item: 0, tiles });
  expect(await toast(other)).toBe('home.no.right');
  expect([has(other, 'parquet'), has(other, 'plank-floor'), world().tile(x + 2, y + 3, 0)?.ground]).toEqual([0, 1, ground('parquet')]);

  const claim = await put(c, 'claim-post', x + 2, y - 1).catch(() => undefined) ?? await (async () => {
    await go(c, x + 2, y - 2);
    return put(c, 'claim-post', x + 2, y - 1);
  })();
  const { radius } = content.structures.need('claim-post').claim!;
  await go(c, x + 2, y - 2);
  await go(other, x + 3, y - 2);
  c.send('home.rights', { claim: claim.id, who: { t: 'player', id: other.id }, rights: HOME_RIGHT.decorate });
  await c.next('home.rights', (d) => d.list.length === 1);
  expect((await other.next('home.room', (d) => (d.rights & HOME_RIGHT.decorate) !== 0)).rights & HOME_RIGHT.store).toBe(0);
  await go(c, x + 2 + radius - 2, y - 2);
  const chest = await put(c, 'plank-chest', x + 2 + radius - 1, y - 1);
  await go(other, x + 2 + radius - 1, y - 2);
  while (other.log.some((m) => m.name === 'toast')) await other.next('toast');
  other.send('home.move', { entity: chest.id, x: x + 2 + radius + 3, y: y - 1, rot: 0 });
  expect(await toast(other)).toBe('home.no.leaves');
  other.send('home.move', { entity: chest.id, x: x + 2 + radius - 2, y: y - 1, rot: 0 });
  await c.until('within the land', () => Math.floor(chest.pos.x) === x + 2 + radius - 2);
  // His owner may.
  await go(c, x + 2 + radius - 1, y - 2);
  c.send('home.move', { entity: chest.id, x: x + 2 + radius + 3, y: y - 1, rot: 0 });
  await c.until('out', () => Math.floor(chest.pos.x) === x + 2 + radius + 3);
});

test('walls and roofs go up by the row, in one step, and stop where the bag does', async () => {
  const { c, x, y } = await settler();
  await go(c, x + 2, y + 2);
  c.send('home.edit', { on: true });
  await c.next('home.edit', (d) => d.on);
  await put(c, 'plank-door', x + 1, y + 4);
  await c.next('home.edit', (d) => d.undo === 1);
  const ring = Array.from({ length: 25 }, (_, i) => ({ x: x + (i % 5), y: y + Math.floor(i / 5) })).filter((t) => t.x === x || t.y === y || t.x === x + 4 || t.y === y + 4);
  const pay = (key: string, n: number): void => content.structures.need(key).cost.forEach((k) => give(c, k.item, k.qty * n));
  pay('plank-wall', 10);
  c.send('home.build', { structure: structure('plank-wall'), rot: 0, tiles: ring });
  expect(await toast(c)).toBe('home.no.short');
  await c.next('home.edit', (d) => d.undo === 2);
  const walls = (): number => ring.filter((t) => one(t.x, t.y, 'plank-wall')).length;
  expect(walls()).toBe(10);
  pay('plank-wall', 20);
  // The door stands where a wall would: there, it is closed already.
  c.send('home.build', { structure: structure('plank-wall'), rot: 0, tiles: ring });
  await c.next('home.edit', (d) => d.undo === 3);
  expect([walls(), one(x + 1, y + 4, 'plank-door') !== undefined]).toEqual([15, true]);
  pay('thatch-roof', 25);
  // From the middle out: what rests on nothing yet waits for its neighbour.
  c.send('home.build', { structure: structure('thatch-roof'), rot: 0, tiles: [12, 11, 13, ...Array.from({ length: 25 }, (_, i) => i).filter((i) => i < 11 || i > 13)].map((i) => ({ x: x + (i % 5), y: y + Math.floor(i / 5) })) });
  await c.next('home.edit', (d) => d.undo === 4);
  const roofs = (): number => Array.from({ length: 25 }, (_, i) => one(x + (i % 5), y + Math.floor(i / 5), 'thatch-roof')).filter(Boolean).length;
  expect(roofs()).toBe(25);
  c.send('home.undo', {});
  await c.until('no roof', () => roofs() === 0);
  c.send('home.undo', {});
  await c.until('ten walls', () => walls() === 10);
  // The desk is a set of its own for lot D, which looks for a mast around it.
  const desk = await put(c, 'radio-desk', x + 1, y + 1);
  await c.until('on the air', () => desk.comps.node?.role === 'station');
});

test('a window lets the neighbour look in; drawn curtains stop him, parted they let him look again', async () => {
  const { c, x, y } = await settler();
  await house(c, x, y, 5, 5);
  const chest = await put(c, 'plank-chest', x + 3, y + 2);
  c.send('build.remove', { entity: one(x + 3, y + 4, 'plank-wall')!.id });
  await c.until('a hole', () => !one(x + 3, y + 4, 'plank-wall'));
  await put(c, 'shutter-window', x + 3, y + 4);
  // Right behind the glass: from there the line of sight does not touch the walls.
  await go(c, x + 3, y + 3);
  const spy = await guest({ x: x + 3, y: y + 6 });
  await spy.until('the chest', () => spy.entities.has(chest.id) && spy.entities.has(c.id));
  const curtain = await put(c, 'linen-curtains', x + 3, y + 4);
  await spy.until('nothing more', () => !spy.entities.has(chest.id) && !spy.entities.has(c.id));
  c.send('build.toggle', { entity: curtain.id, on: true });
  await spy.until('the chest again', () => spy.entities.has(chest.id));
});

test('a plan copies a house of two floors, elsewhere, turned, with what the bag holds, and goes back in one step', async () => {
  const { c, x, y } = await settler();
  await house(c, x, y, 5, 4);
  await put(c, 'plank-stair', x + 3, y + 1);
  c.send('climb', { x: x + 3, y: y + 1 });
  await c.until('upstairs', () => c.pos.level === 1);
  await put(c, 'plank-chest', x + 1, y + 1);
  c.send('climb', { x: x + 3, y: y + 1 });
  await c.until('down', () => c.pos.level === 0);
  await put(c, 'claim-post', x + 2, y + 5).catch(() => undefined);
  c.send('home.edit', { on: true });
  await c.next('home.plans');
  c.send('home.plan.save', { name: 'Maison', x, y, w: 5, h: 4 });
  const { list } = await c.next('home.plans');
  expect(list[0]).toMatchObject({ name: 'Maison', w: 5, h: 4 });
  // On paper, it is shown to its author before it is built.
  c.send('home.plan.look', { plan: list[0]!.id });
  const drawn = await c.next('home.plan');
  expect([drawn.plan, drawn.pieces.length, drawn.pieces.filter((p) => p.level === 1).length]).toEqual([list[0]!.id, 36, 1]);
  expect(drawn.pieces).toContainEqual({ def: structure('plank-stair'), x: 3, y: 1, level: 0, rot: 0 });
  const roofs = 20;
  expect(list[0]!.cost.find((g) => g.item === item('reed'))!.qty).toBe(roofs * 6);
  // The bag first misses a stair, hence the floor: the rest stands.
  await go(c, x + 12, y + 8);
  const enough = (key: string, n = 1): void => content.structures.need(key).cost.forEach((k) => give(c, k.item, k.qty * n));
  enough('plank-wall', 13);
  enough('plank-door');
  enough('thatch-roof', 20);
  c.send('home.plan.apply', { plan: list[0]!.id, x: x + 10, y: y + 5, rot: 1 });
  const told = (await c.next('toast', (t) => t.text.key.startsWith('home.plan.p'))).text;
  expect(told.key).toBe('home.plan.part');
  // What is short has a name: nobody guesses.
  const short = content.structures.need('plank-stair').cost.toSorted((a, b) => b.qty - a.qty)[0]!;
  expect(Object.fromEntries(told.params.map((p) => [p.key, p.value.v]))).toMatchObject({ n: 34, left: 2, item: item(short.item) });
  enough('plank-stair');
  enough('plank-chest');
  c.send('home.plan.apply', { plan: list[0]!.id, x: x + 10, y: y + 5, rot: 1 });
  await c.next('toast', (t) => t.text.key === 'home.plan.built');
  // Turned to the right: what was in the north west is in the north east.
  expect(one(x + 12, y + 6, 'plank-chest', 1)).toBeDefined();
  expect(one(x + 12, y + 8, 'plank-stair')).toBeDefined();
  const built = world().entities.size;
  c.send('home.undo', {});
  await c.until('two less', () => world().entities.size <= built - 2);
  c.send('home.undo', {});
  await c.until('lawn again', () => at(x + 10, y + 5).length === 0);
});

test('what is no part of a house keeps the rule of lot G when one goes back or carries: crops, land, cables', async () => {
  const { c, x, y } = await settler();
  await go(c, x, y);
  const claim = await put(c, 'claim-post', x - 1, y - 2);
  c.send('home.edit', { on: true });
  await c.next('home.edit', (d) => d.on);
  c.send('build.remove', { entity: claim.id });
  await c.until('no land', () => !world().entities.has(claim.id));
  c.send('home.undo', {});
  expect(await toast(c)).toBe('home.no.undo');
  const crop = await put(c, CROP, x + 1, y + 1);
  c.send('build.remove', { entity: crop.id });
  await c.until('dug up', () => !world().entities.has(crop.id));
  world().setTile({ x: x + 1, y: y + 1, level: 0, ground: ground('cement-floor'), object: 0 });
  give(c, CROP.replace('-crop', ''));
  await c.next('home.edit', (d) => d.undo === 2);
  c.send('home.undo', {});
  expect(await toast(c)).toMatch(/^build\.no\.(soil|sky)$/);

  const links = (e: Ent): number[] => (e.data['g-survival'] as { links?: number[] }).links ?? [];
  const source = await put(c, 'solar-panel', x + 1, y - 2);
  const lamp = await put(c, LAMP, x + 1, y);
  expect([links(source), links(lamp)]).toEqual([[lamp.id], [source.id]]);
  for (let dx = 5; dx <= 5 + WIRE_TILES; dx += 5) {
    await go(c, x + dx - 1, y - 1);
    c.send('home.move', { entity: lamp.id, x: x + dx, y, rot: 0 });
    await c.until('carried', () => Math.floor(lamp.pos.x) === x + dx);
  }
  expect([links(source), links(lamp)]).toEqual([[], []]);
});

test('a wide plan goes back whole from where it was laid', async () => {
  const { c, x, y } = await settler();
  c.send('home.edit', { on: true });
  const pieces = Array.from({ length: 24 }, (_, i) => [structure('plank-wall'), i, 0, 0, 0]);
  for (let dx = 0; dx < 24; dx++) world().setTile({ x: x + dx, y: y + 1, level: 0, ground: ground('meadow'), object: 0 });
  await game.cores[0]!.db.query('INSERT INTO home_plans (id, player_id, name, plan) VALUES ($1, $1, $2, $3)', [c.id, 'Mur', JSON.stringify({ w: 24, h: 1, pieces, floors: [] })]);
  content.structures.need('plank-wall').cost.forEach((k) => give(c, k.item, k.qty * 24));
  await go(c, x, y);
  c.send('home.plan.apply', { plan: c.id, x, y: y + 1, rot: 0 });
  const walls = (): number => Array.from({ length: 24 }, (_, i) => one(x + i, y + 1, 'plank-wall')).filter(Boolean).length;
  await c.until('a long wall', () => walls() === 24);
  await c.next('home.edit', (d) => d.undo === 1);
  c.send('home.undo', {});
  await c.until('lawn again', () => walls() === 0);
});

test('warmth, light and people make a room, and the sleeper knows it; a planter gives again, a frame tells', async () => {
  const { c, x, y } = await settler();
  await c.command('weather', 'clear', 0);
  await house(c, x, y, 6, 5);
  const bare = (await c.next('home.room', (d) => d.room?.tiles === 12)).room!;
  const pick = (use: string, more: (s: (typeof content.structures.list)[number]) => boolean = () => true) => content.structures.list.find((s) => s.furniture?.use === use && !s.power && more(s))!.key;
  const stove = await put(c, pick('heat', (s) => s.size.w === 1), x + 1, y + 1);
  await put(c, pick('sleep'), x + 2, y + 1);
  // Lit by who builds it, and fed by hand since: lot G keeps the fire.
  await c.until('lit', () => stove.comps.power?.on);
  const cosy = (await c.next('home.room', (d) => (d.room?.comfort ?? 0) > bare.comfort + 15)).room!;
  expect(cosy.celsius).toBeGreaterThan(bare.celsius);
  // A flame is lit by the hand that sets it down, and says so.
  const lamp = await put(c, 'paraffin-lamp', x + 4, y + 3);
  expect(lamp.comps.power).toEqual({ on: true, supplied: true });
  const planter = await put(c, pick('grow'), x + 4, y + 1);
  c.send('build.toggle', { entity: planter.id, on: true });
  expect(await toast(c)).toBe('home.no.ripe');
  await c.command('clock', 1, 60 * 24);
  await settle(300);
  c.send('build.toggle', { entity: planter.id, on: true });
  await c.until('picked', () => planter.comps.stage === 0);
  const frame = await put(c, pick('display', (s) => !s.solid), x + 2, y);
  c.send('home.display', { entity: frame.id, display: { t: 'text', v: 'Ici on répond toujours.' } });
  await c.until('framed', () => c.entities.get(frame.id)?.comps.display?.t === 'text');
  c.send('home.display', { entity: frame.id, display: { t: 'trophy', boss: content.mobs.list[0]!.id } });
  expect(await toast(c)).toBe('home.no.yours');
  c.send('home.note', { entity: frame.id, text: 'Merci pour la soupe' });
  expect((await c.next('home.notes')).notes[0]!.text).toBe('Merci pour la soupe');
});

test('a house, its floor, its coverings and its rights are still there after a crash', async () => {
  const { c, x, y } = await settler();
  await put(c, 'claim-post', x - 2, y - 1);
  await house(c, x, y, 5, 5);
  await put(c, 'plank-stair', x + 3, y + 1);
  // A ruin of one storey beside it, roofed by the map itself: its stair opens a floor too, and keeps it.
  for (let dy = 0; dy < 3; dy++) for (let dx = 8; dx < 11; dx++) world().setTile({ x: x + dx, y: y + dy, level: 0, ground: ground('floorboards'), object: 0 });
  await go(c, x + 8, y + 1);
  await put(c, 'plank-stair', x + 9, y + 1);
  const attic = (): unknown[] => [[9, 1], [10, 2]].map(([dx, dy]) => world().zones.get(zoneIdAt(x, y))!.changes.get(tileKey(x + dx!, y + dy!, 1))?.ground);
  await c.until('an attic', () => attic().every((g) => g === ground('plank-floor')));
  await go(c, x + 2, y + 2);
  give(c, 'parquet', 2);
  c.send('home.cover', { item: item('parquet'), tiles: [{ x: x + 1, y: y + 1 }] });
  await c.until('laid', () => world().tile(x + 1, y + 1, 0)?.ground === ground('parquet'));
  await settle(1500);
  const { token } = c;
  await c.close();
  await game.cores[0]!.stop();
  await game.start(0);
  const back = await TestClient.resume(game.ports[0]!, token);
  clients.push(back);
  await back.until('house', () => one(x, y, 'plank-wall'));
  expect(world().tile(x + 1, y + 1, 0)?.ground).toBe(ground('parquet'));
  expect(world().zones.get(zoneIdAt(x, y))!.changes.get(tileKey(x + 1, y + 1, 1))?.ground).toBe(ground('plank-floor'));
  // Longer than it takes to drop a floor that nothing holds.
  await settle(3600);
  expect(attic()).toEqual([ground('plank-floor'), ground('plank-floor')]);
  expect(world().zones.get(zoneIdAt(x, y))!.changes.get(tileKey(x + 9, y + 1, 1))?.object).toBe(object('steps-down'));
  back.send('home.cover', { item: 0, tiles: [{ x: x + 1, y: y + 1 }] });
  await back.until('taken up', () => world().tile(x + 1, y + 1, 0)?.ground === ground('meadow'));
  expect(has(back, 'parquet')).toBe(2);
});
