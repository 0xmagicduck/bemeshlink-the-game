import type { CueParams, SoundBus } from '../../core/sound.ts';
import type { Curve, Layer, Made } from './dsp.ts';
import { INSTRUMENTS, type InstrumentKey, hertz } from './instruments.ts';
import { blow, crumble, matterOf, step } from './matter.ts';
import { keyed, morse } from './morse.ts';
import { AIR, D5, spoken, squelch } from './on-air.ts';
import { CALL } from './score.ts';
import { type Mood, speak, voiceOf } from './voices.ts';

type P = { intensity: number; material: string; signal: number; variant: string };
export type CueDef = {
  bus: SoundBus;
  /** LUFS of its loudest 50 ms, volumes at full. */
  level: number;
  make(p: P): Layer[];
  /** Of a radio, when nobody says it: perfect by default. */
  signal?: number;
  /** What changes the drawing of the sound. Anything else only changes how loud it is. */
  by?: readonly (keyof P)[];
  /** Takes of the same sound, so that two steps are never the same. */
  takes?: number;
  /** Tiles: where it dies. */
  range?: number;
  /** 0..3: who is silenced first when too many speak. */
  rank?: number;
  /** 0..1 sent to the echo of the place. */
  echo?: number;
  wide?: boolean;
  /** Seconds of a sound that lasts, started by `sustain`. */
  loop?: number;
  /** What moves while it lasts. */
  live?(p: P): { gain?: number; low?: number; rate?: number };
  /** Same information for those who do not hear: where it is on the screen. */
  seen?: string;
  /** Nothing shows it: written on the screen, with where it comes from. The i18n key is `hear.<caption>`. */
  caption?: string;
};

const n = (noise: 'white' | 'pink' | 'brown', kind: 'low' | 'high' | 'band', hz: Curve, q: number, rest: Partial<Layer> = {}): Layer => ({ noise, filters: [{ kind, hz, q }], ...rest }) as Layer;
const sine = (hz: Curve, rest: Partial<Layer> = {}): Layer => ({ tone: 'sine', hz, ...rest }) as Layer;
const later = (layers: readonly Layer[], at: number, gain = 1): Layer[] => layers.map((l) => ({ ...l, at: (l.at ?? 0) + at, gain: (l.gain ?? 1) * gain }));
/** For what lasts: everything holds for the whole turn and a little more. */
const turn = (seconds: number, ...layers: Layer[]): Layer[] => layers.map((l) => ('grains' in l ? { ...l, over: seconds + 0.6 } : { ...l, attack: 0.05, hold: seconds + 1 }));

// ---- Interface. Wood, paper and a lamp switch: a table with a map on it, not a telephone.
const tap = (hz: number, gain = 1, at = 0): Layer => ({ modes: [[hz, 0.045, 1], [hz * 2.3, 0.03, 0.5], [hz * 4.1, 0.015, 0.25]], soft: 0.0006, at, gain });
const paper = (from: number, to: number, seconds: number): Layer[] => [n('pink', 'band', [[0, from], [seconds, to]], 0.7, { attack: seconds * 0.35, hold: seconds * 0.1, decay: seconds }), { grains: [n('white', 'band', 4300, 1.5, { decay: 0.008 })], n: 12, over: seconds * 1.1, attack: 0.02, hold: seconds * 0.5, decay: seconds, gain: 0.55 }];
const soft = (hz: number, at = 0, gain = 1): Layer => ({ modes: [[hz, 0.42, 1], [hz * 2, 0.2, 0.25], [hz * 3.01, 0.11, 0.1]], soft: 0.003, at, gain });
const ui = (make: () => Layer[], level = -33, seen = 'the control itself answers'): CueDef => ({ bus: 'interface', level, make, takes: 2, rank: 1, seen });

// ---- Tools and weapons.
const swish = (hz: number, seconds: number, gain = 1): Layer => n('pink', 'band', [[0, hz * 0.5], [seconds * 0.55, hz], [seconds, hz * 0.45]], 1.1, { attack: seconds * 0.5, hold: 0.01, decay: seconds * 0.6, gain });
const bang = (size: number, tail: number): Layer[] => [n('white', 'low', [[0, 9000], [0.03, 2600], [tail, 300]], 0.6, { attack: 0.0015, hold: 0.008, decay: tail, drive: 2.5 }), sine([[0, 190 / size], [0.07, 62 / size]], { decay: 0.16 * size, gain: 1.1, attack: 0.002 }), n('brown', 'low', 260, 0.7, { at: 0.03, attack: 0.03, decay: tail * 1.3, gain: 0.8 })];
const spring = (hz: number, at = 0): Layer => ({ pluck: hz, seconds: 0.5, bright: 0.65, near: 0.4, at });
const latch = (at = 0, gain = 1): Layer[] => later([...blow('metal', 0.4, 0.55).slice(0, 1).map((l) => ({ ...l, decay: 0.09 })), tap(1250, 0.8)], at, gain);
const SHOTS: readonly (readonly [RegExp, () => Layer[]])[] = [
  [/sling|pebble/, () => [swish(1500, 0.22), { ...swish(900, 0.16), at: 0.16 }]],
  [/crossbow|^bolt$/, () => [...latch(), spring(98), swish(2600, 0.12), ...blow('wood', 0.8, 0.8)]],
  [/bow|arrow/, () => [spring(147), spring(221), swish(3100, 0.2)]],
  [/air|pellet/, () => [n('white', 'band', [[0, 5200], [0.12, 1500]], 0.8, { attack: 0.001, decay: 0.16 }), tap(700)]],
  [/shotgun|^shell$/, () => bang(1.35, 0.75)],
  [/flare/, () => [...bang(0.8, 0.25), n('white', 'band', [[0, 1400], [0.9, 3800]], 1.4, { at: 0.05, attack: 0.05, hold: 0.3, decay: 0.7, gain: 0.5 })]],
  [/coil|rail|slug/, () => [sine([[0, 240], [0.1, 1900]], { attack: 0.09, decay: 0.05, gain: 0.5 }), { ...n('white', 'high', 2400, 0.7, { attack: 0.001, decay: 0.14, drive: 3 }), at: 0.1 } as Layer, ...later([sine([[0, 150], [0.06, 50]], { decay: 0.2 })], 0.1)]],
  [/^/, () => bang(1, 0.6)],
];
const SWINGS: readonly (readonly [RegExp, () => Layer[]])[] = [
  [/blade|sabre|machete|halberd|knife|sickle|scythe/, () => [swish(3600, 0.17), { modes: [[3100, 0.16, 1], [5200, 0.1, 0.5]], soft: 0.004, at: 0.05, gain: 0.12 }]],
  [/pierce|spear|lance|pole|shock/, () => [swish(2500, 0.13)]],
  [/^/, () => [swish(1100, 0.24), swish(520, 0.26, 0.6)]],
];
const pick = <T>(table: readonly (readonly [RegExp, T])[], word: string): T => table.find(([r]) => r.test(word))![1];

/** What the tool adds to the answer of the matter. */
const TOOLS: readonly (readonly [RegExp, (force: number) => Layer[]])[] = [
  [/chainsaw/, () => [{ tone: 'saw', hz: [[0, 88], [0.1, 132], [0.45, 118]], rough: 0.3, filters: [{ kind: 'low', hz: 2600 }], attack: 0.03, hold: 0.3, decay: 0.2 }]],
  [/drill/, () => [{ grains: blow('metal', 0.5, 0.8).slice(1), n: 11, over: 0.42, every: 0.1, pitch: 0.05, attack: 0.02, hold: 0.35, decay: 0.15 }]],
  [/axe/, () => [n('pink', 'band', 820, 0.9, { decay: 0.05, gain: 0.9 })]],
  [/pick/, () => [{ modes: [[2210, 0.16, 1], [3480, 0.12, 0.7], [5150, 0.07, 0.4]], soft: 0.0002, gain: 0.5 }]],
  [/shovel|spade|hoe/, () => [n('white', 'band', [[0, 2600], [0.16, 1100]], 0.8, { attack: 0.03, hold: 0.05, decay: 0.16, gain: 0.8 })]],
  [/sickle|scythe|knife|shear/, () => [swish(4300, 0.13, 0.8), { modes: [[4200, 0.06, 1]], soft: 0.001, gain: 0.12 }]],
  [/hammer|wrench|spanner/, () => blow('metal', 0.5, 0.75).map((l) => ({ ...l, gain: (l.gain ?? 1) * 0.5, decay: 0.16 }))],
  [/rod|fish|bucket/, () => blow('water', 0.5)],
  [/^/, () => []],
];

