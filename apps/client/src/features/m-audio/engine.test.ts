import { hash } from '@bml/shared/rules/rng';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import type { Situation, Volumes } from '../../core/sound.ts';
import { workshop } from './bank.ts';
import { Engine, MAX_LASTING, MAX_VOICES } from './engine.ts';
import { drawn } from './instruments.ts';
import { type Piece, compose } from './score.ts';

/** Enough of WebAudio to write down what is asked of it. */
const started: { at: number; buffer: { length: number } }[] = [];
class Param {
  value = 0;
  asked: number[] = [];
  setTargetAtTime(v: number): this {
    this.asked.push((this.value = v));
    return this;
  }
  setValueAtTime(v: number): this {
    return this.setTargetAtTime(v);
  }
}
class Box {
  gain = new Param();
  pan = new Param();
  frequency = new Param();
  playbackRate = new Param();
  buffer: { length: number; duration: number } = { length: 0, duration: 0 };
  loop = false;
  constructor(_ctx?: unknown, options: { gain?: number; pan?: number } = {}) {
    Object.assign(this.gain, { value: options.gain ?? 1 });
    Object.assign(this.pan, { value: options.pan ?? 0 });
  }
  connect = <T>(to: T): T => to;
  disconnect(): void {}
  addEventListener(): void {}
  start = (at: number): void => void started.push({ at, buffer: this.buffer });
  stop(): void {}
}
const names = ['GainNode', 'StereoPannerNode', 'BiquadFilterNode', 'ConvolverNode', 'DynamicsCompressorNode', 'WaveShaperNode'];
for (const name of names) vi.stubGlobal(name, Box);
vi.stubGlobal('AudioContext', Box);
afterAll(() => vi.unstubAllGlobals());

let t = 0;
let heard: string[] = [];
let awake = true;
const VOLUMES: Volumes = { music: 1, ambience: 1, effects: 1, radio: 1, interface: 1, muted: false };
const CALM: Situation = { time: 'day', biome: 'plain', danger: 0, combat: false, boss: undefined, base: false, raid: false, dead: false, radioContact: false };
/** Every sound lasts two seconds, and is ready at once. */
const build = (workers?: ReturnType<typeof workshop>): Engine => {
  const make = (): Box => new Box();
  const ctx = { sampleRate: 48_000, destination: {}, createGain: make, createStereoPanner: make, createConvolver: make, createBufferSource: make, createBuffer: (_: number, length: number, rate: number) => ({ length, duration: length / rate, copyToChannel: () => undefined }) };
  const engine = new Engine(ctx as unknown as BaseAudioContext, workers ?? (() => [new Float32Array(88_200)]), { now: () => t, random: () => 0.5, awake: () => awake, heard: (key) => void heard.push(key) });
  engine.volumes(VOLUMES);
  return engine;
};
beforeEach(() => {
  t = 1;
  awake = true;
  started.length = 0;
  heard = [];
});

test('never more voices than the cap: the least useful gives way to the one that matters', () => {
  const engine = build();
  for (let i = 0; i < 60; i++) engine.cue('step.grass', { at: { x: i * 0.1, y: (i % 5) * 2 } });
  for (let i = 0; i < 60; i++) engine.cue(`life.${['tit', 'crow', 'gull', 'owl'][i % 4]}`, { at: { x: i % 7, y: (i % 9) * 1.7 } });
  expect(engine.counts().voices).toBeLessThanOrEqual(MAX_VOICES);
  for (let i = 0; i < 40; i++) engine.cue(['gather.hit', 'inv.move', 'combat.hit'][i % 3]!, { at: { x: i % 9, y: i % 11 } });
  expect(engine.counts().voices).toBe(MAX_VOICES);
  engine.cue('radio.receive', { signal: 1 });
  expect(engine.counts().voices).toBe(MAX_VOICES);
  expect(engine.counts().playing).toContain('radio.receive');
});
test('what lasts has its own cap, and stops when asked', () => {
  const engine = build();
  for (let i = 0; i < 30; i++) engine.sustain('machine.engine', i, { at: { x: i % 5, y: 0 } });
  expect(engine.counts().lasting).toBe(MAX_LASTING);
  for (let i = 0; i < 30; i++) engine.sustain('machine.engine', i, undefined);
  expect(engine.counts().lasting).toBe(0);
});
test('the sixteen places go to what is heard, and the radio always has one', () => {
  const engine = build();
  for (let i = 0; i < 16; i++) engine.sustain('machine.hum', i, { at: { x: 25, y: i } });
  expect(engine.counts().lasting).toBe(0);
  for (let i = 0; i < 20; i++) engine.sustain('machine.stove', i, { at: { x: 1, y: i / 10 } });
  engine.sustain('radio.hiss', 0, { signal: 0 });
  expect(engine.counts().lasting).toBe(MAX_LASTING);
  expect(engine.counts().playing).toContain('radio.hiss');
  // Who found no place has it as soon as there is one.
  for (let i = 0; i < 16; i++) engine.sustain('machine.stove', i, undefined);
  engine.tick();
  expect(engine.counts().playing.filter((k) => k === 'machine.stove')).toHaveLength(4);
  engine.listen({ x: 25, y: 8 });
  engine.tick();
  expect(engine.counts().playing).toContain('machine.hum');
  expect(engine.counts().playing).not.toContain('machine.stove');
});
test('an engine that comes nearer is told each time it comes within hearing, and only then', () => {
  const engine = build();
  for (const [x, times] of [[50, 0], [20, 1], [2, 1], [60, 1], [10, 2]] as const) {
    engine.sustain('machine.engine-car', 1, { at: { x, y: 0 } });
    engine.tick();
    expect(heard, `at ${x}`).toHaveLength(times);
  }
});
test('what happens while the page sleeps is not piled up for when it wakes', () => {
  const engine = build();
  awake = false;
  for (let i = 0; i < 30; i++) engine.cue('combat.shoot', { at: { x: i % 9, y: i } });
  expect(started).toHaveLength(0);
  expect(heard.length).toBeGreaterThan(5);
  awake = true;
  expect(engine.counts().voices).toBe(0);
  engine.cue('door.open', {});
  expect(engine.counts().voices).toBe(1);
});
test('the same thing said twice at once is heard once; two places are two sounds', () => {
  const engine = build();
  engine.cue('door.open', { at: { x: 2, y: 0 } });
  engine.cue('door.open', { at: { x: 2.2, y: 0 } });
  expect(engine.counts().voices).toBe(1);
  engine.cue('door.open', { at: { x: 9, y: 0 } });
  expect(engine.counts().voices).toBe(2);
});
test('nothing is heard from further than a sound carries, nor written', () => {
  const engine = build();
  engine.cue('step.grass', { at: { x: 60, y: 0 } });
  engine.cue('combat.shoot', { at: { x: 400, y: 0 } });
  expect(engine.counts().voices).toBe(0);
  expect(heard).toEqual([]);
  engine.cue('combat.shoot', { at: { x: 30, y: 0 } });
  expect(heard).toEqual(['combat.shoot']);
});
test('a name nobody knows is heard all the same', () => {
  const engine = build();
  engine.cue('tractor.explosion', {});
  engine.sustain('tractor.plough', 1, {});
  expect(engine.counts().playing).toEqual(['combat.explosion', 'machine.hum']);
});

