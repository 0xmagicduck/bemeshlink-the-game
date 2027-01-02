import { type Rng, rng } from '@bml/shared/rules/rng';
import { INSTRUMENTS, type InstrumentKey } from './instruments.ts';
import { morse } from './morse.ts';

/**
 * The score. One idea holds it together: **the music calls and nobody answers**.
 *
 * The call is `CQ` in morse, "to anyone who hears me", which every operator sends first: its dots and dashes last exactly
 * 27 sixteenths, two bars and a breath. Its eight notes (D A G A, C A G E) have no third, so the same tune is at home in a
 * bright country and in a dark one: the harmony under it says which. It stops on E, a question. The answer is `K`, "go
 * ahead": E C D, home. It is heard only when somebody answers for good: a first contact, a city that comes back. Death
 * ends on the sign by which operators say that one of theirs has gone. Everything is on D, the note of the Carrier.
 */
export const PIECES = ['title', 'day', 'night', 'deep', 'base', 'danger', 'combat', 'raid', 'death', 'contact', 'city', 'old-tusker', 'night-harvester', 'the-listener', 'harbour-crane', 'white-matriarch'] as const;
export type Piece = (typeof PIECES)[number];
export type Note = { /** In sixteenths, from the start */ at: number; dots: number; midi: number; by: InstrumentKey; /** 0..1 */ force: number; /** Heard above this danger, 0 always */ layer: number; tune?: boolean };
export type Phrase = { bpm: number; /** Sixteenths in a bar */ bar: number; bars: number; notes: Note[]; /** Seconds of silence after it. Absent: it goes on */ rest?: readonly [number, number] };
export type Mood = { /** Who sings: the country decides */ lead?: InstrumentKey; /** The very first contact of a life */ first?: boolean };

export const CALL = [62, 69, 67, 69, 72, 69, 67, 64] as const;
/** The same question, asked higher. */
const INSIST = [62, 69, 67, 69, 74, 72, 69, 67] as const;
const FAR = [67, 74, 72, 74, 77, 74, 72, 69] as const;
export const ANSWER = [64, 60, 62] as const;

const CHORDS = {
  Dm: [2, 5, 9], D: [2, 6, 9], C: [0, 4, 7], G: [7, 11, 2], Gm: [7, 10, 2], Bb: [10, 2, 5], Am: [9, 0, 4], F: [5, 9, 0], Bm: [11, 2, 6], Em: [4, 7, 11], A: [9, 1, 4], Eb: [3, 7, 10], sus: [2, 7, 9],
} as const;
export type Chord = keyof typeof CHORDS;
export const tones = (c: Chord): readonly number[] => CHORDS[c];

/** The three inner voices of a chord, each as near as it can be to where it was. */
export function voicing(chord: Chord, before: readonly number[] = [57, 62, 65]): number[] {
  let best: number[] = [];
  let way = Infinity;
  const places = CHORDS[chord].map((pc) => [48, 60, 72].map((o) => o + pc).filter((m) => m >= 53 && m <= 74));
  for (const a of places[0]!) for (const b of places[1]!) for (const c of places[2]!) {
    const v = [a, b, c].toSorted((x, y) => x - y);
    const moved = v.reduce((s, m, i) => s + Math.abs(m - before[i]!), 0) + (v[2]! - v[0]! > 12 ? 6 : 0);
    if (moved < way) [best, way] = [v, moved];
  }
  return best;
}
const bassOf = (chord: Chord, low = 38): number => {
  const pc = CHORDS[chord][0]!;
  const midi = 36 + pc;
  return midi < low - 2 ? midi + 12 : midi;
};

