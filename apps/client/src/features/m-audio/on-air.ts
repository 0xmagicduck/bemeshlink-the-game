import { rng } from '@bml/shared/rules/rng';
import type { Layer } from './dsp.ts';
import { keyed } from './morse.ts';

/** The Carrier, and with it the whole score, is on D. */
export const D5 = 587.33;
const SCALE = [0, 2, 5, 7, 10];
/** So many steps up the five notes of the call: D E G A C. */
export const step5 = (n: number): number => D5 * 2 ** ((SCALE[((n % 5) + 5) % 5]! + 12 * Math.floor(n / 5)) / 12);

/** One LoRa symbol: the tone climbs through its band, and starts again at the bottom when it reaches the top. */
function chirp(at: number, low: number, seconds: number, from = 0, down = false): Layer {
  const high = low * 2;
  const turn = seconds * (1 - from);
  const climb: [number, number][] = down ? [[0, high], [seconds, low]] : from ? [[0, low * 2 ** from], [turn, high], [turn + 0.001, low], [seconds, low * 2 ** from]] : [[0, low], [seconds, high]];
  return { tone: 'sine', hz: climb, at, attack: 0.003, hold: seconds - 0.008, decay: 0.012 };
}
const SYMBOL = 0.034;
/** As the real ones sound once slowed down: a preamble that climbs, two that fall to say "now", then the words. */
export function packet(low: number, words: number, seed: number): Layer[] {
  const r = rng(seed, 77);
  const all: Layer[] = [];
  let at = 0;
  for (let i = 0; i < 4; i++, at += SYMBOL) all.push(chirp(at, low, SYMBOL));
  for (let i = 0; i < 2; i++, at += SYMBOL) all.push({ ...chirp(at, low, SYMBOL, 0, true), gain: 0.8 });
  for (let i = 0; i < words; i++, at += SYMBOL) all.push({ ...chirp(at, low, SYMBOL, r.int(1, 7) / 8), gain: 0.75 });
  return all;
}

const click = (at: number, gain = 1): Layer => ({ modes: [[880, 0.02, 1], [2300, 0.015, 0.7], [3900, 0.01, 0.5]], soft: 0.0002, at, gain });
/** What the loudspeaker of a small set lets through. */
const SPEAKER = [{ kind: 'high', hz: 320, q: 0.8 }, { kind: 'low', hz: 2900, q: 0.9 }] as const;
/** Breath of the receiver: loud when the signal is weak, for the same ears. */
const breath = (at: number, seconds: number, gain: number): Layer => ({ noise: 'white', filters: [{ kind: 'high', hz: 420 }, { kind: 'low', hz: 5200 }], at, attack: 0.012, hold: seconds, decay: 0.06, gain });
export const squelch = (at: number, open: boolean): Layer[] => [click(at, 0.5), { noise: 'white', filters: [{ kind: 'band', hz: 2600, q: 0.5 }], at, attack: 0.004, hold: open ? 0.03 : 0.1, decay: open ? 0.05 : 0.045, gain: 0.7 }];

const VOWELS: readonly (readonly [number, number, number])[] = [[730, 1180, 2500], [530, 1840, 2480], [390, 2300, 3000], [570, 880, 2420], [440, 1020, 2240], [640, 1420, 2400]];
/**
 * Somebody speaks. Not words: the music of a voice, always the same for the same callsign. `said`: one mark per word, `1`
 * when it came through, `0` when it was lost; the ear hears the same holes as the eye reads.
 */
export function spoken(who: number, said: string, signal: number): Layer[] {
  const own = rng(who, 5);
  const pitch = 92 * 2 ** (own.next() * 1.25);
  const size = 1.12 - 0.26 * ((pitch - 92) / 126);
  const pace = 0.125 + own.next() * 0.05;
  const rough = 0.03 + own.next() * 0.1;
  const line = rng(who, said.length, 9);
  const out: Layer[] = [...squelch(0, true)];
  let at = 0.16;
  for (let w = 0; w < said.length; w++) {
    const syllables = line.int(1, 3);
    for (let s = 0; s < syllables; s++) {
      const last = s === syllables - 1;
      const seconds = pace * (last ? 1.25 : 0.85);
      // A sentence falls; each word leans on one syllable.
      const hz = pitch * (1.16 - 0.3 * (w / said.length)) * (s === 0 ? 1.1 : 1) * (0.95 + line.next() * 0.1);
      const vowel = line.pick(VOWELS);
      if (said[w] === '1') {
        if (line.chance(0.6)) out.push({ noise: 'white', filters: [{ kind: 'band', hz: 1500 + line.next() * 1400, q: 1 }], at, attack: 0.004, hold: 0.012, decay: 0.035, gain: 0.35 });
        out.push({ tone: 'saw', hz: [[0, hz * 0.97], [seconds * 0.4, hz * 1.04], [seconds, hz * 0.9]], rough, at: at + 0.02, attack: 0.022, hold: seconds * 0.55, decay: seconds * 0.8, formants: vowel.map((f, i) => [f * size, 90 + 60 * i, [1, 0.75, 0.35][i]!] as const), filters: [...SPEAKER], drive: 1.6 });
      }
      at += seconds;
    }
    if (said[w] === '0') out.push({ noise: 'white', filters: [{ kind: 'band', hz: [[0, 900], [0.1, 2600], [0.3, 1300]], q: 0.7 }], at: at - 0.2, attack: 0.02, hold: 0.12, decay: 0.1, gain: 0.5 });
    at += 0.055;
  }
  out.push(breath(0.03, at, 0.4 * (1 - signal) ** 1.5 + 0.015), ...squelch(at + 0.1, false));
  return out;
}