// ---- What plays in a home: everybody knows the call, and nobody its answer.
const PLAYED_DOT = 0.15;
const played = (by: InstrumentKey, up: number, text: 'C' | 'CQ', more: Partial<Layer> = {}): Layer[] =>
  morse(text).beats.flatMap(({ at, dots }, i) => (INSTRUMENTS[by].layers(hertz(CALL[i]! + up)) as Layer[]).map((l) => ({ ...l, ...more, ...((l.hold ?? 0) > 1 && { hold: dots * PLAYED_DOT, decay: 0.3 }), at: (l.at ?? 0) + 0.3 + at * PLAYED_DOT, gain: (l.gain ?? 1) * (dots > 1 ? 1 : 0.8) }) as Layer));
const tune = (by: InstrumentKey, up: number, seconds: number, more: Partial<Layer> = {}): CueDef => ({ bus: 'ambience', level: -32, loop: seconds, range: 14, seen: 'the instrument is drawn in use', make: () => played(by, up, 'CQ', more) });

// ---- Machines and places.
const engine = (hz: number, rough: number): Layer[] => [
  { tone: 'saw', hz, rough, fm: { ratio: 0.5, depth: 1.1 }, filters: [{ kind: 'low', hz: 620, q: 0.9 }], swell: [hz / 4, 0.25] },
  { tone: 'square', hz: hz * 2.01, rough: rough / 2, filters: [{ kind: 'band', hz: 1100, q: 0.8 }], gain: 0.16 },
  n('pink', 'band', 1900, 0.5, { gain: 0.14, swell: [hz / 2, 0.5] }),
];
const crackle = (many: number): Layer => ({ grains: [{ modes: [[1900, 0.012, 1], [3700, 0.009, 0.8]], soft: 0.0001 }, n('white', 'band', 3100, 1.2, { decay: 0.007, gain: 0.8 })], n: many, over: 1, pitch: 0.9, uneven: 0.95, gain: 0.85 });
const works = (layers: Layer[], seconds: number, level = -34): CueDef => ({ bus: 'effects', level, loop: seconds, make: () => layers, range: 12, seen: 'the workshop is drawn at work' });
const bed = (level: number, make: () => Layer[], live?: CueDef['live']): CueDef => ({ bus: 'ambience', level: level + 8, loop: 9, wide: true, make: () => turn(9, ...make()), ...(live && { live }), seen: 'weather and ground are drawn' });

// ---- Birds and small lives of the country, heard and not seen.
const chirps = (list: readonly (readonly [at: number, from: number, to: number, seconds: number])[], tone: 'sine' | 'triangle' = 'sine'): Layer[] => list.map(([at, from, to, s]) => ({ tone, hz: [[0, from], [s * 0.4, (from + to) / 2], [s, to]], at, attack: Math.min(0.012, s * 0.3), hold: s * 0.5, decay: s * 0.6 }));
const life = (level: number, make: () => Layer[], range = 30): CueDef => ({ bus: 'ambience', level: level + 8, make, takes: 3, range, echo: 0.3, rank: 0, seen: 'scenery: tells nothing that is not on the map' });

const mob = (mood: Mood, level: number, caption: string): CueDef => ({ bus: 'effects', level, by: ['variant'], takes: 3, make: ({ variant }) => speak(variant, mood), range: mood === 'call' ? 26 : 18, rank: mood === 'threat' ? 3 : 2, echo: 0.25, caption });
const hit = (level: number, more: Partial<CueDef> = {}): CueDef => ({ bus: 'effects', level, by: ['material', 'intensity'], takes: 4, echo: 0.15, rank: 1, make: ({ material, intensity }) => blow(matterOf(material), intensity), seen: 'pose, debris and a mark on what is hit', ...more });
const STEPS = ['grass', 'dirt', 'sand', 'stone', 'wood', 'metal', 'mud', 'water', 'snow', 'road'] as const;

