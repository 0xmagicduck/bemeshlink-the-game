import { content } from '@bml/content';
import { NEEDS } from '@bml/content/j-director/cities';
import { DAY_MS, type Pos, type ServerMessages, type Vec, ZONE_TILES, daylight, regionOf, supplyAt, weatherAt, zoneOrigin } from '@bml/shared';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { ServerContext } from '../../core/api.ts';
import { createContext } from '../../core/context.ts';
import { type Game, TestClient, clearRow, startGame } from '../../core/testing.ts';
import { CITIES, closest } from './service.ts';

/** Brussels and its nearest neighbour, in two processes. */
let game: Game;
let ctx: ServerContext[];
let [ada, bob]: TestClient[] = [];
const item = (key: string): number => content.items.need(key).id;
const here = CITIES.find((c) => c.name === 'Bruxelles')!;
const there = closest(here).find((c) => c.zone % 2 !== here.zone % 2)!;
const at = (id: number): ServerContext => ctx.find((c) => c.players.get(id))!;
const stations = (c: ServerContext): { pos: Pos; id: number; on: boolean }[] => [...c.entities.owned('structure')].filter((e) => e.def === content.structures.need('city-station').id).map((e) => ({ pos: e.pos, id: e.id, on: e.comps.power?.on ?? false }));
const last = (c: TestClient): ServerMessages['city.list'] | undefined => c.log.findLast((m) => m.name === 'city.list')?.data as ServerMessages['city.list'] | undefined;
const keys = (m: ServerMessages['chronicle']): string[] => m.entries.map((e) => e.text.key.replace(/\.\d$/, ''));
const flush = async (): Promise<void> => void (await Promise.all(game.cores.map((core) => core.persistence.flush())));
const linked: { process: string; city: number; total: number }[] = [];
async function read(c: TestClient): Promise<string[]> {
  await flush();
  c.send('chronicle.read', {});
  return keys(await c.next('chronicle'));
}
async function person(city: Vec): Promise<TestClient> {
  const c = await TestClient.guest(game.ports[1]!, { x: city.x + 0.5, y: city.y + 0.5 });
  await c.command('director', 'station');
  await c.until('beside the station', () => at(c.id)?.entities.near(at(c.id).players.get(c.id)!.pos, 4, 'structure').length);
  return c;
}
async function give(c: TestClient, key: string, qty: number): Promise<void> {
  await c.until(key, () => c.count(item(key)) > 0);
  const [container, slot] = [...c.containers].flatMap(([id, b]) => b.slots.flatMap((s, i) => (s?.item === item(key) ? [[id, i] as const] : [])))[0]!;
  c.send('city.contribute', { city: here.id, container, slot, qty });
}

beforeAll(async () => {
  game = await startGame('director', 2, { BML_ZONE_IDLE_MS: '600000', BML_LINGER_MS: '0' });
  ctx = game.cores.map((core) => createContext(core, 'j-director'));
  for (const c of ctx) c.events.on('city.linked', (e) => void linked.push({ process: c.config.process, ...e }));
  ada = await person(here.pos);
  bob = await person(there.pos);
});
afterAll(() => game?.stop());

