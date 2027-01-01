import { content } from '@bml/content';
import { HOME_RIGHT, type Vec, ZONE_TILES, lonLatToTile, tileKey, zoneIdAt, zoneOf } from '@bml/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Ent, PlayerEnt } from '../../core/world.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';

/** Homes, played by clients without a screen. The stand-in of lot G builds while it is not there. */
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
const toast = async (c: TestClient): Promise<string> => (await c.next('toast')).text.key;
const go = async (c: TestClient, x: number, y: number, level = 0): Promise<void> => {
  world().place(me(c), { x: x + 0.5, y: y + 0.5, level });
  me(c).reset = true;
  await c.until('there', () => c.pos.level === level && Math.hypot(c.pos.x - x - 0.5, c.pos.y - y - 0.5) < 0.6);
};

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
  await go(c, where.x, where.y);
  return c;
}
async function put(c: TestClient, key: string, x: number, y: number, rot = 0): Promise<Ent> {
  const level = c.pos.level;
  const piece = content.items.list.find((i) => i.places === key);
  for (const { item: i, qty } of piece ? [{ item: piece.key, qty: 1 }] : content.structures.need(key).cost) give(c, i, qty);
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
  expect(await toast(other)).toBe('home.no.right');
  other.send('home.move', { entity: sofa.id, x: x + 2, y: y + 1, rot: 0 });
  expect(await toast(other)).toBe('home.no.right');
  c.send('home.rights', { claim: claim.id, who: { t: 'player', id: other.id }, rights: 15 });
  await c.next('home.rights', (d) => d.list[0]?.rights === 15);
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
  const roofs = 20;
  expect(list[0]!.cost.find((g) => g.item === item('reed'))!.qty).toBe(roofs * 6);
  // The bag first misses a stair, hence the floor: the rest stands.
  await go(c, x + 12, y + 8);
  const enough = (key: string, n = 1): void => content.structures.need(key).cost.forEach((k) => give(c, k.item, k.qty * n));
  enough('plank-wall', 13);
  enough('plank-door');
  enough('thatch-roof', 20);
  c.send('home.plan.apply', { plan: list[0]!.id, x: x + 10, y: y + 5, rot: 1 });
  expect((await c.next('toast', (t) => t.text.key.startsWith('home.plan.p'))).text.params.map((p) => p.value)).toEqual([{ t: 'number', v: 34 }, { t: 'number', v: 2 }]);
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

test('warmth, light and people make a room, and the sleeper knows it; a planter gives again, a frame tells', async () => {
  const { c, x, y } = await settler();
  await c.command('weather', 'clear', 0);
  await house(c, x, y, 6, 5);
  const bare = (await c.next('home.room', (d) => d.room?.tiles === 12)).room!;
  const pick = (use: string, more: (s: (typeof content.structures.list)[number]) => boolean = () => true) => content.structures.list.find((s) => s.furniture?.use === use && !s.power && more(s))!.key;
  const stove = await put(c, pick('heat', (s) => s.size.w === 1), x + 1, y + 1);
  await put(c, pick('sleep'), x + 2, y + 1);
  c.send('build.toggle', { entity: stove.id, on: true });
  const cosy = (await c.next('home.room', (d) => (d.room?.comfort ?? 0) > bare.comfort + 15)).room!;
  expect(cosy.celsius).toBeGreaterThan(bare.celsius);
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
  back.send('home.cover', { item: 0, tiles: [{ x: x + 1, y: y + 1 }] });
  await back.until('taken up', () => world().tile(x + 1, y + 1, 0)?.ground === ground('meadow'));
  expect(has(back, 'parquet')).toBe(2);
});
