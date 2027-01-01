import { content } from '@bml/content';
import { FLAG, type ServerMessageName, type ServerMessages, type Vec, ZONE_TILES, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { ServerContext } from '../../core/api.ts';
import { createContext } from '../../core/context.ts';
import { type Game, TestClient, plainWorld, startGame } from '../../core/testing.ts';

/** A meadow without anything: each test takes its own corner of it. */
let game: Game;
let ctx: ServerContext;
let home: Vec;
/** Stands in for a member of a clan who may not empty its chests. */
let noTaking = 0;
const clients: TestClient[] = [];
const item = (key: string): number => content.items.need(key).id;
const def = (key: string): number => content.structures.need(key).id;
const recipe = (key: string): number => content.recipes.need(key).id;
const corner = (n: number): Vec => ({ x: home.x + n * 70 + 0.5, y: home.y + 0.5 });
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
async function person(at: Vec, kit: Record<string, number> = {}): Promise<TestClient> {
  const c = await TestClient.guest(game.ports[0]!, at);
  clients.push(c);
  await give(c, kit);
  return c;
}
async function give(c: TestClient, kit: Record<string, number>): Promise<void> {
  for (const [key, qty] of Object.entries(kit)) {
    const before = c.count(item(key));
    await c.command('give', item(key), qty);
    await c.until(key, () => c.count(item(key)) >= before + qty);
  }
}
/** Last thing said on a subject, without consuming it. */
const last = <K extends ServerMessageName>(c: TestClient, name: K): ServerMessages[K] | undefined => c.log.findLast((m) => m.name === name)?.data as ServerMessages[K] | undefined;
const refusal = async (c: TestClient, key: string): Promise<void> => void (await c.next('toast', (t) => t.text.key === key));
async function place(c: TestClient, key: string, dx: number, dy = 0, rot = 0): Promise<number> {
  await wait(260);
  const before = new Set(c.entities.keys());
  c.send('build.place', { structure: def(key), x: Math.floor(c.pos.x) + dx, y: Math.floor(c.pos.y) + dy, rot });
  return c.until(`${key} built (${JSON.stringify(last(c, 'toast')?.text)})`, () => [...c.entities].find(([id, e]) => !before.has(id) && e.kind === 'structure')?.[0]);
}
const slotOf = (c: TestClient, key: string): { container: number; slot: number } => [...c.containers].flatMap(([container, b]) => b.slots.flatMap((s, slot) => (s?.item === item(key) ? [{ container, slot }] : [])))[0]!;
const object = (at: Vec, key: string, dx: number, dy = 0): void => void ctx.tiles.set({ x: Math.floor(at.x) + dx, y: Math.floor(at.y) + dy, level: 0, object: content.objects.need(key).id });
/** Puts a whole stack in the last slot of the belt. */
async function toBelt(c: TestClient, key: string): Promise<void> {
  const [container, belt] = [...c.containers].find(([, b]) => b.kind === 'hotbar')!;
  const slot = belt.slots.length - 1;
  c.send('inv.move', { from: slotOf(c, key), to: { container, slot }, qty: c.count(item(key)) });
  await c.until(`${key} at the belt`, () => c.containers.get(container)!.slots[slot]?.item === item(key));
}
const at = (c: TestClient, dx: number, dy = 0): { x: number; y: number } => ({ x: Math.floor(c.pos.x) + dx, y: Math.floor(c.pos.y) + dy });

beforeAll(async () => {
  const grass = content.grounds.need('grass').id;
  game = await startGame('survival', 1, {}, async (core) => {
    await plainWorld(core);
    const real = core.terrainSource;
    core.terrainSource = async (zone, level) => {
      const t = await real(zone, level);
      return level ? t : { ...t, ground: t.ground.map(() => grass), objects: t.objects.map(() => 0), pois: [] };
    };
  });
  ctx = createContext(game.cores[0]!, 'l-accounts');
  ctx.guard('item.move', (p) => (p.id === noTaking ? 'build.noTake' : undefined));
  const t = lonLatToTile({ lon: 4.3517, lat: 50.8466 });
  const z = zoneOf(zoneIdAt(t.x, t.y));
  home = { x: z.x * ZONE_TILES + 60, y: z.y * ZONE_TILES + 250 };
});
afterAll(async () => {
  await Promise.all(clients.map((c) => c.close()));
  await game.stop();
});

test('one starts without a radio, gathers by hand, needs the right tool, and learns by doing', async () => {
  const c = await person(corner(0));
  expect([...c.containers.values()].flatMap((b) => b.slots.flatMap((s) => (s && content.items.byId(s.item)?.radio ? [s.item] : [])))).toEqual([]);
  object(c.pos, 'pebbles', 1);
  object(c.pos, 'tree', -1);
  c.send('gather.start', at(c, -1));
  await refusal(c, 'gather.needTool');
  const before = last(c, 'skills')!.list.find((s) => s.skill === content.skills.need('foraging').id)!.progress;
  c.send('gather.start', at(c, 1));
  await c.next('gather.state', (g) => g.active);
  // Blow after blow, until nothing is left on the ground.
  await c.until('the tile is empty', () => ctx.tiles.get(at(c, 1).x, at(c, 1).y, 0)?.object === 0, 20_000);
  await c.next('gather.state', (g) => !g.active);
  await c.until('something in the bag', () => c.count(item('stone')) + c.count(item('flint')) > 0);
  expect(last(c, 'skills')!.list.find((s) => s.skill === content.skills.need('foraging').id)!.progress).toBeGreaterThan(before);
  // Stone does not bite into iron.
  object(c.pos, 'ore-iron', 2);
  await give(c, { 'stone-pickaxe': 1 });
  c.send('gather.start', at(c, 2));
  await refusal(c, 'gather.weakTool');
  ctx.tiles.set({ ...at(c, 2), level: 0, object: 0 });
  // The axe opens the tree, and wears.
  await give(c, { 'stone-axe': 1 });
  const wood = c.count(item('wood'));
  c.send('gather.start', at(c, -1));
  await c.until('wood', () => c.count(item('wood')) > wood);
  expect(slotOf(c, 'stone-axe')).toBeDefined();
  await c.until('worn', () => [...c.containers.values()].some((b) => b.slots.some((s) => s?.item === item('stone-axe') && s.wear !== undefined)));
  // Walking away stops it.
  c.step(127, 0);
  await wait(200);
  c.step(127, 0);
  await wait(150);
  for (let i = 0; i < 8; i++) c.step(127, 0);
  await c.next('gather.state', (g) => !g.active);
});

test('the crystal receiver is made by hand, from things one picks up; a job given up comes back whole', async () => {
  const c = await person(corner(0), { wood: 4 });
  const r = content.recipes.need('crystal-receiver');
  const station = r.station;
  await give(c, Object.fromEntries(r.input.map((i) => [i.item, i.qty])));
  await give(c, { 'flint-knife': 1, 'stone-axe': 1 });
  const wood = c.count(item('wood'));
  c.send('craft.queue', { recipe: recipe('plank'), times: 3 });
  await c.next('craft.state', (s) => s.jobs.length === 1);
  await c.until('wood taken', () => c.count(item('wood')) === wood - 3);
  c.send('craft.cancel', { index: 0 });
  await c.until('wood back', () => c.count(item('wood')) === wood);
  const planks = c.count(item('plank'));
  await wait(6500);
  expect(c.count(item('plank'))).toBe(planks);
  let bench: number | undefined;
  if (station) {
    await give(c, Object.fromEntries(content.structures.need(station).cost.map((x) => [x.item, x.qty])));
    c.send('craft.queue', { recipe: r.id, times: 1 });
    await refusal(c, 'craft.where');
    bench = await place(c, station, 1);
    c.send('container.open', { entity: bench });
    await c.next('craft.state', (s) => s.station === bench);
  }
  c.send('craft.queue', { recipe: r.id, times: 1, ...(bench !== undefined && { station: bench }) });
  const job = (await c.next('craft.state', (s) => s.jobs.some((j) => j.recipe === r.id))).jobs[0]!;
  expect(job.endsAt - job.startedAt).toBeLessThanOrEqual(r.seconds * 1000);
  if (bench !== undefined) {
    // A passer-by who may not take from it cannot take the job back either.
    c.send('build.access', { entity: bench, access: 'everyone' });
    const other = await person({ x: c.pos.x, y: c.pos.y + 1 });
    await other.until('shared', () => other.entities.get(bench!)?.comps.build?.access === 'everyone');
    noTaking = other.id;
    other.send('craft.cancel', { station: bench, index: 0 });
    await refusal(other, 'build.noTake');
  }
  await c.command('clock', 30);
  if (bench !== undefined) {
    await c.until('ready', () => c.entities.get(bench!)!.comps.work === undefined && last(c, 'craft.state')!.done.length > 0, 20_000);
    c.send('craft.collect', { station: bench });
  }
  await c.until('the set', () => c.count(item('crystal-receiver')) === 1, 20_000);
  await c.command('clock', 1);
});

test('a shelter: walls, a door one opens, a chest, a bed; one pays, and gets it back', async () => {
  const c = await person(corner(1), { plank: 120, cord: 20, hay: 10, rag: 4, resin: 6 });
  const planks = c.count(item('plank'));
  c.send('build.place', { structure: def('plank-wall'), x: at(c, 9).x, y: at(c, 9).y, rot: 0 });
  await refusal(c, 'error.tooFar');
  await wait(260);
  c.send('build.place', { structure: def('plank-wall'), ...at(c, 0), rot: 0 });
  await refusal(c, 'build.no.somebody');
  const wall = await place(c, 'plank-wall', 2);
  await c.until('paid', () => c.count(item('plank')) === planks - 4);
  await wait(260);
  c.send('build.place', { structure: def('plank-wall'), ...at(c, 2), rot: 0 });
  await refusal(c, 'build.no.taken');
  const door = await place(c, 'plank-door', 2, 1);
  c.send('build.toggle', { entity: door, on: true });
  await c.until('open', () => c.entities.get(door)!.comps.open === true);
  await place(c, 'plank-roof', 1, 1);
  const chest = await place(c, 'plank-chest', 0, 2);
  c.send('container.open', { entity: chest });
  const box = await c.until('its slots', () => [...c.containers].find(([, b]) => b.kind === 'chest')?.[0]);
  const from = slotOf(c, 'hay');
  c.send('inv.move', { from, to: { container: box, slot: 0 }, qty: 10 });
  await c.until('put away', () => c.containers.get(box)!.slots[0]?.item === item('hay'));
  await wait(260);
  c.send('build.remove', { entity: chest });
  await refusal(c, 'build.notEmpty');
  const now = c.count(item('plank'));
  c.send('build.remove', { entity: wall });
  await c.until('gone', () => !c.entities.has(wall));
  await c.until('given back', () => c.count(item('plank')) === now + 4);
  // The same wall twice teaches once.
  const known = (): unknown => last(c, 'skills')!.list.find((s) => s.skill === content.skills.need('building').id);
  const learnt = known();
  await place(c, 'plank-wall', 2);
  await wait(300);
  expect(known()).toEqual(learnt);
  // A better one takes its place, with what it held.
  await give(c, { 'iron-ingot': 4, nails: 10 });
  await wait(260);
  c.send('build.upgrade', { entity: chest });
  const better = await c.until('better', () => [...c.entities].find(([id, e]) => id > door && id !== chest && e.comps.label === undefined && (e.comps.hp?.max ?? 0) >= 500)?.[0]);
  expect(c.entities.has(chest)).toBe(false);
  // A stranger cannot open what is not his: no clan, no friend.
  const thief = await person({ x: corner(1).x, y: corner(1).y + 1 });
  thief.send('container.open', { entity: better });
  await refusal(thief, 'build.notYours');
  thief.send('build.remove', { entity: door });
  await refusal(thief, 'build.notYours');
  c.send('build.access', { entity: better, access: 'everyone' });
  await thief.until('shared', () => thief.entities.get(better)?.comps.build?.access === 'everyone');
  thief.send('container.open', { entity: better });
  await thief.until('opens', () => [...thief.containers.values()].some((b) => b.kind === 'chest' && b.slots.some((x) => x?.item === item('hay'))));
});

test('a claim: the warning first, then nobody else builds there, unless it is shared with him', async () => {
  const c = await person(corner(2), { wood: 60, stone: 40, cord: 6, stick: 12 });
  c.send('build.place', { structure: def('claim-post'), ...at(c, 1), rot: 0 });
  await refusal(c, 'claim.warnFirst');
  c.send('claim.acknowledge', {});
  const post = await place(c, 'claim-post', 1);
  const other = await person({ x: corner(2).x, y: corner(2).y + 2 }, { stick: 12 });
  other.send('build.place', { structure: def('wattle-fence'), ...at(other, 2), rot: 0 });
  await refusal(other, 'build.notYours');
  c.send('claim.share', { entity: post, player: other.id, on: true });
  const until = (await c.next('claim.info', (i) => i.shared.some((x) => x.id === other.id))).upkeepUntil;
  await place(other, 'wattle-fence', 2);
  c.send('build.repair', { entity: post });
  expect((await c.next('claim.info', (i) => i.upkeepUntil > until)).upkeepUntil - until).toBe(7 * 120 * 60_000);
  await game.cores[0]!.persistence.flush();
  const { rows } = await game.cores[0]!.db.query('SELECT shared_with FROM claims WHERE id = $1', [post]);
  expect(rows).toEqual([{ shared_with: [String(other.id)] }]);
});

test('a repeater is fed by what one connects to it, and says so to the radio', async () => {
  const cost = (key: string): Record<string, number> => Object.fromEntries(content.structures.need(key).cost.map((x) => [x.item, x.qty]));
  const c = await person(corner(3), cost('repeater'));
  await give(c, cost('hand-dynamo'));
  const repeater = await place(c, 'repeater', 2);
  const power = (): { on: boolean; supplied: boolean; charge?: number | undefined } | undefined => c.entities.get(repeater)?.comps.power;
  await c.until('on', () => power()?.on && power()!.supplied);
  c.send('power.info', { entity: repeater });
  const alone = await c.next('power.info');
  expect(alone.capacityWh).toBe(300);
  expect(alone.links).toEqual([]);
  const dynamo = await place(c, 'hand-dynamo', -2);
  // Joined at once to what the same person has next to it.
  c.send('power.info', { entity: repeater });
  await c.next('power.info', (i) => i.links.includes(dynamo));
  c.send('power.crank', { entity: dynamo, on: true });
  await c.until('turning', () => c.entities.get(dynamo)!.comps.power?.supplied);
  c.send('power.info', { entity: repeater });
  expect((await c.next('power.info', (i) => i.supplyW >= 60)).drawW).toBeCloseTo(0.3);
  c.send('power.crank', { entity: dynamo, on: false });
  // Switched off, it is off.
  c.send('build.toggle', { entity: repeater, on: false });
  await c.until('off', () => power()?.on === false);
});

test('he dies: his goods stay there, even those at the belt, what serves does not; he gets up elsewhere and takes it back', async () => {
  const c = await person(corner(4), { stone: 9 });
  const flask = c.count(item('water-flask'));
  expect(flask).toBe(1);
  await toBelt(c, 'stone');
  const there = { ...c.pos };
  await c.command('survival.test', 'die', 'cold');
  const death = await c.next('death');
  expect(death.cause.key).toBe('death.cold');
  await c.until('the bag is down', () => c.count(item('stone')) === 0);
  expect(c.count(item('water-flask'))).toBe(1);
  // One does not get up at once.
  c.send('respawn', { at: 'here' });
  await wait(1600);
  expect(c.entities.get(c.id)!.comps.flags! & FLAG.dead).toBe(FLAG.dead);
  const corpse = await c.until('a bag', () => [...c.entities].find(([, e]) => e.kind === 'corpse')?.[0]);
  // First his: a stranger has to wait.
  const thief = await person({ x: there.x + 1, y: there.y });
  await thief.until('sees it', () => thief.entities.has(corpse));
  thief.send('container.open', { entity: corpse });
  await refusal(thief, 'death.notYours');
  await wait(5000);
  c.send('respawn', { at: 'here' });
  await c.until('up', () => c.entities.get(c.id)?.comps.hp?.now === 60);
  await c.until('elsewhere', () => Math.hypot(c.pos.x - there.x, c.pos.y - there.y) > 15);
  await c.command('tp', there.x, there.y);
  await c.until('back', () => c.entities.has(corpse));
  c.send('container.open', { entity: corpse });
  const box = await c.until('its slots', () => [...c.containers].find(([, b]) => b.kind === 'corpse')?.[0]);
  const slots = c.containers.get(box)!.slots;
  for (const [slot, s] of slots.entries()) if (s) c.send('inv.move', { from: { container: box, slot }, to: { container: [...c.containers].find(([, b]) => b.kind === 'bag')![0], slot }, qty: s.qty });
  await c.until('taken back', () => c.count(item('stone')) === 9);
  await c.until('the bag is gone', () => !c.entities.has(corpse));
});

test('time: a crop ripens, hunger falls, what nobody keeps wears out', async () => {
  const c = await person(corner(5), { potato: 2, 'plank': 20, cord: 4 });
  const wall = await place(c, 'plank-wall', -2);
  await wait(260);
  c.send('inv.useAt', { ...slotOf(c, 'potato'), ...at(c, 1) });
  const planted = await c.until(`sown (${JSON.stringify(last(c, 'toast')?.text)})`, () => [...c.entities].find(([, e]) => e.kind === 'structure' && e.comps.stage !== undefined)?.[0]);
  c.send('gather.start', at(c, 1));
  await refusal(c, 'gather.notRipe');
  const crop = content.structures.need('potato-crop').crop!;
  await c.command('clock', 1, crop.stages * crop.minutesPerStage + 60);
  await c.until('ripe', () => c.entities.get(planted)?.comps.stage === crop.stages, 15_000);
  const had = c.count(item('potato'));
  c.send('gather.start', at(c, 1));
  await c.until('harvested', () => !c.entities.has(planted) && c.count(item('potato')) > had);
  await c.until('hungry', () => (last(c, 'vitals')?.hunger ?? 100) < 100);
  await c.until('worn', () => (c.entities.get(wall)?.comps.build?.decay ?? 0) > 0);
  const worn = c.entities.get(wall)!.comps.build!.decay;
  c.send('build.repair', { entity: wall });
  await c.until('mended', () => c.entities.get(wall)!.comps.build!.decay === 0);
  expect(worn).toBeGreaterThan(0);
});

test('two bases that hear each other are one walk apart; a third, silent one is not', async () => {
  const cost = (key: string): Record<string, number> => Object.fromEntries(content.structures.need(key).cost.map((x) => [x.item, x.qty]));
  const start = corner(6);
  const c = await person({ x: start.x, y: start.y + 100 });
  c.send('claim.acknowledge', {});
  const posts: number[] = [];
  for (const dy of [100, 60, 20]) {
    await c.command('tp', start.x, start.y + dy);
    await give(c, cost('claim-post'));
    posts.push(await place(c, 'claim-post', 1));
    if (dy === 20) break;
    await give(c, cost('repeater'));
    await place(c, 'repeater', -2);
  }
  await c.command('tp', start.x, start.y + 100);
  await game.cores[0]!.persistence.flush();
  // The radio has heard of both.
  await c.until('linked', () => {
    c.send('travel.list', {});
    return last(c, 'travel.list')?.bases.find((b) => b.id === posts[1])?.linked;
  }, 30_000);
  expect(last(c, 'travel.list')!.bases.find((b) => b.id === posts[2])?.linked).toBe(false);
  c.send('travel.go', { base: posts[1]! });
  await refusal(c, 'travel.loaded');
  for (const [container, b] of c.containers) if (b.kind === 'bag') for (const [slot, s] of b.slots.entries()) if (s) c.send('inv.drop', { container, slot, qty: s.qty });
  await c.until('empty', () => [...c.containers.values()].every((b) => b.kind !== 'bag' || b.slots.every((x) => !x)));
  // The belt is no second bag.
  await give(c, { stone: 3 });
  await toBelt(c, 'stone');
  c.send('travel.go', { base: posts[1]! });
  await refusal(c, 'travel.loaded');
  c.send('inv.drop', { ...slotOf(c, 'stone'), qty: 3 });
  await c.until('no stone', () => c.count(item('stone')) === 0);
  c.send('travel.go', { base: posts[2]! });
  await refusal(c, 'travel.silent');
  c.send('travel.go', { base: posts[1]! });
  await c.next('travel.state', (s) => s.to === posts[1]);
  await c.command('clock', 10);
  await c.until('there', () => Math.abs(c.pos.y - (start.y + 60)) < 6);
  await c.command('clock', 1);
  // Dead, he may wake up at home.
  await c.command('survival.test', 'die', 'thirst');
  const death = await c.next('death', (d) => d.bases.length === 3);
  await c.until('time', () => { c.send('respawn', { at: 'base', base: posts[0]! }); return Math.abs(c.pos.y - (start.y + 100)) < 6; }, 12_000);
  expect(death.bases.map((b) => b.id).toSorted()).toEqual(posts.toSorted());
});

test('a good cook is fed better by the same meal; a bed that is gone wakes nobody up, a post just planted does', async () => {
  const c = await person({ x: corner(5).x, y: corner(5).y + 60 }, { hay: 20, stick: 20, cord: 20, plank: 20, rag: 20, wood: 20 });
  const eat = async (): Promise<number> => {
    await c.command('survival.test', 'vital', 'hunger', 10);
    await c.until('hungry', () => (last(c, 'vitals')?.hunger ?? 100) <= 10);
    const biscuits = c.count(item('biscuit'));
    c.send('inv.use', slotOf(c, 'biscuit'));
    await c.until('eaten', () => c.count(item('biscuit')) === biscuits - 1 && last(c, 'vitals')!.hunger > 10);
    await wait(3100);
    return last(c, 'vitals')!.hunger;
  };
  const before = await eat();
  await c.command('survival.test', 'skill', 'cooking', 1e6);
  expect(await eat()).toBeGreaterThan(before + 1);
  const bed = content.structures.list.find((d) => d.category === 'bed' && d.cost.length && (d.tier ?? 1) === 1)!;
  await give(c, Object.fromEntries(bed.cost.map((x) => [x.item, x.qty])));
  const id = await place(c, bed.key, 1);
  c.send('home.set', { entity: id });
  await c.next('home.state', (h) => h.chosen === id && h.bases.some((b) => b.id === id));
  c.send('build.remove', { entity: id });
  await c.until('gone', () => !c.entities.has(id));
  await ctx.flush();
  c.send('claim.acknowledge', {});
  await give(c, Object.fromEntries(content.structures.need('claim-post').cost.map((x) => [x.item, x.qty])));
  const post = await place(c, 'claim-post', 1);
  await c.command('survival.test', 'die', 'cold');
  expect((await c.next('death')).bases.map((b) => b.id)).toEqual([post]);
});
