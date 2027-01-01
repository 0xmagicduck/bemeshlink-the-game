import { type Vec, deltaX } from '@bml/shared';
import { type CueParams, SOUND_BUSES, type SoundBus, type SoundEngine, type Situation, type Volumes } from '../../core/sound.ts';
import { Bank, type Job, type Place } from './bank.ts';
import { CUES, type CueDef, paramsOf, resolve } from './cues.ts';
import { Music } from './music.ts';
import type { Mood, Piece } from './score.ts';

/** At once, all sounds that are not music. Past it, the least useful is silenced. */
export const MAX_VOICES = 24;
export const MAX_LASTING = 16;
/** ms: twice the same sound at the same place is one sound, whoever asked for it. */
const TWIN = 0.045;
/** Seconds: a sound that was not ready yet is no longer worth it after that. */
const LATE = 0.28;
/** Music, and how much is left of it while the radio speaks. */
const DUCKED = 0.3;
/** The sounds are made with room above them, for when they add up; most of it is given back here. */
const DRIVE = 2.8;
const SIDE_TILES = 11;

type Voice = { key: string; weight: number; ends: number; gain: GainNode; source: AudioBufferSourceNode };
type Lasting = { key: string; def: CueDef; params: CueParams; /** Has one of the places */ on: boolean; /** In range, so told */ near: boolean; nodes?: { source: AudioBufferSourceNode; gain: GainNode; low: BiquadFilterNode; pan: StereoPannerNode } };

const live = ({ def, params }: Lasting): { gain?: number; low?: number; rate?: number } => def.live?.({ intensity: params.intensity ?? 1, signal: params.signal ?? 1, material: '', variant: '' }) ?? {};

/** All the sound of the game, on any WebAudio context: the one of the page, or one that writes a file. */
export class Engine implements SoundEngine {
  readonly ctx: BaseAudioContext;
  readonly bank: Bank;
  readonly music: Music;
  /** After everything: what leaves for the ears. */
  readonly out: AudioNode;
  #now: () => number;
  #master: GainNode;
  #buses = {} as Record<SoundBus, GainNode>;
  #echoes = {} as Record<SoundBus, GainNode>;
  #duck: GainNode;
  #echo: ConvolverNode | undefined;
  #echoIn: GainNode;
  #place: Place | undefined;
  #duckedUntil = 0;
  #voices: Voice[] = [];
  #lasting = new Map<string, Lasting>();
  #awake: () => boolean;
  #last = new Map<string, { at: number; where: Vec | undefined; take: number }>();
  #ears: Vec = { x: 0, y: 0 };
  #volumes: Volumes | undefined;
  #random: () => number;
  /** Told of each sound that reaches the player, made ready or not. */
  #heard: (key: string, at: Vec | undefined, variant: string) => void;