/** Lets the clock run, and notes when the piece changes. */
function run(engine: Engine, seconds: number, change: Partial<Situation & { title: boolean }> = {}): [number, Piece | undefined][] {
  engine.situation({ ...CALM, ...change });
  const out: [number, Piece | undefined][] = [];
  for (const end = t + seconds; t < end; t += 0.05) {
    const before = engine.counts().piece;
    engine.tick();
    if (engine.counts().piece !== before) out.push([t, engine.counts().piece]);
  }
  return out;
}
test('a fight is heard within a beat or two, and the calm comes back after a silence', () => {
  const engine = build();
  run(engine, 20);
  expect(engine.counts().piece).toBe('day');
  const from = t;
  const [[at, piece] = [Infinity, undefined]] = run(engine, 6, { combat: true });
  expect(piece).toBe('combat');
  expect(at - from).toBeLessThan(1.6);
  // From one danger to a worse one, without a hole.
  const worse = t;
  expect(run(engine, 4, { combat: true, raid: true })).toEqual([[expect.any(Number), 'raid']]);
  expect(run(engine, 6, { combat: true })[0]![0] - worse).toBeLessThan(6);
  const over = t;
  expect(run(engine, 12).map(([, p]) => p)).not.toContain('day');
  const back = run(engine, 40);
  expect(back.at(-1)?.[1]).toBe('day');
  expect(back.at(-1)![0] - over).toBeGreaterThan(13);
});
test('the first blow of a fight does not wait for its music', async () => {
  const orders: unknown[][] = [];
  vi.stubGlobal('Worker', class {
    readonly mine: unknown[] = [];
    constructor() {
      orders.push(this.mine);
    }
    addEventListener(): void {}
    postMessage({ job }: { job: unknown }): void {
      this.mine.push(job);
    }
  });
  const make = workshop();
  const engine = build(make);
  engine.situation({ ...CALM, combat: true });
  engine.tick();
  engine.sustain('air.wind', 0, {});
  engine.cue('combat.hit', { material: 'flesh' });
  const [quick, slow] = orders as [{ t: string }[], { t: string }[]];
  expect(quick).toEqual([expect.objectContaining({ key: 'combat.hit' })]);
  // Nor is the whole piece asked for at once.
  const all = new Set(compose('combat', hash(1)).notes.map((n) => `${n.by} ${drawn(n.by, n.midi)}`)).size;
  const notes = slow.filter((j) => j.t === 'note').length;
  expect(notes).toBeGreaterThan(0);
  expect(notes).toBeLessThan(all * 0.7);
});
test('the ruler of the music gives a phrase to hear, once at a time, and not over the band', () => {
  const engine = build();
  for (let i = 0; i < 5; i++, t += 0.2) engine.cue('music.call', {});
  expect(engine.counts().playing).toEqual(['music.call']);
  t += 3;
  run(engine, 3);
  expect(engine.counts().notes).toBeGreaterThan(0);
  const before = started.length;
  engine.cue('music.call', {});
  expect(started).toHaveLength(before);
});
test('a day of exploration is mostly silent', () => {
  const engine = build();
  engine.situation(CALM);
  let silent = 0;
  const steps = 720 / 0.05;
  for (let i = 0; i < steps; i++, t += 0.05) {
    engine.tick();
    if (!engine.counts().notes) silent++;
  }
  expect(silent / steps).toBeGreaterThan(0.6);
  expect(silent / steps).toBeLessThan(0.92);
});
test('the music makes room for a voice from afar, and waits for it to be over', () => {
  const engine = build();
  run(engine, 30, { radioContact: true });
  expect(engine.counts().piece).toBeUndefined();
  run(engine, 5);
  expect(engine.counts().piece).toBe('day');
});
test('a contact is sung once, even in the middle of a silence, but never over a fight', () => {
  const engine = build();
  run(engine, 130);
  engine.once('contact', { first: true });
  expect(run(engine, 90).filter(([, p]) => p === 'contact')).toHaveLength(1);
  run(engine, 5, { combat: true });
  engine.once('city');
  expect(run(engine, 20, { combat: true }).map(([, p]) => p)).not.toContain('city');
});
