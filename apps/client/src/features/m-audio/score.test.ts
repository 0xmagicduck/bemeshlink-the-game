import { describe, expect, test } from 'vitest';
import { INSTRUMENTS, type Instrument } from './instruments.ts';
import { morse } from './morse.ts';
import { leadOf, pieceFor } from './music.ts';
import { ANSWER, CALL, type Chord, type Note, PIECES, type Phrase, type Piece, compose, secondsPerDot, tones, voicing } from './score.ts';

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const CALM: readonly Piece[] = ['title', 'day', 'night', 'deep', 'base'];
const seconds = (p: Phrase): number => p.bars * p.bar * secondsPerDot(p.bpm);
const tune = (p: Phrase): Note[] => p.notes.filter((n) => n.tune);
/** Notes of a tune, whatever the octave. */
const sings = (p: Phrase, what: readonly number[]): boolean => {
  const byHand = Map.groupBy(tune(p), (n) => n.by);
  return [...byHand.values()].some((notes) => notes.some((_, i) => what.every((m, k) => notes[i + k] && (notes[i + k]!.midi - m) % 12 === 0)));
};

describe('the tune', () => {
  test('is a word of morse: CQ, 27 dots, and its answer is K', () => {
    const { beats, dots } = morse('CQ');
    expect(beats.map((b) => b.dots)).toEqual([3, 1, 3, 1, 3, 3, 1, 3]);
    expect(dots).toBe(27);
    expect(CALL).toHaveLength(beats.length);
    expect(morse('K').beats.map((b) => b.dots)).toEqual([3, 1, 3]);
    expect(ANSWER).toHaveLength(3);
  });
  test('has no third, asks a question and is answered at home', () => {
    expect(CALL.every((m) => ![5, 6].includes(m % 12))).toBe(true);
    expect(CALL.at(-1)! % 12).toBe(4);
    expect(ANSWER.at(-1)! % 12).toBe(2);
    // Can be hummed: one octave, and no leap that a voice would miss.
    expect(Math.max(...CALL) - Math.min(...CALL)).toBeLessThanOrEqual(12);
    for (let i = 1; i < CALL.length; i++) expect(Math.abs(CALL[i]! - CALL[i - 1]!)).toBeLessThanOrEqual(7);
  });
  test('comes back, in whole or in part, in every calm piece', () => {
    for (const piece of CALM) for (const seed of SEEDS) expect(sings(compose(piece, seed), CALL.slice(0, 4)) || sings(compose(piece, seed), CALL.slice(4, 6)), `${piece} ${seed}`).toBe(true);
  });
  test('is answered only when somebody has answered', () => {
    for (const piece of PIECES) for (const seed of SEEDS) {
      const answered = sings(compose(piece, seed, { first: true }), ANSWER);
      expect(answered, `${piece} ${seed}`).toBe(piece === 'contact' || piece === 'city');
    }
  });
});

describe('the writing', () => {
  const all = PIECES.flatMap((piece) => SEEDS.map((seed) => [piece, seed, compose(piece, seed)] as const));
  test('every note is one that its instrument can play, inside the piece', () => {
    for (const [piece, seed, p] of all) for (const n of p.notes) {
      const { from, to } = INSTRUMENTS[n.by] as Instrument;
      expect(n.midi, `${piece} ${seed} ${n.by} ${n.midi}`).toBeGreaterThanOrEqual(from - 2);
      expect(n.midi, `${piece} ${seed} ${n.by} ${n.midi}`).toBeLessThanOrEqual(to + 2);
      expect(n.at).toBeGreaterThanOrEqual(0);
      expect(n.at, `${piece} ${seed}`).toBeLessThan(p.bars * p.bar);
      expect(n.dots).toBeGreaterThan(0);
      expect(n.force).toBeGreaterThan(0);
      expect(n.force).toBeLessThan(1.25);
    }
  });
  test('inner voices move as little as they can', () => {
    const chords: readonly Chord[] = ['Dm', 'Bb', 'F', 'C', 'Gm', 'Am', 'Dm', 'G', 'Em', 'Bm', 'D', 'A', 'Dm'];
    let before = voicing('Dm');
    for (const c of chords) {
      const now = voicing(c, before);
      expect(now.map((m) => m % 12).toSorted((a, b) => a - b)).toEqual([...tones(c)].toSorted((a, b) => a - b));
      now.forEach((m, i) => expect(Math.abs(m - before[i]!), `${c} voice ${i}`).toBeLessThanOrEqual(5));
      before = now;
    }
  });
  test('the tune stands in front of what goes with it', () => {
    for (const [piece, seed, p] of all) {
      const level = (list: Note[]): number => list.reduce((s, n) => s + n.force, 0) / list.length;
      const rest = p.notes.filter((n) => !n.tune && !n.layer);
      if (CALM.includes(piece) && piece !== 'deep') expect(level(tune(p)), `${piece} ${seed}`).toBeGreaterThan(level(rest) * 1.1);
    }
  });
  test('calm pieces are short, thin and followed by a long silence; the others go on', () => {
    for (const [piece, seed, p] of all) {
      if (!CALM.includes(piece)) continue;
      expect(p.rest, piece).toBeDefined();
      expect(seconds(p), `${piece} ${seed}`).toBeLessThan(70);
      expect(p.notes.length / seconds(p), `${piece} ${seed}: notes a second`).toBeLessThan(piece === 'title' ? 5 : 4.5);
      if (piece !== 'title') expect(p.rest![0], piece).toBeGreaterThanOrEqual(60);
    }
    for (const piece of ['danger', 'combat', 'raid', 'old-tusker', 'night-harvester'] as const) expect(compose(piece, 1).rest).toBeUndefined();
  });
  test('the day is brighter than the night', () => {
    const count = (piece: Piece, pc: number): number => SEEDS.reduce((s, seed) => s + compose(piece, seed).notes.filter((n) => n.midi % 12 === pc).length, 0);
    expect(count('day', 6)).toBeGreaterThan(count('day', 5));
    expect(count('night', 5)).toBeGreaterThan(count('night', 6));
  });
  test('the same seed writes the same page, another writes another', () => {
    expect(compose('day', 5)).toEqual(compose('day', 5));
    expect(compose('day', 5)).not.toEqual(compose('day', 6));
    // Each boss has his own.
    const bosses = PIECES.slice(PIECES.indexOf('city') + 1).map((b) => JSON.stringify(compose(b, 1).notes.map((n) => [Math.round(n.at), n.midi, n.by])));
    expect(new Set(bosses).size).toBe(5);
  });
});

test('the most pressing wins', () => {
  const calm = { time: 'day', biome: 'plain', danger: 0, combat: false, boss: undefined, base: false, raid: false, dead: false, radioContact: false } as const;
  const ask = (s: object): Piece => pieceFor({ ...calm, ...s });
  expect([{}, { time: 'night' }, { time: 'dusk' }, { biome: 'underground' }, { base: true }, { base: true, danger: 0.6 }, { danger: 0.6, combat: true }, { combat: true, raid: true }, { raid: true, boss: 'harbour-crane' }, { boss: 'harbour-crane', dead: true }, { dead: true, title: true }, { boss: 'nobody-knows' }].map(ask))
    .toEqual(['day', 'night', 'night', 'deep', 'base', 'danger', 'combat', 'raid', 'harbour-crane', 'death', 'title', 'combat']);
  expect(leadOf('coast')).not.toBe(leadOf('snowfield'));
});
