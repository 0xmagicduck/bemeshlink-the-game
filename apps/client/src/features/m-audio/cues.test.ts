import { content } from '@bml/content';
import { hash } from '@bml/shared/rules/rng';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { CUES, FAMILIES, SAME, made, paramsOf, resolve } from './cues.ts';
import { RATE, loudest, peak, render } from './dsp.ts';
import { INSTRUMENTS, type InstrumentKey, drawn, note } from './instruments.ts';
import * as texts from './texts.ts';
import { voiceOf } from './voices.ts';

const root = join(import.meta.dirname, '../../../../..');
const sources = ['apps/client/src', 'apps/server/src', 'packages/content/src', 'packages/shared/src']
  .flatMap((folder) => readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' }).map((f) => join(root, folder, f)))
  .filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.') && !/m-audio\/(cues|index)\.tsx?$/.test(f));

/** Names asked for in the code: `cue('a.b')`, `cue(x ? 'a.b' : 'a.c')`, `` cue(`a.${b}`) `` (ends with a dot), and the effects that the server sends. */
function asked(): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of sources) {
    const text = readFileSync(file, 'utf8');
    for (const [, call] of text.matchAll(/\b(?:cue|sustain|blow)\((?=([^;\n]*))/g)) for (const [, , name] of call!.split(/, [{\w]/)[0]!.matchAll(/(['`])([a-z]+\.[\w.-]*)/g)) found.set(name!, file);
    for (const [, name] of text.matchAll(/'effect', \{[^}]*?\bkey: '(\w+\.[\w.-]+)'/g)) found.set(name!, file);
    // Here the names come from tables.
    if (/m-audio\/(listen|around|panel)\.tsx?$/.test(file)) for (const [, name] of text.matchAll(/'((?:air|life|machine|work|radio|mine|music)\.[\w-]+)'/g)) if (CUES[name!]) found.set(name!, file);
  }
  return found;
}

/**
 * Made for lots that are not there yet: nobody plays them today. The end of phase 3 must leave this list empty: each is
 * played by its lot by then, or deleted.
 */
const AWAITED: Record<string, string> = {
  'inv.drop': 'g-survival', 'body.drink': 'g-survival', 'gather.break': 'g-survival', 'build.place': 'g-survival', 'build.remove': 'g-survival', 'combat.block': 'h-combat', 'combat.explosion': 'h-combat',
  'life.letter': 'n-economy', 'world.siren': 'j-director',
  'combat.parry': 'h-combat', 'combat.glance': 'h-combat', 'combat.empty': 'h-combat', 'mob.rustle': 'h-combat', 'ui.refuse': 'g-survival', 'ui.switch': 'g-survival', 'chest.close': 'q-homes', 'home.paint': 'q-homes',
  'mine.echo': 'p-mines', 'mine.dull': 'p-mines', 'mine.water': 'p-mines', 'animal.whistle': 'r-animals',
  'play.strings': 'q-homes', 'play.piano': 'q-homes', 'play.reed': 'q-homes', 'play.record': 'q-homes', 'play.key': 'q-homes', 'play.clock': 'q-homes', 'play.chime': 'q-homes', 'play.pieces': 'q-homes',
};

describe('the list and the code', () => {
  test('every cue of the code is in the list; if not, it falls back on its family and is named here', () => {
    const missing = [...asked()].filter(([name]) => !(name.endsWith('.') ? Object.keys(CUES).some((k) => k.startsWith(name)) : name in CUES || name in SAME || name.startsWith('home.play.')));
    for (const [name, file] of missing) console.warn(`m-audio: "${name}" (${file.slice(root.length + 1)}) has no sound of its own: plays "${resolve(name).key}"`);
    for (const [name] of missing) expect(CUES[resolve(name).key], name).toBeDefined();
    // At the end of phase 3: `BML_CUES=strict npm test`.
    if (process.env.BML_CUES === 'strict') expect(missing.map(([name]) => name)).toEqual([]);
  });
  test('every cue of the list is played by somebody, or waits for a lot that is named', () => {
    const names = [...asked().keys()].map((n) => SAME[n] ?? n);
    const idle = Object.keys(CUES).filter((k) => !names.some((n) => n === k || (n.endsWith('.') && k.startsWith(n))));
    expect(idle.filter((k) => !(k in AWAITED))).toEqual([]);
    expect(Object.keys(AWAITED).filter((k) => !idle.includes(k)), 'played now: take it off the list').toEqual([]);
    if (process.env.BML_CUES === 'strict') expect(idle).toEqual([]);
  });
  test('a name nobody has written still says what it means', () => {
    for (const [name, sound] of Object.entries({
      'combat.grenade-explosion': 'combat.explosion', 'mob.roar': 'mob.threat', 'boss.howl': 'mob.call', 'weapon.reload': 'combat.reload', 'home.door.open': 'door.open', 'animal.feed': 'body.eat', 'mine.ceiling-cracks': 'mine.cracks', 'shop.sell': 'trade.done',
      'pigeon.mail': 'life.letter', 'raid.alarm': 'world.siren', 'radio.beep': 'radio.packet', 'step.lava': 'step.dirt', 'ui.whatever': 'ui.press', 'zzz.zzz': 'ui.press', nothing: 'ui.press',
    })) expect(resolve(name), name).toEqual({ key: sound, known: false });
    for (const [name, sound] of Object.entries(SAME)) expect([CUES[sound], name in CUES], name).toEqual([expect.anything(), false]);
    for (const [thing, sound] of Object.entries({ 'tin-guitar': 'play.strings', 'longcase-clock': 'play.clock', 'skittles': 'play.pieces' })) expect(resolve(`home.play.${thing}`, true)).toEqual({ key: sound, known: true });
    expect(resolve('machine.press', true)).toEqual({ key: 'machine.hum', known: false });
    // A sound that lasts is not played once, nor the other way round.
    expect(CUES[resolve('machine.fire').key]!.loop).toBeUndefined();
    expect(CUES[resolve('door.open', true).key]!.loop).toBeDefined();
    for (const key of Object.values(FAMILIES)) expect(CUES[key], key).toBeDefined();
  });
  test('whoever hears nothing is told the same thing on the screen', () => {
    for (const [key, { seen, caption, bus }] of Object.entries(CUES)) {
      // The country around is for pleasure: it says nothing that one must know.
      expect(seen || caption || bus === 'ambience', key).toBeTruthy();
      if (caption) for (const lang of [texts.fr, texts.en]) expect(lang[`hear.${caption}`], `${key}: hear.${caption}`).toBeDefined();
    }
  });
  test('every creature of the game has a voice of its own family', () => {
    const KNOWN = { wolf: 'wolf', bear: 'bear', boar: 'boar', drone: 'drone' };
    for (const d of [...content.mobs.list, ...content.bosses.list, ...content.animals.list]) expect(voiceOf(d.key), d.key).toBeTruthy();
    for (const [key, voice] of Object.entries(KNOWN)) expect(voiceOf(`old-${key}`), key).toBe(voice);
    expect(new Set(content.bosses.list.map((b) => voiceOf(b.key))).size).toBe(content.bosses.list.length);
  });
});

const rms = (x: Float32Array): number => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
describe('what is heard', () => {
  const VARIANTS: Record<string, { variant?: string; material?: string; signal?: number; intensity?: number }[]> = {
    'radio.voice': [{ variant: '12:110101', signal: 0.1 }, { variant: '990:1', signal: 1 }], 'gather.hit': ['wood', 'stone', 'metal', 'plant', 'earth', 'water'].map((material) => ({ material, variant: 'axe' })),
    'combat.shoot': ['bow', 'crossbow', 'shotgun', 'rifle', 'sling', 'air-rifle', 'coil-gun', 'flare-gun'].map((variant) => ({ variant })), 'mob.call': content.bosses.list.map((b) => ({ variant: b.key })),
  };
  const jobs = Object.entries(CUES).flatMap(([key, def]) => [{}, ...(VARIANTS[key] ?? [])].map((p, take) => ({ key, params: paramsOf(def, p), take })));
  test.each(jobs)('$key $params.variant $params.material is clean', { timeout: 30_000 }, (job) => {
    const def = CUES[job.key]!;
    const sides = render(made(job), hash(job.take));
    expect(sides).toHaveLength(def.wide ? 2 : 1);
    expect(sides.every((x) => x.every(Number.isFinite))).toBe(true);
    expect(peak(sides)).toBeLessThanOrEqual(0.701);
    // As loud as announced, unless its peaks are what stops it.
    const loud = loudest(sides, 0.05);
    expect(loud).toBeLessThan(def.level + 0.6);
    if (peak(sides) < 0.69) expect(loud).toBeGreaterThan(def.level - 0.6);
    for (const x of sides) {
      if (def.loop) {
        expect(x.length / RATE).toBeCloseTo(def.loop, 1);
        // No click where the round closes: the step is one of those the sound makes all the time.
        let most = 0;
        for (let i = 1; i < x.length; i++) most = Math.max(most, Math.abs(x[i]! - x[i - 1]!));
        expect(Math.abs(x[0]! - x.at(-1)!)).toBeLessThanOrEqual(most);
      } else {
        // Starts and ends on nothing: a buffer that is cut makes a click.
        expect(Math.abs(x[0]!)).toBeLessThan(0.02);
        expect(Math.abs(x.at(-1)!)).toBeLessThan(0.001);
        expect(x.length / RATE, 'seconds').toBeLessThan(9);
      }
    }
  });
  test('a sound that is cut short is folded to nothing first', () => {
    const [x] = render({ layers: [{ tone: 'sine', hz: 440, hold: 0.2 }], level: -20 }, 1) as [Float32Array];
    expect(x.subarray(-20).every((v) => Math.abs(v) < 0.02)).toBe(true);
  });
  test('no sound is a surprise: nothing passes -17 LUFS, and only what kills comes near', () => {
    for (const [key, { level }] of Object.entries(CUES)) expect(level, key).toBeLessThan(/explosion|collapse|shoot|thunder/.test(key) ? -17 : -23);
  });
  test('a weapon is known by what it fires as well as by its name', () => {
    const variant = (p: object): string => paramsOf(CUES['combat.shoot']!, p).variant;
    expect([variant({ variant: 'shotgun', material: 'shell' }), variant({ variant: '', material: 'shell' }), variant({})]).toEqual(['shotgun', 'shell', '']);
    const shot = (word: string): Float32Array => render(made({ key: 'combat.shoot', params: paramsOf(CUES['combat.shoot']!, { material: word }), take: 0 }), 1)[0]!;
    expect(shot('shell')).toEqual(shot('shotgun'));
    expect(shot('arrow')).not.toEqual(shot('shell'));
  });
  test('the same order gives the same sound, another take gives another', () => {
    const [a, b, c] = [1, 1, 2].map((seed) => render(made({ key: 'step.grass', params: paramsOf(CUES['step.grass']!, {}), take: 0 }), seed)[0]!);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });
  test('a step says what it is on, a tool what it hits', () => {
    // Crossings of zero: how high a noise sits.
    const height = (key: string, p: object): number => {
      const x = render(made({ key, params: paramsOf(CUES[key]!, p), take: 0 }), 1)[0]!;
      let n = 0;
      let w = 0;
      for (let i = 1; i < x.length; i++) {
        const e = x[i]! ** 2;
        w += e;
        if (x[i]! * x[i - 1]! < 0) n += e;
      }
      return (n / w) * (RATE / 2);
    };
    expect(height('step.snow', {})).toBeGreaterThan(height('step.mud', {}) * 1.5);
    expect(height('gather.hit', { material: 'metal' })).toBeGreaterThan(height('gather.hit', { material: 'wood' }) * 1.5);
  });
  test('the better the signal, the less it hisses and the less is lost', () => {
    const live = CUES['radio.hiss']!.live!;
    const gains = [0, 0.25, 0.5, 0.75, 1].map((signal) => live({ signal, intensity: 1, material: '', variant: '' }).gain!);
    for (let i = 1; i < gains.length; i++) expect(gains[i]!).toBeLessThan(gains[i - 1]!);
    expect(gains[4]! / gains[0]!).toBeLessThan(0.15);
    // A lost word leaves a hole in the voice.
    const voice = (said: string): number => rms(render({ ...made({ key: 'radio.voice', params: paramsOf(CUES['radio.voice']!, { signal: 1, variant: `7:${said}` }), take: 0 }), level: 0 }, 1)[0]!);
    expect(voice('1000000001')).toBeLessThan(voice('1111111111') * 0.8);
  });
  test('a notch of the dial over empty air is a click; over a station, a whistle too', () => {
    const notch = (signal?: number): number => render(made({ key: 'radio.tune', params: paramsOf(CUES['radio.tune']!, signal === undefined ? {} : { signal }), take: 0 }), 1)[0]!.length / RATE;
    expect(notch()).toBe(notch(0));
    expect(notch(0)).toBeLessThan(0.04);
    expect(notch(1)).toBeGreaterThan(0.08);
  });
  test('each hop of a message is one step higher', () => {
    const hz = [1, 2, 3, 4].map((variant) => {
      const x = render(made({ key: 'radio.relayed', params: paramsOf(CUES['radio.relayed']!, { variant }), take: 0 }), 1)[0]!;
      let n = 0;
      for (let i = 1; i < x.length; i++) if (x[i]! >= 0 && x[i - 1]! < 0) n++;
      return n / (x.length / RATE);
    });
    for (let i = 1; i < hz.length; i++) expect(hz[i]!).toBeGreaterThan(hz[i - 1]!);
  });
});

test('every note of every instrument is clean, and the ones that ring die', { timeout: 60_000 }, () => {
  for (const [key, { from, to, release }] of Object.entries(INSTRUMENTS) as [InstrumentKey, { from: number; to: number; release?: number }][]) {
    for (const midi of new Set([from, Math.round((from + to) / 2), to].map((m) => drawn(key, m)))) {
      const [x] = render(note(key, midi), 1) as [Float32Array];
      expect(x.every(Number.isFinite), `${key} ${midi}`).toBe(true);
      expect(peak([x]), `${key} ${midi}`).toBeLessThanOrEqual(0.701);
      const head = rms(x.subarray(0, Math.round(x.length / 4)));
      if (release === undefined) expect(rms(x.subarray(-Math.round(x.length / 5))), `${key} ${midi} dies`).toBeLessThan(head * 0.35);
    }
  }
});
