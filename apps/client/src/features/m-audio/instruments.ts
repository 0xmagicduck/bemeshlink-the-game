import type { Layer, Made } from './dsp.ts';

/**
 * The band: what people could still play after the Silence. A piano with felt on its hammers, a guitar, a cello, an
 * harmonium, a few bells, skins and iron; and the key of an operator, the only electric sound of the score.
 */
export type Instrument = { /** Notes it is asked for, as MIDI numbers */ from: number; to: number; /** LUFS at full strength */ level: number; /** Seconds it takes to die once let go; absent = it rings on by itself */ release?: number; /** -1 left .. 1 right */ pan: number; /** 0..1 in the echo of the hall */ hall: number; layers(hz: number): Layer[] };

/** Partials of a stiff string: each a little too high, and the sooner gone the higher it is. */
const partials = (hz: number, count: number, stiff: number, slope: number, seconds: number, quick: number): [number, number, number][] =>
  Array.from({ length: count }, (_, i): [number, number, number] => {
    const n = i + 1;
    return [hz * n * Math.sqrt(1 + stiff * n * n), seconds / (1 + quick * i), Math.exp(-slope * i) * (n % 7 === 0 ? 0.3 : 1)];
  }).filter(([f]) => f < 15_000);

const bowed = (hz: number, vibrato: number, bright: number): Layer[] => [
  ...[-4, 3].map((cents): Layer => ({ tone: 'saw', hz: [[0, hz * 0.994], [0.09, hz * 2 ** (cents / 1200)]], vibrato: [5.1 + cents * 0.06, vibrato, 0.5], attack: 0.17, hold: 7, decay: 0.5, filters: [{ kind: 'low', hz: [[0, hz * 2], [0.35, Math.min(hz * 5 + bright, 5200)], [3, Math.min(hz * 4 + bright * 0.8, 4600)]], q: 0.7 }], formants: [[230, 110, 0.9], [430, 160, 0.8], [980, 320, 0.7], [2400, 900, 0.35]], dry: 0.55 })),
  { noise: 'pink', filters: [{ kind: 'band', hz: 1900, q: 0.8 }], attack: 0.05, hold: 0.06, decay: 0.3, gain: 0.07 },
  { noise: 'pink', filters: [{ kind: 'band', hz: Math.min(hz * 6, 4200), q: 1.4 }], attack: 0.3, hold: 6.8, decay: 0.5, gain: 0.018 },
];

