import { content } from '@bml/content';
import { FLAG, type Poi, type Pos, type ServerEvents, type ServerMessageName, type ServerMessages, type Vec, ZONE_TILES, distance, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import { dirOf, paid } from '@bml/shared/rules/h-combat/index';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { createContext } from '../../core/context.ts';
import type { Core } from '../../core/core.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';

/** In the gallery under the plain world: five tiles high, straight, nothing in the way. One place per test. */
let game: Game;
let border: Vec;
let place = 0;
const clients: TestClient[] = [];
const item = (key: string): number => content.items.need(key).id;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const last = <K extends ServerMessageName>(c: TestClient, name: K): ServerMessages[K] | undefined => c.log.findLast((m) => m.name === name)?.data as ServerMessages[K] | undefined;
const all = <K extends ServerMessageName>(c: TestClient, name: K): ServerMessages[K][] => c.log.filter((m) => m.name === name).map((m) => m.data as ServerMessages[K]);

async function join(at: Vec, process = 0): Promise<TestClient> {
  const c = await TestClient.guest(game.ports[process]!, at);
  clients.push(c);
  await c.command('tp', at.x, at.y, -1);
  await c.until('the gallery', () => c.pos.level === -1);
  return c;
}
/** Where nobody has been: the tests of this file never meet. */
const fresh = (): Vec => {
  const n = place++;
  // Every other zone is of the same process.
  return { x: border.x - 60 - 48 * (n % 8) - 2 * ZONE_TILES * Math.floor(n / 8), y: border.y };
};
const core = (process = 0): Core => game.cores[process]!;
const real = (c: TestClient, process = 0) => core(process).world.players.get(c.id)!;
const mobs = (c: TestClient, key: string, radius = 40) => core().world.near(real(c).pos, radius, 'mob').filter((e) => (content.mobs.byId(e.def) ?? content.bosses.byId(e.def))!.key === key);
async function spawn(c: TestClient, key: string, count = 1, dx = 3, dy = 0) {
  const before = new Set(mobs(c, key).map((e) => e.id));
  await c.command('combat.test', 'spawn', key, count, dx, dy);
  return c.until(key, () => {
    const now = mobs(c, key).filter((e) => !before.has(e.id));
    return now.length >= count && now;
  });
}
/** Gives a thing and takes it in hand. */
async function wield(c: TestClient, key: string): Promise<void> {
  const where = () => [...c.containers].flatMap(([id, b]) => (b.kind === 'hotbar' || b.kind === 'bag' ? b.slots.flatMap((s, i) => (s?.item === item(key) ? [{ id, kind: b.kind, slot: i }] : [])) : []))[0];
  await c.command('give', item(key), 1);
  const from = await c.until(key, where);
  const [hotbar, bar] = [...c.containers].find(([, b]) => b.kind === 'hotbar')!;
  const slot = from.kind === 'hotbar' ? from.slot : bar.slots.findIndex((s) => !s);
  if (from.kind === 'bag') c.send('inv.move', { from: { container: from.id, slot: from.slot }, to: { container: hotbar, slot }, qty: 1 });
  c.send('hold', { slot });
  await c.until('in hand', () => real(c)?.comps.held === item(key) || core(1).world.players.get(c.id)?.comps.held === item(key));
}
const give = async (c: TestClient, key: string, qty: number): Promise<void> => {
  const had = c.count(item(key));
  await c.command('give', item(key), qty);
  await c.until(key, () => c.count(item(key)) === had + qty);
};
const face = (c: TestClient, e: { pos: Vec }): number => dirOf(c.pos, e.pos);
const free = (c: TestClient): Promise<string[]> => c.command('combat.test', 'free');
const heard: { name: string; data: unknown }[] = [];
/** What lot I and lot G will say: put in the place of theirs. */
const answers = (name: string, reply: (about: never) => unknown): void => game.cores.forEach((c) => (c.hooks.answers as Map<string, unknown>).set(name, reply));
const publish = (topic: string, key: string | number, value: unknown): void => core().bus.broadcast('replica', { topic, key: String(key), value } as never);

beforeAll(async () => {
  vi.spyOn(console, 'error').mockImplementation((line: string) => void failures.push(line));
  game = await startGame('combat', 2, { BML_LINGER_MS: '300' });
  const brussels = lonLatToTile({ lon: 4.3517, lat: 50.8466 });
  const { x, y } = zoneOf(zoneIdAt(brussels.x, brussels.y));
  border = { x: ((x % 2 ? x + 1 : x) + 1) * ZONE_TILES, y: (y + 0.5) * ZONE_TILES + 0.5 };
  for (const c of game.cores) {
    const ctx = createContext(c, 'g-survival');
    for (const name of ['player.died', 'mob.killed', 'structure.destroyed', 'item.gained', 'goods.moved', 'attack.made'] satisfies (keyof ServerEvents)[]) ctx.events.on(name, (data) => void heard.push({ name, data }));
  }
});
const failures: string[] = [];
beforeEach(() => void (heard.length = failures.length = 0));
afterAll(async () => {
  await Promise.all(clients.map((c) => c.close()));
  await game.stop();
});

test('a hunt: the blow lands, the body holds its loot, and gives it once without taking anything', async () => {
  const c = await join(fresh());
  await wield(c, 'sabre');
  const [sheep] = await spawn(c, 'feral-sheep', 1, 1.2);
  let learnt = 0;
  createContext(core(), 'g-survival').onEffect('xp', (e, { skill, amount }) => void (learnt += e.id === c.id && skill === 'melee' ? amount : 0));
  const hp = content.mobs.need('feral-sheep').hp;
  // It runs away: on a slow machine a blow may miss.
  for (let n = 0; n < 15 && core().world.entities.has(sheep!.id); n++) {
    c.send('attack.melee', { dir: face(c, sheep!) });
    await wait(850);
    if (distance(real(c).pos, sheep!.pos) > 1.6) await c.walk({ x: sheep!.pos.x - 1, y: sheep!.pos.y });
  }
  expect(core().world.entities.has(sheep!.id)).toBe(false);
  const hits = all(c, 'combat.hit').filter((h) => h.target === sheep!.id);
  expect(hits.reduce((n, h) => n + h.amount, 0)).toBeGreaterThanOrEqual(hp);
  expect(hits.at(-1)!.lethal).toBe(true);
  // The last blow teaches as well.
  expect(learnt).toBeGreaterThanOrEqual(content.mobs.need('feral-sheep').xp - 1);
  expect(heard.filter((h) => h.name === 'mob.killed')).toMatchObject([{ data: { mob: 'feral-sheep', boss: false, killer: c.id } }]);

  const body = await c.until('a body', () => [...c.entities].find(([, e]) => e.kind === 'corpse')?.[0]);
  await c.walk({ x: core().world.entities.get(body)!.pos.x - 1, y: border.y });
  c.send('container.open', { entity: body });
  const [id, box] = await c.until('open', () => [...c.containers].find(([, b]) => b.kind === 'corpse'));
  const from = box.slots.findIndex(Boolean);
  const bag = [...c.containers].find(([, b]) => b.kind === 'bag')![0];
  const loot = box.slots[from]!;
  c.send('inv.move', { from: { container: id, slot: from }, to: { container: bag, slot: 15 }, qty: loot.qty });
  await c.until('mine', () => c.containers.get(bag)!.slots[15]?.item === loot.item);
  expect(heard.find((h) => h.name === 'item.gained')?.data).toMatchObject({ player: c.id, qty: loot.qty, how: 'loot' });
  c.send('inv.move', { from: { container: bag, slot: 15 }, to: { container: id, slot: from }, qty: loot.qty });
  await c.next('toast', (t) => t.text.key === 'error.cannotMove');
  expect(c.containers.get(bag)!.slots[15]?.item).toBe(loot.item);
});

test('a forged client gains nothing: cooldown, range, direction, walls, empty weapon, no weapon', async () => {
  const at = fresh();
  const c = await join(at);
  await wield(c, 'club');
  // Too heavy to be pushed out of reach by the first blow.
  const [bear] = await spawn(c, 'old-tusker', 1, 2);
  const hits = (): number => all(c, 'combat.hit').filter((h) => h.target === bear!.id).length;
  // Twenty blows in a tenth of a second.
  for (let n = 0; n < 20; n++) c.send('attack.melee', { dir: face(c, bear!) });
  await wait(600);
  expect(hits()).toBe(1);
  await c.command('combat.test', 'clear');

  const [far] = await spawn(c, 'feral-sheep', 1, 3.2);
  await wait(900);
  core().world.place(far!, { x: real(c).pos.x + 3.2, y: border.y, level: -1 });
  c.send('attack.melee', { dir: 0 });
  await wait(1000);
  core().world.place(far!, { x: real(c).pos.x + 1, y: border.y, level: -1 });
  c.send('attack.melee', { dir: 128 });
  await wait(300);
  expect(all(c, 'combat.hit').filter((h) => h.target === far!.id)).toEqual([]);

  // A bow: none in hand, then no arrow, then one arrow for ten shots.
  c.send('attack.ranged', { dir: 0 });
  await wield(c, 'hunting-bow');
  c.log.length = 0;
  c.send('attack.ranged', { dir: 0 });
  expect((await c.next('combat.refused')).text.key).toBe('combat.noAmmo');
  expect(all(c, 'effect').filter((e) => e.key.startsWith('shot.'))).toEqual([]);
  await give(c, 'flint-arrow', 1);
  for (let n = 0; n < 10; n++) {
    c.send('attack.ranged', { dir: 64 });
    await wait(150);
  }
  expect(all(c, 'effect').filter((e) => e.key.startsWith('shot.'))).toHaveLength(1);
  expect(c.count(item('flint-arrow'))).toBe(0);
});

test('nothing goes through a wall: neither a blade, nor an arrow, nor a blast', async () => {
  const at = fresh();
  const c = await join(at);
  const x = Math.floor(at.x) + 1;
  for (let y = -3; y <= 3; y++) core().world.applyTile({ x, y: Math.floor(at.y) + y, level: -1, ground: content.grounds.need('bedrock').id });
  const [sheep] = await spawn(c, 'feral-sheep', 1, 2);
  const keep = (): void => core().world.place(sheep!, { x: x + 1.5, y: at.y, level: -1 });
  await wield(c, 'boar-spear');
  keep();
  c.send('attack.melee', { dir: 0 });
  await wield(c, 'hunting-bow');
  await give(c, 'iron-arrow', 2);
  await wait(1200);
  keep();
  c.send('reload', {});
  await c.until('loaded', () => last(c, 'combat.ammo')?.loaded === 1);
  c.send('attack.ranged', { dir: 0 });
  await c.until('shot', () => all(c, 'effect').some((e) => e.key.startsWith('shot.')));
  await give(c, 'nail-bomb', 1);
  await wait(1300);
  keep();
  const [box, slot] = [...c.containers].flatMap(([id, b]) => b.slots.flatMap((s, i) => (s?.item === item('nail-bomb') ? [[id, i] as const] : [])))[0]!;
  c.send('inv.useAt', { container: box, slot, x: x + 1, y: Math.floor(at.y) });
  await c.until('the blast', () => all(c, 'effect').some((e) => e.key === 'boom.nail-bomb'));
  await wait(200);
  expect(sheep!.comps.hp!.now).toBe(sheep!.comps.hp!.max);
  // On this side, the one who threw it is hurt.
  expect(all(c, 'combat.hit').filter((h) => h.target === c.id && h.kind === 'explosion')).toHaveLength(1);
});

test('fire stays on its side of a wall, and says nothing of who is behind', async () => {
  const at = fresh();
  const c = await join(at);
  const x = Math.floor(at.x) + 2;
  for (let y = -3; y <= 3; y++) core().world.applyTile({ x, y: Math.floor(at.y) + y, level: -1, ground: content.grounds.need('bedrock').id });
  const [sheep] = await spawn(c, 'feral-sheep', 1, 4);
  const keep = setInterval(() => core().world.place(sheep!, { x: x + 1.2, y: at.y, level: -1 }), 20);
  await give(c, 'fire-bottle', 1);
  const [box, slot] = [...c.containers].flatMap(([id, b]) => b.slots.flatMap((s, i) => (s?.item === item('fire-bottle') ? [[id, i] as const] : [])))[0]!;
  c.send('inv.useAt', { container: box, slot, x: x - 1, y: Math.floor(at.y) });
  await c.until('burns', () => all(c, 'combat.hit').filter((h) => h.target === c.id && h.kind === 'fire').length >= 2).finally(() => clearInterval(keep));
  expect(sheep!.comps.hp!.now).toBe(sheep!.comps.hp!.max);
  expect(all(c, 'combat.hit').filter((h) => h.target === sheep!.id)).toEqual([]);
});

test('a blast does not push those it cannot hurt', async () => {
  const at = fresh();
  const [a, b] = [await join(at), await join({ x: at.x + 5, y: at.y })];
  await give(a, 'nail-bomb', 1);
  const [box, slot] = [...a.containers].flatMap(([id, c]) => c.slots.flatMap((s, i) => (s?.item === item('nail-bomb') ? [[id, i] as const] : [])))[0]!;
  const before = { ...real(b).pos };
  a.send('inv.useAt', { container: box, slot, x: Math.floor(at.x) + 4, y: Math.floor(at.y) });
  expect((await a.next('combat.refused')).text.key).toBe('protection.beginner');
  await wait(300);
  expect(real(b).pos).toEqual(before);
});

test('a strong blow teaches what the beast was worth; a rifle that breaks gives its rounds back', async () => {
  const c = await join(fresh());
  await wield(c, 'titanium-halberd');
  let learnt = 0;
  createContext(core(), 'g-survival').onEffect('xp', (e, { amount }) => void (learnt += e.id === c.id ? amount : 0));
  const [hare] = await spawn(c, 'hare', 1, 1.2);
  core().world.place(hare!, { x: real(c).pos.x + 1, y: real(c).pos.y, level: -1 });
  c.send('attack.melee', { dir: 0 });
  await c.until('dead', () => !core().world.entities.has(hare!.id));
  expect(learnt).toBe(content.mobs.need('hare').xp);

  await wield(c, 'air-rifle');
  const belt = real(c).containers.find((b) => b.kind === 'hotbar')!;
  createContext(core(), 'h-combat').inventory.patch(belt, belt.slots.findIndex((s) => s?.item === item('air-rifle')), { wear: 1, load: 5, ref: item('lead-pellet') });
  await wait(1200);
  c.send('attack.ranged', { dir: 64 });
  await c.until('broken', () => c.count(item('air-rifle')) === 0);
  await c.until('four left', () => c.count(item('lead-pellet')) === 4);
});

test('a beginner cannot be hurt by a player, and loses it with his first blow; nor can one who has just come back', async () => {
  const at = fresh();
  const [a, b] = [await join(at), await join({ x: at.x + 1, y: at.y })];
  const hit = async (from: TestClient, to: TestClient): Promise<void> => {
    from.send('attack.melee', { dir: face(from, to) });
    await wait(950);
  };
  expect(last(a, 'protection')!.beginnerUntil).toBeGreaterThan(Date.now() + 23 * 3_600_000);
  expect(real(a).comps.flags! & FLAG.protected).toBeTruthy();
  await hit(a, b);
  expect(last(a, 'combat.refused')).toMatchObject({ target: b.id, text: { key: 'protection.beginner' } });
  expect(real(b).comps.hp!.now).toBe(100);
  // He touched nobody: his own protection holds.
  expect(real(a).comps.flags! & FLAG.protected).toBeTruthy();

  await free(b);
  await hit(a, b);
  expect(real(b).comps.hp!.now).toBeLessThan(100);
  expect(real(a).comps.flags! & FLAG.protected).toBeFalsy();
  expect(last(a, 'protection')!.beginnerUntil).toBeLessThanOrEqual(Date.now() + 1000);
  const before = real(a).comps.hp!.now;
  await hit(b, a);
  expect(real(a).comps.hp!.now).toBeLessThan(before);

  await b.command('combat.test', 'revive');
  // Nor by a creature.
  createContext(core(), 'h-combat').effect(b.id, 'damage', { amount: 10, kind: 'blade', source: a.id });
  await hit(a, b);
  expect(last(a, 'combat.refused')!.text.key).toBe('protection.invulnerable');
  expect(real(b).comps.hp!.now).toBe(100);
  await hit(b, a);
  await hit(a, b);
  expect(real(b).comps.hp!.now).toBeLessThan(100);
});

test('whoever has just come back is touchable again once he strikes, even a beast; a beginner keeps his first day', async () => {
  const c = await join(fresh());
  const ctx = createContext(core(), 'h-combat');
  const first = last(c, 'protection')!.beginnerUntil;
  createContext(core(), 'g-survival').events.emit('player.respawned', { player: c.id });
  expect(real(c).comps.flags! & FLAG.invulnerable).toBeTruthy();
  const [boar] = await spawn(c, 'old-tusker', 1, 2);
  c.send('attack.melee', { dir: face(c, boar!) });
  await c.next('toast', (t) => t.text.key === 'combat.untouchableLost');
  expect(real(c).comps.flags! & (FLAG.invulnerable | FLAG.protected)).toBe(FLAG.protected);
  expect(last(c, 'protection')!.beginnerUntil).toBe(first);
  ctx.effect(c.id, 'damage', { amount: 5, kind: 'blade', source: boar!.id });
  expect(real(c).comps.hp!.now).toBeLessThan(100);
  await c.command('combat.test', 'clear');
});

test('friends are safe: same clan, allied clan; not a pact that is over', async () => {
  const at = fresh();
  const [a, b] = [await join(at), await join({ x: at.x + 1, y: at.y })];
  await free(a);
  await free(b);
  const member = (c: TestClient, clan: number): void => publish('member', c.id, { clan, role: 0, permissions: 0, rank: 0 });
  const tried = async (): Promise<string | undefined> => {
    a.log.length = 0;
    await wait(950);
    a.send('attack.melee', { dir: face(a, b) });
    await wait(250);
    return last(a, 'combat.refused')?.text.key;
  };
  member(a, 11);
  member(b, 11);
  expect(await tried()).toBe('protection.clan');
  member(b, 12);
  publish('pact', '11:12', { a: 11, b: 12, kind: 'alliance' });
  expect(await tried()).toBe('protection.ally');
  publish('pact', '11:12', { a: 11, b: 12, kind: 'alliance', until: Date.now() - 1 });
  expect(await tried()).toBeUndefined();
  expect(last(a, 'combat.hit')).toMatchObject({ target: b.id });
});

test('a base is only damaged by a clan at war, during the slot, even when its owner is away', async () => {
  const at = fresh();
  const c = await join(at);
  const owner = 987_654;
  const wall = core().spawn({ kind: 'structure', def: content.structures.list.find((s) => s.category === 'wall')!.id, pos: { x: Math.floor(at.x) + 1.5, y: at.y, level: -1 }, comps: { hp: { now: 30, max: 30 }, build: { rot: 0, tier: 1, decay: 0, owner, access: 'owner' } } }, 'g-survival')!;
  answers('claim', () => ({ entity: 1, owner, clan: 22 }));
  publish('member', c.id, { clan: 21, role: 0, permissions: 0, rank: 0 });
  publish('warSide', c.id, [{ war: 1, clan: 21 }]);
  publish('warSide', owner, [{ war: 1, clan: 22 }]);
  await wield(c, 'rebar-mace');
  const tried = async (): Promise<string | undefined> => {
    c.log.length = 0;
    await wait(1200);
    c.send('attack.melee', { dir: 0 });
    await wait(300);
    return last(c, 'combat.refused')?.text.key;
  };
  expect(await tried()).toBe('protection.noWar');
  wall.comps.build!.owner = c.id;
  expect(await tried()).toBe('combat.own');
  wall.comps.build!.owner = owner;
  const minute = Math.floor(core().clock.now() / 60_000) % 1440;
  const war = { id: 1, a: 22, b: 21, startsAt: 0, endsAt: Date.now() + 9e8, goal: 'raids' };
  publish('war', 1, { ...war, slot: { startMinute: (minute + 300) % 1440, minutes: 60 } });
  expect(await tried()).toBe('protection.outsideSlot');
  expect(wall.comps.hp!.now).toBe(30);
  // Until now he has done no harm.
  expect(real(c).comps.flags! & FLAG.protected).toBeTruthy();
  publish('war', 1, { ...war, slot: { startMinute: (minute + 1430) % 1440, minutes: 60 } });
  expect(await tried()).toBeUndefined();
  expect(wall.comps.hp!.now).toBeLessThan(30);
  // Nobody raids from behind the protection of his first day, nor leaves in the middle.
  expect(real(c).comps.flags! & (FLAG.protected | FLAG.inCombat)).toBe(FLAG.inCombat);
  // Leaving the clan does not leave the war.
  publish('member', c.id, undefined);
  publish('warSide', c.id, [{ war: 1, clan: 21 }]);
  expect(await tried()).toBeUndefined();
  for (let n = 0; n < 4 && wall.comps.hp!.now; n++) await tried();
  expect(heard.filter((h) => h.name === 'structure.destroyed')).toMatchObject([{ data: { entity: wall.id, by: c.id } }]);
  publish('war', 1, undefined);
  answers('claim', () => undefined);
  core().world.remove(wall);
});

test('leaving a fight leaves the avatar for a minute; leaving in peace does not', async () => {
  const at = fresh();
  const [a, b] = [await join(at), await join({ x: at.x + 1, y: at.y })];
  const calm = await join({ x: at.x + 4, y: at.y });
  await free(a);
  await free(b);
  a.send('attack.melee', { dir: face(a, b) });
  await a.until('a hit', () => last(a, 'combat.hit'));
  const ids = [a.id, b.id, calm.id];
  await Promise.all([a.close(), b.close(), calm.close()]);
  await wait(2500);
  expect(ids.map((id) => core().world.players.has(id))).toEqual([true, true, false]);
  // He can still be hurt: that is the point.
  const p = core().world.players.get(a.id)!;
  expect(p.comps.flags! & FLAG.offline).toBeTruthy();
  const t = core().clock.now();
  expect(p.lingerUntil - t).toBeGreaterThan(50_000);
  p.lingerUntil = t;
  await b.until('gone', () => !core().world.players.has(a.id));
});

test('a shot and a blow cross the border between two processes, and so do their rules', async () => {
  // Close enough for the worst aim of a crossbow.
  const [w, e] = [await join({ x: border.x - 1.5, y: border.y }), await join({ x: border.x + 1.5, y: border.y }, 1)];
  await w.until('see him', () => w.entities.has(e.id)).catch((error: Error) => {
    // Seen twice on a slow machine and never here: what each process knew then.
    const known = game.cores.map(({ world }) => ({ zones: [...world.zones.values()].map((z) => [z.id, [...z.levels.keys()]]), foreign: [...world.foreign.values()].map((z) => [z.id, z.proc, [...z.levels.keys()]]), w: world.entities.get(w.id)?.pos, e: world.entities.get(e.id)?.pos }));
    throw new Error(`${error.message}: ${JSON.stringify({ border, known, failures: failures.slice(0, 5) })}`);
  });
  await wield(w, 'crossbow');
  await give(w, 'crossbow-bolt', 5);
  w.send('reload', {});
  await w.until('loaded', () => last(w, 'combat.ammo')?.loaded === 1);
  w.send('attack.ranged', { dir: 0 });
  expect((await w.next('combat.refused')).text.key).toBe('protection.beginner');
  await free(e);
  await w.until('loaded again', () => last(w, 'combat.ammo')?.loaded === 1);
  await wait(1900);
  w.send('attack.ranged', { dir: 0 });
  const hit = await w.next('combat.hit');
  expect(hit.target).toBe(e.id);
  expect(core(1).world.players.get(e.id)!.comps.hp!.now).toBe(100 - hit.amount);
  expect(core().world.players.get(w.id)!.comps.flags! & FLAG.protected).toBeFalsy();
  expect(heard.filter((h) => h.name === 'attack.made')).toMatchObject([{ data: { attacker: w.id, target: e.id } }]);
  await e.close();

  // What falls on the other side is found on this one, and the other shots go on.
  await wield(w, 'hunting-bow');
  await give(w, 'flint-arrow', 6);
  const lucky = vi.spyOn(core().rng, 'chance').mockReturnValue(true);
  const fell = (): number => core().world.near(real(w).pos, 4, 'item').filter((i) => i.comps.stack?.item === item('flint-arrow')).reduce((n, i) => n + i.comps.stack!.qty, 0);
  for (let n = 1; n <= 3; n++) {
    w.send('attack.ranged', { dir: 0 });
    await w.until('shot', () => all(w, 'effect').filter((s) => s.key === 'shot.flint-arrow').length === n || void w.send('attack.ranged', { dir: 0 }));
  }
  await w.until('found again', () => fell() === 3).finally(() => lucky.mockRestore());
  expect(failures).toEqual([]);
});

test('armour takes its share and wears; a weapon held across stops what comes from the front', async () => {
  const c = await join(fresh());
  const hurt = async (amount: number): Promise<number> => {
    c.log.length = 0;
    await c.command('combat.test', 'hp', 100);
    await c.command('combat.test', 'hurt', 'blade', amount);
    return (await c.next('combat.hit')).amount;
  };
  expect(await hurt(20)).toBe(20);
  const p = real(c);
  const gear = p.containers.find((b) => b.kind === 'gear')!;
  const vest = content.armorSets.need('leather').pieces.map((k) => content.items.need(k));
  vest.forEach((v, i) => (gear.slots[i] = { item: v.id, qty: 1, wear: 2 }));
  const whole = await hurt(20);
  expect(whole).toBeLessThan(20 * 0.75);
  expect(gear.slots.slice(0, 5).filter((s) => s!.wear === 1)).toHaveLength(1);
  for (let n = 0; n < 9; n++) await hurt(20);
  expect(gear.slots.slice(0, 5).filter(Boolean)).toHaveLength(0);

  const [dog] = await spawn(c, 'watch-unit', 1, 1.2);
  const ctx = createContext(core(), 'h-combat');
  await wield(c, 'sabre');
  const bitten = async (on: boolean): Promise<number> => {
    await c.command('combat.test', 'hp', 100);
    c.send('attack.block', { on });
    await wait(500);
    core().world.place(dog!, { x: p.pos.x + 1.1, y: p.pos.y, level: -1 });
    core().world.set(p, { dir: 0, hp: { now: 100, max: 100 } });
    c.log.length = 0;
    ctx.effect(c.id, 'damage', { amount: 30, kind: 'blunt', source: dog!.id });
    return all(c, 'combat.hit').find((h) => h.amount)?.amount ?? 100 - p.comps.hp!.now;
  };
  const open = await bitten(false);
  expect(await bitten(true)).toBeLessThan(open / 2);
  // Raised just as the blow comes: nothing goes through, and the other one reels.
  c.send('attack.block', { on: false });
  await wait(600);
  c.log.length = 0;
  c.send('attack.block', { on: true });
  const blows = setInterval(() => ctx.effect(c.id, 'damage', { amount: 1, kind: 'blunt', source: dog!.id }), 30);
  await c.until('parried', () => all(c, 'effect').some((e) => e.key === 'parry')).finally(() => clearInterval(blows));
  await c.until('reeling', () => (dog!.comps.flags ?? 0) & FLAG.stunned);
});

test('one does not parry by drumming, nor by saying again that the guard is up', async () => {
  const c = await join(fresh());
  const [dog] = await spawn(c, 'street-sweeper', 1, 1.2);
  const ctx = createContext(core(), 'h-combat');
  await wield(c, 'sabre');
  const parries = async (ask: (n: number) => void): Promise<number> => {
    c.send('attack.block', { on: false });
    await wait(1200);
    c.log.length = 0;
    for (let n = 0; n < 30; n++) {
      ask(n);
      await wait(100);
      core().world.place(dog!, { x: real(c).pos.x + 1.1, y: real(c).pos.y, level: -1 });
      core().world.set(real(c), { dir: 0, hp: { now: 100, max: 100 } });
      ctx.effect(c.id, 'damage', { amount: 10, kind: 'blunt', source: dog!.id });
    }
    expect(all(c, 'effect').filter((e) => e.key === 'block').length).toBeGreaterThan(5);
    return all(c, 'effect').filter((e) => e.key === 'parry').length;
  };
  // Two blows may fall in the same quarter of a second.
  expect(await parries(() => c.send('attack.block', { on: true }))).toBeLessThan(4);
  expect(real(c).comps.flags! & FLAG.guarding).toBeTruthy();
  expect(await parries((n) => c.send('attack.block', { on: n % 2 === 0 }))).toBeLessThan(4);
  // One's own blow lowers it, for everybody to see.
  c.send('attack.block', { on: true });
  await c.until('up', () => real(c).comps.flags! & FLAG.guarding);
  await wait(400);
  c.send('attack.melee', { dir: 128 });
  await c.until('down', () => !(real(c).comps.flags! & FLAG.guarding));
});

test('whoever comes back bent down is still slow, and no longer talks; nor after a border', async () => {
  const c = await join({ x: border.x - 3, y: border.y });
  const pace = (process = 0): number => real(c, process).speedFactor;
  c.send('sneak', { on: true });
  await c.until('slow', () => pace() === 0.5);
  const says = (process = 0): unknown => createContext(core(process), 'd-radio').allowed('radio.send', real(c, process), 'allo', 'clear');
  says();
  await c.close();
  await c.until('gone', () => !core().world.players.has(c.id));
  const back = await TestClient.resume(game.ports[0]!, c.token);
  clients.push(back);
  await back.until('here', () => core().world.players.has(c.id));
  expect([real(c).comps.flags! & FLAG.sneaking, pace()]).toEqual([FLAG.sneaking, 0.5]);
  await back.until('silent', () => !(real(c).comps.flags! & FLAG.transmitting), 5000);
  back.send('sneak', { on: false });
  await back.until('quick', () => pace() === 1);
  says();
  await back.walk({ x: border.x + 2, y: border.y });
  await back.until('across', () => core(1).world.players.has(c.id));
  await back.until('silent', () => !(real(c, 1).comps.flags! & FLAG.transmitting), 5000);
});

test('a deep cut bleeds until it is dressed', async () => {
  const c = await join(fresh());
  await c.command('combat.test', 'hurt', 'blade', 20);
  await c.until('bleeding', () => all(c, 'combat.hit').some((h) => h.kind === 'bleed'));
  createContext(core(), 'g-survival').effect(c.id, 'heal', { amount: 0, cures: ['bleeding'] });
  c.log.length = 0;
  await wait(3500);
  expect(all(c, 'combat.hit')).toEqual([]);
});

test('fire burns those who stand in it, as long as they do; the hand that threw it is full again', async () => {
  const at = fresh();
  const c = await join(at);
  await wield(c, 'fire-bottle');
  const [hotbar, bar] = [...c.containers].find(([, b]) => b.kind === 'hotbar')!;
  const slot = await c.until('in the belt', () => bar.slots.findIndex((s) => s?.item === item('fire-bottle')) + 1) - 1;
  // The client learns from the server what it holds.
  expect(last(c, 'hold')?.slot).toBe(slot);
  await give(c, 'fire-bottle', 1);
  const held = bar.slots[slot]!.qty;
  c.send('inv.useAt', { container: hotbar, slot, x: Math.floor(at.x) + 1, y: Math.floor(at.y) });
  await c.until('burns', () => all(c, 'combat.hit').filter((h) => h.target === c.id && h.kind === 'fire').length >= 2);
  // The one of the bag went first.
  expect(c.count(item('fire-bottle'))).toBe(1);
  expect(bar.slots[slot]).toMatchObject({ item: item('fire-bottle'), qty: held === 2 ? 1 : held });
  await c.walk({ x: at.x - 8, y: at.y });
  // The burn itself goes on until it is tended.
  createContext(core(), 'g-survival').effect(c.id, 'heal', { amount: 0, cures: ['burn'] });
  await wait(300);
  c.log.length = 0;
  await wait(2500);
  expect(all(c, 'combat.hit').filter((h) => h.kind === 'fire')).toEqual([]);
});

// ---- Creatures --------------------------------------------------------------------------------------------------------
test('each creature has its manners: one runs, one waits, one circles, one charges', async () => {
  const c = await join(fresh());
  const me = (): Pos => real(c).pos;
  const [hare] = await spawn(c, 'hare', 1, 5);
  await c.until('the hare runs', () => hare!.comps.mood === 'fleeing' && distance(me(), hare!.pos) > 9);
  await c.command('combat.test', 'clear');

  // It does not move while one passes at a distance; then it strikes once, twice as hard.
  const [adder] = await spawn(c, 'adder', 1, 6);
  const nest = adder!.pos;
  await c.until('asleep', () => adder!.comps.mood === 'sleeping');
  await wait(1000);
  expect([adder!.comps.mood, distance(nest, adder!.pos)]).toEqual(['sleeping', 0]);
  await c.walk({ x: nest.x - 1.2, y: nest.y });
  await c.until('bitten', () => all(c, 'combat.hit').some((h) => h.target === c.id));
  expect(all(c, 'combat.hit').find((h) => h.target === c.id)!.amount).toBe(content.mobs.need('adder').attack.damage * 2);
  await c.command('combat.test', 'clear');
  await c.command('combat.test', 'hp', 100);

  // They go round him first.
  const wolves = await spawn(c, 'wolf', 4, 9);
  const modes = new Set<string>();
  const began = Date.now();
  c.log.length = 0;
  await c.until('the pack strikes', () => {
    for (const w of wolves) modes.add(w.comps.mood!);
    return all(c, 'combat.hit').some((h) => h.target === c.id);
  });
  expect(modes).toContain('alert');
  expect(modes).toContain('winding');
  expect(Date.now() - began).toBeGreaterThan(1500);
  // Half of them fall: the others understand.
  const ctx = createContext(core(), 'h-combat');
  for (const w of wolves.slice(0, 2)) ctx.effect(w.id, 'damage', { amount: 9999, kind: 'blade', source: c.id, player: c.id });
  await c.until('the rest give up', () => wolves.slice(2).every((w) => w.comps.mood === 'fleeing'));
  await c.command('combat.test', 'clear');
});

test('a pack surrounds: nobody stands on anybody', async () => {
  const c = await join(fresh());
  const pack = await spawn(c, 'wolf', 4, 4);
  const at = { ...real(c).pos };
  // The gallery is five tiles high: room for one on each side, as long as their blows do not push him against the rock.
  const body = setInterval(() => {
    const me = real(c);
    me.comps.hp!.now = 100;
    core().world.place(me, at);
  }, 50);
  // Once they are on him, wherever he turns there is soon one behind him.
  await c.until('on him', () => pack.every((w) => distance(w.pos, at) < 2.2), 20_000);
  let [round, n] = [0, 0];
  for (; n < 60; n++) {
    await wait(100);
    const turns = pack.map((w) => dirOf(at, w.pos)).toSorted((a, b) => a - b);
    const apart = pack.every((w) => pack.every((o) => o === w || distance(o.pos, w.pos) > 0.8));
    round += apart && Math.max(...turns.map((d, i) => (turns[(i + 1) % 4]! - d + 256) % 256)) < 110 ? 1 : 0;
  }
  clearInterval(body);
  expect(round / n).toBeGreaterThan(0.5);
});

test('a boar that misses runs into the rock, and pays for it', async () => {
  const at = fresh();
  const c = await join(at);
  await c.command('combat.test', 'hp', 100);
  const [boar] = await spawn(c, 'boar', 1, 5);
  await c.until('it lowers its head', () => boar!.comps.mood === 'winding');
  // One step aside.
  const dir = boar!.comps.dir!;
  for (const y of [-2, -1, 0, 1, 2]) core().world.applyTile({ x: Math.floor(at.x) - 3, y: Math.floor(at.y) + y, level: -1, ground: content.grounds.need('bedrock').id });
  core().world.place(real(c), { ...real(c).pos, y: at.y + 2 });
  await c.until('it hits the rock', () => all(c, 'effect').some((e) => e.key === 'crash') && boar!.comps.flags! & FLAG.stunned);
  expect(boar!.comps.dir).toBe(dir);
  expect(all(c, 'combat.hit').filter((h) => h.target === c.id)).toEqual([]);
  // Open to blows.
  createContext(core(), 'h-combat').effect(boar!.id, 'damage', { amount: 20, kind: 'blade', source: c.id, player: c.id });
  expect(boar!.comps.hp!.max - boar!.comps.hp!.now).toBe(30);
});

test('a boar strikes in the lane that is drawn, and nowhere else', async () => {
  const at = fresh();
  const c = await join(at);
  const beside = async (off: number): Promise<number> => {
    await c.command('combat.test', 'clear');
    await c.command('combat.test', 'hp', 100);
    core().world.place(real(c), { ...at, level: -1 });
    const [boar] = await spawn(c, 'boar', 1, 5);
    await c.until('it lowers its head', () => boar!.comps.mood === 'winding');
    const from = { ...boar!.pos };
    const u = { x: Math.cos((boar!.comps.dir! / 128) * Math.PI), y: Math.sin((boar!.comps.dir! / 128) * Math.PI) };
    core().world.place(real(c), { x: from.x + u.x * 5 - u.y * off, y: from.y + u.y * 5 + u.x * off, level: -1 });
    await c.until('it runs', () => boar!.comps.mood === 'attacking');
    await c.until('it stops', () => boar!.comps.mood !== 'attacking');
    expect(distance(from, boar!.pos)).toBeLessThanOrEqual(9.1);
    return real(c).comps.hp!.now;
  };
  expect(await beside(1.1)).toBe(100);
  expect(await beside(0.6)).toBeLessThan(100);
  await c.command('combat.test', 'clear');
});

test('no creature climbs on the one it fights', async () => {
  const c = await join(fresh());
  const body = setInterval(() => {
    const me = real(c);
    if (me) me.comps.hp!.now = 100;
  }, 50);
  for (const key of ['toll-keeper', 'watch-unit', 'brown-bear', 'parcel-drone']) {
    const [foe] = await spawn(c, key, 1, 4);
    c.log.length = 0;
    await c.until(`${key} strikes`, () => all(c, 'combat.hit').some((h) => h.target === c.id), 20_000);
    let nearest = Infinity;
    // The drone goes round him: seen from every side.
    for (let n = 0; n < (key === 'parcel-drone' ? 140 : 50); n++) {
      await wait(50);
      nearest = Math.min(nearest, distance(foe!.pos, real(c).pos));
    }
    expect(nearest, key).toBeGreaterThan(0.6);
    await c.command('combat.test', 'clear');
  }
  clearInterval(body);
}, 90_000);

test('those who hunt the waves come to whoever talks on the air', async () => {
  const c = await join(fresh());
  const [hunter] = await spawn(c, 'wave-hunter', 1, 24);
  const start = distance(hunter!.pos, real(c).pos);
  await wait(1500);
  expect(distance(hunter!.pos, real(c).pos)).toBeGreaterThan(start - 8);
  // What lot D asks before a text goes out.
  expect(createContext(core(), 'd-radio').allowed('radio.send', real(c), 'allo', 'clear')).toBeUndefined();
  expect(real(c).comps.flags! & FLAG.transmitting).toBeTruthy();
  await c.until('he shoots', () => all(c, 'effect').some((e) => e.key === 'shot.crossbow-bolt'));
});

test('a prowler takes a handful and runs: nothing is lost, and it is found where he falls', async () => {
  const at = fresh();
  const c = await join(at);
  const box = core().spawn({ kind: 'structure', def: content.structures.need('crate').id, pos: { x: Math.floor(at.x) + 8.5, y: Math.floor(at.y) + 0.5, level: -1 }, containers: [{ kind: 'chest', slots: [{ item: item('tin-of-food'), qty: 7 }, undefined] }] }, 'g-survival')!;
  const [thief] = await spawn(c, 'prowler', 1, 11);
  const ground = (): number => core().world.near(at as Pos & Vec, 60, 'item').length + [...core().world.entities.values()].filter((e) => e.kind === 'item' && e.comps.stack?.item === item('tin-of-food')).reduce((n, e) => n + e.comps.stack!.qty, 0);
  await c.until('he has helped himself', () => box.containers[0]!.slots[0]!.qty === 4, 20_000);
  expect(ground()).toBeGreaterThanOrEqual(3);
  const loot = [...core().world.entities.values()].find((e) => e.kind === 'item' && e.comps.stack?.item === item('tin-of-food'))!;
  const from = { ...loot.pos };
  await c.until('he carries it', () => distance(from, loot.pos) > 3 && distance(loot.pos, thief!.pos) < 1);
  createContext(core(), 'h-combat').effect(thief!.id, 'damage', { amount: 9999, kind: 'blade', source: c.id, player: c.id });
  await wait(700);
  await c.command('tp', loot.pos.x - 0.5, loot.pos.y, -1);
  await c.until('there', () => distance(c.pos, loot.pos) < 1);
  c.send('inv.pickup', { entity: loot.id });
  await c.until('back', () => c.count(item('tin-of-food')) === 3);
});

test('a mast cutter puts a mast out of tune and does not bring it down', async () => {
  const at = fresh();
  const c = await join(at);
  const def = content.structures.list.find((s) => s.mast && s.size.w === 1)!;
  const mast = core().spawn({ kind: 'structure', def: def.id, pos: { x: Math.floor(at.x) + 8.5, y: Math.floor(at.y) + 0.5, level: -1 }, comps: { hp: { now: 40, max: 100 }, build: { rot: 0, tier: 1, decay: 0, owner: 1, access: 'owner' } } }, 'g-survival')!;
  await spawn(c, 'mast-cutter', 1, 9);
  await c.until('he saws', () => mast.comps.hp!.now < 40);
  await wait(6000);
  expect(mast.comps.hp!.now).toBeGreaterThanOrEqual(20);
  expect(heard.filter((h) => h.name === 'structure.destroyed')).toEqual([]);
});

// ---- Bosses ------------------------------------------------------------------------------------------------------------
test('a boss says where it will strike, strikes there, changes at each phase and calls for help', async () => {
  const c = await join(fresh());
  await c.command('combat.test', 'hp', 100);
  const [boss] = await spawn(c, 'old-tusker', 1, 7);
  const tell = await c.next('effect', (e) => e.key.startsWith('tell.'));
  const said = Date.now();
  const before = real(c).comps.hp!.now;
  expect(tell.power * 20).toBeGreaterThanOrEqual(400);
  // Out of the lane in time: nothing.
  core().world.place(real(c), { ...real(c).pos, x: real(c).pos.x - 20 });
  await wait(tell.power * 20 + 300 - (Date.now() - said));
  expect(real(c).comps.hp!.now).toBe(before);
  core().world.place(real(c), { ...boss!.pos, x: boss!.pos.x + 3 });
  await c.until('it strikes', () => real(c).comps.hp!.now < before, 20_000);

  await c.command('combat.test', 'hp', 100);
  const def = content.bosses.need('old-tusker');
  createContext(core(), 'h-combat').effect(boss!.id, 'damage', { amount: Math.ceil(def.hp * 0.65), kind: 'blade', source: c.id, player: c.id });
  await c.until('the second phase', () => boss!.comps.level === 1);
  await c.until('the boars', () => mobs(c, 'boar').length === 2);
  createContext(core(), 'h-combat').effect(boss!.id, 'damage', { amount: 9999, kind: 'blade', source: c.id, player: c.id });
  expect(heard.filter((h) => h.name === 'mob.killed')).toMatchObject([{ data: { mob: 'old-tusker', boss: true, killer: c.id } }]);
  await c.command('combat.test', 'clear');
});

test('a boss is not worn down from afar: nothing from beyond its ground, it comes for who strikes from the edge, and mends when left alone', async () => {
  const at = fresh();
  const c = await join(at);
  const ctx = createContext(core(), 'h-combat');
  const [boss] = await spawn(c, 'old-tusker', 1, 25);
  const home = { ...boss!.pos };
  const shoot = (): number => {
    const before = boss!.comps.hp!.now;
    ctx.effect(boss!.id, 'damage', { amount: 50, kind: 'pierce', source: c.id, player: c.id });
    return before - boss!.comps.hp!.now;
  };
  const stand = (tiles: number): void => core().world.place(real(c), { x: home.x - tiles, y: at.y, level: -1 });
  c.send('sneak', { on: true });
  await c.until('bent down', () => real(c).comps.flags! & FLAG.sneaking);
  stand(25);
  await c.until('asleep', () => boss!.comps.mood === 'sleeping');
  expect(shoot()).toBe(0);
  expect((await c.next('combat.refused')).text.key).toBe('combat.beyond');
  stand(20);
  // Once, it did not see that coming.
  expect([shoot(), shoot()]).toEqual([100, 50]);
  await c.until('it comes', () => distance(boss!.pos, real(c).pos) < 13);
  await c.until('it strikes', () => all(c, 'effect').some((e) => e.key.startsWith('tell.')));
  stand(45);
  await c.until('whole again', () => boss!.comps.hp!.now === boss!.comps.hp!.max, 15_000);
  await c.command('combat.test', 'clear');
});

test('the Ear feels where a blow comes from: silence alone does not make one safe', async () => {
  const c = await join(fresh());
  const [ear] = await spawn(c, 'the-listener', 1, 14);
  await wait(1000);
  expect(all(c, 'effect').filter((e) => e.key === 'tell.home-on-signal')).toEqual([]);
  createContext(core(), 'h-combat').effect(ear!.id, 'damage', { amount: 50, kind: 'pierce', source: c.id, player: c.id });
  await c.next('effect', (e) => e.key === 'tell.home-on-signal');
  await c.command('combat.test', 'clear');
});

test('the Ear goes for the voice, not for the nearest; the Crane only pulls steel', async () => {
  const at = fresh();
  const [quiet, talker] = [await join(at), await join({ x: at.x + 20, y: at.y })];
  const [ear] = await spawn(quiet, 'the-listener', 1, 8);
  await wait(2500);
  expect(all(quiet, 'effect').filter((e) => e.key === 'tell.home-on-signal')).toEqual([]);
  await talker.command('combat.test', 'say');
  const tell = await talker.next('effect', (e) => e.key === 'tell.home-on-signal');
  expect(Math.abs(tell.dir - 128)).toBeGreaterThan(100);
  await talker.until('it is on him', () => distance(ear!.pos, real(talker).pos) < 5);
  await quiet.command('combat.test', 'clear');

  await quiet.command('combat.test', 'hp', 100);
  core().world.set(real(quiet), { gear: content.armorSets.need('scrap').pieces.map((k) => ({ item: item(k), tint: 0 })) });
  await spawn(quiet, 'harbour-crane', 1, 12);
  await quiet.next('effect', (e) => e.key === 'tell.magnet-pull');
  const from = real(quiet).pos.x;
  await quiet.until('pulled', () => real(quiet).pos.x > from + 4);
  await quiet.command('combat.test', 'clear');
});

// ---- Merchants ----------------------------------------------------------------------------------------------------------
test('a merchant sells what he has at the price he shows, and no intent does better', async () => {
  const at = fresh();
  const c = await join(at);
  const cell = item('charged-cell');
  const baker = content.merchants.need('baker');
  await c.command('combat.test', 'merchant', 'baker', 2);
  const npc = await c.until('the baker', () => [...c.entities].find(([, e]) => e.kind === 'npc')?.[0]);
  await give(c, 'charged-cell', 60);
  c.send('shop.open', { npc });
  let sheet = await c.next('shop.open');
  const bread = sheet.offers[0]!;
  expect([bread.give.item, bread.price.qty, bread.stock]).toEqual([item('bread'), baker.offers[0]!.price.qty, baker.offers[0]!.stock]);
  c.send('shop.buy', { npc, offer: 0, times: 2, revision: sheet.revision });
  const old = sheet.revision;
  sheet = await c.next('shop.open');
  await c.until('bread', () => c.count(item('bread')) === 4);
  expect(c.count(cell)).toBe(60 - 2 * bread.price.qty);
  expect(sheet.offers[0]!.stock).toBe(bread.stock - 2);
  expect(heard.filter((h) => h.name === 'goods.moved')).toHaveLength(2);

  const refused = async (key: string, send: () => void): Promise<void> => {
    c.log.length = 0;
    send();
    await c.next('toast', (t) => t.text.key === key);
  };
  const cells = c.count(cell);
  await refused('shop.changed', () => c.send('shop.buy', { npc, offer: 0, times: 1, revision: old }));
  await refused('shop.soldOut', () => c.send('shop.buy', { npc, offer: 0, times: 200, revision: sheet.revision }));
  await refused('shop.tooDear', () => c.send('shop.buy', { npc, offer: 0, times: 8, revision: sheet.revision }));
  // Lot N changes the price while he reads: he is shown the new one.
  answers('price', (q: { side: string }) => (q.side === 'buy' ? 2 : 1));
  await refused('shop.changed', () => c.send('shop.buy', { npc, offer: 0, times: 1, revision: sheet.revision }));
  expect(last(c, 'shop.open')!.offers[0]!.price.qty).toBe(bread.price.qty * 2);
  answers('price', () => 1);
  expect(c.count(cell)).toBe(cells);

  // He buys food, by the pile, and nothing else.
  await give(c, 'honey', 10);
  c.send('shop.open', { npc });
  sheet = await c.next('shop.open', (s) => s.buys.some((b) => b.item === item('honey')));
  const offer = sheet.buys.find((b) => b.item === item('honey'))!;
  const [box, slot] = [...c.containers].flatMap(([id, b]) => b.slots.flatMap((s, i) => (s?.item === item('honey') ? [[id, i] as const] : [])))[0]!;
  await refused('error.gone', () => c.send('shop.sell', { npc, container: box, slot, qty: 11, revision: sheet.revision }));
  c.send('shop.sell', { npc, container: box, slot, qty: 10, revision: sheet.revision });
  await c.until('sold', () => c.count(item('honey')) === 0);
  await c.until('paid', () => c.count(cell) === cells + offer.price.qty);
  const mine = [...c.containers].flatMap(([id, b]) => b.slots.flatMap((s, i) => (s?.item === cell ? [[id, i] as const] : [])))[0]!;
  await refused('shop.notMine', () => c.send('shop.sell', { npc, container: mine[0], slot: mine[1], qty: 1, revision: sheet.revision }));

  // Some of a pile, and keep the rest: the price is the one both sides count.
  await give(c, 'honey', 8);
  c.send('shop.open', { npc });
  const some = await c.next('shop.open', (s) => s.buys.some((b) => b.item === item('honey')));
  const { each } = some.buys.find((b) => b.item === item('honey'))!;
  const [jar, at3, purse] = [...[...c.containers].flatMap(([id, b]) => b.slots.flatMap((s, i) => (s?.item === item('honey') ? [[id, i] as const] : [])))[0]!, c.count(cell)];
  c.send('shop.sell', { npc, container: jar, slot: at3, qty: 3, revision: some.revision });
  await c.until('three sold', () => c.count(item('honey')) === 5 && c.count(cell) === purse + paid(each, 3));

  // A worn blade is sold for what is left of it, and that is the price shown. The one in hand goes last.
  await c.command('combat.test', 'merchant', 'gunsmith', -1);
  const smith = await c.until('the gunsmith', () => [...c.entities].find(([, e]) => e.kind === 'npc' && e.comps.pos && e.comps.pos.x < c.pos.x)?.[0]);
  await wield(c, 'sabre');
  await give(c, 'sabre', 1);
  const bag = real(c).containers.find((b) => b.kind === 'bag')!;
  const worn = bag.slots.findIndex((s) => s?.item === item('sabre'));
  createContext(core(), 'h-combat').inventory.patch(bag, worn, { wear: Math.round(content.items.need('sabre').weapon!.durability / 3) });
  const [had, whole] = [c.count(cell), Math.floor(content.items.need('sabre').value! * content.merchants.need('gunsmith').buys.rate)];
  c.log.length = 0;
  c.send('shop.open', { npc: smith });
  const his = await c.next('shop.open');
  const shown = his.buys.find((b) => b.item === item('sabre'))!.price.qty;
  expect(shown).toBeLessThan(whole / 2);
  c.send('shop.sell', { npc: smith, container: bag.id, slot: worn, qty: 1, revision: his.revision });
  await c.until('paid', () => c.count(cell) === had + shown);
  await c.command('tp', at.x - 12, at.y, -1);
  await c.until('far', () => distance(c.pos, at) > 10);
  await refused('error.tooFar', () => c.send('shop.buy', { npc, offer: 0, times: 1, revision: sheet.revision }));
});

test('the one who dies is told by what, and strikes no more', async () => {
  const c = await join(fresh());
  await c.command('combat.test', 'hp', 20);
  const [bear] = await spawn(c, 'brown-bear', 1, 1.5);
  await c.until('dead', () => real(c).comps.hp!.now === 0, 20_000);
  expect(heard.filter((h) => h.name === 'player.died')).toMatchObject([{ data: { player: c.id, killer: bear!.id, cause: { key: 'death.mob', params: [{ key: 'mob', value: { t: 'mob', v: bear!.def } }] } } }]);
  // A dead man does not strike.
  c.log.length = 0;
  c.send('attack.melee', { dir: 0 });
  await wait(300);
  // The blow that killed him may still be on its way.
  expect(all(c, 'combat.hit').filter((h) => h.target !== c.id)).toEqual([]);
});

test('a city has its counters and the country its beasts, none born in sight; in test mode only once asked', async () => {
  const brussels = lonLatToTile({ lon: 4.3517, lat: 50.8466 });
  const c = await TestClient.guest(game.ports[0]!, brussels);
  clients.push(c);
  const here = () => game.cores.find((k) => k.world.players.has(c.id))!;
  // The characters of a story live in towns too.
  const counters = () => [...here().world.entities.values()].filter((e) => e.kind === 'npc' && content.merchants.byId(e.def) && !e.ghost && e.pos.level === 0);
  const beasts = () => here().world.near(here().world.players.get(c.id)!.pos, 60, 'mob');
  await wait(1500);
  expect([counters().length, beasts().length]).toEqual([0, 0]);
  // The plain world of these tests has no town.
  (here().world.zones.get(zoneIdAt(brussels.x, brussels.y))!.pois as Poi[]).push({ kind: 'city', ...brussels, level: 0, radius: 100 });
  await c.command('combat.test', 'wild');
  const first = await c.until('a beast', () => beasts()[0], 30_000);
  expect(distance(first.pos, here().world.players.get(c.id)!.pos)).toBeGreaterThan(20);
  const trades = counters().map((e) => e.def);
  expect(trades.length).toBeGreaterThan(1);
  // Asked twice, nobody stands there twice.
  await c.command('combat.test', 'wild');
  expect(counters()).toHaveLength(trades.length);
});

test('a place is kept by its people: not at somebody\'s home, nor in a room, nor under his eyes; and again three hours after it was emptied', async () => {
  const c = await TestClient.guest(game.ports[0]!, { x: border.x - 200, y: border.y });
  clients.push(c);
  const zone = core().world.zones.get(zoneIdAt(c.pos.x, c.pos.y))!;
  const [x0, y0] = [Math.floor(border.x) - ZONE_TILES, Math.floor(border.y / ZONE_TILES) * ZONE_TILES];
  const open = (x: number): Vec => {
    for (let y = 40; y < 200; y++) if (core().world.tile(x0 + x, y0 + y, 0)?.object === 0 && !core().world.blocked(x0 + x, y0 + y, 0)) return { x: x0 + x + 0.5, y: y0 + y + 0.5 };
    throw new Error('no free ground');
  };
  const post = (at: Vec): void => void (zone.pois as Poi[]).push({ kind: 'camp', ...at, level: 0, radius: 10 });
  const people = (at: Vec) => core().world.near({ ...at, level: 0 }, 22, 'mob').filter((m) => content.mobs.byId(m.def)?.faction !== 'wild' && content.mobs.byId(m.def)?.faction !== 'machine');
  const go = async (at: Vec): Promise<void> => {
    await c.command('tp', at.x, at.y, 0);
    await c.until('there', () => distance(c.pos, at) < 2);
  };
  // In the house of the middle.
  const inside = Array.from({ length: 36 }, (_, n) => ({ x: x0 + ZONE_TILES / 2 - 3 + (n % 6) + 0.5, y: y0 + ZONE_TILES / 2 - 3 + Math.floor(n / 6) + 0.5 })).find((at) => core().world.roomOf({ ...at, level: 0 }) && !core().world.blocked(Math.floor(at.x), Math.floor(at.y), 0))!;
  const [mine, seen, home, free] = [open(60), open(140), inside, open(330)];
  answers('claim', (at: Vec) => (distance(at, mine) < 12 ? { entity: 1, owner: c.id } : undefined));
  await c.command('combat.test', 'wild');
  await go(seen);
  for (const at of [mine, seen, home, free]) post(at);
  await c.until('the free one', () => people(free).length > 1, 20_000);
  expect([people(mine).length, people(seen).length]).toEqual([0, 0]);
  expect(people(home).every((m) => !core().world.roomOf(m.pos))).toBe(true);
  await go({ x: seen.x + 60, y: seen.y });
  await c.until('behind his back', () => people(seen).length > 1, 20_000);

  const ctx = createContext(core(), 'h-combat');
  for (const m of people(free)) ctx.effect(m.id, 'damage', { amount: 9999, kind: 'blade', source: c.id, player: c.id });
  await wait(6000);
  expect(people(free)).toEqual([]);
  for (const k of game.cores) k.clock.set({ game: k.clock.now() + 4 * 3_600_000, real: Date.now(), scale: 1 });
  await c.until('back', () => people(free).length > 1, 20_000);
  answers('claim', () => undefined);
});