/** Every sound of the game. `<area>.<what>`; the area is the family of what is not here (`resolve`). */
export const CUES: Record<string, CueDef> = {
  ...Object.fromEntries(STEPS.map((g): [string, CueDef] => [`step.${g}`, { bus: 'effects', level: g === 'snow' || g === 'metal' ? -36 : -35, takes: 6, range: 14, rank: 0, echo: 0.12, make: () => step(g), seen: 'who walks is drawn' }])),
  'step.hoof': { bus: 'effects', level: -33, takes: 6, range: 20, rank: 0, echo: 0.1, make: () => step('hoof'), seen: 'the animal is drawn' },

  // Interface
  'ui.act': ui(() => [tap(520), n('pink', 'band', 1400, 0.8, { decay: 0.03, gain: 0.4 })]),
  'ui.press': ui(() => [tap(880, 0.8)], -36),
  'ui.open': ui(() => paper(900, 2600, 0.17), -34),
  'ui.close': ui(() => paper(2300, 800, 0.12), -36),
  'ui.info': ui(() => [soft(D5)], -34, 'the notice is written'),
  'ui.success': ui(() => [soft(D5), soft(D5 * 1.5, 0.1, 0.9)], -33, 'the notice is written'),
  'ui.warning': ui(() => [soft(D5 * 0.75), soft(D5 * 0.75, 0.16, 0.8)], -32, 'the notice is written'),
  'ui.error': ui(() => [soft(D5 * 0.5), soft(D5 * 0.5 * 0.944, 0.09, 0.9), tap(240, 0.8)], -32, 'the notice is written'),
  'ui.refuse': ui(() => [tap(262), tap(208, 0.9, 0.075)], -34, 'the reason is written'),
  'ui.switch': ui(() => latch(), -36, 'what it commands changes'),
  'ui.mark': ui(() => [n('white', 'band', [[0, 2100], [0.12, 3600]], 1.1, { attack: 0.02, hold: 0.05, decay: 0.07 }), n('white', 'band', [[0, 3300], [0.1, 1900]], 1.1, { at: 0.13, attack: 0.02, hold: 0.03, decay: 0.08, gain: 0.8 })], -37, 'the notebook or the chronicle says so'),
  'talk.hear': { bus: 'interface', level: -33, takes: 4, make: () => [soft(D5 / 2, 0, 0.8), n('pink', 'band', 900, 0.8, { attack: 0.02, decay: 0.1, gain: 0.5 })], seen: 'bubble above who speaks' },

  /** What the ruler of the music gives to hear: the first letter of the call. */
  'music.call': { bus: 'music', level: -23.5, make: () => later(played('piano', 0, 'C'), -0.28), rank: 2, seen: 'the ruler under the thumb' },

  // Bag and hands
  'inv.move': { bus: 'effects', level: -36, by: ['material'], takes: 3, make: ({ material }) => [...blow('cloth', 0.3).slice(0, 1), ...later(blow(matterOf(material), 0.2, 0.7), 0.03, 0.7)], seen: 'the slots change' },
  'inv.equip': { bus: 'effects', level: -34, by: ['material'], takes: 2, make: ({ material }) => [...blow('cloth', 0.5), ...latch(0.11, 0.7), ...later(blow(matterOf(material), 0.3, 0.8), 0.06, 0.6)], seen: 'the slots and the figure change' },
  'inv.pick': { bus: 'effects', level: -35, by: ['material'], takes: 3, make: ({ material }) => [...blow('cloth', 0.3).slice(0, 1), tap(660, 0.5, 0.05), ...later(blow(matterOf(material), 0.25, 0.75), 0.04, 0.8)], seen: 'the object leaves the ground' },
  'inv.drop': hit(-34, { by: ['material'], make: ({ material }) => blow(matterOf(material), 0.35), seen: 'the object is on the ground' }),
  'inv.use': { bus: 'effects', level: -36, takes: 3, make: () => blow('cloth', 0.4), seen: 'pose of who does it' },
  'body.eat': { bus: 'effects', level: -35, takes: 3, make: () => [0, 0.21, 0.4].flatMap((at) => later([{ grains: [n('white', 'band', 2100, 1.6, { decay: 0.012 })], n: 11, over: 0.08, attack: 0.01, hold: 0.04, decay: 0.07 }, n('pink', 'band', 620, 0.8, { attack: 0.01, decay: 0.07, gain: 0.7 })], at)), range: 8, seen: 'the gauge rises' },
  'body.drink': { bus: 'effects', level: -35, takes: 2, make: () => [0, 0.26, 0.5].map((at): Layer => sine([[0, 210], [0.07, 420], [0.11, 300]], { at, attack: 0.02, hold: 0.03, decay: 0.09 })), range: 8, seen: 'the gauge rises' },
  'body.need': { bus: 'effects', level: -33, by: ['variant'], make: ({ variant }) => (/cold|warmth/.test(variant) ? [{ ...n('white', 'band', 2400, 1, { attack: 0.12, hold: 0.25, decay: 0.3, swell: [11, 0.7] }) } as Layer] : [{ tone: 'saw', hz: [[0, 72], [0.4, 104], [0.9, 61]], rough: 0.7, filters: [{ kind: 'low', hz: 420 }], attack: 0.1, hold: 0.4, decay: 0.4 }]), rank: 2, seen: 'the vital sign appears' },
  'body.heart': { bus: 'effects', level: -33, make: () => [0, 0.23].map((at, i): Layer => sine([[0, 74], [0.09, 46]], { at, attack: 0.012, decay: 0.16, gain: 1 - i * 0.3 })), rank: 3, seen: 'the health gauge' },

  // Gathering and making. `material`: what is hit; `variant`: the tool.
  'gather.hit': hit(-28, { by: ['material', 'variant', 'intensity'], make: ({ material, variant, intensity }) => [...blow(matterOf(material), intensity, 1.15), ...pick(TOOLS, variant)(intensity)] }),
  'gather.break': hit(-25, { by: ['material'], takes: 2, make: ({ material }) => crumble(matterOf(material)), rank: 2, echo: 0.3 }),
  'craft.start': { bus: 'effects', level: -33, by: ['material'], takes: 2, make: ({ material }) => [...blow(matterOf(material), 0.4, 0.8), ...later(blow('wood', 0.3, 0.9), 0.14, 0.6)], seen: 'the queue starts' },
  'craft.done': { bus: 'effects', level: -31, make: () => [...blow('wood', 0.4, 0.8), soft(D5, 0.06, 0.7), soft(D5 * 1.335, 0.15, 0.7)], range: 12, rank: 2, seen: 'the workshop shows what is ready' },
  'build.place': hit(-28, { by: ['material'], make: ({ material }) => [...blow(matterOf(material), 0.5, 1.5), ...later(blow('wood', 0.7, 0.8), 0.17, 0.7), ...later(blow('wood', 0.8, 0.75), 0.33, 0.8)], seen: 'the structure stands' }),
  'build.remove': hit(-28, { by: ['material'], make: ({ material }) => [...blow('metal', 0.3, 0.7).map((l) => ({ ...l, decay: 0.1 })), ...later(crumble(matterOf(material)), 0.12)], seen: 'the structure is gone' }),
  'build.repair': hit(-30, { by: ['material'], make: ({ material }) => [0, 0.19, 0.37].flatMap((at, i) => later(blow(matterOf(material), 0.6, 0.7), at, 0.8 + i * 0.1)), seen: 'the wear goes down' }),
  'door.open': { bus: 'effects', level: -31, by: ['material'], takes: 3, range: 18, echo: 0.3, rank: 2, make: ({ material }) => (matterOf(material) === 'metal' ? [...latch(), { tone: 'saw', hz: [[0, 210], [0.3, 320], [0.5, 260]], rough: 0.4, formants: [[640, 60, 1], [1490, 90, 0.7]], at: 0.08, attack: 0.08, hold: 0.2, decay: 0.3, gain: 0.5 }, ...later(blow('metal', 0.3, 2.2), 0.42, 0.5)] : [...latch(0, 0.8), { tone: 'saw', hz: [[0, 92], [0.15, 148], [0.34, 117]], rough: 0.55, formants: [[520, 70, 1], [1240, 120, 0.6], [2300, 200, 0.2]], at: 0.07, attack: 0.05, hold: 0.16, decay: 0.2, gain: 0.45 }]), seen: 'the door opens' },
  'door.close': { bus: 'effects', level: -29, by: ['material'], takes: 3, range: 18, echo: 0.3, rank: 2, make: ({ material }) => [swish(420, 0.16, 0.4), ...later(blow(matterOf(material), 0.5, 1.7), 0.13), ...latch(0.16, 0.6)], seen: 'the door closes' },
  'chest.open': { bus: 'effects', level: -33, takes: 2, make: () => [...latch(0, 0.7), ...later(blow('wood', 0.3, 1.3), 0.09, 0.8)], seen: 'the chest opens' },
  'chest.close': { bus: 'effects', level: -32, takes: 2, make: () => [...blow('wood', 0.4, 1.4), ...latch(0.05, 0.6)], seen: 'the chest closes' },
  'home.paint': { bus: 'effects', level: -35, takes: 3, make: () => [swish(1900, 0.22), { ...swish(1500, 0.2, 0.8), at: 0.2 }], seen: 'the colour changes' },
  'trap.snap': { bus: 'effects', level: -24, make: () => [...blow('metal', 1, 0.7), ...later(blow('metal', 0.8, 0.9), 0.03), swish(3000, 0.05)], rank: 3, seen: 'the trap and the wound' },

  // Combat. `variant`: the weapon; `material`: what is touched.
  'combat.swing': { bus: 'effects', level: -32, by: ['variant'], takes: 4, make: ({ variant }) => pick(SWINGS, variant)(), rank: 1, seen: 'pose of who strikes' },
  'combat.shoot': { bus: 'effects', level: -21, by: ['variant'], takes: 3, make: ({ variant }) => pick(SHOTS, variant)(), range: 48, rank: 3, echo: 0.55, caption: 'shot' },
  'combat.reload': { bus: 'effects', level: -33, takes: 2, make: () => [...latch(), ...latch(0.19, 0.8), ...later(blow('metal', 0.5, 0.6).map((l) => ({ ...l, decay: 0.1 })), 0.36)], seen: 'the ammunition count' },
  'combat.hit': hit(-25, { rank: 2, make: ({ material, intensity }) => (matterOf(material) === 'flesh' ? blow('flesh', intensity) : [...blow(matterOf(material), intensity), ...later(blow('flesh', intensity), 0.004, 0.6)]) }),
  'combat.hurt': { bus: 'effects', level: -25, by: ['variant'], takes: 4, make: ({ variant }) => (/shock/.test(variant) ? [{ tone: 'square', hz: 100, rough: 0.5, filters: [{ kind: 'high', hz: 900 }], swell: [38, 0.8], attack: 0.01, hold: 0.14, decay: 0.16 }, n('white', 'high', 3000, 0.7, { decay: 0.1, gain: 0.5 })] : /fire|heat/.test(variant) ? [n('pink', 'band', [[0, 500], [0.2, 1700]], 0.6, { attack: 0.05, hold: 0.1, decay: 0.3 }), crackleFor(0.4)] : [...blow('flesh', 0.9, 1.1), sine([[0, 96], [0.14, 52]], { decay: 0.2, gain: 0.8 })]), rank: 3, seen: 'the edge of the screen and the gauge' },
  'combat.block': hit(-26, { make: ({ material, intensity }) => blow(matterOf(material || 'metal'), intensity, 0.9) }),
  'combat.explosion': { bus: 'effects', level: -18, by: ['intensity'], takes: 2, make: ({ intensity }) => [...bang(1.5 + intensity, 1.2 + intensity), { grains: blow('earth', 0.5), n: 14, over: 1, at: 0.25, decay: 1.2, gain: 0.3 }], range: 60, rank: 3, echo: 0.7, caption: 'blast' },
  'combat.parry': { bus: 'effects', level: -26, takes: 3, echo: 0.3, rank: 2, make: () => [...blow('metal', 1, 0.62), { modes: [[2640, 0.5, 1], [4190, 0.36, 0.6], [6870, 0.2, 0.3]], soft: 0.0001, gain: 0.6 }], seen: 'sparks, and the one who strikes is thrown back' },
  'combat.glance': { bus: 'effects', level: -28, by: ['material'], takes: 3, echo: 0.15, make: ({ material }) => [...blow(matterOf(material), 0.25, 0.7), { ...swish(3900, 0.14), at: 0.012, gain: 0.7 }], seen: 'the mark says that it did not bite' },
  'combat.empty': { bus: 'effects', level: -33, takes: 2, make: () => [tap(1750), ...latch(0.02, 0.4)], rank: 2, seen: 'the ammunition count' },
  'combat.kill': { bus: 'effects', level: -27, takes: 2, make: () => [...blow('flesh', 0.5, 1.5), ...later(blow('earth', 0.5, 1.2), 0.16)], rank: 2, seen: 'the creature falls' },

  'mob.call': mob('call', -27, 'mob'),
  'mob.threat': mob('threat', -24, 'threat'),
  'mob.cry': mob('cry', -25, 'mob'),
  /** Somebody waits in the leaves. */
  'mob.rustle': { bus: 'effects', level: -29, takes: 3, range: 16, rank: 3, make: () => [...blow('plant', 0.7), ...later(blow('plant', 0.5), 0.17, 0.7), { ...tap(820, 0.5), at: 0.29 }], caption: 'rustle' },
  /** Two fingers in the mouth. */
  'animal.whistle': { bus: 'effects', level: -30, range: 30, echo: 0.5, make: () => [sine([[0, 1450], [0.12, 2350], [0.2, 2300]], { attack: 0.02, hold: 0.14, decay: 0.06 }), sine([[0, 2250], [0.1, 1650], [0.32, 2700]], { at: 0.27, attack: 0.02, hold: 0.24, decay: 0.09 }), n('pink', 'band', 2400, 2, { attack: 0.02, hold: 0.45, decay: 0.1, gain: 0.12 })], seen: 'the animal comes' },

  // Radio. See `on-air.ts`.
  'radio.tune': { bus: 'radio', level: -37, signal: 0, by: ['signal'], takes: 3, make: ({ signal }) => AIR.tune(signal), seen: 'the ruler turns, signals rise in red' },
  'radio.lock': { bus: 'radio', level: -33, make: AIR.lock, rank: 2, seen: 'the meter of the set' },
  'radio.receive': { bus: 'radio', level: -30, by: ['signal'], make: ({ signal }) => AIR.receive(signal), rank: 3, seen: 'the message is written' },
  'radio.voice': { bus: 'radio', level: -27, by: ['signal', 'variant'], takes: 1, make: ({ signal, variant }) => { const [who = '0', said = '11'] = variant.split(':'); return spoken(Number(who), said, signal); }, rank: 3, seen: 'the words, with their gaps' },
  'radio.packet': { bus: 'radio', level: -32, by: ['signal'], takes: 4, make: ({ signal }) => AIR.packet(signal, Math.round(signal * 9)), rank: 2, seen: 'peak on the dial' },
  'radio.ident': { bus: 'radio', level: -32, by: ['signal', 'variant'], takes: 1, make: ({ signal, variant }) => AIR.ident(variant || 'CQ', signal), rank: 2, seen: 'peak on the dial, text of the station' },
  'radio.sent': { bus: 'radio', level: -31, make: AIR.sent, rank: 3, seen: 'way of the message' },
  'radio.relayed': { bus: 'radio', level: -31, by: ['variant'], takes: 1, make: ({ variant }) => AIR.relayed(Number(variant) || 1), rank: 3, seen: 'way of the message, hop by hop' },
  'radio.delivered': { bus: 'radio', level: -29, make: AIR.delivered, rank: 3, seen: 'way of the message' },
  'radio.failed': { bus: 'radio', level: -31, make: AIR.failed, rank: 3, seen: 'hop and reason of the failure' },
  'radio.jammed': { bus: 'radio', level: -31, make: AIR.jam, rank: 2, seen: 'notice, and the meter' },
  'radio.squelch': { bus: 'radio', level: -37, by: ['variant'], takes: 2, make: ({ variant }) => squelch(0, variant !== 'close'), seen: 'the meter of the set' },
  'radio.whistler': { bus: 'radio', level: -38, takes: 3, make: AIR.whistler, echo: 0.4, rank: 0, seen: 'space weather of the radio sheet' },
  /** The noise of the set quiets down as the signal rises: one hears a good link before reading it. */
  'radio.hiss': { bus: 'radio', level: -30, loop: 7, wide: true, make: () => turn(7, n('white', 'band', 2300, 0.35), { ...n('white', 'high', 4200, 0.7), gain: 0.2 } as Layer, { grains: [n('white', 'band', 3000, 1, { decay: 0.006 })], n: 26, over: 7, uneven: 0.9, pitch: 0.6, gain: 1.1 }), live: ({ signal, intensity }) => ({ gain: (0.05 + 0.95 * (1 - signal) ** 1.7) * intensity, low: 1900 + 5200 * (1 - signal) }), rank: 3, seen: 'strength on the meter' },
  /** Short waves come by several roads, which add up and cancel out. */
  'radio.fading': { bus: 'radio', level: -33, loop: 11, make: () => turn(11, { ...n('white', 'band', [[0, 900], [3, 2400], [6, 1100], [9, 2900], [12, 900]], 2.2), swell: [0.27, 0.9] } as Layer, { ...sine([[0, 1180], [5, 1210], [12, 1180]]), swell: [0.41, 1], gain: 0.05 } as Layer), live: ({ signal, intensity }) => ({ gain: (0.25 + 0.75 * (1 - signal)) * intensity }), seen: 'strength on the meter' },
  'radio.storm': { bus: 'radio', level: -33, loop: 8, wide: true, make: () => turn(8, { ...n('brown', 'band', 700, 0.5), swell: [0.6, 0.6] } as Layer, { grains: [n('white', 'band', 2200, 0.7, { decay: 0.02 }), sine([[0, 3000], [0.03, 900]], { decay: 0.03, gain: 0.3 })], n: 70, over: 8, uneven: 0.95, pitch: 1 }), live: ({ intensity }) => ({ gain: intensity }), seen: 'space weather of the radio sheet' },
  'radio.jam': { bus: 'radio', level: -33, loop: 4, make: () => turn(4, { tone: 'square', hz: [[0, 290], [1, 480], [2, 290], [3, 480], [4, 290], [5, 480]], swell: [14, 0.8], filters: [{ kind: 'band', hz: 1300, q: 0.7 }] }, { ...n('white', 'band', 1900, 0.6), gain: 0.5 } as Layer), live: ({ intensity }) => ({ gain: intensity }), seen: 'the meter says jammed' },
  /** A pure wave, without a word, that hesitates: the note on which all the music stands. */
  'radio.carrier': { bus: 'radio', level: -31, loop: 13, make: () => [{ ...sine([[0, D5], [4.2, D5], [4.7, D5 * 0.994], [5.3, D5], [15, D5]]), swell: [0.19, 0.3], attack: 0.05, hold: 15 } as Layer, { ...sine(D5 * 2), gain: 0.05, attack: 0.05, hold: 15 } as Layer], live: ({ signal }) => ({ gain: signal }), seen: 'peak at the end of the dial' },

  // Sky
  'sky.thunder': { bus: 'ambience', level: -22, takes: 4, wide: true, echo: 0.5, rank: 2, make: () => [n('pink', 'low', [[0, 2400], [0.25, 700], [1.5, 220]], 0.6, { at: 0.25, attack: 0.05, hold: 0.12, decay: 1.1 }), { ...n('brown', 'low', [[0, 420], [3, 110]], 0.8), at: 0.45, attack: 0.25, hold: 0.9, decay: 3.4, gain: 1.6, swell: [1.7, 0.6] } as Layer], seen: 'the flash' },
  'air.wind': bed(-37, () => [{ ...n('pink', 'band', [[0, 380], [2.5, 620], [5, 330], [7.5, 540], [11, 380]], 0.7), swell: [0.23, 0.5] } as Layer, { ...n('brown', 'low', 260, 0.7), gain: 0.7, swell: [0.11, 0.5] } as Layer], ({ intensity }) => ({ gain: intensity, low: 500 + 3200 * intensity })),
  'air.leaves': bed(-40, () => [{ ...n('pink', 'band', 3100, 0.5), swell: [0.17, 0.75] } as Layer, { grains: [n('white', 'band', 4600, 1.5, { attack: 0.006, decay: 0.03 })], n: 190, over: 9, pitch: 0.5, gain: 0.6 }], ({ intensity }) => ({ gain: intensity })),
  'air.grass': bed(-42, () => [{ ...n('pink', 'band', 2100, 0.6), swell: [0.29, 0.7] } as Layer, { ...n('white', 'band', 5400, 0.9), gain: 0.12, swell: [0.4, 0.8] } as Layer], ({ intensity }) => ({ gain: intensity })),
  'air.surf': bed(-34, () => [{ ...n('pink', 'low', [[0, 500], [2.2, 2600], [4.6, 600], [6.8, 2200], [11, 500]], 0.6), swell: [0.22, 0.75] } as Layer, { ...n('brown', 'low', 180, 0.7), swell: [0.11, 0.6], gain: 0.8 } as Layer], ({ intensity }) => ({ gain: intensity })),
  'air.stream': { bus: 'ambience', level: -30, loop: 8, make: () => turn(8, { ...n('pink', 'band', 950, 0.5), gain: 0.5 } as Layer, { grains: [sine([[0, 420], [0.04, 900]], { attack: 0.006, decay: 0.05 })], n: 210, over: 8, pitch: 0.9, uneven: 0.8 }), live: ({ intensity }) => ({ gain: intensity }), range: 14, seen: 'water is drawn' },
  'air.rain': bed(-34, () => [{ ...n('white', 'band', 4200, 0.35), gain: 0.5 } as Layer, { ...n('pink', 'band', 1300, 0.5), gain: 0.5 } as Layer, { grains: [n('white', 'band', 3300, 2, { decay: 0.009 }), sine([[0, 1700], [0.02, 1200]], { decay: 0.02, gain: 0.25 })], n: 520, over: 9, pitch: 0.9, uneven: 0.9, gain: 0.8 }], ({ intensity }) => ({ gain: intensity, low: 3000 + 9000 * intensity })),
  'air.roof': bed(-36, () => [{ grains: blow('wood', 0.2, 0.55), n: 260, over: 9, pitch: 0.7, uneven: 0.9 }, { ...n('pink', 'low', 900, 0.6), gain: 0.35 } as Layer], ({ intensity }) => ({ gain: intensity })),
  'air.snow': bed(-46, () => [{ grains: [n('white', 'band', 5200, 2, { attack: 0.01, decay: 0.03 })], n: 130, over: 9, uneven: 0.8 }, { ...n('pink', 'band', 700, 0.6), gain: 0.2 } as Layer], ({ intensity }) => ({ gain: intensity })),
  'air.wires': bed(-43, () => [{ tone: 'sine', hz: [[0, 294], [4, 311], [9, 290], [11, 294]], rough: 0.06, swell: [0.13, 0.9] }, { tone: 'sine', hz: [[0, 441], [5, 466], [11, 441]], rough: 0.08, swell: [0.19, 0.95], gain: 0.5 }, { ...n('pink', 'band', 620, 6), gain: 0.6, swell: [0.21, 0.8] } as Layer], ({ intensity }) => ({ gain: intensity })),
  'air.crickets': bed(-43, () => [{ tone: 'sine', hz: 4350, swell: [17, 1] }, { tone: 'sine', hz: 4620, swell: [13.3, 1], gain: 0.7 }, { tone: 'sine', hz: 3980, swell: [21.7, 1], gain: 0.5 }], ({ intensity }) => ({ gain: intensity })),
  'air.meadow': bed(-45, () => [{ ...n('white', 'band', 6400, 4), swell: [9.5, 0.9] } as Layer, { ...n('white', 'band', 7600, 5), swell: [0.35, 1], gain: 0.7 } as Layer, { tone: 'saw', hz: [[0, 196], [3, 223], [6, 188], [11, 205]], rough: 0.05, filters: [{ kind: 'band', hz: 800, q: 0.8 }], swell: [0.13, 1], gain: 0.09 }], ({ intensity }) => ({ gain: intensity })),
  'air.cave': bed(-44, () => [{ ...n('brown', 'low', 150, 0.8) } as Layer, { ...n('pink', 'band', 233, 7), gain: 0.5, swell: [0.09, 0.7] } as Layer], ({ intensity }) => ({ gain: intensity })),
  'air.room': bed(-47, () => [{ ...n('brown', 'low', 320, 0.7) } as Layer, { ...n('pink', 'band', 1200, 0.5), gain: 0.1 } as Layer], ({ intensity }) => ({ gain: intensity })),

  'life.blackbird': life(-36, () => chirps([[0, 2100, 2500, 0.16], [0.2, 2700, 2200, 0.14], [0.38, 1900, 2050, 0.24], [0.68, 2900, 3800, 0.09], [0.79, 3900, 3100, 0.07], [0.88, 4300, 4900, 0.06]])),
  'life.tit': life(-38, () => [0, 0.36, 0.72].flatMap((at) => chirps([[at, 4700, 4650, 0.1], [at + 0.15, 3500, 3480, 0.13]]))),
  'life.sparrow': life(-40, () => [0, 0.22, 0.51, 0.66].flatMap((at) => chirps([[at, 3300, 4700, 0.045], [at + 0.05, 4500, 3100, 0.05]], 'triangle'))),
  'life.cuckoo': life(-38, () => [0, 1.15].flatMap((at) => chirps([[at, 700, 690, 0.18], [at + 0.3, 560, 550, 0.26]]))),
  'life.buzzard': life(-37, () => chirps([[0, 2300, 1500, 0.75], [1.3, 2200, 1450, 0.6]], 'triangle')),
  'life.gull': life(-35, () => [0, 0.42, 0.78, 1.08].flatMap((at, i) => later(speakGull(), at, 1 - i * 0.15))),
  'life.owl': life(-36, () => [[0, 0.5], [1.5, 0.12], [1.75, 0.14], [2.05, 0.9]].map(([at, s]): Layer => ({ tone: 'sine', hz: [[0, 385], [s! * 0.3, 408], [s!, 372]], at, attack: 0.05, hold: s! * 0.7, decay: 0.22, vibrato: [7, s! > 0.8 ? 45 : 8], formants: [[420, 160, 1], [840, 240, 0.25]], dry: 0.4 }))),
  'life.frog': life(-38, () => [0, 0.3, 0.57].flatMap((at) => later([{ tone: 'saw', hz: [[0, 190], [0.16, 240]], swell: [38, 0.9], filters: [{ kind: 'band', hz: 1350, q: 1.3 }], attack: 0.02, hold: 0.13, decay: 0.07 }], at))),
  'life.drip': { ...life(-38, () => [sine([[0, 980], [0.03, 1750]], { attack: 0.002, decay: 0.09 }), sine([[0, 640], [0.03, 900]], { at: 0.09, attack: 0.002, decay: 0.06, gain: 0.4 })]), echo: 1 },
  'life.pebble': { ...life(-40, () => [0, 0.17, 0.27, 0.33].flatMap((at, i) => later(blow('stone', 0.4, 0.8), at, 1 - i * 0.22))), echo: 1 },
  'life.branch': life(-39, () => [{ tone: 'saw', hz: [[0, 66], [0.3, 105], [0.7, 73]], rough: 0.7, formants: [[410, 60, 1], [930, 100, 0.6]], attack: 0.12, hold: 0.3, decay: 0.3 }, { ...tap(900, 0.5), at: 0.5 }]),
  'life.sheet': life(-39, () => [{ modes: [[147, 0.9, 1], [262, 0.8, 0.8], [523, 0.5, 0.5], [931, 0.3, 0.3]], soft: 0.004 }, { ...n('pink', 'band', 700, 2), at: 0.1, attack: 0.1, decay: 0.6, gain: 0.3, swell: [6, 0.8] } as Layer]),
  'life.shutter': life(-38, () => [...blow('wood', 0.4, 1.4), ...later(blow('wood', 0.3, 1.5), 0.42, 0.6)]),
  'life.halyard': life(-40, () => [0, 0.34, 0.61, 0.99, 1.22].map((at): Layer => ({ modes: [[1480, 0.35, 1], [3910, 0.2, 0.5]], soft: 0.0004, at, gain: 0.7 }))),
  'life.ice': { ...life(-38, () => [sine([[0, 2600], [0.06, 420], [0.5, 180]], { attack: 0.001, decay: 0.6 }), ...later(blow('glass', 0.3, 1.4), 0.02, 0.3)]), echo: 0.7 },
  'life.beam': life(-43, () => [{ tone: 'saw', hz: [[0, 54], [0.3, 82]], rough: 0.8, formants: [[310, 50, 1], [720, 80, 0.6]], attack: 0.1, hold: 0.12, decay: 0.2 }]),

  // What works around a home
  'machine.engine': { bus: 'ambience', level: -31, loop: 4, make: () => turn(4, ...engine(47, 0.16)), range: 26, seen: 'the machine is drawn running' },
  'machine.turbine': { bus: 'ambience', level: -37, loop: 6, make: () => turn(6, { ...n('pink', 'band', 480, 0.8), swell: [1.5, 0.85] } as Layer, { tone: 'triangle', hz: 147, swell: [0.5, 0.5], gain: 0.07 }), live: ({ intensity }) => ({ gain: 0.25 + 0.75 * intensity, rate: 0.6 + 0.8 * intensity }), range: 20, seen: 'the blades turn' },
  'machine.wheel': { bus: 'ambience', level: -36, loop: 6, make: () => turn(6, { grains: blow('water', 0.3), n: 11, over: 6, every: 0.2, pitch: 0.2 }, { tone: 'saw', hz: 58, rough: 0.7, swell: [0.9, 1], formants: [[350, 60, 1], [820, 90, 0.5]], gain: 0.25 }), range: 18, seen: 'the wheel is drawn' },
  'machine.hum': { bus: 'ambience', level: -43, loop: 5, make: () => turn(5, { tone: 'sine', hz: 100 }, { tone: 'sine', hz: 200.4, gain: 0.5 }, { ...n('pink', 'band', 2600, 0.6), gain: 0.25 } as Layer), range: 9, seen: 'its lamp is lit' },
  'machine.fire': { bus: 'ambience', level: -37, loop: 9, make: () => turn(9, { ...n('brown', 'low', 420, 0.6), swell: [2.3, 0.5] } as Layer, { ...crackle(64), over: 9 } as Layer), live: ({ intensity }) => ({ gain: intensity }), range: 12, seen: 'the flame is drawn' },
  'machine.stove': { bus: 'ambience', level: -38, loop: 9, make: () => turn(9, { ...n('brown', 'band', 190, 1.1), swell: [5.1, 0.45] } as Layer, { ...crackle(20), over: 9, gain: 0.4 } as Layer), range: 10, seen: 'its warmth is drawn' },
  'machine.engine-car': { bus: 'effects', level: -29, loop: 3, make: () => turn(3, ...engine(62, 0.1)), live: ({ intensity }) => ({ gain: 0.45 + 0.55 * intensity, rate: 0.65 + intensity }), range: 34, rank: 2, caption: 'motor' },
  'machine.moped': { bus: 'effects', level: -31, loop: 3, make: () => turn(3, { tone: 'saw', hz: 118, rough: 0.12, formants: [[740, 160, 1], [1620, 260, 0.8]], dry: 0.2 }, { ...n('pink', 'band', 1500, 0.8), swell: [59, 0.7], gain: 0.25 } as Layer), live: ({ intensity }) => ({ gain: 0.5 + 0.5 * intensity, rate: 0.7 + 0.8 * intensity }), range: 30, rank: 2, caption: 'motor' },
  'machine.electric': { bus: 'effects', level: -40, loop: 4, make: () => turn(4, { tone: 'triangle', hz: 392, fm: { ratio: 0.5, depth: 0.7 } }, { ...n('pink', 'band', 900, 0.5), gain: 0.5 } as Layer), live: ({ intensity }) => ({ gain: intensity, rate: 0.5 + intensity }), range: 12, seen: 'the vehicle is drawn' },
  'machine.wheels': { bus: 'effects', level: -38, loop: 4, make: () => turn(4, { ...n('brown', 'band', 300, 0.7), swell: [3, 0.4] } as Layer, { grains: blow('wood', 0.2, 1.1), n: 14, over: 4, gain: 0.35 }), live: ({ intensity }) => ({ gain: intensity, rate: 0.7 + 0.6 * intensity }), range: 14, seen: 'the cart is drawn' },
  'machine.bicycle': { bus: 'effects', level: -42, loop: 3, make: () => turn(3, { grains: [{ modes: [[3200, 0.01, 1], [5300, 0.007, 0.6]], soft: 0.0001 }], n: 54, over: 3, every: 0.02, pitch: 0.02 }, { ...n('pink', 'band', 700, 0.6), gain: 0.2 } as Layer), live: ({ intensity }) => ({ gain: intensity, rate: 0.5 + intensity }), range: 10, seen: 'the bicycle is drawn' },

  'work.forge': works(turn(4.8, { grains: blow('metal', 0.8, 1.1), n: 4, over: 4.8, every: 0.06, pitch: 0.04, uneven: 0.4 }, { ...n('brown', 'low', 380, 0.7), gain: 0.5, swell: [0.45, 0.9] } as Layer), 4.8, -31),
  'work.saw': works(turn(4, { ...n('pink', 'band', 1700, 1.1), swell: [1.5, 1] } as Layer, { grains: blow('wood', 0.4, 0.9), n: 3, over: 4, gain: 0.6 }), 4, -35),
  'work.boil': works(turn(6, { grains: [sine([[0, 190], [0.06, 420]], { attack: 0.01, decay: 0.07 })], n: 95, over: 6, pitch: 0.7, uneven: 0.7 }, { ...n('white', 'band', 5200, 0.7), gain: 0.12 } as Layer), 6, -38),
  'work.sew': works(turn(4, { grains: [tap(1300), n('pink', 'band', 2100, 1, { at: 0.03, decay: 0.03 })], n: 26, over: 4, every: 0.05, pitch: 0.03 }), 4, -38),
  'work.solder': works(turn(5, { ...n('white', 'band', 6100, 0.8), swell: [0.5, 1], gain: 0.5 } as Layer, { grains: [tap(1900)], n: 6, over: 5, pitch: 0.4 }), 5, -42),
  'work.lathe': works(turn(4, { tone: 'saw', hz: 156, rough: 0.05, filters: [{ kind: 'band', hz: 1400, q: 0.7 }], swell: [0.4, 0.4] }, { ...n('white', 'band', 4300, 1.5), swell: [0.6, 0.9], gain: 0.4 } as Layer), 4, -35),
  'work.drill': works(turn(4, ...engine(31, 0.35), { grains: blow('stone', 0.6), n: 34, over: 4, every: 0.15, gain: 0.8 }), 4, -30),

  // Under the ground. A roof always warns before it falls.
  'mine.dust': { bus: 'effects', level: -33, takes: 3, make: () => [{ grains: [n('white', 'band', 3300, 1.3, { decay: 0.014 })], n: 46, over: 0.9, attack: 0.1, hold: 0.5, decay: 0.5 }], rank: 3, echo: 0.6, caption: 'roof' },
  'mine.creak': { bus: 'effects', level: -28, takes: 3, make: () => [{ tone: 'saw', hz: [[0, 58], [0.35, 99], [0.6, 71], [1, 118]], rough: 0.7, formants: [[290, 45, 1], [690, 70, 0.8], [1510, 120, 0.3]], attack: 0.08, hold: 0.7, decay: 0.3 }, { ...blow('wood', 0.9, 1.2)[0]!, at: 0.86 }], rank: 3, echo: 0.7, caption: 'roof' },
  'mine.cracks': { bus: 'effects', level: -25, takes: 3, make: () => [0, 0.21, 0.3, 0.52].flatMap((at, i) => later(blow('stone', 1, 1.5 - i * 0.1), at, 0.7 + i * 0.1)), rank: 3, echo: 0.7, caption: 'roof' },
  'mine.collapse': { bus: 'effects', level: -19, takes: 2, wide: true, make: () => [{ ...n('brown', 'low', [[0, 900], [2.4, 160]], 0.7), attack: 0.12, hold: 0.8, decay: 2.2, gain: 1.6 } as Layer, { grains: blow('stone', 0.7, 1.9), n: 34, over: 1.7, pitch: 0.9, decay: 2.2, attack: 0.05 }], range: 50, rank: 3, echo: 0.9, caption: 'collapse' },
  /** What the rock answers to the hammer: it rings over a vein, and says nothing where there is none. */
  'mine.echo': { bus: 'effects', level: -29, by: ['intensity'], echo: 0.9, rank: 2, make: ({ intensity }) => [...blow('stone', 0.5), { modes: [[D5 * 2, 0.5 + intensity, 1], [D5 * 5.4, 0.3, 0.3 + intensity * 0.4]], soft: 0.0008, at: 0.14, gain: 0.35 + intensity * 0.5 }], seen: 'the reading of the instrument' },
  'mine.dull': { bus: 'effects', level: -32, echo: 0.2, rank: 2, make: () => blow('earth', 0.5), seen: 'the reading of the instrument' },
  'mine.water': { bus: 'effects', level: -26, echo: 0.7, rank: 3, make: () => [...blow('water', 0.9, 1.4), ...later(blow('water', 0.6, 1.1), 0.22, 0.8), n('white', 'band', [[0, 900], [0.5, 2100], [1.6, 1300]], 0.6, { attack: 0.15, hold: 0.7, decay: 0.9, gain: 0.7 })], seen: 'the notice, and the water' },
  'mine.gas': { bus: 'effects', level: -36, loop: 5, make: () => turn(5, { ...n('white', 'band', 6800, 1.2), swell: [0.7, 0.5] } as Layer), live: ({ intensity }) => ({ gain: intensity }), rank: 3, seen: 'the air gauge' },
  'mine.lift': { bus: 'effects', level: -33, loop: 4, make: () => turn(4, ...engine(38, 0.1), { grains: blow('metal', 0.3, 0.7).slice(0, 1), n: 9, over: 4, every: 0.05, gain: 0.5 }), range: 16, seen: 'the lift moves' },

  // What plays in a home
  'play.strings': tune('guitar', -12, 9),
  'play.piano': tune('piano', 0, 9),
  'play.reed': tune('reed', 0, 7),
  /** One side only, and nobody turns it over. */
  'play.record': { ...tune('piano', 0, 9), make: () => [...tune('piano', 0, 9, { filters: [{ kind: 'band', hz: 1300, q: 1.1 }] }).make({} as P), ...turn(9, { ...n('white', 'band', 2600, 0.8), gain: 0.012 } as Layer, { grains: [n('white', 'band', 3600, 1, { decay: 0.004 })], n: 40, over: 9, uneven: 0.95, gain: 0.05 })] },
  'play.key': { ...tune('key', 0, 7), make: () => later(keyed('CQ CQ', D5, 0.09), 0.2) },
  'play.clock': { bus: 'ambience', level: -40, loop: 4, range: 9, seen: 'the clock is drawn', make: () => Array.from({ length: 5 }, (_, i) => [tap(i % 2 ? 940 : 1180, 1, i), { ...tap(310, 0.6), at: i } as Layer]).flat() },
  'play.chime': { bus: 'ambience', level: -38, loop: 9, range: 14, seen: 'the tubes are drawn', make: () => [0.4, 1.1, 1.3, 3.7, 4.9, 5.2].flatMap((at, i) => later(INSTRUMENTS.bell.layers(hertz([86, 81, 84, 79, 86, 74][i]!)), at, 1 - (i % 3) * 0.25)) },
  /** Draughts, skittles, cups: small things put down by people who take their time. */
  'play.pieces': { bus: 'ambience', level: -37, loop: 8, range: 10, seen: 'the game is drawn', make: () => [0.3, 1.9, 2.15, 4.4, 6.2, 6.5].flatMap((at, i) => later(blow(i % 3 ? 'wood' : 'bone', 0.3, 0.5), at, 1 - (i % 2) * 0.4)) },

  // The world
  'life.letter': { bus: 'effects', level: -33, make: () => [{ grains: blow('cloth', 0.4), n: 7, over: 0.7, every: 0.1, gain: 1 }, ...later(speak('pigeon', 'call'), 0.5, 0.7)], rank: 2, seen: 'the letter in the list' },
  'trade.done': { bus: 'effects', level: -33, takes: 2, make: () => [...blow('metal', 0.3, 0.6).slice(0, 1).map((l) => ({ ...l, decay: 0.2 })), ...later(blow('metal', 0.3, 0.5).slice(0, 1).map((l) => ({ ...l, decay: 0.18 })), 0.09), ...later(blow('wood', 0.3), 0.19, 0.6)], seen: 'the exchange closes' },
  'world.siren': { bus: 'effects', level: -27, make: () => [{ tone: 'saw', hz: [[0, 147], [1.6, 440], [3.4, 440], [5.2, 165]], filters: [{ kind: 'low', hz: 1500 }], attack: 0.4, hold: 3, decay: 2.2 }], range: 80, rank: 3, echo: 0.8, caption: 'siren' },
};
function crackleFor(seconds: number): Layer {
  return { ...crackle(14), over: seconds } as Layer;
}
function speakGull(): Layer[] {
  return [{ tone: 'saw', hz: [[0, 900], [0.06, 1350], [0.3, 880]], rough: 0.2, formants: [[1500, 320, 1], [2900, 600, 0.5]], attack: 0.02, hold: 0.13, decay: 0.16 }];
}