/** Writes notes, bar after bar. */
class Page {
  readonly notes: Note[] = [];
  readonly bar: number;
  readonly r: Rng;
  #voices: number[] | undefined;
  constructor(bar: number, r: Rng) {
    this.bar = bar;
    this.r = r;
  }
  put(bar: number, dot: number, midi: number, dots: number, by: InstrumentKey, force: number, layer = 0, tune = false): void {
    // Hands are never exactly together; the key of an operator, in this story, is.
    const loose = by === 'key' ? 0 : (this.r.next() - 0.5) * 0.09;
    this.notes.push({ at: Math.max(bar * this.bar + dot + loose, 0), dots, midi, by, force: by === 'key' ? force : force * (0.9 + this.r.next() * 0.2), layer, ...(tune && { tune }) });
  }
  /** A tune on the rhythm of a word. `sing`: each note lasts until the next one. */
  say(bar: number, text: string, pitches: readonly number[], by: InstrumentKey, force: number, { sing = true, up = 0, from = 0, layer = 0, dot = 0 } = {}): void {
    const { beats } = morse(text);
    beats.slice(from, from + pitches.length).forEach(({ at, dots }, i) => {
      const next = beats[from + i + 1];
      const long = sing ? (next ? next.at - at : dots + 5) : dots;
      this.put(bar, at - beats[from]!.at + dot, pitches[i]! + up, long, by, force * (dots === 3 ? 1 : 0.82), layer, true);
    });
  }
  chord(name: Chord): number[] {
    return (this.#voices = voicing(name, this.#voices));
  }
  /** Broken chord in quavers, with holes: a hand that listens. */
  broken(bar: number, name: Chord, by: InstrumentKey, force: number, dense = 0.75): void {
    const v = this.chord(name);
    this.put(bar, 0, bassOf(name) + 12, this.bar, by, force);
    const order = this.r.pick([[0, 1, 2, 1, 2, 1, 0], [1, 2, 0, 2, 1, 2, 1], [0, 2, 1, 2, 0, 1, 2]]);
    order.forEach((voice, i) => (i + 1) * 2 < this.bar && this.r.chance(i % 2 ? dense : dense * 0.8) && this.put(bar, (i + 1) * 2, v[voice]!, 6, by, force * (i % 2 ? 0.8 : 0.62)));
  }
  held(bar: number, name: Chord, by: InstrumentKey, force: number, bars = 1): void {
    for (const midi of this.chord(name)) this.put(bar, 0, midi, this.bar * bars, by, force);
  }
  root(bar: number, name: Chord, by: InstrumentKey, force: number, bars = 1, up = 0): void {
    this.put(bar, 0, bassOf(name) + up, this.bar * bars - 1, by, force);
  }
}

type Line = { tune: readonly number[]; under: readonly [Chord, Chord] };
/** Every harmony here has the long notes of its tune inside it, or a step away. */
const BRIGHT: readonly Line[] = [{ tune: CALL, under: ['D', 'C'] }, { tune: CALL, under: ['G', 'Am'] }, { tune: INSIST, under: ['D', 'G'] }, { tune: INSIST, under: ['G', 'C'] }, { tune: FAR, under: ['G', 'Dm'] }];
const DARK: readonly Line[] = [{ tune: CALL, under: ['Dm', 'Am'] }, { tune: CALL, under: ['Bb', 'F'] }, { tune: CALL, under: ['Gm', 'C'] }, { tune: INSIST, under: ['Bb', 'C'] }, { tune: INSIST, under: ['Dm', 'Gm'] }, { tune: FAR, under: ['Gm', 'Dm'] }];

const write = (bar: number, bpm: number, r: Rng, fill: (p: Page) => number, rest?: readonly [number, number]): Phrase => {
  const page = new Page(bar, r);
  const bars = fill(page);
  return { bpm, bar, bars, notes: page.notes.toSorted((a, b) => a.at - b.at), ...(rest && { rest }) };
};

const PIECE: Record<Piece, (r: Rng, mood: Mood) => Phrase> = {
  title: (r) => write(16, 72, r, (p) => {
    p.say(0, 'CQ', Array(8).fill(74) as number[], 'key', 0.55, { sing: false });
    const way: readonly (readonly [number, Line])[] = [[3, DARK[0]!], [5, DARK[3]!], [7, DARK[5]!], [9, DARK[1]!], [11, { tune: INSIST, under: ['Gm', 'Am'] }]];
    for (const [bar, { tune, under }] of way) {
      p.say(bar, 'CQ', tune, 'piano', 0.8, { up: bar >= 9 ? 12 : 0 });
      if (bar >= 9) p.say(bar, 'CQ', tune, 'cello', 0.72);
      under.forEach((name, i) => {
        p.root(bar + i, name, 'piano', 0.5);
        if (bar >= 5) p.broken(bar + i, name, 'guitar', bar >= 9 ? 0.55 : 0.42, 0.9);
        if (bar >= 7 && bar < 9) p.root(bar + i, name, 'cello', 0.5, 1, 12);
        if (bar >= 9) p.root(bar + i, name, 'bass', 0.6);
      });
    }
    // The answer begins, and does not come home.
    p.say(13, 'K', ANSWER.slice(0, 2), 'piano', 0.6);
    p.root(13, 'C', 'cello', 0.45, 2, 12);
    p.put(13, 12, 79, 8, 'bell', 0.4);
    p.put(15, 0, 50, 16, 'piano', 0.45);
    p.say(15, 'K', [74, 74, 74], 'key', 0.4, { sing: false, dot: 4 });
    return 16;
  }, [9, 14]),

  day: (r, { lead = 'guitar' }) => write(16, r.int(76, 84), r, (p) => {
    const hand = lead === 'guitar' ? 'piano' : 'guitar';
    const lines = [r.pick(BRIGHT.slice(0, 2)), r.pick(BRIGHT.slice(2)), r.pick(BRIGHT)].slice(0, r.int(2, 3));
    const up = INSTRUMENTS[lead].from >= 62 ? 12 : 0;
    p.broken(0, 'D', hand, 0.5);
    let bar = 1;
    for (const { tune, under } of lines) {
      p.say(bar, 'CQ', tune, lead, 0.75, { up });
      under.forEach((name, i) => (p.broken(bar + i, name, hand, 0.46, 0.65), p.root(bar + i, name, 'bass', 0.4)));
      // Time to look around.
      p.broken(bar + 2, r.pick(['D', 'G'] as const), hand, 0.38, 0.5);
      bar += r.int(3, 4);
    }
    p.say(bar, 'C', CALL.slice(0, 4), 'bell', 0.45, { up: 12 });
    p.root(bar, 'D', 'cello', 0.42, 2, 12);
    p.put(bar + 1, 0, 50, 16, hand, 0.4);
    return bar + 3;
  }, [70, 190]),

  night: (r, { lead = 'piano' }) => write(16, r.int(54, 60), r, (p) => {
    const first = r.pick(DARK.slice(0, 3));
    const up = INSTRUMENTS[lead].from >= 62 ? 12 : 0;
    p.root(0, 'Dm', 'piano', 0.4);
    p.put(0, 8, 69, 8, 'bell', 0.3);
    // The call comes in two halves, each alone in the dark.
    p.say(1, 'C', first.tune.slice(0, 4), lead, 0.62, { up });
    p.root(1, first.under[0], 'piano', 0.42);
    p.put(2, 4, first.tune[3]! + 12, 8, 'bell', 0.28);
    p.say(3, 'Q', first.tune.slice(4), lead, 0.6, { up });
    p.root(3, first.under[1], 'piano', 0.42);
    p.root(3, first.under[1], 'cello', 0.4, 2, 12);
    const then = r.pick(DARK.slice(3));
    p.say(6, 'CQ', then.tune, r.chance(0.5) ? 'cello' : 'bell', 0.52, { up: 0 });
    then.under.forEach((name, i) => {
      p.root(6 + i, name, 'piano', 0.38);
      p.chord(name).forEach((m, k) => p.put(6 + i, 5 + k * 3, m, 8, 'piano', 0.26));
    });
    p.put(9, 0, 38, 16, 'piano', 0.38);
    p.put(9, 10, 76, 6, 'bell', 0.25);
    return 11;
  }, [90, 240]),

  deep: (r) => write(16, 50, r, (p) => {
    for (const [bar, midi] of [[0, 38], [3, 39], [6, 38]] as const) p.put(bar, 0, midi, 40, 'cello', 0.5);
    p.say(1, 'C', CALL.slice(0, 4), 'bell', 0.34, { up: 12 });
    p.put(4, r.int(0, 8), 50, 12, 'iron', 0.22);
    p.say(5, 'Q', CALL.slice(4, r.int(6, 8)), 'bell', 0.26, { up: 12 });
    return 9;
  }, [80, 200]),

  base: (r) => write(16, 66, r, (p) => {
    const way: readonly Chord[] = r.pick([['D', 'G', 'Em', 'G'], ['D', 'Bm', 'G', 'D']] as const);
    way.forEach((name, i) => (p.held(i, name, 'reed', 0.5), p.root(i, name, 'bass', 0.42)));
    p.say(2, 'C', CALL.slice(0, 4), 'guitar', 0.55);
    for (const [bar, { tune, under }] of [[4, BRIGHT[0]!], [7, r.pick(BRIGHT.slice(2, 4))]] as const) {
      p.say(bar, 'CQ', tune, 'guitar', 0.72);
      under.forEach((name, i) => (p.held(bar + i, name, 'reed', 0.48), p.root(bar + i, name, 'bass', 0.45)));
    }
    p.held(6, 'G', 'reed', 0.42);
    p.held(9, 'G', 'reed', 0.42);
    p.held(10, 'D', 'reed', 0.4, 2);
    p.put(10, 0, 50, 20, 'guitar', 0.5);
    p.put(10, 4, 57, 20, 'guitar', 0.4);
    return 12;
  }, [100, 220]),

  danger: (r) => write(16, 84, r, (p) => {
    for (const bar of [0, 2]) {
      p.put(bar, 0, 38, 31, 'cello', 0.6);
      p.put(bar + 1, 2, bar ? 51 : 50, 12, 'cello', 0.34);
      for (const { at, dots } of morse('CQ').beats) {
        p.put(bar, at, dots === 3 ? 74 : 81, 2, 'stick', dots === 3 ? 0.5 : 0.34, 0.4);
        if (dots === 3) p.put(bar, at, at > 20 ? 39 : 38, 3, 'bass', 0.55, 0.55);
      }
      for (const d of [0, 3, 16, 19]) p.put(bar, d, 38, 4, 'skin', d % 16 ? 0.3 : 0.46, 0.7);
      p.put(bar, 0, bar ? 75 : 74, 30, 'blade', 0.4, 0.8);
    }
    return 4;
  }),

  combat: (r) => write(16, 132, r, (p) => {
    const way: readonly Chord[] = ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'F', 'Gm', 'Am', 'Bb', 'F', 'Gm', 'Dm', 'Eb', 'Eb', 'Am', 'Am'];
    const beats = morse('CQ').beats;
    way.forEach((name, bar) => {
      const low = bassOf(name);
      [0, 0, 12, 0, 7, 12, 0, 10].forEach((up, i) => i !== 5 && p.put(bar, i * 2, name === 'Dm' || up !== 10 ? low + up : low + 12, 2, 'bass', i % 4 ? 0.52 : 0.72));
      for (let i = 0; i < 16; i += 2) p.put(bar, i, i % 4 ? 84 : 77, 1, 'stick', i % 4 ? 0.3 : 0.44);
      for (let i = 1; i < 16; i += 2) if (r.chance(0.6)) p.put(bar, i, 60, 1, 'sand', 0.4);
    });
    for (let bar = 0; bar < 16; bar += 2) {
      for (const { at, dots } of beats) p.put(bar, at, dots === 3 ? 38 : 47, 2, 'skin', dots === 3 ? 0.85 : 0.5);
      if (bar % 4 === 2) for (const d of [28, 30, 31]) p.put(bar, d, 50, 1, 'skin', 0.55);
    }
    p.say(4, 'CQ', CALL, 'guitar', 0.85, { up: 12 });
    p.say(4, 'CQ', CALL, 'cello', 0.7);
    p.say(8, 'CQ', CALL, 'cello', 0.8, { up: 0 });
    p.say(8, 'CQ', CALL, 'piano', 0.75, { up: 12 });
    p.say(10, 'CQ', FAR, 'cello', 0.8);
    p.say(10, 'CQ', FAR, 'piano', 0.75, { up: 12 });
    for (const bar of [2, 6, 12, 14]) for (const midi of p.chord(way[bar]!)) p.put(bar, 0, midi, 6, 'cello', 0.62);
    for (const bar of [12, 14]) p.put(bar, 0, bar === 12 ? 75 : 76, 30, 'blade', 0.6);
    return 16;
  }),