const bell = (hz: number, at: number, gain = 1): Layer => ({ modes: [[hz, 1.1, 1], [hz * 2.756, 0.45, 0.28], [hz * 5.404, 0.18, 0.12]], soft: 0.0011, at, gain });
/** What becomes of a message, step after step. `hop` climbs the call: one hears how far it went. */
export const AIR = {
  sent: (): Layer[] => [click(0), click(0.07, 0.7), ...packet(step5(-3), 3, 1).map((l) => ({ ...l, at: l.at! + 0.1 }))],
  relayed: (hop: number): Layer[] => [...packet(step5(Math.min(hop, 9) - 2), 2, 2 + hop), bell(step5(Math.min(hop, 9)), 0.22, 0.9)],
  /** E, C, D: the answer that the music waits for. */
  delivered: (): Layer[] => [bell(D5 * 2 ** (2 / 12), 0), bell(D5 * 2 ** (-2 / 12), 0.17, 0.8), bell(D5, 0.34, 1.1), bell(D5 / 2, 0.34, 0.5)],
  failed: (): Layer[] => [chirp(0, step5(-3), 0.07), { tone: 'sine', hz: [[0, step5(1)], [0.32, step5(-5)]], at: 0.07, attack: 0.004, hold: 0.06, decay: 0.3 }, { noise: 'white', filters: [{ kind: 'band', hz: [[0, 2200], [0.3, 700]], q: 1 }], at: 0.1, attack: 0.03, hold: 0.08, decay: 0.25, gain: 0.4 }],
  receive: (signal: number): Layer[] => [bell(step5(3), 0), bell(step5(5), 0.13, 0.9), breath(0, 0.26, 0.3 * (1 - signal) ** 1.5)],
  packet: (signal: number, seed: number): Layer[] => [...packet(step5(-2), 7, seed), breath(0, 0.42, 0.35 * (1 - signal) ** 1.3)],
  ident: (text: string, signal: number): Layer[] => [...keyed(text, D5 * 1.335), breath(0, Math.min(text.length * 0.55, 4), 0.35 * (1 - signal) ** 1.3)],
  /** The mark of a ruler one turns: a light ball falling in its notch. */
  tune: (signal: number): Layer[] => [{ modes: [[1900, 0.012, 1], [3400, 0.008, 0.6]], soft: 0.0002 }, ...(signal > 0.05 ? [{ tone: 'sine', hz: [[0, 400 + 1300 * (1 - signal)], [0.09, 420 + 900 * (1 - signal)]], attack: 0.01, hold: 0.03, decay: 0.07, gain: 0.25 + 0.5 * signal } satisfies Layer] : [])],
  lock: (): Layer[] => [{ tone: 'sine', hz: [[0, 1400], [0.14, D5]], attack: 0.01, hold: 0.14, decay: 0.12, gain: 0.7 }, bell(D5, 0.16, 0.8)],
  jam: (): Layer[] => [{ tone: 'square', hz: [[0, 310], [0.5, 520]], swell: [14, 0.9], filters: [{ kind: 'band', hz: 1300, q: 0.7 }], attack: 0.06, hold: 0.45, decay: 0.25 }, breath(0, 0.6, 0.4)],
  /** Lightning far away, heard by a long wire: it falls through the whole band. */
  whistler: (): Layer[] => [{ tone: 'sine', hz: [[0, 5200], [0.25, 3000], [0.8, 1500], [2.2, 480]], attack: 0.12, hold: 1, decay: 1.6, fm: { ratio: 0.013, depth: 6 } }, { noise: 'white', filters: [{ kind: 'band', hz: [[0, 5200], [0.25, 3000], [0.8, 1500], [2.2, 480]], q: 7 }], attack: 0.1, hold: 0.9, decay: 1.4, gain: 0.5 }],
} as const;
