import { content } from '@bml/content';
import { CHUNK_TILES, FLAG, chunkIdAt } from '@bml/shared';
import { signal } from '@preact/signals';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ClientContext } from '../../core/api.ts';
import type { CueParams, Situation, SoundEngine } from '../../core/sound.ts';
import { type Ear, listen, sideOf } from './listen.ts';

const AT = { x: 1_000_000.5, y: 700_000.5, level: 0 };
const calm: Situation = { time: 'day', biome: 'forest', danger: 0, combat: false, boss: undefined, base: false, raid: false, dead: false, radioContact: false };

/** A player alone in a forest, and the messages one chooses to send him. */
function world() {
  const cues: [string, CueParams][] = [];
  const lasting = new Map<string, CueParams>();
  const once: [string, object | undefined][] = [];
  let asked: (Situation & { title?: boolean }) | undefined;
  const handlers = new Map<string, ((m: unknown) => void)[]>();
  const entities = new Map<number, unknown>([[1, { id: 1, kind: 'player', def: 0, comps: { pos: AT, flags: 0 }, shown: AT }]]);
  const revision = signal(0);
  const opened = signal<string | undefined>(undefined);
  const ear: Ear = {
    cue: (key, params) => void cues.push([key, params]),
    sustain: (key, id, params) => void (params ? lasting.set(`${key}#${id}`, params) : lasting.delete(`${key}#${id}`)),
    volumes: () => undefined, listen: () => undefined, place: () => undefined, tick: () => undefined,
    situation: (s) => void (asked = s),
    once: (piece, mood) => void once.push([piece, mood]),
  };
  const ctx = {
    on: (name: string, then: (m: unknown) => void) => void handlers.set(name, [...(handlers.get(name) ?? []), then]),
    text: () => 'un deux trois', test: signal(false),
    sound: { situation: signal(calm) },
    ui: { opened },
    state: { entities, revision, playing: signal(true), me: signal({ id: 1 }), now: () => 0, weather: signal({ kind: 'clear', intensity: 0, wind: 5, celsius: 15 }), containers: signal(new Map([[7, { id: 7, kind: 'bag', entity: 1, slots: [] }]])), tile: () => undefined },
  } as unknown as ClientContext;
  const engine: SoundEngine = listen(ctx, ear);
  return {
    cues, lasting, once, entities, opened, engine,
    asked: () => asked,
    names: () => cues.map(([k]) => k),
    say: (name: string, m: unknown) => handlers.get(name)?.forEach((h) => h(m)),
    put: (e: { id: number; kind: string; def: number; comps: object; x?: number }) => {
      entities.set(e.id, { ...e, shown: { x: AT.x + (e.x ?? 3), y: AT.y, level: 0 } });
      revision.value++;
    },
    wait: (ms: number) => vi.advanceTimersByTime(ms),
  };
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearInterval', 'clearTimeout', 'performance'] });
  vi.spyOn(Math, 'random').mockReturnValue(0.99);
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  vi.stubGlobal('addEventListener', () => undefined);
  vi.advanceTimersByTime(20_000);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('a door, a blow and an effect of the server are heard without a word from their lots', () => {
  const w = world();
  const open = content.objects.list.find((o) => o.toggles && !o.solid)!;
  w.say('tiles', { chunk: chunkIdAt(AT.x, AT.y, 0), changes: [{ at: (Math.floor(AT.y) % CHUNK_TILES) * CHUNK_TILES + (Math.floor(AT.x) % CHUNK_TILES), ground: 0, object: open.id }] });
  w.put({ id: 9, kind: 'mob', def: content.mobs.list[0]!.id, comps: { hp: { now: 5, max: 9 } } });
  w.say('combat.hit', { source: 1, target: 9, amount: 40, lethal: true });
  w.say('effect', { key: 'combat.explosion', pos: AT, dir: 0, power: 255 });
  w.wait(5);
  expect(w.names()).toEqual(['door.open', 'combat.hit', 'combat.kill', 'combat.explosion']);
  // Right where it is.
  expect(w.cues[0]![1].at).toEqual({ x: AT.x, y: AT.y });
});
test('a lot that gives its own sound for the same thing is the one that is heard', () => {
  const w = world();
  w.say('effect', { key: 'combat.explosion', pos: AT, dir: 0, power: 255 });
  w.engine.cue('combat.grenade', {});
  w.wait(5);
  expect(w.names()).toEqual(['combat.grenade']);
  // A step is not about the same thing.
  w.wait(500);
  w.say('effect', { key: 'trap.snap', pos: AT, dir: 0, power: 255 });
  w.engine.cue('step.grass', {});
  w.wait(5);
  expect(w.names()).toEqual(['combat.grenade', 'step.grass', 'trap.snap']);
});
test('what was already so when it came into view is silent; what changes is heard once', () => {
  const w = world();
  const wolf = content.mobs.list.find((m) => m.key.includes('wolf')) ?? content.mobs.list[0]!;
  const comps = { act: { kind: 'swing', seq: 4, dir: 0 }, mood: 'idle' };
  w.put({ id: 5, kind: 'mob', def: wolf.id, comps });
  w.wait(5);
  expect(w.names()).toEqual([]);
  w.put({ id: 5, kind: 'mob', def: wolf.id, comps: { ...comps, mood: 'chasing' } });
  w.put({ id: 5, kind: 'mob', def: wolf.id, comps: { ...comps, mood: 'attacking' } });
  w.wait(5);
  expect(w.cues).toEqual([['mob.threat', { at: expect.anything(), variant: wolf.key }]]);
});
test('the music follows what can be seen, whatever the other lots say', () => {
  const w = world();
  w.wait(500);
  expect(w.asked()).toMatchObject({ combat: false, danger: 0, title: false });
  w.put({ id: 5, kind: 'mob', def: content.mobs.list[0]!.id, comps: { mood: 'chasing' }, x: 6 });
  w.put({ id: 1, kind: 'player', def: 0, comps: { pos: AT, flags: FLAG.inCombat }, x: 0 });
  w.wait(500);
  expect(w.asked()!.combat).toBe(true);
  expect(w.asked()!.danger).toBeCloseTo(0.75);
  w.put({ id: 8, kind: 'structure', def: content.structures.list[0]!.id, comps: {}, x: 9 });
  for (const mine of [false, true]) {
    w.say('claim.info', { entity: 8, radius: 12, mine });
    w.wait(500);
    expect(w.asked()!.base).toBe(mine);
  }
  const boss = content.bosses.list[0]!;
  w.put({ id: 6, kind: 'mob', def: boss.id, comps: { mood: 'attacking' }, x: 4 });
  w.wait(500);
  expect(w.asked()!.boss).toBe(boss.key);
});
const set = { id: 3, band: 'vhf', freq: 145_000, on: true, txPower: 5 };
const signalAt = (snr: number) => ({ node: 3, signal: { snr, rssi: -90 }, jammed: false });
test('a set that nobody touches is silent; turned, it breathes, quieter as the signal rises; then it shuts up', () => {
  const w = world();
  w.say('radio.nodes', { nodes: [set] });
  w.wait(2000);
  expect([...w.lasting.keys()].some((k) => k.startsWith('radio.'))).toBe(false);
  w.say('radio.signal', signalAt(0));
  w.say('radio.nodes', { nodes: [{ ...set, freq: 145_100 }] });
  w.wait(300);
  const hiss = [...w.lasting].find(([k]) => k.startsWith('radio.hiss'))!;
  expect(hiss[1].signal).toBeCloseTo(0.25);
  w.say('radio.signal', signalAt(25));
  w.wait(300);
  expect([...w.lasting].find(([k]) => k.startsWith('radio.hiss'))![1].signal).toBeCloseTo(0.875);
  expect(w.names().filter((n) => n === 'radio.lock')).toHaveLength(1);
  w.wait(10_000);
  expect([...w.lasting.keys()].some((k) => k.startsWith('radio.'))).toBe(false);
  expect(w.names().filter((n) => n === 'radio.squelch')).toHaveLength(2);
  // With the sheet open, it stays open.
  w.opened.value = 'radio';
  w.wait(15_000);
  expect([...w.lasting.keys()].some((k) => k.startsWith('radio.hiss'))).toBe(true);
});
test('a voice has the holes of its text, and a packet of the mesh is not a voice', () => {
  const w = world();
  w.say('radio.nodes', { nodes: [set, { ...set, id: 4, band: 'lora' }] });
  const message = { id: 1, from: 'ON4ABC', text: [{ t: 'said', v: 'un deux' }, { t: 'lost', words: 2 }, { t: 'said', v: 'six' }], signal: { snr: 30, rssi: -60 } };
  w.say('radio.message', { ...message, node: 3 });
  w.say('radio.message', { ...message, node: 4 });
  w.wait(500);
  expect(w.names().filter((n) => n === 'radio.voice')).toHaveLength(1);
  expect(w.names()).toContain('radio.packet');
  expect(String(w.cues.find(([k]) => k === 'radio.voice')![1].variant)).toMatch(/^\d+:11001$/);
});
test('the first contact of a life has its own music; a city that comes back too, not one already there', () => {
  const w = world();
  w.say('radio.card', {});
  w.say('radio.card', {});
  w.say('city.list', { cities: [{ id: 1, connected: true }, { id: 2, connected: false }] });
  w.say('city.list', { cities: [{ id: 1, connected: true }, { id: 2, connected: true }] });
  expect(w.once).toEqual([['contact', { first: true }], ['contact', { first: false }], ['city', undefined]]);
});
test('a side is the one of the screen', () => {
  expect([[5, 0], [5, 5], [0, 5], [-5, 0], [0, -5], [5, -5]].map(([x, y]) => sideOf(AT, { x: AT.x + x!, y: AT.y + y! }))).toEqual([0, 1, 2, 4, 6, 7]);
  expect(sideOf(AT, { x: AT.x + 1, y: AT.y })).toBeUndefined();
});
