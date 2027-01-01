import { hash, rng } from '@bml/shared/rules/rng';
import type { Situation } from '../../core/sound.ts';
import type { Bank } from './bank.ts';
import { INSTRUMENTS, type Instrument, type InstrumentKey, drawn } from './instruments.ts';
import { type Mood, PIECES, type Phrase, type Piece, compose, secondsPerDot } from './score.ts';

/** What the situation asks for, the most pressing first. `title`: nobody is in the world yet. */
export function pieceFor(s: Situation & { title?: boolean }): Piece {
  if (s.title) return 'title';
  if (s.dead) return 'death';
  if (s.boss !== undefined) return (PIECES as readonly string[]).includes(s.boss) ? (s.boss as Piece) : 'combat';
  if (s.raid) return 'raid';
  if (s.combat) return 'combat';
  if (s.danger >= 0.25) return 'danger';
  if (s.base) return 'base';
  if (s.biome === 'underground') return 'deep';
  return s.time === 'night' || s.time === 'dusk' ? 'night' : 'day';
}
const LEADS: Partial<Record<string, InstrumentKey>> = { coast: 'reed', wetland: 'reed', snowfield: 'bell', town: 'piano', industrial: 'piano', upland: 'cello', heath: 'cello' };
/** Each country has its voice. */
export const leadOf = (biome: string): InstrumentKey | undefined => LEADS[biome];

const urgent = (p: Piece): boolean => compose(p, 0).rest === undefined || p === 'death';
/** Seconds of quiet after a fight, and between two calm pieces that follow one another. */
const CALM = [14, 30] as const;
const PAUSE = [3, 7] as const;
const AHEAD = 0.5;
/** Seconds: notes are made this long before they are played, not the whole piece at once. */
const MADE_AHEAD = 8;
/** The notes are made quiet, like everything else; this sets the band against the world around it. */
const LEVEL = 3.5;
const MAX_NOTES = 48;

type Turn = { piece: Piece; phrase: Phrase; from: number; next: number; /** Notes already asked of the workshop */ ordered: number; out: GainNode; /** The same, towards the hall */ wet: GainNode; seats: Map<InstrumentKey, AudioNode>; /** Nothing starts after */ until: number; ready: boolean; /** What the danger was at each bar */ danger: number; bar: number };

/** Plays the score: one piece at a time, changes on the beat or on the bar, and mostly keeps quiet. */
export class Music {
  piece: Piece | undefined;
  /** When each note that sounds will be silent. */
  #ends: number[] = [];
  readonly #ctx: BaseAudioContext;
  readonly #bank: Bank;
  readonly #out: AudioNode;
  readonly #hall: AudioNode;
  #turn: Turn | undefined;
  #asked: (Situation & { title?: boolean }) | undefined;
  #once: { piece: Piece; mood: Mood } | undefined;
  /** No note before. */
  #quiet = 0;
  /** What the present silence comes after. */
  #after: Piece | undefined;
  #count: number;

  constructor(ctx: BaseAudioContext, bank: Bank, out: AudioNode, hall: AudioNode, seed: number) {
    this.#ctx = ctx;
    this.#bank = bank;
    this.#out = out;
    this.#hall = hall;
    this.#count = seed;
  }
  follow(situation: Situation & { title?: boolean }): void {
    this.#asked = situation;
  }
  /** Something that happens once: a contact, a city. Waits for nothing but a fight. */
  once(piece: Piece, mood: Mood = {}): void {
    this.#once = { piece, mood };
  }

  sounding = (now: number): number => this.#ends.filter((end) => end > now).length;