  raid: (r) => write(16, 120, r, (p) => {
    for (let bar = 0; bar < 8; bar += 2) {
      // Three short, three long, three short: everybody knows that one.
      for (const { at, dots } of morse('SOS').beats) {
        p.put(bar, at, dots === 3 ? 38 : 50, 2, 'skin', dots === 3 ? 0.9 : 0.62);
        if (dots === 3) p.put(bar, at, 50, 4, 'iron', 0.5);
      }
      for (let i = 0; i < 32; i += 2) p.put(bar, i, [38, 38, 50, 38][(i / 2) % 4]! + (bar === 4 ? 1 : 0), 2, 'bass', i % 8 ? 0.48 : 0.7);
      const top = bar === 4 ? 63 : 62;
      for (const midi of [top - 12, top - 5, top]) p.put(bar, 0, midi, 30, 'cello', 0.5);
    }
    p.say(4, 'CQ', CALL.map((m) => m + 1), 'blade', 0.7, { up: 12 });
    p.say(6, 'CQ', CALL, 'blade', 0.75, { up: 12 });
    return 8;
  }),

  death: (r) => write(16, 56, r, (p) => {
    p.put(0, 0, 38, 30, 'piano', 0.6);
    p.put(0, 0, 38, 46, 'cello', 0.45);
    p.say(1, 'C', CALL.slice(0, 3), 'piano', 0.5);
    p.say(3, '#', [74, 74, 74, 72, 69, 62], 'piano', 0.46);
    p.root(3, 'Bb', 'piano', 0.36);
    p.say(5, '#', [74, 74, 74, 74, 74, 74], 'key', 0.34, { sing: false });
    p.put(6, 8, 38, 16, 'piano', 0.3);
    return 8;
  }, [600, 600]),