/** Words that say what happens, whoever says it and wherever: tried before the family. */
const WORDS: readonly (readonly [RegExp, string])[] = [
  [/explo|blast|detonat|bomb/, 'combat.explosion'], [/collapse|cave-?in/, 'mine.collapse'], [/crack/, 'mine.cracks'], [/creak/, 'mine.creak'], [/dust/, 'mine.dust'], [/lift|hoist/, 'mine.lift'],
  [/shoot|shot|fire-?(arm|weapon)|launch/, 'combat.shoot'], [/reload/, 'combat.reload'], [/swing|slash|lunge/, 'combat.swing'], [/block|parr|shield/, 'combat.block'], [/hurt|wound|damage|bleed/, 'combat.hurt'], [/kill|die|death|fall/, 'combat.kill'],
  [/roar|threat|charge|growl|alert|aggro/, 'mob.threat'], [/cry|pain|flee/, 'mob.cry'], [/howl|call|idle|voice/, 'mob.call'],
  [/snap|trap/, 'trap.snap'], [/siren|alarm|raid|war\b/, 'world.siren'], [/thunder|lightning/, 'sky.thunder'],
  [/break|destroy|shatter|fell/, 'gather.break'], [/repair|mend/, 'build.repair'], [/remove|dismantle|demolish/, 'build.remove'], [/place|build|plant|lay/, 'build.place'],
  [/eat|feed|bite|chew/, 'body.eat'], [/drink|sip|fill/, 'body.drink'], [/hunger|thirst|cold|tired|warmth/, 'body.need'],
  [/equip|wear|saddle|harness/, 'inv.equip'], [/pick-?up|take|collect|loot|harvest|milk|shear/, 'inv.pick'], [/drop|throw|deposit|store/, 'inv.drop'], [/move|swap|split|sort/, 'inv.move'],
  [/sell|buy|trade|pay|coin|sign|deal/, 'trade.done'], [/letter|pigeon|mail/, 'life.letter'], [/note|write|page|log|chapter|fragment|read/, 'ui.mark'],
  [/fail|refus|error|denied|wrong|invalid/, 'ui.error'], [/warn|danger/, 'ui.warning'], [/done|success|complete|finish|level|learn|won|unlock|ready/, 'ui.success'],
  [/open/, 'ui.open'], [/close|shut/, 'ui.close'], [/hit|strike|hammer|chop|dig|mine|saw|knock|impact/, 'gather.hit'], [/step|walk|hoof/, 'step.dirt'],
];
/** Names of other lots for a sound that is already here. */
export const SAME: Record<string, string> = {
  'ui.move': 'inv.move', 'city.give': 'trade.done', 'ui.paper': 'ui.open', 'item.gain': 'inv.pick', 'item.use': 'inv.use', 'door.move': 'door.open', 'story.note': 'ui.mark',
  'home.crate.open': 'chest.open', 'home.crate.shut': 'chest.close', 'home.undo': 'inv.pick', 'home.hang': 'build.repair', 'home.curtain': 'inv.use', 'home.key': 'ui.switch', 'home.light': 'ui.switch', 'home.unlight': 'ui.switch',
  'combat.boom': 'combat.explosion', 'combat.crash': 'gather.break', 'combat.impact': 'gather.hit', 'combat.guard': 'inv.equip', 'combat.refused': 'ui.refuse',
  'mob.attack': 'mob.cry', 'mob.warn': 'mob.threat', 'mob.alarm': 'mob.threat', 'mob.dies': 'combat.kill', 'boss.tell': 'mob.threat', 'boss.phase': 'mob.threat', 'boss.leaves': 'mob.call', 'boss.hit': 'gather.break',
  'mine.tap': 'gather.hit', 'mine.pick': 'gather.hit', 'mine.blast': 'combat.explosion', 'mine.spring': 'mine.water', 'animal.eat': 'body.eat', 'animal.voice': 'mob.call', 'animal.step': 'step.hoof',
};
/** `home.play.<furniture>`: what is heard of each. */
const PLAYED: readonly (readonly [RegExp, string])[] = [[/guitar|zither|violin|harp/, 'play.strings'], [/gurdy|squeeze|accordion|organ/, 'play.reed'], [/gramophone|jukebox|record/, 'play.record'], [/piano/, 'play.piano'], [/morse|key/, 'play.key'], [/clock/, 'play.clock'], [/chime|bell/, 'play.chime'], [/^/, 'play.pieces']];