export const INSTRUMENTS = {
  piano: { from: 33, to: 86, level: -27, release: 0.35, pan: -0.12, hall: 0.3, layers: (hz) => {
    const long = Math.min(7.5 * (220 / hz) ** 0.55, 8);
    return [
      { modes: partials(hz * 0.9998, 9, 0.00035, 0.62, long * 0.35, 0.32), soft: 0.0022 },
      { modes: partials(hz * 1.0004, 6, 0.00035, 0.8, long, 0.5), soft: 0.0022, gain: 0.34 },
      { noise: 'brown', filters: [{ kind: 'band', hz: 210, q: 0.8 }], attack: 0.002, decay: 0.07, gain: 0.5 },
      { noise: 'pink', filters: [{ kind: 'band', hz: 1500, q: 0.9 }], attack: 0.002, decay: 0.022, gain: 0.07 },
    ];
  } },
  guitar: { from: 38, to: 84, level: -27, pan: 0.28, hall: 0.22, layers: (hz) => [
    { pluck: hz, seconds: Math.min(4.2 * (196 / hz) ** 0.5, 5), bright: 0.62, near: 0.17, dry: 0.75, formants: [[104, 30, 0.9], [205, 50, 0.7], [410, 110, 0.4], [1900, 700, 0.3]] },
    { modes: [[104, 0.12, 1], [205, 0.09, 0.8]], soft: 0.001, gain: 0.09 },
    { noise: 'pink', filters: [{ kind: 'band', hz: 2600, q: 1 }], decay: 0.012, gain: 0.08 },
  ] },
  bass: { from: 26, to: 55, level: -25, release: 0.25, pan: 0.06, hall: 0.12, layers: (hz) => [
    { pluck: hz, seconds: 2.6, bright: 0.34, near: 0.3, dry: 0.8, formants: [[74, 34, 0.9], [150, 60, 0.6], [330, 130, 0.35]] },
    { tone: 'sine', hz: [[0, hz * 1.04], [0.05, hz]], attack: 0.006, decay: 1.5, gain: 0.3 },
    { noise: 'brown', filters: [{ kind: 'band', hz: 520, q: 0.8 }], decay: 0.04, gain: 0.22 },
  ] },
  cello: { from: 33, to: 74, level: -29, release: 0.55, pan: 0.16, hall: 0.4, layers: (hz) => bowed(hz, 13, 900) },
  /** Near the bridge: thin, without warmth. */
  blade: { from: 38, to: 86, level: -31, release: 0.3, pan: -0.25, hall: 0.35, layers: (hz) => [{ tone: 'saw', hz, rough: 0.03, attack: 0.05, hold: 6, decay: 0.3, swell: [9.4, 0.55], filters: [{ kind: 'high', hz: hz * 2 }, { kind: 'low', hz: 4800 }] }, { noise: 'pink', filters: [{ kind: 'band', hz: 3100, q: 1 }], attack: 0.05, hold: 6, decay: 0.3, gain: 0.06, swell: [9.4, 0.6] }] },
  reed: { from: 38, to: 79, level: -33, release: 0.3, pan: -0.2, hall: 0.28, layers: (hz) => [-5, 5].map((cents): Layer => ({ tone: 'square', hz: hz * 2 ** (cents / 1200), attack: 0.11, hold: 7, decay: 0.3, filters: [{ kind: 'low', hz: Math.min(hz * 5, 3600), q: 0.8 }], formants: [[520, 220, 0.6], [1250, 480, 0.4]], dry: 0.6 })) },
  bell: { from: 62, to: 98, level: -32, pan: -0.38, hall: 0.55, layers: (hz) => [{ modes: [[hz, 2.8, 1], [hz * 1.003, 2.4, 0.4], [hz * 2.756, 1.1, 0.22], [hz * 5.404, 0.4, 0.1], [hz * 8.93, 0.14, 0.05]], soft: 0.0011 }, { noise: 'white', filters: [{ kind: 'band', hz: 5200, q: 1 }], decay: 0.01, gain: 0.03 }] },
  key: { from: 62, to: 86, level: -33, release: 0.012, pan: 0, hall: 0.18, layers: (hz) => [{ tone: 'sine', hz, attack: 0.007, hold: 6, decay: 0.02 }, { tone: 'sine', hz: hz * 2, attack: 0.007, hold: 6, decay: 0.02, gain: 0.03 }] },
  skin: { from: 33, to: 57, level: -24, pan: -0.06, hall: 0.3, layers: (hz) => [
    { tone: 'sine', hz: [[0, hz * 1.5], [0.06, hz]], attack: 0.002, decay: 0.5 },
    { modes: [[hz * 1.59, 0.26, 1], [hz * 2.14, 0.2, 0.7], [hz * 2.65, 0.14, 0.5], [hz * 3.5, 0.09, 0.3]], soft: 0.002, gain: 0.55 },
    { noise: 'pink', filters: [{ kind: 'band', hz: 900, q: 0.6 }], decay: 0.05, gain: 0.3 },
  ] },
  stick: { from: 60, to: 96, level: -32, pan: 0.34, hall: 0.25, layers: (hz) => [{ modes: [[hz, 0.06, 1], [hz * 2.43, 0.035, 0.6], [hz * 4.1, 0.02, 0.3]], soft: 0.0004 }, { noise: 'white', filters: [{ kind: 'band', hz: 4200, q: 1 }], decay: 0.01, gain: 0.15 }] },
  /** A rail, struck. */
  iron: { from: 38, to: 74, level: -28, pan: 0.2, hall: 0.5, layers: (hz) => [{ modes: [[hz, 1.3, 0.8], [hz * 2.32, 1.6, 1], [hz * 3.85, 1.1, 0.7], [hz * 6.13, 0.6, 0.5], [hz * 9.4, 0.3, 0.3]], soft: 0.0005 }, { noise: 'white', filters: [{ kind: 'band', hz: 3600, q: 0.8 }], decay: 0.02, gain: 0.2 }] },
  sand: { from: 60, to: 60, level: -38, pan: -0.45, hall: 0.15, layers: () => [{ noise: 'white', filters: [{ kind: 'band', hz: 5600, q: 0.8 }], attack: 0.025, decay: 0.07 }] },
} satisfies Record<string, Instrument>;
export type InstrumentKey = keyof typeof INSTRUMENTS;

export const hertz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
/** One drawing serves three neighbours, played a little faster or slower: a third of the memory, and nobody hears it. */
export const STRIDE = 3;
export const drawn = (key: InstrumentKey, midi: number): number => Math.max(Math.round((midi - INSTRUMENTS[key].from) / STRIDE) * STRIDE + INSTRUMENTS[key].from, INSTRUMENTS[key].from);
export const note = (key: InstrumentKey, midi: number): Made => ({ layers: (INSTRUMENTS[key] as Instrument).layers(hertz(midi)), level: INSTRUMENTS[key].level });
