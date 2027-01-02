import { content } from '@bml/content';
import { CHUNK_TILES, CLIENT_MESSAGES, type ClientMessageName, type Pos, type ServerMessageName, ZONE_TILES, chunkIdAt, deltaX, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Core } from '../../core/core.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';
import { VIEW_CHUNKS } from '../../core/zones.ts';
import { PLACES, leaves, placeIn, shapes } from './privacy.fixture.ts';

/**
 * A spy who wrote his own client: he sends every message of the protocol, with the ids of people he cannot perceive, and reads every
 * frame. Nobody has to add the messages of a new lot here: they come from the table.
 */
class Spy extends TestClient {
  frames: { name: ServerMessageName; data: unknown; at: Pos }[] = [];
  constructor(port: number) {
    super(port);
    const list = this.log;
    const keep = list.push.bind(list);
    // `next` consumes the log: a copy, with where he stood when it came.
    list.push = (...m) => {
      for (const one of m) {
        const frame = { name: one.name, data: structuredClone(one.data) as unknown, at: this.pos };
        this.frames.push(frame);
        // The frame is read to its end first: it holds his own new place.
        queueMicrotask(() => (frame.at = { ...this.pos }));
      }
      return keep(...m);
    };
  }
}
let game: Game;
let core: Core;
let spy: Spy;
/** In view, so that the test proves it would see the others. */
let neighbour: TestClient;
const hidden: { why: string; c: TestClient; away: boolean }[] = [];
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const item = (key: string): number => content.items.need(key).id;
/** He can neither open his own account to harm, nor be an administrator: these are for others to test. */
const NOT_SENT = /^(?:hello|ping|session\.|account\.|spawn\.|admin\.|respawn)/;

beforeAll(async () => {
  game = await startGame('privacy', 2);
  core = game.cores[0]!;
  const liege = lonLatToTile({ lon: 5.57, lat: 50.63 });
  const zone = zoneOf(zoneIdAt(liege.x, liege.y));
  const column = zone.x - (zone.x % 2);
  const middle = { x: (column + 0.5) * ZONE_TILES, y: (zone.y + 0.5) * ZONE_TILES, level: 0 };
  const join = async (process: number, at: Pos): Promise<TestClient> => {
    const c = await TestClient.guest(game.ports[process]!, at);
    await c.command('give', item('stone'), 3);
    return c;
  };
  const inside = await join(0, middle);
  await inside.command('tp', middle.x, middle.y);
  await inside.until('in the house', () => core.world.roomOf(inside.pos) > 0);
  // In front of the house, on the side of its door, which is closed.
  const here = { x: middle.x + 14.5, y: middle.y + 14.5, level: 0 };
  const below = await join(0, { ...here, x: here.x + 400 });
  await below.command('tp', here.x + 1, here.y, -1);
  await below.until('below', () => below.pos.level === -1);
  const edge = await join(0, { x: here.x - 2.5 * CHUNK_TILES, y: here.y - 2.6 * CHUNK_TILES, level: 0 });
  const far = await join(1, { x: middle.x + ZONE_TILES * 31, y: middle.y + 77, level: 0 });
  await edge.command('give', item('mesh-companion'), 1);
  hidden.push({ why: 'behind a wall', c: inside, away: false }, { why: 'on the level below', c: below, away: false }, { why: 'just outside the view', c: edge, away: true }, { why: 'in the zone of another process', c: far, away: true });
  neighbour = await join(0, { ...here, x: here.x + 2 });
  spy = (await Spy.guest(game.ports[0]!, here)) as Spy;
  await spy.command('give', item('mesh-companion'), 1);
  await spy.until('the neighbour', () => spy.entities.has(neighbour.id));
}, 90_000);
afterAll(async () => {
  for (const c of [spy, neighbour, ...hidden.map((h) => h.c)]) c?.ws.terminate();
  await game.stop();
});

const COST: Record<string, number> = { talk: 15, 'radio.send': 30, 'door.toggle': 10 };
/** The fields that name somebody or something, in a message of a client. */
const IDS = /^(?:player|entity|node|contact|npc|carrier|cart|station|base|id|claim|from|to|a|b|contract|pigeon|room|heard|message|notice|proposal|clan|war|plan|city|role)$/;
function aimed(value: unknown, key: string, turn: number): unknown {
  if (Array.isArray(value)) return value.map((v, i) => aimed(v, key, turn + i));
  if (ArrayBuffer.isView(value)) return value;
  if (value && typeof value === 'object') {
    const out = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, aimed(v, k, turn)]));
    if ('x' in out && 'y' in out) Object.assign(out, { x: Math.floor(spy.pos.x) + (turn % 5) - 2, y: Math.floor(spy.pos.y) + (turn % 3) - 1 }, 'level' in out && { level: 0 });
    return out;
  }
  const { c } = hidden[turn % hidden.length]!;
  if (typeof value === 'number' && key === 'container') return [...c.containers.keys()][0];
  if (typeof value === 'number' && IDS.test(key)) return c.id;
  return key === 'callsign' ? 'Nomad' : value;
}