/** When no word helps: the most neutral sound of each area. */
export const FAMILIES: Record<string, string> = {
  step: 'step.dirt', ui: 'ui.press', panel: 'ui.open', talk: 'talk.hear', inv: 'inv.move', item: 'inv.move', bag: 'inv.move', body: 'inv.use', player: 'inv.use', vitals: 'body.need', gather: 'gather.hit', craft: 'craft.start', work: 'craft.start', station: 'craft.start',
  build: 'build.place', structure: 'build.place', claim: 'build.place', home: 'build.place', furniture: 'build.place', door: 'door.open', chest: 'chest.open', container: 'chest.open', trap: 'trap.snap', power: 'radio.squelch', combat: 'combat.hit', hit: 'combat.hit', weapon: 'combat.swing', mob: 'mob.call', boss: 'mob.threat', animal: 'mob.call', ride: 'inv.equip', vehicle: 'inv.equip',
  radio: 'radio.packet', sky: 'sky.thunder', weather: 'sky.thunder', life: 'life.branch', mine: 'gather.hit', trade: 'trade.done', shop: 'trade.done', stall: 'trade.done', contract: 'trade.done', letter: 'life.letter', story: 'ui.mark', quest: 'ui.mark', notebook: 'ui.mark', chronicle: 'ui.mark', dialogue: 'talk.hear', npc: 'talk.hear',
  clan: 'ui.info', war: 'world.siren', raid: 'world.siren', world: 'ui.info', event: 'ui.info', city: 'ui.success', travel: 'ui.open', account: 'ui.info', admin: 'ui.info', guide: 'ui.info',
};
const LASTING: Record<string, string> = { air: 'air.wind', weather: 'air.wind', fire: 'machine.fire', machine: 'machine.hum', work: 'work.saw', craft: 'work.saw', station: 'work.saw', gather: 'work.saw', radio: 'radio.hiss', mine: 'work.drill', vehicle: 'machine.engine-car', home: 'machine.stove', water: 'air.stream', power: 'machine.engine' };