  contact: (r, { first = false }) => write(16, 72, r, (p) => {
    if (!first) {
      p.say(0, 'K', ANSWER, 'bell', 0.6, { up: 12 });
      p.held(0, 'sus', 'reed', 0.34);
      p.held(1, 'D', 'reed', 0.4, 2);
      p.root(1, 'D', 'cello', 0.45, 2, 12);
      p.put(1, 0, 50, 24, 'guitar', 0.5);
      return 4;
    }
    p.say(0, 'CQ', CALL, 'piano', 0.6);
    p.root(0, 'sus', 'cello', 0.34, 2, 12);
    // Another voice, from the other side.
    p.say(2, 'K', ANSWER, 'bell', 0.75, { up: 12 });
    p.held(3, 'D', 'reed', 0.45, 2);
    p.root(3, 'D', 'bass', 0.55);
    for (const [bar, { tune, under }] of [[5, BRIGHT[1]!], [7, BRIGHT[3]!]] as const) {
      p.say(bar, 'CQ', tune, 'cello', 0.72);
      p.say(bar, 'CQ', tune, 'piano', 0.6, { up: 12 });
      under.forEach((name, i) => (p.broken(bar + i, name, 'guitar', 0.5, 0.9), p.root(bar + i, name, 'bass', 0.5)));
    }
    p.say(9, 'K', ANSWER, 'cello', 0.72);
    p.say(9, 'K', ANSWER, 'piano', 0.62, { up: 12 });
    p.root(9, 'C', 'bass', 0.5);
    p.held(10, 'D', 'reed', 0.5, 2);
    p.broken(10, 'D', 'guitar', 0.5, 1);
    p.root(10, 'D', 'bass', 0.55, 2);
    p.put(11, 0, 86, 12, 'bell', 0.4);
    return 13;
  }, [150, 240]),