test('a station stands in the open, once, and nobody can break it or take it down', async () => {
  expect(ctx.flatMap(stations)).toHaveLength(2);
  const c = at(ada!.id);
  const e = c.entities.get(stations(c)[0]!.id)!;
  expect(c.allowed('attack', { id: ada!.id, player: ada!.id }, e)).toBe('city.untouchable');
  expect(c.allowed('structure.remove', c.players.get(ada!.id)!, e)).toBe('city.untouchable');
});
test('nothing is read from afar', async () => {
  const c = await TestClient.guest(game.ports[0]!, { x: here.pos.x + 0.5, y: here.pos.y + 200 });
  for (const ask of [() => c.send('city.list', undefined as never), () => c.send('chronicle.read', {}), () => c.send('city.contribute', { city: here.id, container: [...c.containers.keys()][0]!, slot: 0, qty: 1 })]) {
    ask();
    expect((await c.next('toast')).text.key).toBe('city.away');
  }
  // Nor from the other side of the street, where its light still falls.
  const station = stations(at(ada!.id))[0]!.pos;
  await c.command('tp', Math.floor(station.x), Math.floor(station.y) + 5);
  await c.until('across the street', () => Math.abs(c.pos.y - station.y) < 7);
  c.send('city.list', undefined as never);
  expect((await c.next('toast')).text.key).toBe('city.away');
  expect(c.log.some((m) => m.name === 'city.list' || m.name === 'chronicle')).toBe(false);
  await c.close();
});
test('two people bring what is missing: nothing is lost, the last piece gives the voice back', async () => {
  const eve = await person(here.pos);
  ada!.send('city.list', undefined as never);
  const first = await ada!.next('city.list');
  expect(first.cities[0]).toMatchObject({ id: here.id, name: 'Bruxelles', connected: false, progress: 0 });
  expect(first.cities.slice(1).every((c) => !c.connected && !c.needs.length)).toBe(true);
  for (const [key, qty] of NEEDS) for (let n = qty; n > 0; n -= 20) await ada!.command('give', item(key), Math.min(n, 20));
  await eve.command('give', item('plank'), 20);
  await ada!.command('give', item('biscuit'), 1);
  await give(ada!, 'biscuit', 1);
  expect((await ada!.next('toast', (t) => t.text.key.startsWith('city.'))).text.key).toBe('city.useless');
  // Both at once: 30 planks are wanted, 40 are offered.
  const planks = NEEDS[0]![1];
  await ada!.until('everybody has his planks', () => ada!.count(item('plank')) === planks && eve.count(item('plank')) === 20);
  const [mine, hers] = [ada!.count(item('plank')), eve.count(item('plank'))];
  await Promise.all([give(ada!, 'plank', 20), give(eve, 'plank', 20)]);
  await ada!.until('planks received', () => last(ada!)?.cities[0]!.needs[0]?.done === planks);
  const onGround = (): number => ctx.flatMap((c) => [...c.entities.owned('item')]).flatMap((e) => e.comps.stack ?? []).reduce((n, s) => n + (s.item === item('plank') ? s.qty : 0), 0);
  await ada!.until('the rest is at their feet', () => ada!.count(item('plank')) + eve.count(item('plank')) + onGround() === mine + hers - planks);
  for (const [key] of NEEDS.slice(1)) for (let left = ada!.count(item(key)); left > 0; left = ada!.count(item(key))) {
    await give(ada!, key, 999);
    await ada!.until(`${key} taken`, () => ada!.count(item(key)) < left);
  }
  await ada!.until('it speaks', () => last(ada!)?.cities[0]!.progress === 100);
  await ada!.until('its lamps are on', () => stations(at(ada!.id))[0]!.on);
  expect(await read(ada!)).toContain('chronicle.city.repaired');
  await eve.close();
});
test('a far town is news only once the network goes there', async () => {
  await bob!.command('director', 'repair');
  await bob!.until('repaired', () => ctx[0]!.replica('j-director.station').get(there.id)?.on);
  const before = (await read(ada!)).filter((k) => k === 'chronicle.city.repaired').length;
  // Between the two, somebody lays a cable: the director only asks whether there is a way.
  const { rows } = await game.cores[0]!.db.query<{ id: string; node_id: string }>('SELECT id, node_id FROM cities WHERE id = ANY($1)', [[here.id, there.id]]);
  await flush();
  const [a, b] = [here, there].map((c) => Number(rows.find((r) => Number(r.id) === c.id)!.node_id));
  ctx[0]!.service('radio').cast('cable.set', { id: ctx[0]!.newId(), a: a!, b: b! });
  await ada!.until('both towns are linked', () => [here, there].every((c) => ctx[0]!.replica('city').get(c.id)?.connected), 40_000);
  await vi.waitFor(() => expect(new Set(linked.map((l) => `${l.process} ${l.city}`)).size).toBe(4));
  const after = await read(ada!);
  expect(after).toContain('chronicle.city.linked');
  expect(after.filter((k) => k === 'chronicle.city.repaired').length).toBeGreaterThanOrEqual(before);
  ada!.send('city.list', undefined as never);
  await ada!.until('the others are known', () => last(ada!)!.cities.find((c) => c.id === there.id)?.connected);
  // Everybody hears of it: a third town, silent, tells nothing of the two.
  const third = CITIES.find((c) => c.name === 'Lisboa')!;
  const far = await person(third.pos);
  expect((await read(far)).filter((k) => k.startsWith('chronicle.city'))).toEqual([]);
  await far.close();
});
test('the voice of a station is heard on its frequency, and a great solar storm by whoever has short waves', async () => {
  await ada!.command('give', item('vhf-receiver'), 1);
  const set = (): number | undefined => (ada!.log.findLast((m) => m.name === 'radio.nodes')?.data as ServerMessages['radio.nodes'] | undefined)?.nodes.find((n) => n.band === 'vhf')?.id;
  const node = await ada!.until('a receiver', set);
  ada!.send('radio.tune', { node, band: 'vhf', freq: 144_175 + 50 * (here.id % 36) });
  const heard: (string | undefined)[] = [];
  for (const c of ctx) c.events.on('radio.received', (r) => void (r.player === ada!.id && r.kind === 'beacon' && heard.push(r.beacon)));
  // Ninety seconds at most between two bulletins: five of ours.
  await ada!.command('clock', 20);
  await ada!.until('the voice of the town', () => heard.includes(`city:${here.id}`), 30_000);
  await ada!.command('clock', 1);
  await ada!.command('give', item('regenerative-receiver'), 1);
  await ada!.command('director', 'event', 'solar-storm');
  await ada!.next('radio.weather', (m) => m.storm > 100);
  await bob!.next('world.event', (e) => e.event === content.events.need('solar-storm').id);
  await ada!.command('director', 'end', 'solar-storm');
});
test('a region freezes, its people feel it, the others know nothing', async () => {
  const sky = (c: TestClient): number => at(c.id).weather.at(at(c.id).players.get(c.id)!.pos).celsius;
  const far = await person(CITIES.find((c) => c.name === 'Lisboa')!.pos);
  const before = sky(ada!);
  await ada!.command('director', 'event', 'cold-snap');
  const told = await ada!.next('world.event', (e) => e.event === content.events.need('cold-snap').id);
  expect(regionOf(told.cell!)).toBe(here.region);
  expect(sky(ada!)).toBeLessThan(before - 7);
  // Felt by the process of the player, written by that of the director: not in the same tick.
  await vi.waitFor(async () => expect(await read(ada!)).toContain('chronicle.event.cold-snap'), 10_000);
  await new Promise((r) => setTimeout(r, 4000));
  expect(far.log.some((m) => m.name === 'world.event' && (m.data as ServerMessages['world.event']).id === told.id)).toBe(false);
  await ada!.command('director', 'end', 'cold-snap');
  await ada!.next('world.event.end', (e) => e.id === told.id);
  expect(sky(ada!)).toBeGreaterThan(before - 3);
  await far.close();
});
test('whoever walks out of an event is told, also when another process holds the place he comes to', async () => {
  const eve = await person(here.pos);
  await eve.command('director', 'event', 'heat-wave');
  const told = await eve.next('world.event', (e) => e.event === content.events.need('heat-wave').id);
  // The last zone it reaches towards the east, and the first it does not: two neighbours, two processes.
  const o = zoneOrigin(told.cell!);
  const border = { x: o.x + Math.ceil((told.radius + 1) / ZONE_TILES) * ZONE_TILES, y: o.y + ZONE_TILES / 2 };
  await eve.command('tp', border.x - 30, border.y);
  await eve.next('world.event', (e) => e.id === told.id);
  const owner = at(eve.id);
  // The other side belongs to the other process: it comes a little later.
  await eve.until('ground on both sides', () => owner.tiles.get(border.x + 8, border.y, 0));
  const y = clearRow((a, b) => owner.tiles.blocked(a, b, 0), border.x, border.y, 8) + 0.5;
  await eve.command('tp', border.x - 6, y);
  await eve.until('the border', () => Math.abs(eve.pos.y - y) < 2 && Math.abs(eve.pos.x - border.x + 6) < 2);
  await eve.walk({ x: border.x + 6, y });
  expect(at(eve.id)).not.toBe(owner);
  await eve.next('world.event.end', (e) => e.id === told.id);
  await ada!.command('director', 'end', 'heat-wave');
  await eve.close();
});
test('under the Veil, panels give next to nothing, and only there', async () => {
  const noon = Array.from({ length: 48 }, (_, n) => ctx[0]!.clock.now() + (n * DAY_MS) / 48).find((t) => daylight(t, here.pos.x) === 1 && weatherAt(t, here.pos.x, here.pos.y).kind !== 'storm')!;
  const real = Date.now();
  for (const core of game.cores) core.clock.set({ game: noon, real, scale: 1 });
  const panel = { drawW: 0, supplyW: 0, solarW: 100, windW: 0 };
  const sun = (x: number): number => supplyAt(panel, ctx[0]!.clock.now(), x, here.pos.y);
  const [before, far] = [sun(here.pos.x), sun(here.pos.x + 40_000)];
  await ada!.command('director', 'event', 'blackout');
  const told = await ada!.next('world.event', (e) => e.event === content.events.need('blackout').id);
  expect(sun(here.pos.x) / before).toBeCloseTo(1 - (0.7 * told.power) / 255, 1);
  expect(sun(here.pos.x + 40_000) / far).toBeCloseTo(1, 1);
  await ada!.command('director', 'end', 'blackout');
  await ada!.next('world.event.end', (e) => e.id === told.id);
  expect(sun(here.pos.x) / before).toBeCloseTo(1, 1);
  // A base that slept counts its days later.
  expect(supplyAt(panel, told.startsAt, here.pos.x, here.pos.y)).toBeLessThan(before / 1.5);
});
test('a felled tree grows again, ore opens elsewhere, and nothing grows through a wall', async () => {
  const c = at(ada!.id);
  const p = c.players.get(ada!.id)!;
  const zone = { x: Math.floor(p.pos.x / ZONE_TILES) * ZONE_TILES, y: Math.floor(p.pos.y / ZONE_TILES) * ZONE_TILES };
  const found = (key: string, n: number, away = 30): Pos[] => {
    const out: Pos[] = [];
    for (let i = 0; i < ZONE_TILES ** 2 && out.length < n; i++) {
      const t = { x: zone.x + (i % ZONE_TILES), y: zone.y + Math.floor(i / ZONE_TILES), level: 0 };
      if (content.objects.byId(c.tiles.get(t.x, t.y, 0)?.object ?? 0)?.key === key && Math.hypot(t.x - p.pos.x, t.y - p.pos.y) > away) out.push(t);
    }
    return out;
  };
  const total = (key: string): number => found(key, Infinity, 0).length;
  const [tree, built] = found('tree', 2) as [Pos, Pos];
  const fell = (t: Pos, key: string): void => {
    c.tiles.set({ ...t, object: 0 });
    c.events.emit('object.gathered', { player: p.id, object: key, at: t });
  };
  c.tiles.set({ ...found('bush', 1)[0]!, object: content.objects.need('ore-iron').id });
  const ore = found('ore-iron', 1)[0]!;
  for (const t of [tree, built]) fell(t, 'tree');
  fell(ore, 'ore-iron');
  const wall = content.structures.need('plank-wall');
  const e = c.entities.spawn({ kind: 'structure', def: wall.id, pos: { x: built.x + 0.5, y: built.y + 0.5, level: 0 }, comps: { hp: { now: wall.hp, max: wall.hp }, build: { rot: 0, tier: 1, decay: 0, owner: 1, access: 'owner' } } })!;
  await ada!.command('director', 'work');
  await new Promise((r) => setTimeout(r, 500));
  expect(c.tiles.get(tree.x, tree.y, 0)!.object).toBe(0);
  // Two weeks of the game at once, in every process.
  const hurt = vi.fn();
  for (const x of ctx) x.onEffect('damage', hurt);
  const real = Date.now();
  for (const core of game.cores) core.clock.set({ game: core.clock.now() + 60 * DAY_MS, real, scale: 1 });
  await ada!.command('director', 'work');
  await vi.waitFor(() => expect(content.objects.byId(c.tiles.get(tree.x, tree.y, 0)!.object)?.key).toBe('tree'));
  expect(c.tiles.get(built.x, built.y, 0)!.object).toBe(0);
  expect(c.tiles.get(ore.x, ore.y, 0)!.object).toBe(0);
  // Sixty draws may all fall badly: it then tries again at the next round.
  await vi.waitFor(async () => {
    if (!total('ore-iron')) await ada!.command('director', 'work');
    expect(total('ore-iron')).toBe(1);
  }, { timeout: 10_000, interval: 300 });
  // Nobody came back for that wall.
  expect(e.comps.build!.decay).toBe(100);
  await vi.waitFor(() => expect(hurt).toHaveBeenCalledWith(expect.objectContaining({ id: e.id }), expect.objectContaining({ direct: true })));
  // The regions have caught up too, without holding anybody back.
  await ada!.until('the days went by', () => [...c.replica('region').values()].length > 300);
});
test('the world is the same after a restart', async () => {
  await flush();
  const before = (await game.cores[0]!.db.query('SELECT id, node_id, voice_id, repaired_at FROM cities ORDER BY id')).rows;
  const holder = game.cores.find((core) => core.services.held().includes('director'))!;
  await holder.services.stop();
  await ada!.until('it runs again', () => game.cores.some((core) => core.services.running().some((r) => r.name === 'director')), 30_000);
  await flush();
  expect((await game.cores[0]!.db.query('SELECT id, node_id, voice_id, repaired_at FROM cities ORDER BY id')).rows).toEqual(before);
  expect(ctx[0]!.replica('j-director.station').get(here.id)?.on).toBe(true);
  expect(await read(ada!)).toContain('chronicle.city.repaired');
});