/** What to play for a name: itself, or the nearest of its family when nobody has written it. `known`: it is in the list. */
export function resolve(name: string, lasting = false): { key: string; known: boolean } {
  if (lasting && name.startsWith('home.play.')) return { key: pick(PLAYED, name.slice(10)), known: true };
  const key = SAME[name] ?? name;
  const def = CUES[key];
  if (def && !!def.loop === lasting) return { key, known: true };
  const [area = '', ...rest] = key.split('.');
  if (lasting) return { key: LASTING[area] ?? 'machine.hum', known: false };
  const what = rest.join('.');
  // A door that opens is not a sheet that unfolds: first a cue of the area with the same word.
  const near = Object.keys(CUES).find((k) => !CUES[k]!.loop && key.endsWith(`.${k}`)) ?? Object.keys(CUES).find((k) => !CUES[k]!.loop && k.startsWith(`${area}.`) && what.split(/[.-]/).includes(k.slice(area.length + 1)));
  return { key: near ?? WORDS.find(([r]) => r.test(what))?.[1] ?? FAMILIES[area] ?? WORDS.find(([r]) => r.test(area))?.[1] ?? 'ui.press', known: false };
}

const QUARTER = 4;
/** The parameters that count for this sound, rounded: what was made once serves again. */
export function paramsOf(def: CueDef, params: CueParams): P {
  const by = new Set(def.by);
  const near = (v: number): number => Math.round(Math.min(Math.max(v, 0), 1) * QUARTER) / QUARTER;
  // A lot may give the weapon as the thing it is made of: where one word counts, it is the one that was given.
  const word = String(params.variant || (by.has('material') ? '' : params.material) || '').slice(0, 48);
  const voice = def.make === CUES['mob.call']!.make || def.make === CUES['mob.threat']!.make || def.make === CUES['mob.cry']!.make;
  return {
    intensity: by.has('intensity') ? near(params.intensity ?? 0.6) : 0.6,
    signal: by.has('signal') ? near(params.signal ?? def.signal ?? 1) : 1,
    material: by.has('material') ? matterOf(params.material) : '',
    variant: by.has('variant') ? (voice ? voiceOf(word) : word) : '',
  };
}
/** Exactly what is needed to make it, in the worker, here, or for a file. */
export type Job = { key: string; params: P; take: number };
export function made({ key, params }: Job): Made {
  const def = CUES[key]!;
  return { layers: def.make(params), level: def.level, ...(def.loop && { loop: def.loop }), ...(def.wide && { wide: true }) };
}