test('whatever a client asks, no frame tells where somebody out of sight is, nor that he is there', async () => {
  const sent = new Set<ClientMessageName>();
  const before = spy.frames.length;
  for (const h of hidden) h.c.send('talk', { text: 'secret' });
  for (const [name, codec] of Object.entries(CLIENT_MESSAGES)) {
    if (NOT_SENT.test(name)) continue;
    for (const [i, s] of shapes(codec, 5).flatMap((shape) => hidden.map(() => shape)).entries()) {
      try {
        spy.send(name as ClientMessageName, aimed(s, '', i) as never);
        sent.add(name as ClientMessageName);
      } catch {
        // An id where the codec wants a byte: this sample cannot exist.
      }
      // The gateway hangs up on who sends more than 60 a second, and these count for several.
      await wait(20 * (COST[name] ?? 1));
      if (spy.closed) throw new Error(`hung up after ${name}`);
      if (i % 3 === 0) hidden[i % hidden.length]!.c.step(i % 2 ? 40 : -40, 0, false);
    }
  }
  await wait(1500);
  expect(Object.keys(CLIENT_MESSAGES).filter((n) => !NOT_SENT.test(n) && !sent.has(n as ClientMessageName))).toEqual([]);
  await spy.alive();

  const frames = spy.frames;
  // He did receive, and would have seen them.
  expect(frames.length - before).toBeGreaterThan(200);
  expect(frames.some((f) => JSON.stringify(f.data).includes(String(neighbour.id)))).toBe(true);
  const names = new Set<string>();
  for (const { name, data, at } of frames) {
    names.add(name);
    for (const [path, value] of leaves(name, data)) {
      const where = `${path} = ${String(value).slice(0, 60)}`;
      for (const { why, c, away } of hidden) {
        // Her station advertises herself on the air: a contact is earned, its place is not.
        const onAir = why === 'just outside the view' && path.startsWith('radio.');
        if (!onAir && typeof value === 'number') expect(value === c.id || c.containers.has(value), `${where} names who is ${why}`).toBe(false);
        if (typeof value === 'string') {
          expect(value.includes('secret'), `${where} is the voice of who is ${why}`).toBe(false);
          // A text may hold a place, or a number, as well as a field.
          for (const n of (value.match(/\d{5,}/g) ?? []).map(Number)) {
            expect(n === c.id || (away && (Math.abs(n - c.pos.x) < 8 || Math.abs(n - c.pos.y) < 8 || n === zoneIdAt(c.pos.x, c.pos.y))), `${where} says who or where somebody is, ${why}`).toBe(false);
          }
        }
        if (typeof value !== 'number' || !away) continue;
        const near = Math.abs(value - c.pos.x) < 8 || Math.abs(value - c.pos.y) < 8 || (value === zoneIdAt(c.pos.x, c.pos.y) && zoneIdAt(at.x, at.y) !== value);
        // His own column may be one of hers only if they are together.
        expect(near, `${where} is where somebody is, ${why}`).toBe(false);
      }
      const place = typeof value === 'number' ? placeIn(path) : undefined;
      if (!place) continue;
      const audience = 'at' in place ? PLACES[place.at] ?? PLACES[place.at.replace(/^snapshot\.(?:enter|change)\.comps\./, 'comps.')] : undefined;
      expect(audience, `${where} is not in the list of places`).toBeDefined();
    }
    for (const { x, y, path } of pairs(name, data)) {
      const audience = PLACES[path];
      if (path === 'comps.velocity' || path.endsWith('.velocity')) continue;
      expect(audience, path).toBeDefined();
      const reach = (VIEW_CHUNKS + 1) * CHUNK_TILES;
      if (x || y) expect(Math.max(Math.abs(deltaX(at.x, x)), Math.abs(y - at.y)), `${path} at ${x - at.x}, ${y - at.y}`).toBeLessThan(audience === 'own' ? 12 : reach);
    }
    const chunks = name === 'chunk' || name === 'tiles' ? [(data as { chunk: number }).chunk] : [];
    for (const id of chunks) expect(around(at, VIEW_CHUNKS + 1).has(id), `${name} ${id} is out of view`).toBe(true);
  }
  expect([...names]).toEqual(expect.arrayContaining(['snapshot', 'chunk', 'toast', 'welcome']));
}, 180_000);

function* pairs(path: string, value: unknown): Generator<{ path: string; x: number; y: number }> {
  if (Array.isArray(value)) for (const v of value) yield* pairs(path, v);
  else if (value && typeof value === 'object' && !ArrayBuffer.isView(value)) {
    const { x, y } = value as { x?: number; y?: number };
    if (x !== undefined && y !== undefined) yield { path, x, y };
    for (const [k, v] of Object.entries(value)) yield* pairs(`${path}.${k}`, v);
  }
}
function around(at: Pos, reach: number): Set<number> {
  const out = new Set<number>();
  for (const level of [0, -1]) for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) out.add(chunkIdAt(at.x + dx * CHUNK_TILES, at.y + dy * CHUNK_TILES, level));
  return out;
}
