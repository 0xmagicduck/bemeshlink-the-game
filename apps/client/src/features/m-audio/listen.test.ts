import { content } from '@bml/content';
import { CHUNK_TILES, FLAG, chunkIdAt } from '@bml/shared';
import { signal } from '@preact/signals';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ClientContext } from '../../core/api.ts';
import type { CueParams, Situation, SoundEngine } from '../../core/sound.ts';
import { chosen } from '../d-radio/hand.ts';
import { type Ear, listen, sideOf, untilTouched } from './listen.ts';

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
  const playing = signal(true);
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
    state: { entities, revision, playing, me: signal({ id: 1 }), now: () => performance.now(), weather: signal({ kind: 'clear', intensity: 0, wind: 5, celsius: 15 }), containers: signal(new Map([[7, { id: 7, kind: 'bag', entity: 1, slots: [] }]])), tile: () => undefined },
  } as unknown as ClientContext;
  const engine: SoundEngine = listen(ctx, ear);
  return {
    cues, lasting, once, entities, opened, playing, engine,
    asked: () => asked,
    names: () => cues.map(([k]) => k),
    say: (name: string, m: unknown) => handlers.get(name)?.forEach((h) => h(m)),
    put: (e: { id: number; kind: string; def: number; comps: object; x?: number }) => {
      entities.set(e.id, { ...e, shown: { x: AT.x + (e.x ?? 3), y: AT.y, level: 0 } });
      revision.value++;
    },
    clock: () => performance.now(),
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
  chosen.value = undefined;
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
test('a lot that speaks of something else, or of elsewhere, silences nothing', () => {
  const w = world();
  w.engine.cue('talk.hear', {});
  w.engine.cue('combat.swing', { at: AT });
  w.engine.cue('trap.snap', { at: { x: AT.x + 9, y: AT.y } });
  w.say('effect', { key: 'combat.explosion', pos: AT, dir: 0, power: 255 });
  w.say('effect', { key: 'trap.snap', pos: AT, dir: 0, power: 255 });
  w.say('mine.warning', { pos: AT, radius: 3, sign: 'cracks' });
  w.wait(5);
  expect(w.names().slice(3)).toEqual(['combat.explosion', 'trap.snap', 'mine.cracks']);
});
test('a blow that its lot gives at the contact, or at the press long before the server answers, is heard once', () => {
  const w = world();
  const act = (id: number, kind: string, seq: number): void => w.put({ id, kind: 'player', def: 0, comps: { pos: AT, flags: 0, act: { kind, seq, dir: 0 } }, x: id === 1 ? 0 : 7 });
  act(2, 'swing', 0);
  const given: unknown[] = [];
  const give = (key: string, x: number): void => {
    const params = { at: { x: AT.x + x, y: AT.y } };
    given.push([key, params]);
    w.engine.cue(key, params);
  };
  for (let n = 1; n < 4; n++) {
    // 110 ms after the gesture, one tile ahead.
    act(1, 'gather', n * 10);
    w.wait(110);
    give('gather.hit', 1);
    w.wait(800);
    for (const late of [40, 150, 400]) {
      give('combat.swing', 0);
      w.wait(late);
      act(1, 'swing', n * 10 + late / 10);
      w.wait(700);
    }
  }
  expect(w.cues).toEqual(given);
  // Nobody has given those of the others yet: they are still found here.
  act(2, 'swing', 5);
  w.wait(5);
  expect(w.cues.at(-1)).toEqual(['combat.swing', expect.objectContaining({ at: expect.objectContaining({ x: AT.x + 7 }) })]);
});
test('without its lot each blow is found here, and setting a volume, or the pick of a miner, changes nothing to it', () => {
  const w = world();
  const act = (kind: string, seq: number): void => w.put({ id: 1, kind: 'player', def: 0, comps: { pos: AT, flags: 0, act: { kind, seq, dir: 0 } }, x: 0 });
  w.engine.cue('gather.hit', { material: 'tree' });
  w.engine.cue('mine.pick', { at: AT });
  w.wait(500);
  for (const [i, kind] of ['gather', 'craft', 'build', 'swing', 'shoot'].entries()) {
    act(kind, 2 + i);
    w.wait(500);
  }
  expect(w.names().slice(2)).toEqual(['gather.hit', 'craft.start', 'build.repair', 'combat.swing', 'combat.shoot']);
});
test('a door pushed by its lot is heard once, whatever the network takes, and closes with the sound of a door that closes', () => {
  const w = world();
  const def = content.structures.list.find((d) => d.category === 'door') ?? content.structures.list.find((d) => d.opens)!;
  const door = (open: boolean): void => w.put({ id: 8, kind: 'structure', def: def.id, comps: { open }, x: 1 });
  door(false);
  for (const open of [true, false, true]) {
    w.engine.cue('door.move', { at: { x: AT.x + 1, y: AT.y } });
    w.wait(350);
    door(open);
    w.wait(300);
  }
  expect(w.names().map((n) => n.replace('door.move', 'door.open'))).toEqual(['door.open', 'door.close', 'door.open']);
  // Pushed by somebody else.
  w.wait(700);
  door(false);
  w.wait(5);
  expect(w.names().at(-1)).toBe('door.close');
});
test('what a lot says of a blow is said by the throat that stands there, once; an effect without a sound is left to its lot', () => {
  const w = world();
  const boss = content.bosses.list[0]!;
  w.put({ id: 6, kind: 'mob', def: boss.id, comps: { mood: 'idle' }, x: 2 });
  w.say('effect', { key: 'tell.howl', pos: AT, dir: 0, power: 9 });
  w.say('effect', { key: 'mine.blast', pos: AT, dir: 0, power: 255 });
  w.engine.cue('boss.tell', { at: AT, variant: 'howl' });
  w.engine.cue('mine.blast', { at: AT });
  w.put({ id: 6, kind: 'mob', def: boss.id, comps: { mood: 'attacking' }, x: 1 });
  w.wait(5);
  expect(w.cues).toEqual([['boss.tell', { at: AT, variant: boss.key }], ['mine.blast', { at: AT }]]);
});
test('a thing taken is heard; a thing used up or worn is not', () => {
  const w = world();
  const [apple, axe] = [{ item: content.items.list[0]!.id, qty: 5 }, { item: content.items.list[1]!.id, qty: 1, durability: 90 }];
  const slots = (slot: number, stack: object | undefined): void => {
    w.say('inv.slots', { container: 7, slots: [{ slot, stack }] });
    w.wait(200);
  };
  w.say('inv.container', { container: { id: 7, kind: 'bag', slots: [apple, axe] } });
  slots(0, { ...apple, qty: 4 });
  slots(1, { ...axe, durability: 89 });
  slots(0, undefined);
  expect(w.names()).toEqual([]);
  slots(0, { ...apple, qty: 1 });
  slots(0, { ...apple, qty: 2 });
  expect(w.names()).toEqual(['inv.pick', 'inv.pick']);
});
test('what is put down is heard, not what one comes upon; what is drunk is not chewed', () => {
  const w = world();
  const [stone, water, bread] = [content.items.list[0]!, content.items.list.find((i) => (i.consume?.thirst ?? 0) > (i.consume?.hunger ?? 0))!, content.items.list.find((i) => i.consume?.hunger && !i.consume.thirst)!];
  const item = (id: number, x: number): void => w.put({ id, kind: 'item', def: stone.id, comps: {}, x });
  const stand = (x: number, act?: object): void => w.put({ id: 1, kind: 'player', def: 0, comps: { pos: AT, flags: 0, ...(act && { act }) }, x });
  w.wait(1100);
  stand(0);
  item(20, 1);
  item(21, 9);
  // Taken elsewhere, where things lie.
  w.entities.set(22, { id: 22, kind: 'item', def: stone.id, comps: {}, shown: { x: AT.x + 101, y: AT.y, level: 0 } });
  stand(100);
  w.entities.set(23, { id: 23, kind: 'item', def: stone.id, comps: {}, shown: { x: AT.x + 102, y: AT.y, level: 0 } });
  stand(100.5);
  w.wait(5);
  expect(w.cues.map(([k, p]) => [k, p.material])).toEqual([['inv.drop', stone.key]]);
  for (const [i, def] of [water, bread].entries()) {
    w.engine.cue('item.use', { material: def.key });
    w.wait(200);
    stand(100.5, { kind: 'eat', seq: i + 1, dir: 0 });
    w.wait(5);
  }
  expect(w.names().filter((n) => n.startsWith('body.'))).toEqual(['body.drink', 'body.eat']);
});
test('a letter that lands and a march that begins are heard once, not those of before', () => {
  const w = world();
  const letter = (id: number, outcome: string, mine = false): object => ({ id, outcome, mine });
  vi.spyOn(content.events, 'byId').mockImplementation((id) => ({ key: id === 1 ? 'march-machine' : 'heat-wave' }) as never);
  const list = (...letters: object[]): void => {
    w.say('letter.list', { letters, more: false });
    w.wait(5);
  };
  list(letter(1, 'arrived'));
  list(letter(1, 'arrived'), letter(2, 'flying'), letter(3, 'arrived', true));
  expect(w.names()).toEqual([]);
  list(letter(2, 'arrived'));
  list(letter(2, 'arrived'));
  for (const [id, event, startsAt] of [[5, 2, w.clock()], [6, 1, w.clock() - 500_000], [7, 1, w.clock()], [7, 1, w.clock()]]) w.say('world.event', { id, event, startsAt });
  w.wait(5);
  expect(w.names()).toEqual(['life.letter', 'world.siren']);
});
test('a lift stops when it arrives or goes out of sight, the gas when one leaves the game', () => {
  const w = world();
  const on = (key: string): boolean => [...w.lasting.keys()].some((k) => k.startsWith(key));
  const lift = content.structures.list[0]!.id;
  for (const gone of ['away', 'there', 'told'] as const) {
    w.put({ id: 8, kind: 'structure', def: lift, comps: {} });
    w.say('lift.state', { entity: 8, level: 0, to: -1, arrivesAt: gone === 'there' ? w.clock() + 3000 : Infinity });
    w.wait(1100);
    expect(on('mine.lift'), gone).toBe(true);
    if (gone === 'away') w.entities.delete(8);
    if (gone === 'told') w.say('lift.state', { entity: 8, level: -1, arrivesAt: 0 });
    w.wait(4000);
    expect(on('mine.lift'), gone).toBe(false);
  }
  w.say('mine.air', { oxygen: 90, gas: 60, water: 0, ventilated: false });
  expect(on('mine.gas')).toBe(true);
  w.playing.value = false;
  w.wait(1100);
  expect(w.lasting.size).toBe(0);
});
test('what lasts and began before the first touch is heard after it, unless it has ended', () => {
  const { ear, touched } = untilTouched();
  ear.cue('door.open', {});
  ear.sustain('machine.engine', 1, { intensity: 0.2 });
  ear.sustain('machine.engine', 1, { intensity: 0.7 });
  ear.sustain('machine.fire', 1, {});
  ear.sustain('machine.fire', 1, undefined);
  const asked: unknown[] = [];
  touched({ cue: (...a: unknown[]) => void asked.push(a), sustain: (...a: unknown[]) => void asked.push(a) } as unknown as Ear);
  expect(asked).toEqual([['machine.engine', 1, { intensity: 0.7 }]]);
  ear.sustain('machine.engine', 1, undefined);
  expect(asked.at(-1)).toEqual(['machine.engine', 1, undefined]);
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
  // Razed: nobody says so, it is no longer there.
  w.entities.delete(8);
  w.wait(500);
  expect(w.asked()!.base).toBe(false);
  const boss = content.bosses.list[0]!;
  w.put({ id: 6, kind: 'mob', def: boss.id, comps: { mood: 'attacking' }, x: 4 });
  w.wait(500);
  expect(w.asked()!.boss).toBe(boss.key);
});
test('another account on the same page is at home nowhere, hears no set of the first, and has its own first contact', () => {
  const w = world();
  w.say('welcome', { player: 1 });
  w.put({ id: 8, kind: 'structure', def: content.structures.list[0]!.id, comps: {}, x: 9 });
  w.say('claim.info', { entity: 8, radius: 12, mine: true });
  w.say('radio.card', {});
  w.say('radio.nodes', { nodes: [set] });
  w.opened.value = 'radio';
  // The line was cut for a moment: still him.
  w.say('welcome', { player: 1 });
  w.wait(500);
  expect([w.asked()!.base, breath(w)?.signal]).toEqual([true, 0]);
  w.say('welcome', { player: 2 });
  w.say('radio.card', {});
  w.wait(500);
  expect([w.asked()!.base, breath(w)]).toEqual([false, undefined]);
  expect(w.once.map(([, mood]) => mood)).toEqual([{ first: true }, { first: true }]);
});
const set = { id: 3, band: 'vhf', freq: 145_000, on: true, txPower: 5 };
const breath = (w: ReturnType<typeof world>): CueParams | undefined => [...w.lasting].find(([k]) => k.startsWith('radio.hiss'))?.[1];
const signalAt = (snr: number, node = 3) => ({ node, signal: { snr, rssi: -90 }, jammed: false });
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
test('with several sets, one hears the one in hand, as the dial shows it', () => {
  const w = world();
  const [pocket, manpack, short] = [{ ...set, txPower: 0 }, { ...set, id: 4, freq: 144_550 }, { ...set, id: 5, band: 'hf', freq: 6300, txPower: 0 }];
  w.opened.value = 'radio';
  w.say('radio.nodes', { nodes: [pocket, manpack, short] });
  w.say('radio.signal', { ...signalAt(0), signal: undefined });
  w.say('radio.signal', signalAt(60, 4));
  w.say('radio.signal', signalAt(10, 5));
  w.wait(300);
  // By default the one that can answer, on a perfect station, while the other hears nothing.
  expect(breath(w)!.signal).toBe(1);
  expect(w.names()).toContain('radio.lock');
  const fading = (): boolean => [...w.lasting.keys()].some((k) => k.startsWith('radio.fading'));
  expect(fading()).toBe(false);
  chosen.value = 5;
  w.wait(300);
  expect([breath(w)!.signal, fading()]).toEqual([0.5, true]);
  chosen.value = 3;
  w.wait(300);
  expect([breath(w)!.signal, fading()]).toEqual([0, false]);
  // Folded, the one in hand does not breathe noise over a voice that came by another.
  w.opened.value = undefined;
  w.wait(10_000);
  const message = { id: 1, from: 'ON4ABC', text: [], signal: { snr: 30, rssi: -60 } };
  const heard = { id: 1, band: 'vhf', freq: 144_550, text: [], signal: { snr: 30, rssi: -60 }, kind: 'voice' };
  w.say('radio.message', { ...message, node: 4 });
  w.say('radio.heard', heard);
  w.wait(300);
  expect(breath(w)).toBeUndefined();
  w.say('radio.heard', { ...heard, freq: 145_000 });
  w.wait(300);
  expect(breath(w)).toBeDefined();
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