  constructor(ctx: BaseAudioContext, make: (job: Job) => Float32Array[] | Promise<Float32Array[]>, { now = () => ctx.currentTime, random = Math.random, seed = 1, awake = (): boolean => true, heard = (_key: string, _at: Vec | undefined, _variant: string): void => undefined } = {}) {
    this.ctx = ctx;
    this.#now = now;
    this.#random = random;
    this.#awake = awake;
    this.#heard = heard;
    this.bank = new Bank(ctx, make);
    this.#master = ctx.createGain();
    this.#master.gain.value = 0;
    // The compressor of browsers makes up for what it takes: given back after it. The curve stops what is quicker than it.
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -9, knee: 6, ratio: 20, attack: 0.002, release: 0.22 });
    const trim = new GainNode(ctx, { gain: 0.6 });
    const drive = new GainNode(ctx, { gain: DRIVE });
    const ceiling = new WaveShaperNode(ctx, { curve: CEILING, oversample: 'none' });
    this.#master.connect(drive).connect(limiter).connect(trim).connect(ceiling).connect(ctx.destination);
    this.out = ceiling;
    this.#echoIn = ctx.createGain();
    this.#duck = ctx.createGain();
    for (const bus of SOUND_BUSES) {
      this.#buses[bus] = ctx.createGain();
      this.#buses[bus].connect(this.#master);
      this.#echoes[bus] = ctx.createGain();
      this.#echoes[bus].connect(this.#echoIn);
    }
    this.#duck.connect(this.#buses.music);
    const hall = ctx.createConvolver();
    hall.buffer = this.bank.get({ t: 'echo', place: 'hall' }, (b) => (hall.buffer = b)) ?? null;
    hall.connect(this.#duck);
    this.music = new Music(ctx, this.bank, this.#duck, hall, seed);
    this.place('open');
  }

  volumes(volumes: Volumes): void {
    const first = !this.#volumes;
    this.#volumes = volumes;
    const now = this.#now();
    for (const bus of SOUND_BUSES) {
      // What the thumb asks is a strength as the ear counts it, not a voltage.
      const gain = volumes[bus] ** 2;
      this.#buses[bus].gain.setTargetAtTime(gain, now, 0.05);
      this.#echoes[bus].gain.setTargetAtTime(gain, now, 0.05);
    }
    // Never by surprise: the sound comes in slowly, and leaves quickly.
    this.#master.gain.setTargetAtTime(volumes.muted ? 0 : 1, now, first ? 0.9 : volumes.muted ? 0.05 : 0.3);
  }
  situation(situation: Situation & { title?: boolean }): void {
    this.music.follow(situation);
  }
  once(piece: Piece, mood?: Mood): void {
    this.music.once(piece, mood);
  }
  /** Where the player hears from. The echo changes with the place. */
  listen(ears: Vec): void {
    this.#ears = ears;
    for (const l of this.#lasting.values()) this.#move(l);
  }
  place(place: Place): void {
    if (place === this.#place) return;
    this.#place = place;
    const put = (buffer: AudioBuffer): void => {
      if (this.#place !== place) return;
      const before = this.#echo;
      const next = new ConvolverNode(this.ctx, { buffer });
      this.#echoIn.connect(next).connect(this.#master);
      this.#echo = next;
      if (!before) return;
      this.#echoIn.disconnect(before);
      // The old walls are heard until they are silent.
      setTimeout(() => before.disconnect(), 3500);
    };
    const ready = this.bank.get({ t: 'echo', place }, put);
    if (ready) put(ready);
  }
  /** Ordered ahead: the first step must sound like the second. */
  prepare(keys: readonly string[]): void {
    for (const key of keys) for (let take = 0; take < Math.min(CUES[key]!.takes ?? 1, 2); take++) this.bank.get({ t: 'cue', key, params: paramsOf(CUES[key]!, {}), take });
  }

  #near(at: Vec | undefined, range: number): { gain: number; pan: number; low: number } | undefined {
    if (!at) return { gain: 1, pan: 0, low: 20_000 };
    const [dx, dy] = [deltaX(this.#ears.x, at.x), at.y - this.#ears.y];
    const far = Math.hypot(dx, dy) / range;
    if (far >= 1) return undefined;
    // Air and leaves keep the high notes for those who are close.
    return { gain: (1 - far) ** 1.6, pan: Math.max(Math.min(dx / SIDE_TILES, 1), -1) * 0.8, low: 16_000 * (1 - far) ** 2 + 900 };
  }

  cue(name: string, params: CueParams): void {
    const { key } = resolve(name);
    const def = CUES[key]!;
    const now = this.#now();
    // The band that plays is its own sample.
    if (def.bus === 'music' && this.music.sounding(now)) return;
    const before = this.#last.get(key);
    if (before && now - before.at < TWIN && (!params.at || !before.where || Math.hypot(deltaX(before.where.x, params.at.x), before.where.y - params.at.y) < 1.5)) return;
    const heard = this.#near(params.at, def.range ?? 16);
    if (!heard) return;
    this.#heard(key, params.at, String(params.variant ?? ''));
    const takes = def.takes ?? 1;
    // Never twice the same take in a row.
    const take = takes > 1 ? ((before?.take ?? 0) + 1 + Math.floor(this.#random() * (takes - 1))) % takes : 0;
    this.#last.set(key, { at: now, where: params.at, take });
    // The clock of a page that sleeps stands still: all it would have heard would come out at once when it wakes.
    if (!this.#awake()) return;
    const start = (buffer: AudioBuffer): void => {
      if (!this.#awake()) return;
      const late = this.#now() - now;
      if (late > (def.rank === 3 ? LATE * 3 : LATE)) return;
      this.#voice(key, def, buffer, heard, params);
    };
    const ready = this.bank.get({ t: 'cue', key, params: paramsOf(def, params), take }, start);
    if (ready) start(ready);
  }
  #voice(key: string, def: CueDef, buffer: AudioBuffer, heard: { gain: number; pan: number; low: number }, params: CueParams): void {
    const now = this.#now();
    const loose = (def.takes ?? 1) > 1 && def.bus !== 'radio' && def.bus !== 'interface';
    const level = heard.gain * (def.by?.includes('intensity') ? 0.55 + 0.45 * (params.intensity ?? 1) : 1) * (loose ? 0.88 + this.#random() * 0.24 : 1);
    const weight = (def.rank ?? 1) * 2 + level;
    this.#voices = this.#voices.filter((v) => v.ends > now);
    // A phrase asked again starts again.
    if (def.bus === 'music') this.#voices.filter((v) => v.key === key).forEach((v) => this.#silence(v, now));
    if (this.#voices.length >= MAX_VOICES) {
      const least = this.#voices.reduce((a, b) => (b.weight < a.weight ? b : a));
      if (least.weight > weight) return;
      this.#silence(least, now);
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = loose ? 0.965 + this.#random() * 0.07 : 1;
    const gain = new GainNode(this.ctx, { gain: level });
    const pan = new StereoPannerNode(this.ctx, { pan: heard.pan });
    source.connect(gain);
    if (heard.low < 9000) gain.connect(new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: heard.low, Q: 0.4 })).connect(pan);
    else gain.connect(pan);
    pan.connect(this.#buses[def.bus]);
    if (def.echo) pan.connect(new GainNode(this.ctx, { gain: def.echo })).connect(this.#echoes[def.bus]);
    source.start(now);
    const voice = { key, weight, ends: now + buffer.duration / source.playbackRate.value, gain, source };
    this.#voices.push(voice);
    source.addEventListener('ended', () => {
      this.#voices = this.#voices.filter((v) => v !== voice);
      pan.disconnect();
    });
    if (def.bus === 'radio' && def.rank === 3) this.#hush(voice.ends + 0.4);
  }
  #silence(voice: Voice, now: number): void {
    voice.gain.gain.setTargetAtTime(0, now, 0.008);
    voice.source.stop(now + 0.05);
    this.#voices = this.#voices.filter((v) => v !== voice);
  }
  /** The music makes room for who speaks from afar. */
  #hush(until: number): void {
    const now = this.#now();
    if (this.#duckedUntil < now) this.#duck.gain.setTargetAtTime(DUCKED, now, 0.12);
    this.#duckedUntil = Math.max(this.#duckedUntil, until);
  }

  sustain(name: string, id: string | number, params: CueParams | undefined): void {
    const { key } = resolve(name, true);
    const slot = `${name}#${id}`;
    const l = this.#lasting.get(slot);
    if (!params) {
      if (l) this.#rest(l);
      this.#lasting.delete(slot);
      return;
    }
    if (l) {
      l.params = params;
      this.#move(l);
      return;
    }
    this.#lasting.set(slot, { key, def: CUES[key]!, params, on: false, near: false });
    this.#allot();
  }
  /** Gives the places to what is in range and matters most; the others wait for theirs. */
  #allot(): void {
    const ranked: { l: Lasting; weight: number }[] = [];
    for (const l of this.#lasting.values()) {
      const near = this.#near(l.params.at, l.def.range ?? 16);
      if (near && !l.near) this.#heard(l.key, l.params.at, String(l.params.variant ?? ''));
      l.near = !!near;
      // The one that has the place keeps it against its equals: two fires do not take turns.
      if (near) ranked.push({ l, weight: (l.def.rank ?? 1) * 2 + near.gain * (live(l).gain ?? 1) + (l.on ? 0.15 : 0) });
    }
    const chosen = new Set(ranked.toSorted((a, b) => b.weight - a.weight).slice(0, MAX_LASTING).map(({ l }) => l));
    for (const l of this.#lasting.values()) {
      if (l.on && !chosen.has(l)) this.#rest(l);
      if (l.on || !chosen.has(l)) continue;
      l.on = true;
      const begin = (buffer: AudioBuffer): void => void (l.on && !l.nodes && this.#begin(l, buffer));
      const ready = this.bank.get({ t: 'cue', key: l.key, params: paramsOf(l.def, {}), take: 0 }, begin);
      if (ready) begin(ready);
    }
  }
  #begin(l: Lasting, buffer: AudioBuffer): void {
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    l.nodes = { source, gain: new GainNode(this.ctx, { gain: 0 }), low: new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: 20_000, Q: 0.4 }), pan: new StereoPannerNode(this.ctx) };
    source.connect(l.nodes.gain).connect(l.nodes.low).connect(l.nodes.pan).connect(this.#buses[l.def.bus]);
    // Two fires side by side do not crackle together.
    source.start(this.#now(), this.#random() * buffer.duration);
    this.#move(l);
  }
  #move(l: Lasting): void {
    if (!l.nodes) return;
    const now = this.#now();
    const near = this.#near(l.params.at, l.def.range ?? 16);
    const { gain, low, rate } = live(l);
    l.nodes.gain.gain.setTargetAtTime((near?.gain ?? 0) * (gain ?? 1), now, 0.25);
    l.nodes.low.frequency.setTargetAtTime(Math.min(near?.low ?? 900, low ?? 20_000), now, 0.25);
    l.nodes.pan.pan.setTargetAtTime(near?.pan ?? 0, now, 0.15);
    l.nodes.source.playbackRate.setTargetAtTime(rate ?? 1, now, 0.3);
  }
  #rest(l: Lasting): void {
    l.on = false;
    if (!l.nodes) return;
    const { source, gain, pan } = l.nodes;
    delete l.nodes;
    const now = this.#now();
    gain.gain.setTargetAtTime(0, now, 0.2);
    source.stop(now + 1.2);
    source.addEventListener('ended', () => pan.disconnect());
  }

  /** Several times a second. */
  tick(): void {
    const now = this.#now();
    if (this.#duckedUntil && this.#duckedUntil < now) {
      this.#duckedUntil = 0;
      this.#duck.gain.setTargetAtTime(1, now, 0.9);
    }
    this.#allot();
    this.music.tick(now);
  }
  /** For the measurements and the tests. */
  counts = (): { voices: number; lasting: number; notes: number; bytes: number; made: number; piece: Piece | undefined; playing: string[] } => ({ voices: this.#voices.length, lasting: this.#playing().length, notes: this.music.sounding(this.#now()), bytes: this.bank.bytes, made: this.bank.made, piece: this.music.piece, playing: [...this.#voices.map((v) => v.key), ...this.#playing().map((l) => l.key)] });
  #playing = (): Lasting[] => [...this.#lasting.values()].filter((l) => l.on);
}
/** Straight up to -4 dB, then bends, and never passes -0.4 dB. */
const CEILING = Float32Array.from({ length: 4097 }, (_, i) => {
  const x = (i / 2048 - 1) * 1;
  const [knee, top] = [0.63, 0.955];
  const a = Math.abs(x);
  return Math.sign(x) * (a < knee ? a : knee + (top - knee) * Math.tanh((a - knee) / (top - knee)));
});
