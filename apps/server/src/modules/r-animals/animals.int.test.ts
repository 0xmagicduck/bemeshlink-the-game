import { content } from '@bml/content';
import { type Pos, DAY_MS, ZONE_TILES, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import type { AnimalState } from '@bml/shared/rules/r-animals/index';
import { afterEach, expect, test } from 'vitest';
import { createContext } from '../../core/context.ts';
import type { Core } from '../../core/core.ts';
import { type Game, TestClient, clearRow, startGame } from '../../core/testing.ts';

/** What has to hold whatever happens: no animal nor product twice, none lost, and a neglected one that leaves rather than dies. */
const item = (key: string): number => content.items.need(key).id;
const liege = lonLatToTile({ lon: 5.57, lat: 50.63 });
const corner = zoneOf(zoneIdAt(liege.x, liege.y));
/** In the gallery that crosses from process 0 to process 1. */
const border: Pos = { x: (corner.x - (corner.x % 2) + 1) * ZONE_TILES, y: (corner.y + 0.5) * ZONE_TILES + 0.5, level: -1 };
const off = (dx: number): Pos => ({ ...border, x: border.x + dx });
/** The ramp of a zone of process 0, and a meadow beside it. */
const ramp: Pos = { x: border.x - ZONE_TILES / 2 + 8.5, y: border.y, level: 0 };
const open = { games: [] as Game[], clients: [] as TestClient[] };
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const start = async (...args: Parameters<typeof startGame>): Promise<Game> => {
  const game = await startGame(...args);
  open.games.push(game);
  return game;
};
const enter = async (game: Game, process: number, at: Pos, name?: string): Promise<TestClient> => {
  const c = await TestClient.guest(game.ports[process]!, at, name);
  open.clients.push(c);
  await c.command('tp', at.x, at.y, at.level);
  await c.until('there', () => c.pos.level === at.level && Math.hypot(c.pos.x - at.x, c.pos.y - at.y) < 4);
  return c;
};
const meadow = (core: Core, dx = 40): Pos => ({ ...ramp, x: ramp.x + dx, y: clearRow((x, y) => core.world.blocked(x, y, 0), Math.floor(ramp.x) + dx, Math.floor(ramp.y) + 60, 14) + 0.5 });
const settle = async (game: Game, process = 0): Promise<{ c: TestClient; at: Pos }> => {
  const c = await enter(game, process, ramp);
  const at = meadow(game.cores[process]!);
  await c.command('tp', at.x, at.y, 0);
  await c.until('on the grass', () => Math.hypot(c.pos.x - at.x, c.pos.y - at.y) < 4);
  return { c, at };
};
const stateOf = (core: Core, id: number): AnimalState => core.world.entities.get(id)!.data['r-animals'] as AnimalState;
const hosts = (game: Game, id: number): Core[] => game.cores.filter((core) => core.world.entities.get(id)?.ghost === false);
const made = async (c: TestClient, ...args: (string | number)[]): Promise<number[]> => (await c.command('animal', ...args)).map(Number);
const feed = async (c: TestClient, entity: number): Promise<void> => {
  const before = c.entities.get(entity)?.comps.act?.seq;
  c.send('animal.feed', { entity });
  await c.until('it eats', () => c.entities.get(entity)?.comps.act?.seq !== before);
};
const toast = (c: TestClient, key: string) => c.next('toast', (t) => t.text.key === key);
/** Every stack of an item in the database, wherever it is. */
async function saved(core: Core, id: number): Promise<number> {
  await core.persistence.flush();
  const { rows } = await core.db.query<{ qty: number | null }>(
    `SELECT sum((s->>'qty')::int)::int AS qty FROM (SELECT jsonb_array_elements(slots) AS s FROM containers UNION ALL SELECT data->'core'->'stack' FROM entities WHERE kind = 'item') piles
     WHERE jsonb_typeof(s) = 'object' AND (s->>'item')::int = $1`,
    [id],
  );
  return rows[0]!.qty ?? 0;
}
const beasts = async (core: Core, def: string): Promise<number> => {
  await core.persistence.flush();
  return (await core.db.query(`SELECT 1 FROM entities WHERE kind = 'animal' AND def = $1 AND comps->'animal' ? 'keeper'`, [content.animals.need(def).id])).rowCount ?? 0;
};
afterEach(async () => {
  await Promise.all(open.clients.splice(0).map((c) => c.close()));
  await Promise.all(open.games.splice(0).map((g) => g.stop()));
});

test('tamed by patience, bred, milked: one meal is one meal, one birth is one birth, even through a restart', async () => {
  const game = await start('farm', 1);
  const core = game.cores[0]!;
  const { c } = await settle(game);
  const gained: string[] = [];
  const mine = createContext(core, 'o-story');
  mine.events.on('animal.gained', (e) => gained.push(`${e.animal} ${e.how}`));
  await c.command('give', item('hay'), 50);
  await c.command('give', item('wooden-bucket'), 1);

  const [wild] = (await made(c, 'goat', 1, 'wild')) as [number];
  await c.until('seen', () => c.entities.has(wild));
  c.send('animal.lead', { entity: wild, on: true });
  await toast(c, 'animals.wild');
  await feed(c, wild);
  // Fed again at once, it eats and nothing more.
  const { trust } = stateOf(core, wild);
  expect(trust).toBeGreaterThan(5);
  stateOf(core, wild).food = 20;
  await feed(c, wild);
  expect(stateOf(core, wild).trust).toBe(trust);
  expect(c.entities.get(wild)!.comps.animal!.keeper).toBeUndefined();
  for (let i = 0; i < 4 && !stateOf(core, wild).keeper; i++) {
    await c.command('clock', 1, 31);
    await feed(c, wild);
  }
  await c.until('tamed', () => c.entities.get(wild)?.comps.animal?.keeper === c.id);
  expect(gained.splice(0)).toEqual(['goat tamed']);

  const [mate] = (await made(c, 'goat', 1, 'tame')) as [number];
  await c.until('seen', () => c.entities.has(mate));
  stateOf(core, wild).trust = 80;
  for (const id of [wild, mate]) stateOf(core, id).food = 90;
  c.send('animal.breed', { a: wild, b: mate });
  const { dueAt } = await c.next('animal.info', (i) => i.entity === wild);
  expect(dueAt).toBeGreaterThan(core.clock.now() + 7 * DAY_MS);
  c.send('animal.breed', { a: wild, b: mate });
  await toast(c, 'animals.expecting');
  await c.command('clock', 1, 8 * 120 + 5);
  await c.until('born', () => gained.includes('goat born'));
  await pause(1500);
  const born = gained.filter((g) => g === 'goat born').length;
  expect(born).toBeLessThanOrEqual(2);
  expect(await beasts(core, 'goat')).toBe(2 + born);

  // Milk: once per batch, and it takes a bucket.
  const before = c.count(item('milk'));
  await c.until('at hand', () => Math.hypot(c.entities.get(mate)!.comps.pos!.x - c.pos.x, c.entities.get(mate)!.comps.pos!.y - c.pos.y) < 3 || void c.send('animal.whistle', {}), 20_000);
  c.send('animal.harvest', { entity: mate });
  c.send('animal.harvest', { entity: mate });
  await toast(c, 'animals.notYet');
  const milk = await c.until('milk', () => c.count(item('milk')) - before);

  await game.stop();
  const again = await game.start(0);
  const back = await TestClient.resume(game.ports[0]!, c.token);
  open.clients.push(back);
  await back.until('still there', () => back.entities.has(wild) && back.entities.has(mate));
  expect(await beasts(again, 'goat')).toBe(2 + born);
  expect(await saved(again, item('milk'))).toBe(milk);
  const { rows } = await again.db.query<{ mother_id: string; father_id: string }>('SELECT mother_id, father_id FROM animals WHERE mother_id IS NOT NULL');
  expect(rows.map((r) => [Number(r.mother_id), Number(r.father_id)])).toEqual(Array(born).fill([wild, mate]));
});

test('a farm nobody looks at is brought up to date in one step: the rack is emptied, then the herd weakens and leaves', async () => {
  const game = await start('absence', 1, { BML_ZONE_IDLE_MS: '300' });
  const core = game.cores[0]!;
  const { c, at } = await settle(game);
  const rack = core.spawn({ kind: 'structure', def: content.structures.need('hay-rack').id, pos: { ...at, x: at.x + 4 }, containers: [{ kind: 'chest', slots: [{ item: item('hay'), qty: 50 }] }] }, 'g-survival')!;
  const ids = await made(c, 'ox', 2, 'tame', 80);
  await c.until('seen', () => ids.every((id) => c.entities.has(id)));
  // No pasture: they stand on a yard.
  const stone = content.grounds.need('pavement').id;
  for (let y = -24; y < 24; y++) for (let x = -24; x < 24; x++) core.world.applyTile({ x: Math.floor(at.x) + x, y: Math.floor(at.y) + y, level: 0, ground: stone });
  for (const id of ids) Object.assign(stateOf(core, id), { food: 50, water: 50, at: core.clock.now() });
  const leave = async (days: number): Promise<void> => {
    await c.command('clock', 1, days * 120);
    await c.until('looked at', () => ids.every((id) => core.clock.now() - stateOf(core, id).at < DAY_MS / 2), 20_000);
  };
  await leave(4);
  // Two oxen, four days, five armfuls each a day, and a belly to fill: what is missing from the rack was eaten, by both alike.
  const left = rack.containers[0]!.slots.reduce((n, s) => n + (s?.qty ?? 0), 0);
  expect(left).toBe(0);
  const [one, two] = ids.map((id) => stateOf(core, id)) as [AnimalState, AnimalState];
  expect(Math.abs(one.food - two.food)).toBeLessThan(25);
  await leave(40);
  await c.until('gone back to the wild', () => ids.every((id) => !c.entities.get(id)?.comps.animal?.keeper));
  await toast(c, 'animals.left');
  expect(ids.every((id) => core.world.entities.has(id))).toBe(true);
});

test('a led donkey and a ridden horse with full bags cross a border at full speed, once each, with all they carry', async () => {
  const game = await start('caravan');
  const [west, east] = game.cores as [Core, Core];
  const c = await enter(game, 0, off(-26));
  await c.command('give', item('pack-bags'), 1);
  await c.command('give', item('saddle'), 1);
  await c.command('give', item('stone'), 40);
  const [horse] = (await made(c, 'horse', 1, 'tame')) as [number];
  const [donkey] = (await made(c, 'donkey', 1, 'tame')) as [number];
  await c.until('seen', () => c.entities.has(horse) && c.entities.has(donkey));
  c.send('animal.gear', { entity: horse, gear: 'bags', on: true });
  c.send('animal.gear', { entity: horse, gear: 'saddle', on: true });
  await c.until('dressed', () => c.entities.get(horse)?.comps.animal?.gear.length === 2);
  expect([c.count(item('saddle')), c.count(item('pack-bags'))]).toEqual([0, 0]);
  c.send('container.open', { entity: horse });
  const bags = await c.until('open', () => [...c.containers].find(([, box]) => box.kind === 'vehicle')?.[0]);
  const [from, slot] = [...c.containers].flatMap(([id, box]) => box.slots.map((s, i) => [id, i, s] as const)).find(([, , s]) => s?.item === item('stone'))!;
  c.send('inv.move', { from: { container: from, slot }, to: { container: bags, slot: 0 }, qty: 40 } as never);
  await c.until('loaded', () => c.containers.get(bags)?.slots[0]?.qty === 40);
  // Loaded bags stay on.
  c.send('animal.gear', { entity: horse, gear: 'bags', on: false });
  await toast(c, 'animals.bagsFull');

  c.send('animal.lead', { entity: donkey, on: true });
  await c.until('on the rope', () => c.entities.get(donkey)?.comps.animal?.led === c.id);
  c.send('ride.mount', { entity: horse });
  await c.until('in the saddle', () => c.entities.get(c.id)?.comps.ride);
  for (let i = 0; i < 400 && c.pos.x < border.x + 30; i++) {
    c.step(127, 0);
    await pause(50);
  }
  await c.until('both on the other side', () => [horse, donkey].every((id) => hosts(game, id)[0] === east), 20_000);
  await c.alive();
  for (const id of [horse, donkey]) expect(hosts(game, id)).toHaveLength(1);
  expect(east.world.entities.get(donkey)!.comps.animal!.led).toBe(c.id);
  await west.persistence.flush();
  expect([await saved(east, item('stone')), await beasts(east, 'horse'), await beasts(east, 'donkey')]).toEqual([40, 1, 1]);
  const s = stateOf(east, horse);
  expect(s.stamina).toBeLessThan(100);

  // Cut off in the saddle: the horse is there when he comes back, and only one.
  await c.close();
  const back = await TestClient.resume(game.ports[1]!, c.token);
  open.clients.push(back);
  await back.until('the horse waited', () => back.entities.has(horse));

  // Killed on the road: what lot H will say, and everything it wore falls there.
  const ctx = createContext(east, 'h-combat');
  ctx.events.emit('animal.killed', { entity: horse, animal: 'horse' });
  await back.until('fallen', () => !back.entities.has(horse));
  expect([await saved(east, item('stone')), await saved(east, item('saddle')), await saved(east, item('pack-bags')), await beasts(east, 'horse')]).toEqual([40, 1, 1, 0]);
});

test('on the rope, an animal takes the ramp and refuses the ladder', async () => {
  const game = await start('levels', 1);
  const core = game.cores[0]!;
  const c = await enter(game, 0, { ...ramp, y: ramp.y + 1 });
  const [dog] = (await made(c, 'dog', 1, 'tame')) as [number];
  await c.until('seen', () => c.entities.has(dog));
  c.send('animal.lead', { entity: dog, on: true });
  await c.until('on the rope', () => c.entities.get(dog)?.comps.animal?.led === c.id);
  const spot = { x: Math.floor(ramp.x), y: Math.floor(ramp.y) };
  c.send('climb', spot);
  await c.until('down', () => c.pos.level === -1);
  await c.until('it followed', () => core.world.entities.get(dog)?.pos.level === -1);
  await c.until('still held', () => c.entities.get(dog)?.comps.animal?.led === c.id);
  // The same way up, with rungs: what lot P builds.
  const up = content.objects.byId(core.world.tile(spot.x, spot.y, -1)?.object ?? 0)!;
  const rungs = Object.assign(Object.create(Object.getPrototypeOf(up) as object) as typeof up, up, { ramp: false });
  const byId = content.objects.byId;
  content.objects.byId = (id) => (id === up.id ? rungs : byId(id));
  try {
    c.send('climb', spot);
    await toast(c, 'animals.noLadder');
  } finally {
    content.objects.byId = byId;
  }
  expect(core.world.entities.get(dog)!.pos.level).toBe(-1);
  expect(core.world.entities.get(dog)!.comps.animal!.led).toBeUndefined();
});

test('a letter goes with the bird to the one loft it knows, and only where the sender has been', async () => {
  const game = await start('post');
  const [west] = game.cores as [Core, Core];
  const { c: reader, at: home } = await settle(game);
  const loft = west.spawn({ kind: 'structure', def: content.structures.need('pigeon-loft').id, pos: { ...home, x: home.x + 2, y: home.y + 1 }, containers: [] }, 'g-survival')!;
  await reader.until('loft', () => reader.entities.has(loft.id));
  const [bird] = (await made(reader, 'pigeon', 1, 'tame')) as [number];
  await reader.until('bird', () => reader.entities.has(bird));
  await reader.command('clock', 1, 1);
  await reader.until('settling', () => stateOf(west, bird).nestlingSince !== undefined);
  await reader.command('clock', 1, 125);
  await toast(reader, 'animals.nested');

  // Another player is given the bird, at the loft, then goes away with it.
  const writer = await enter(game, 0, { ...home, x: home.x - 2 }, 'Ida');
  await writer.command('give', item('paper'), 2);
  const near = (c: TestClient): Promise<unknown> => reader.until('at hand', () => { const p = west.world.entities.get(bird)!.pos; return Math.hypot(p.x - c.pos.x, p.y - c.pos.y) < 2.5; }, 20_000);
  reader.send('animal.whistle', {});
  await near(reader);
  reader.send('animal.lead', { entity: bird, on: true });
  await reader.until('held', () => reader.entities.get(bird)?.comps.animal?.led === reader.id);
  const p = west.world.entities.get(bird)!.pos;
  await writer.walk({ x: p.x - 1, y: p.y });
  writer.send('animal.lead', { entity: bird, on: true });
  await toast(reader, 'animals.asksRope');
  reader.send('animal.lead', { entity: bird, on: false });
  await writer.until('his', () => writer.entities.get(bird)?.comps.animal?.keeper === writer.id);
  writer.send('letter.send', { pigeon: bird, text: 'trop près' });
  await toast(writer, 'animals.alreadyHome');
  await writer.walk({ x: loft.pos.x - 1.5, y: loft.pos.y });
  await pause(1200);
  for (let i = 1; i <= 4; i++) await writer.walk({ x: home.x - i * 7, y: home.y }).catch(() => undefined);
  await writer.until('with him', () => Math.hypot(west.world.entities.get(bird)!.pos.x - writer.pos.x, west.world.entities.get(bird)!.pos.y - writer.pos.y) < 2.9, 10_000);
  stateOf(west, bird).traits.hardiness = 100;
  const draw = west.rng.chance;
  west.rng.chance = (() => false) as typeof draw;
  writer.send('letter.send', { pigeon: bird, text: 'Le pont est tombé. Passez par le gué.' });
  await toast(writer, 'animals.flewOff');
  west.rng.chance = draw;
  await writer.until('gone', () => !writer.entities.has(bird));
  expect(writer.count(item('paper'))).toBe(1);
  const sent = await writer.next('letter.list', (l) => l.letters.length === 1);
  expect(sent.letters[0]).toMatchObject({ mine: true, outcome: 'flying' });
  // The one it is for knows nothing of it yet.
  reader.send('letter.list', {});
  expect((await reader.next('letter.list')).letters).toEqual([]);

  // Everything stops while it is in the air.
  await west.persistence.flush();
  await west.stop();
  const again = await game.start(0);
  const back = await TestClient.resume(game.ports[0]!, reader.token);
  open.clients.push(back);
  await back.command('clock', 1, 10);
  await back.command('tp', loft.pos.x - 1.5, loft.pos.y, 0);
  await toast(back, 'animals.letterHere');
  const { letters } = await back.next('letter.list', (l) => l.letters.length === 1);
  expect(letters[0]).toMatchObject({ from: 'Ida', mine: false, text: 'Le pont est tombé. Passez par le gué.', outcome: 'arrived' });
  expect(await beasts(again, 'pigeon')).toBe(1);
  await pause(1500);
  expect(await beasts(again, 'pigeon')).toBe(1);
});

test('nobody walks away with the animal of another, nor looks into its bags', async () => {
  const game = await start('thief', 1);
  const core = game.cores[0]!;
  const { c: keeper, at } = await settle(game);
  const thief = await enter(game, 0, { ...at, x: at.x + 1 });
  const [cow] = (await made(keeper, 'cow', 1, 'tame')) as [number];
  await thief.until('seen', () => thief.entities.has(cow));
  const ctx = createContext(core, 'h-combat');
  // On the land of a clan at peace.
  const answer = { entity: 1, owner: keeper.id, clan: 3 };
  createContext(core, 'g-survival').answer('claim', () => answer);
  for (const message of [() => thief.send('animal.lead', { entity: cow, on: true })]) {
    message();
    await toast(thief, 'protection.noWar');
  }
  for (const name of ['animal.harvest', 'animal.slaughter', 'animal.info'] as const) {
    thief.send(name, { entity: cow });
    await toast(thief, 'animals.notYours');
  }
  expect(ctx.allowed('attack', { id: thief.id, player: thief.id }, core.world.entities.get(cow)!)).toBe('protection.noWar');
  expect(ctx.allowed('attack', { id: 99 }, core.world.entities.get(cow)!)).toBeUndefined();
  expect(core.world.entities.get(cow)!.comps.animal!.keeper).toBe(keeper.id);
});

test('a closed stable says nothing of who sleeps inside, until its door opens', async () => {
  const game = await start('stable', 1);
  const core = game.cores[0]!;
  const middle: Pos = { x: ramp.x - 8.5, y: border.y - 0.5, level: 0 };
  const keeper = await enter(game, 0, ramp);
  await keeper.command('tp', middle.x, middle.y);
  await keeper.until('in the house', () => core.world.roomOf(keeper.pos) > 0);
  const [goat] = (await made(keeper, 'goat', 1, 'tame')) as [number];
  await keeper.until('seen', () => keeper.entities.has(goat));
  expect(core.world.roomOf(core.world.entities.get(goat)!.pos)).toBeGreaterThan(0);
  const shut = content.objects.need('door-closed').id;
  const door = Array.from({ length: 576 }, (_, i) => ({ x: Math.floor(middle.x) + (i % 24) - 12, y: Math.floor(middle.y) + Math.floor(i / 24) - 12 })).find((t) => core.world.tile(t.x, t.y, 0)?.object === shut)!;
  const way = door.y > middle.y ? 1 : -1;
  const passer = await enter(game, 0, { x: door.x + 0.5, y: door.y + 0.5 + 2 * way, level: 0 });
  await pause(800);
  passer.send('animal.feed', { entity: goat });
  await toast(passer, 'error.tooFar');
  expect(passer.entities.has(goat)).toBe(false);
  core.world.place(core.world.entities.get(goat)!, { x: door.x + 0.5, y: door.y + 0.5 - 1.2 * way, level: 0 });
  passer.send('door.toggle', door);
  await passer.until('seen through the door', () => passer.entities.has(goat));
});

test('a process that dies loses its last seconds and nothing else: one saddle, one bird, one litter', async () => {
  const game = await start('crash', 1, { BML_FLUSH_MS: '600000' });
  let core = game.cores[0]!;
  let { c } = await settle(game);
  const at = { ...c.pos };
  for (const key of ['saddle', 'paper']) await c.command('give', item(key), 1);
  const [horse] = (await made(c, 'horse', 1, 'tame')) as [number];
  const [bird] = (await made(c, 'pigeon', 1, 'tame')) as [number];
  const [doe] = (await made(c, 'goat', 1, 'tame')) as [number];
  await c.until('seen', () => [horse, bird, doe].every((id) => c.entities.has(id)));
  const loft = core.spawn({ kind: 'structure', def: content.structures.need('pigeon-loft').id, pos: { ...at, x: at.x + 2 }, containers: [] }, 'g-survival')!;
  await pause(1500);
  // It was raised there, and is far from it now.
  stateOf(core, bird).nest = { ...at, x: at.x - 30, loft: loft.id, name: 'Ida', raiser: c.id };
  Object.assign(stateOf(core, doe), { dueAt: core.clock.now() + 60_000 });
  for (const id of [bird, doe]) createContext(core, 'r-animals').touch(core.world.entities.get(id)!);
  await core.persistence.flush();

  const act = async (): Promise<void> => {
    c.send('animal.gear', { entity: horse, gear: 'saddle', on: true });
    await c.until('saddled', () => c.entities.get(horse)?.comps.animal?.gear.length);
    c.send('letter.send', { pigeon: bird, text: 'Tout va bien.' });
    await toast(c, 'animals.flewOff');
    await c.command('clock', 1, 2);
    await c.until('born', () => [...c.entities.values()].some((e) => e.comps.animal?.age === 'young'));
  };
  /** What PostgreSQL holds: saddles in a bag or on a back, birds on the ground or in the air, sheets not written, kids. */
  const counted = async (): Promise<number[]> => {
    const one = async (sql: string): Promise<number> => Number((await core.db.query<{ n: string }>(sql)).rows[0]!.n);
    const kind = (key: string, more = ''): string => `SELECT count(*) AS n FROM entities WHERE kind = 'animal' AND def = ${content.animals.need(key).id} ${more}`;
    const stacks = (key: string): string => `SELECT count(*) AS n FROM containers, jsonb_array_elements(slots) s WHERE jsonb_typeof(s) = 'object' AND (s->>'item')::int = ${item(key)}`;
    return [
      (await one(stacks('saddle'))) + (await one(kind('horse', `AND comps->'animal'->'gear' ? 'saddle'`))),
      (await one(kind('pigeon', `AND comps->'animal' ? 'keeper'`))) + (await one('SELECT count(*) AS n FROM letters WHERE bird IS NOT NULL')),
      (await one(stacks('paper'))) + (await one('SELECT count(*) AS n FROM letters')),
    ];
  };
  const die = async (): Promise<void> => {
    await core.db.query('UPDATE zones SET epoch = epoch + 1');
    await expect(core.stop()).rejects.toThrow();
    core = await game.start(0);
    const back = await TestClient.resume(game.ports[0]!, c.token);
    open.clients.push(back);
    c = back;
    await c.until('there', () => c.entities.has(horse));
  };
  await act();
  await die();
  expect(await counted()).toEqual([1, 1, 1]);
  expect(c.entities.get(horse)!.comps.animal!.gear).toEqual([]);
  expect([c.count(item('saddle')), c.count(item('paper')), c.entities.has(bird)]).toEqual([1, 1, true]);
  const kids = (): number => [...core.world.entities.values()].filter((e) => e.kind === 'animal' && stateOf(core, e.id).parents[0] === doe).length;
  // The same gestures again, saved this time: the birth of the first life was never written.
  await c.until('at hand', () => Math.hypot(c.entities.get(bird)!.comps.pos!.x - c.pos.x, c.entities.get(bird)!.comps.pos!.y - c.pos.y) < 2.5 || void c.send('animal.whistle', {}), 20_000);
  await act();
  const born = kids();
  await core.persistence.flush();
  await die();
  expect(await counted()).toEqual([1, 1, 1]);
  expect([c.count(item('saddle')), c.count(item('paper')), c.entities.has(bird)]).toEqual([0, 0, false]);
  expect(kids()).toBe(born);
  expect(born).toBeLessThanOrEqual(2);
});