  city: (r) => write(16, 76, r, (p) => {
    p.say(0, 'CQ', CALL, 'guitar', 0.7);
    (['D', 'C'] as const).forEach((name, i) => p.root(i, name, 'bass', 0.5));
    const way: readonly (readonly [number, Line])[] = [[2, BRIGHT[2]!], [4, BRIGHT[1]!], [6, BRIGHT[4]!], [8, BRIGHT[3]!], [10, BRIGHT[0]!]];
    for (const [bar, { tune, under }] of way) {
      p.say(bar, 'CQ', tune, bar < 6 ? 'guitar' : 'cello', 0.78);
      if (bar >= 4) p.say(bar, 'CQ', tune, 'piano', 0.66, { up: 12 });
      under.forEach((name, i) => {
        p.broken(bar + i, name, bar < 6 ? 'piano' : 'guitar', 0.5, 0.9);
        p.root(bar + i, name, 'bass', 0.6);
        if (bar >= 6) p.held(bar + i, name, 'reed', 0.4);
        if (bar >= 8) for (const d of [0, 6, 8, 14]) p.put(bar + i, d, d % 8 ? 47 : 38, 3, 'skin', d ? 0.36 : 0.55);
      });
    }
    // This time somebody answers, and everybody with him.
    for (const [by, up] of [['cello', 0], ['piano', 12], ['bell', 24]] as const) p.say(12, 'K', ANSWER, by, 0.8, { up });
    p.root(12, 'C', 'bass', 0.6);
    p.held(13, 'D', 'reed', 0.55, 3);
    p.root(13, 'D', 'bass', 0.65, 2);
    p.broken(13, 'D', 'guitar', 0.55, 1);
    p.broken(14, 'D', 'guitar', 0.42, 0.8);
    p.say(14, 'QSL', Array(11).fill(74) as number[], 'key', 0.42, { sing: false });
    return 18;
  }, [150, 240]),