  tick(now: number): void {
    this.#ends = this.#ends.filter((end) => end > now);
    if (!this.#asked) return;
    const usual = pieceFor(this.#asked);
    if (this.#once && urgent(usual)) this.#once = undefined;
    const want = this.#once?.piece ?? usual;
    const turn = this.#turn;
    if (turn && turn.piece !== want && turn.until === Infinity) this.#leave(turn, want, now);
    if (turn) this.#play(turn, now);
    if (turn && now >= Math.min(turn.until, this.#end(turn)) - AHEAD) this.#close(turn, want);
    if (!this.#turn && this.#after && want !== this.#after && urgent(want) !== urgent(this.#after)) {
      // A silence belongs to what came before it: one does not wait ten minutes to be attacked, nor to come back to life.
      this.#quiet = Math.min(this.#quiet, now + (urgent(want) ? 0 : CALM[0]));
      this.#after = want;
    }
    // Somebody far away has just been heard: the music lets him have the night.
    if (!this.#turn && !this.#once && this.#asked.radioContact && !urgent(want)) this.#quiet = Math.max(this.#quiet, now + 2);
    if (!this.#turn && now >= this.#quiet - AHEAD) this.#begin(want, Math.max(this.#quiet, now + 0.06));
  }
  #end = (t: Turn): number => t.from + t.phrase.bars * t.phrase.bar * secondsPerDot(t.phrase.bpm);

  #leave(turn: Turn, want: Piece, now: number): void {
    const dot = secondsPerDot(turn.phrase.bpm);
    const grid = (urgent(want) ? 4 : turn.phrase.bar) * dot;
    const at = turn.from + Math.max(Math.ceil((now + 0.12 - turn.from) / grid), 0) * grid;
    // A piece that has said all it had to say just ends.
    if (at >= this.#end(turn)) return;
    turn.until = at;
    const fade = urgent(want) ? 0.12 : turn.phrase.bar * dot * 0.45;
    for (const { gain } of [turn.out, turn.wet]) {
      gain.setValueAtTime(1, at);
      gain.setTargetAtTime(0, at, fade);
    }
  }
  #close(turn: Turn, want: Piece): void {
    const at = Math.min(turn.until, this.#end(turn));
    const r = rng(this.#count, 3);
    const between = ([a, b]: readonly [number, number]): number => a + (b - a) * r.next();
    this.#turn = undefined;
    this.#after = turn.piece;
    // Long enough for the last string to fall silent.
    if (this.#ctx instanceof AudioContext) setTimeout(() => [turn.out, turn.wet].forEach((node) => node.disconnect()), 12_000);
    if (this.#once?.piece === turn.piece && turn.until === Infinity) this.#once = undefined;
    if (urgent(want) && want !== turn.piece) this.#quiet = at;
    else if (turn.until === Infinity) this.#quiet = at + (turn.phrase.rest ? between(turn.phrase.rest) : 0);
    else this.#quiet = at + between(urgent(turn.piece) || turn.piece === 'title' ? CALM : PAUSE);
    // What was waiting for its turn does not wait for the silence of another.
    if (this.#once) this.#quiet = Math.min(this.#quiet, at + 1);
  }
  #begin(piece: Piece, from: number): void {
    const mood: Mood = this.#once?.piece === piece ? this.#once.mood : { ...(leadOf(this.#asked!.biome) && { lead: leadOf(this.#asked!.biome)! }) };
    const phrase = compose(piece, hash(this.#count++), mood);
    const [out, wet] = [this.#ctx.createGain(), this.#ctx.createGain()];
    out.connect(this.#out);
    wet.connect(this.#hall);
    this.#turn = { piece, phrase, from, next: 0, ordered: 0, out, wet, seats: new Map(), until: Infinity, ready: false, danger: 0, bar: -1 };
    this.piece = piece;
    this.#opens(phrase);
  }
  /** The first bars are made before the first note: a late one would limp. */
  #opens = ({ notes, bar }: Phrase): boolean => notes.filter((n) => n.at < bar * 2).map((n) => this.#buffer(n.by, n.midi)).every(Boolean);
  #buffer = (by: InstrumentKey, midi: number): AudioBuffer | undefined => this.#bank.get({ t: 'note', by, midi: drawn(by, midi) });

  #play(turn: Turn, now: number): void {
    const { phrase } = turn;
    const dot = secondsPerDot(phrase.bpm);
    if (!turn.ready) {
      if (!this.#opens(phrase)) return void (turn.from = Math.max(turn.from, now + 0.1));
      turn.ready = true;
      turn.from = Math.max(turn.from, now + 0.05);
    }
    for (; turn.ordered < phrase.notes.length && turn.from + phrase.notes[turn.ordered]!.at * dot < now + MADE_AHEAD; turn.ordered++) this.#buffer(phrase.notes[turn.ordered]!.by, phrase.notes[turn.ordered]!.midi);
    for (; turn.next < phrase.notes.length; turn.next++) {
      const n = phrase.notes[turn.next]!;
      const at = turn.from + n.at * dot;
      if (at > now + AHEAD || at >= turn.until - 0.01) return;
      const bar = Math.floor(n.at / phrase.bar);
      // Who joins and who leaves does it on a bar.
      if (bar !== turn.bar) [turn.bar, turn.danger] = [bar, this.#asked!.danger];
      const joins = n.layer ? Math.min(Math.max((turn.danger - n.layer) / 0.15, 0), 1) : 1;
      if (joins && at > now - 0.05) this.#sound(turn, n.by, n.midi, at, n.dots * dot, n.force ** 1.5 * joins * LEVEL);
    }
  }
  #sound(turn: Turn, by: InstrumentKey, midi: number, at: number, seconds: number, gain: number): void {
    const buffer = this.#buffer(by, midi);
    if (!buffer || this.#ends.length >= MAX_NOTES) return;
    const { release } = INSTRUMENTS[by] as Instrument;
    const source = this.#ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 2 ** ((midi - drawn(by, midi)) / 12);
    const level = this.#ctx.createGain();
    level.gain.value = gain;
    source.connect(level).connect(this.#seat(turn, by));
    source.start(Math.max(at, 0));
    if (release !== undefined) {
      level.gain.setValueAtTime(gain, at + seconds);
      level.gain.setTargetAtTime(0, at + seconds, release / 3);
      source.stop(at + seconds + release * 2.4);
    }
    this.#ends.push(at + (release === undefined ? buffer.duration : Math.min(seconds + release * 2.4, buffer.duration)));
    source.addEventListener('ended', () => level.disconnect());
  }
  /** Where each one sits, and how far back in the hall. */
  #seat(turn: Turn, by: InstrumentKey): AudioNode {
    let seat = turn.seats.get(by);
    if (!seat) {
      const { pan, hall } = INSTRUMENTS[by];
      const place = this.#ctx.createStereoPanner();
      place.pan.value = pan;
      const send = this.#ctx.createGain();
      send.gain.value = hall;
      place.connect(turn.out);
      place.connect(send).connect(turn.wet);
      turn.seats.set(by, (seat = place));
    }
    return seat;
  }
}
