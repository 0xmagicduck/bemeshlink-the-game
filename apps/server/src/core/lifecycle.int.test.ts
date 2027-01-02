import { content } from '@bml/content';
import { FLAG, type ItemStack, type Pos, ZONE_TILES, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { createContext } from './context.ts';
import type { Core } from './core.ts';
import { Fenced } from './persist.ts';
import { type Game, TestClient, startGame } from './testing.ts';
import type { Ent } from './world.ts';

/** A service of this test alone: the real ones belong to their lots. */
const SPARE = 'spare' as 'economy';

/** Arrivals, departures and deaths of players, services and processes, each at its worst moment. */
const stone = content.items.need('stone').id;
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const liege = lonLatToTile({ lon: 5.57, lat: 50.63 });
const corner = zoneOf(zoneIdAt(liege.x, liege.y));
/** In the gallery that crosses from process 0 to process 1: see the generator. */
const border: Pos = { x: (corner.x - (corner.x % 2) + 1) * ZONE_TILES, y: (corner.y + 0.5) * ZONE_TILES + 0.5, level: -1 };
const off = (dx: number): Pos => ({ ...border, x: border.x + dx });

const join = async (game: Game, process: number, at: Pos): Promise<TestClient> => {
  const c = await TestClient.guest(game.ports[process]!, at);
  await c.command('tp', at.x, at.y, at.level);
  await c.until('level', () => c.pos.level === at.level);
  return c;
};
/** Like `resume`, without waiting for the world. */
const knock = async (port: number, token: string): Promise<TestClient> => {
  const c = new TestClient(port);
  await c.hello();
  c.token = token;
  c.send('session.resume', { token });
  return c;
};
/** Every connection taken by the core for a transaction comes late. */
function slowDown(core: Core, ms: number): () => void {
  const { db } = core;
  const connect = db.connect.bind(db) as (...args: unknown[]) => unknown;
  db.connect = ((...args: unknown[]) => (args.length ? connect(...args) : pause(ms).then(() => connect()))) as typeof db.connect;
  return () => void (db.connect = connect as typeof db.connect);
}
const drops = (core: Core): { count: number } => {
  const seen = { count: 0 };
  createContext(core, 'i-clans').onReset(() => void seen.count++);
  return seen;
};
const heldBy = (core: Core, player: number): number => core.inventory.api.count(core.world.players.get(player)!, stone);

let one: Game;
let core: Core;
beforeAll(async () => {
  one = await startGame('lifecycle', 1, { BML_LINGER_MS: '600', BML_ZONE_IDLE_MS: '600000' });
  core = one.cores[0]!;
});
afterAll(() => one.stop());

test('mail waits until the service has loaded, then counts once', async () => {
  const ctx = createContext(core, 'i-clans');
  let treasury: number | undefined;
  // names of no lot: a real one has its own handler
  ctx.onMail('probe' as 'treasury', (_to, { stacks }) => void (treasury! += stacks[0]!.qty));
  ctx.mail({ service: 'probe' as 'clans' }, 'probe' as 'treasury', { clan: 1, player: 1, stacks: [{ item: stone, qty: 99 }] });
  await core.persistence.flush();
  core.services.define('probe' as 'clans', { methods: {}, stop: () => void (treasury = undefined), start: () => pause(1200).then(() => void (treasury = 0)) });
  const c = await join(one, 0, off(-20));
  await c.until('deposit', () => treasury === 99);
  await core.persistence.flush();
  expect((await core.db.query("SELECT 1 FROM mail WHERE type = 'probe'")).rowCount).toBe(0);
  expect(treasury).toBe(99);
  await c.close();
});

test('taking back an avatar that is being saved does not roll the process back', async () => {
  const [bystander, c] = [await join(one, 0, off(-20)), await join(one, 0, off(-22))];
  const dropped = drops(core);
  await c.close();
  await c.until('away', () => core.world.players.get(c.id)?.online === false);
  const fast = slowDown(core, 1200);
  core.inventory.api.give(core.world.players.get(bystander.id)!, { item: stone, qty: 50 });
  await c.until('leaving', () => !core.world.players.has(c.id));
  const back = await TestClient.resume(one.ports[0]!, c.token);
  fast();
  await back.alive();
  await core.persistence.flush();
  expect([heldBy(core, bystander.id), dropped.count]).toEqual([50, 0]);
  await Promise.all([back.close(), bystander.close()]);
});

test('a page reloaded while its zone loads keeps the second socket alive', async () => {
  const c = await join(one, 0, off(-20));
  await c.close();
  await c.until('gone', () => !core.world.players.has(c.id));
  const { terrainSource } = core;
  await core.db.query('UPDATE players SET x = x + $2 WHERE id = $1', [c.id, 20 * ZONE_TILES]);
  core.terrainSource = async (zone, level) => (await pause(1000), terrainSource(zone, level));
  const first = await knock(one.ports[0]!, c.token);
  await pause(300);
  await first.close();
  const second = await TestClient.resume(one.ports[0]!, c.token);
  core.terrainSource = terrainSource;
  await pause(1000);
  await second.alive(3000);
  await second.close();
});

test.each([
  ['PostgreSQL refuses', 'a\0b'],
  ['cannot be copied', () => 1],
  ['JSON cannot carry', 1n],
])('a value that %s costs the last seconds, not every later save', async (_what, value) => {
  const [bad, other] = [await join(one, 0, off(-20)), await join(one, 0, off(-22))];
  await core.persistence.flush();
  const dropped = drops(core);
  core.world.players.get(bad.id)!.data['i-clans'] = { value };
  core.world.save(core.world.players.get(bad.id)!);
  await expect(core.persistence.flush()).rejects.toBeInstanceOf(Fenced);
  expect(dropped.count).toBe(1);
  await Promise.all([bad, other].map((c) => c.next('welcome')));
  await other.command('give', stone, 6);
  await core.persistence.flush();
  const { rows } = await core.db.query<{ slots: (ItemStack | null)[] }>("SELECT slots FROM containers WHERE owner_kind = 'player' AND owner_id = $1", [String(other.id)]);
  expect(rows.flatMap((r) => r.slots).find((s) => s?.item === stone)?.qty).toBe(6);
  await Promise.all([bad.alive(), other.alive()]);
  await Promise.all([bad.close(), other.close()]);
});

test('a refused teleport brings the player back from the last save', async () => {
  const c = await join(one, 0, off(-20));
  await core.persistence.flush();
  await core.db.query('UPDATE zones SET epoch = epoch + 1 WHERE id = $1', [zoneIdAt(border.x - 20, border.y)]);
  await expect(core.players.teleport(core.world.players.get(c.id)!, off(40 * ZONE_TILES))).rejects.toBeInstanceOf(Fenced);
  await c.next('welcome');
  await c.alive();
  await c.close();
});

test('the inventory refuses what it could not show, and loses nothing of a huge pile', async () => {
  const [c, other] = [await join(one, 0, off(-20)), await join(one, 0, off(-22))];
  const { api } = core.inventory;
  const p = core.world.players.get(c.id)!;
  api.give(p, { item: stone, qty: 1 });
  const slot = api.of(p, 'bag')!.slots.findIndex((s) => s?.item === stone);
  expect(() => api.patch(api.of(p, 'bag')!, slot, { wear: -1 })).toThrow();
  expect(() => api.give(p, { item: stone, qty: 2.5 })).toThrow();
  expect(() => api.resize(p, 'bag', 200)).toThrow();
  const entities = core.world.entities.size;
  for (const slots of [200, [{ item: stone, qty: 70_000 }]]) expect(() => core.spawn({ kind: 'structure', def: 1, pos: p.pos, containers: [{ kind: 'chest', slots }] }, 'i-clans')).toThrow();
  expect(() => core.spawn({ kind: 'item', def: stone, pos: p.pos, comps: { stack: { item: stone, qty: -1 } } }, 'i-clans')).toThrow();
  expect(core.world.entities.size).toBe(entities);
  expect(() => core.mailbox.send({ player: c.id }, 'items', { stacks: [{ item: stone, qty: 0 }], reason: { key: 'x', params: [] } })).toThrow();

  core.mailbox.send({ player: c.id }, 'items', { stacks: [{ item: stone, qty: 140_000 }], reason: { key: 'x', params: [] } });
  await core.persistence.flush();
  const near = (): number => core.world.near(p.pos, 3, 'item').reduce((n, e) => n + (e.comps.stack?.item === stone ? e.comps.stack.qty : 0), 0);
  await c.until('everything', () => heldBy(core, c.id) + near() === 140_001);
  await other.command('give', stone, 5);
  await other.until('still told', () => other.count(stone) === 5);

  const mob = core.spawn({ kind: 'mob', def: 1, pos: p.pos, containers: [{ kind: 'corpse', slots: 4 }] }, 'i-clans')!;
  api.give(mob, { item: stone, qty: 1 });
  await core.persistence.flush();
  expect((await core.db.query('SELECT 1 FROM containers WHERE owner_id = $1', [String(mob.id)])).rowCount).toBe(0);
  core.world.remove(mob);
  await Promise.all([c.close(), other.close()]);
});

test('a player keeps his socket when the process that simulates him stops or is cut off', async () => {
  const game = await startGame('hostgone');
  while (game.cores[0]!.bus.peers.length < 2) await pause(50);
  const c = await join(game, 0, off(20));
  const east = game.cores[1]!;
  await c.until('hosted there', () => east.world.players.has(c.id));
  await c.command('give', stone, 3);
  await east.persistence.flush();
  await east.stop();
  await c.next('welcome', () => true);
  await c.until('back', () => game.cores[0]!.world.players.has(c.id) && c.count(stone) === 3, 20_000);
  await c.alive();
  expect(c.closed).toBe(false);
  await c.close();
  await game.cores[0]!.stop();
});

test('somebody who comes back through a process that has just started is not taken for the client of a dead one', async () => {
  const game = await startGame('newcomer', 1);
  const first = game.cores[0]!;
  const c = await TestClient.guest(game.ports[0]!, liege);
  // The next look at the list of processes is always later than somebody in a hurry.
  const late = vi.spyOn(first.bus, 'heartbeat').mockResolvedValue();
  await game.start(1);
  const back = await TestClient.resume(game.ports[1]!, c.token);
  const p = first.world.players.get(c.id)!;
  expect(p.gateway).toBe(game.cores[1]!.config.id);
  for (let i = 0; i < 30; i++) {
    await pause(50);
    expect(p.online).toBe(true);
  }
  late.mockRestore();
  await back.close();
  await Promise.all(game.cores.map((core) => core.stop()));
});

test('between two processes: reconnection, lost answers, resets and deaths', async () => {
  const game = await startGame('border', 2, { BML_LINGER_MS: '20000' });
  const [west, east] = game.cores as [Core, Core];
  const walker = await join(game, 0, off(-3));
  const watcher = await join(game, 1, off(6));
  const dropped = [drops(west), drops(east)];
  await walker.until('see each other', () => walker.entities.has(watcher.id) && watcher.entities.has(walker.id));

  // A second socket while the avatar is on its way to the other process.
  const fast = slowDown(west, 1200);
  west.inventory.api.give(west.world.players.get(walker.id)!, { item: stone, qty: 50 });
  await walker.walk(off(-0.4)).catch(() => undefined);
  for (let i = 0; i < 40 && !west.world.players.get(walker.id)?.frozen; i++) {
    walker.step(127, 0);
    await pause(50);
  }
  expect(west.world.players.get(walker.id)?.frozen).toBe(true);
  const again = await TestClient.resume(game.ports[0]!, walker.token);
  fast();
  await again.alive();
  await west.persistence.flush();
  expect([heldBy(east, walker.id), dropped.map((d) => d.count)]).toEqual([50, [0, 0]]);

  // A handoff whose answer is lost, retried after the cart has come back.
  const keeper = await join(game, 0, off(-6));
  const cart = west.spawn({ kind: 'vehicle', def: content.vehicles.need('handcart').id, pos: off(-2), containers: [{ kind: 'vehicle', slots: [{ item: stone, qty: 7 }] }] }, 'g-survival')!;
  const owners = (): Core[] => game.cores.filter((g) => g.world.entities.get(cart.id)?.ghost === false);
  const call = west.bus.call.bind(west.bus);
  let attempts = 0;
  west.bus.call = (async (to: string, kind: string, data: unknown, ms?: number) => {
    const answer = await call(to, kind, data, ms);
    if (kind !== 'entity.adopt' || ++attempts > 1) return answer;
    east.players.cross(east.world.entities.get(cart.id)!, off(-2));
    await keeper.until('cart back', () => owners()[0] === west);
    throw new Error('answer lost');
  }) as typeof west.bus.call;
  await keeper.until('handed over', () => west.players.cross(cart, off(2)));
  await keeper.until('tried again', () => attempts === 2);
  west.bus.call = call;
  expect(owners()).toEqual([west]);
  expect(east.world.entities.get(cart.id)?.ghost).toBe(true);

  // What an owner forgets leaves the neighbour too, and a neighbour that forgets is told everything again.
  const mob = west.spawn({ kind: 'mob', def: 1, pos: off(-1) }, 'h-combat')!;
  await watcher.until('see the mob', () => watcher.entities.has(mob.id));
  west.reset('test');
  await watcher.until('no phantom', () => !watcher.entities.has(mob.id));
  await watcher.until('the cart again', () => watcher.entities.has(cart.id));
  await keeper.alive();
  east.reset('test');
  await watcher.next('welcome', () => true);
  await watcher.until('the other side again', () => east.world.foreignChunks.size > 0 && watcher.entities.has(cart.id) && watcher.entities.has(keeper.id));

  // Committed by a process that died before it could say so.
  const lost = west.ids.next();
  await west.db.query("INSERT INTO entities (id, zone_id, kind, def, x, y, level) VALUES ($1, $2, 'vehicle', $3, $4, $5, $6)", [lost, zoneIdAt(border.x - 5, border.y), content.vehicles.need('handcart').id, border.x - 5, border.y, border.level]);
  await west.db.query("INSERT INTO containers (id, owner_kind, owner_id, kind, slots) VALUES ($1, 'entity', $2, 'vehicle', $3)", [west.ids.next(), String(lost), JSON.stringify([{ item: stone, qty: 4 }, null])]);
  await east.stop();
  await keeper.until('recovered', () => keeper.entities.has(lost));
  expect(west.world.entities.get(lost)!.containers[0]!.slots).toEqual([{ item: stone, qty: 4 }, undefined]);
  await Promise.all([again, watcher, keeper, walker].map((c) => c.close()));
  await west.stop();
});

test('giving a lease back slowly does not look like losing it', async () => {
  const game = await startGame('giveback', 1, { BML_ZONE_IDLE_MS: '300' });
  const west = game.cores[0]!;
  const dropped = drops(west);
  const release = west.bus.release.bind(west.bus);
  const given: string[] = [];
  west.bus.release = async (name) => {
    await release(name);
    given.push(name);
    await pause(700);
  };
  let failures = 2;
  west.services.define(SPARE, { methods: {}, stop: () => undefined, start: () => (failures-- > 0 ? Promise.reject(new Error('not yet')) : undefined) });
  const c = await join(game, 0, off(-20));
  const zone = zoneIdAt(border.x - 20, border.y);
  await c.close();
  await c.until('unloaded', () => given.includes(`zone:${zone}`));
  await c.until('service started at last', () => west.services.running().some((s) => s.name === SPARE));
  await pause(1000);
  expect([given.filter((n) => n === `service:${SPARE}`).length, dropped.count]).toEqual([2, 0]);
  await west.zones.ensure(zone);
  expect(west.world.zones.has(zone)).toBe(true);
  await game.stop();
});

test('a service that stops answers nothing it will not save', async () => {
  const game = await startGame('handover');
  const [west, east] = game.cores as [Core, Core];
  let saved = 0;
  for (const at of [west, east]) {
    let n = 0;
    at.services.define(SPARE, {
      start: () => void (n = saved),
      stop: () => void (n = 0),
      methods: { add: () => ({ by: at.config.id, n: ++n }), slow: async () => (await pause(500), ++n) },
      persist: { copy: () => n, write: async (_tx: unknown, copy: number) => void (saved = copy) },
    });
    await vi.waitFor(() => expect(west.services.running().map((s) => s.name)).toContain(SPARE), 5000);
  }
  expect(await east.services.call(SPARE, 'add', null)).toEqual({ by: west.config.id, n: 1 });
  slowDown(west, 1000);
  const slow = east.services.call(SPARE, 'slow', null);
  await pause(200);
  const stopped = west.stop();
  await expect(slow).rejects.toThrow('stopped during the call');
  expect(await east.services.call(SPARE, 'add', null)).toEqual({ by: east.config.id, n: 2 });
  await stopped;
  await east.stop();
});

test('a neighbour that vanishes brings back what was on its way, and nothing that has gone since', async () => {
  const game = await startGame('vanish', 2, { BML_LINGER_MS: '20000' });
  const [west, east] = game.cores as [Core, Core];
  const keeper = await join(game, 1, off(6));
  const [runner, other] = [await join(game, 0, off(-1)), await join(game, 0, off(-6))];
  const handcart = content.vehicles.need('handcart').id;
  const cartIn = (host: Core, at: Pos): Ent => host.spawn({ kind: 'vehicle', def: handcart, pos: at, containers: [{ kind: 'vehicle', slots: [{ item: stone, qty: 7 }] }] }, 'g-survival') as Ent;
  const unload = (cart: Ent): void => {
    east.inventory.drop(cart.pos, cart.containers[0]!.slots.filter((s) => s !== undefined));
    east.world.remove(cart);
  };
  await runner.until('see each other', () => runner.entities.has(keeper.id) && keeper.entities.has(runner.id));

  // He hangs up while he is being saved: his avatar stays for a while on the other side, like anywhere else.
  const fast = slowDown(west, 800);
  for (let i = 0; i < 60 && !west.world.players.get(runner.id)?.frozen; i++) {
    runner.step(127, 0);
    await pause(50);
  }
  expect(west.world.players.get(runner.id)?.frozen).toBe(true);
  await runner.close();
  await keeper.until('arrived', () => east.world.players.has(runner.id));
  fast();
  await pause(1000);
  const avatar = east.world.players.get(runner.id)!;
  expect([avatar.online, avatar.detachedAt > 0, (avatar.comps.flags ?? 0) & FLAG.offline]).toEqual([false, true, FLAG.offline]);

  // Removed while the table that still holds it is being read.
  const first = cartIn(east, off(4));
  await east.persistence.flush();
  const quick = slowDown(east, 500);
  await east.bus.valkey.zadd(east.bus.key('procs'), Date.now() + 700, 'p9-gone');
  await keeper.until('recovery', () => east.world.witness);
  unload(first);
  await keeper.until('recovered', () => !east.world.witness);
  quick();
  expect(east.world.entities.has(first.id)).toBe(false);

  // The sender falls asleep between the save and its message, for longer than its leases.
  const second = cartIn(west, off(-2));
  const call = west.bus.call.bind(west.bus);
  let attempts = 0;
  west.bus.call = (async (to: string, kind: string, data: unknown, ms?: number) => {
    if (kind === 'entity.adopt' && ++attempts === 1) {
      west.zones.stop();
      await keeper.until('brought back', () => east.world.entities.get(second.id)?.ghost === false);
      unload(east.world.entities.get(second.id)!);
    }
    return call(to, kind, data, ms);
  }) as typeof west.bus.call;
  await keeper.until('handed over', () => west.players.cross(second, off(2)));
  await keeper.until('refused', () => attempts > 0 && !west.world.entities.has(second.id));
  await pause(500);
  expect([attempts, east.world.entities.has(second.id)]).toEqual([1, false]);
  expect(east.world.near(off(3), 4, 'item').reduce((n, e) => n + e.comps.stack!.qty, 0)).toBe(14);
  await keeper.alive();
  await Promise.all([keeper.close(), other.close()]);
  await game.stop();
});