  // Bosses. Each walks on its own letter.
  /** B, a dash and three dots: a gallop in six. */
  'old-tusker': (r) => write(12, 116, r, (p) => {
    for (let bar = 0; bar < 12; bar++) {
      const on = bar % 4 === 3 ? 39 : 38;
      morse('B').beats.forEach(({ at, dots }, i) => {
        p.put(bar, at, dots === 3 ? 36 : 43, 2, 'skin', dots === 3 ? 0.95 : 0.55);
        p.put(bar, at, i === 2 ? on + 3 : on, dots + 1, 'bass', dots === 3 ? 0.8 : 0.58);
      });
      if (bar % 2) p.put(bar, 10, 50, 2, 'skin', 0.45);
    }
    const tusks = [[50, 53, 51, 50], [57, 56, 53, 51], [50, 53, 51, 50], [48, 51, 50, 50]];
    tusks.forEach((t, i) => (p.say(i + 2, 'B', t, 'cello', 0.8), p.say(i + 7, 'B', t, 'cello', 0.85), p.say(i + 7, 'B', t, 'blade', 0.5, { up: 12 })));
    return 12;
  }),
  /** H, four equal dots, in bars of five: rows, one after the other. At the end of the field it turns round, and that is when to run. */
  'night-harvester': (r) => write(20, 126, r, (p) => {
    for (let row = 0; row < 6; row++) {
      for (let i = 0; i < 20; i += 2) p.put(row, i, i % 10 ? 88 : 79, 1, 'stick', i % 10 ? 0.36 : 0.55);
      if (row === 5) {
        p.put(row, 0, 38, 18, 'iron', 0.6);
        break;
      }
      const on = [38, 39, 41, 43, 44][row]!;
      for (let i = 0; i < 20; i += 2) p.put(row, i, i === 16 ? on + 1 : on, 1, 'bass', i % 10 ? 0.5 : 0.78);
      for (const start of [0, 10]) morse('H').beats.forEach(({ at }, i) => p.put(row, start + at, on + 24 + (i === 3 ? 1 : 0), 1, 'piano', i ? 0.55 : 0.75, 0, true));
      for (const d of [0, 10, 16]) p.put(row, d, 38, 3, 'skin', d === 0 ? 0.8 : 0.5);
      p.put(row, 12, 62, 6, 'iron', 0.34);
      p.put(row, 0, on + 12, 19, 'cello', 0.45);
    }
    return 6;
  }),
  /** The question mark, which reads the same both ways. It calls, then it stops to listen: so does the music. */
  'the-listener': (r) => write(24, 100, r, (p) => {
    for (let bar = 0; bar < 8; bar += 2) {
      const up = [0, 1, 0, 3][bar / 2]!;
      p.say(bar, '?', [74, 80, 74, 80, 74, 80], 'key', 0.62, { sing: false, up });
      p.say(bar, '?', [50, 50, 56, 50, 50, 50], 'bass', 0.7, { up });
      for (const { at, dots } of morse('?').beats) p.put(bar, at, dots === 3 ? 38 : 45, 2, 'skin', dots === 3 ? 0.75 : 0.4);
      p.put(bar + 1, 0, 86 + up, 20, 'blade', 0.3);
      p.put(bar + 1, 14, 44 + up, 8, 'iron', 0.28);
    }
    return 8;
  }),
  /** M, two dashes: a load that swings. The bass goes down one fret at a time, and the sky with it. */
  'harbour-crane': (r) => write(16, 72, r, (p) => {
    [38, 37, 36, 35, 34, 33, 33, 37].forEach((low, bar) => {
      morse('M').beats.forEach(({ at }, i) => {
        p.put(bar, at * 2, 38 + i * 5, 6, 'iron', i ? 0.5 : 0.72);
        p.put(bar, at * 2, low + 12 * (low < 36 ? 1 : 0), 7, 'bass', i ? 0.6 : 0.8);
        p.put(bar, at * 2, 36, 4, 'skin', i ? 0.55 : 0.85);
      });
      for (const d of [12, 14]) p.put(bar, d, 43, 2, 'skin', 0.34);
      p.put(bar, 0, low + 12, 15, 'cello', 0.6);
      p.put(bar, 0, low + 19, 15, 'cello', 0.4);
    });
    [[62, 61], [60, 67], [65, 64], [62, 61]].forEach((t, i) => p.say(i * 2, 'M', t, 'reed', 0.85));
    return 8;
  }),
  /** W, a dot and two dashes: a slow waltz, for those who sleep outside. */
  'white-matriarch': (r) => write(12, 104, r, (p) => {
    const way: readonly Chord[] = ['Dm', 'Am', 'Bb', 'Dm', 'Gm', 'Dm', 'Eb', 'A', 'Dm', 'Am', 'Bb', 'Gm', 'Dm', 'Eb', 'A', 'Dm'];
    const song = [[62, 69, 65], [64, 72, 69], [65, 74, 70], [69, 65, 62], [67, 74, 70], [69, 77, 74], [67, 75, 70], [64, 73, 69]];
    way.forEach((name, bar) => {
      p.root(bar, name, 'bass', 0.62);
      const v = p.chord(name);
      for (const d of [4, 8]) for (const midi of v) p.put(bar, d, midi, 3, 'piano', d === 4 ? 0.34 : 0.28);
      p.put(bar, 0, 38, 4, 'skin', 0.6);
      if (bar >= 8) for (const d of [4, 6, 8]) p.put(bar, d, 47, 2, 'skin', 0.32);
      p.say(bar, 'W', song[bar % 8]!, 'cello', 0.78);
      if (bar >= 8) p.say(bar, 'W', song[bar % 8]!, 'bell', 0.42, { up: 12 });
    });
    return 16;
  }),
};

/** The same seed writes the same music. */
export const compose = (piece: Piece, seed: number, mood: Mood = {}): Phrase => PIECE[piece](rng(seed, PIECES.indexOf(piece)), mood);
export const secondsPerDot = (bpm: number): number => 15 / bpm;
