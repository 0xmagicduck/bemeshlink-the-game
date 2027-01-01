import { hash } from '@bml/shared/rules/rng';
import { CUES, type Job as CueJob, made } from './cues.ts';
import { type Made, RATE, render } from './dsp.ts';
import { type InstrumentKey, note } from './instruments.ts';

/** Where one hears from: what comes back from the walls. */
export const PLACES = ['open', 'wood', 'room', 'cave', 'hall'] as const;
export type Place = (typeof PLACES)[number];
const ECHO: Record<Place, readonly [seconds: number, bright: number, dull: number]> = { open: [0.5, 2200, 600], wood: [1, 2600, 900], room: [0.4, 3800, 1400], cave: [3.2, 3000, 500], hall: [2.5, 5200, 1300] };

export type Job = ({ t: 'cue' } & CueJob) | { t: 'note'; by: InstrumentKey; midi: number } | { t: 'echo'; place: Place };
export const idOf = (job: Job): string => (job.t === 'cue' ? `${job.key}|${Object.values(job.params).join('|')}|${job.take}` : job.t === 'note' ? `${job.by}|${job.midi}` : job.place);

const echo = ([seconds, bright, dull]: readonly [number, number, number]): Made => ({
  level: -12,
  wide: true,
  layers: [
    { noise: 'white', filters: [{ kind: 'low', hz: [[0, bright], [seconds, dull]], q: 0.6 }, { kind: 'high', hz: 160 }], at: 0.012, attack: 0.006, decay: seconds },
    { grains: [{ noise: 'white', filters: [{ kind: 'low', hz: bright }], decay: 0.004 }], n: 9, over: Math.min(seconds * 0.1, 0.09), gain: 1.4 },
  ],
});
/** The same everywhere: here, in the worker, in Node. */
export const produce = (job: Job): Float32Array[] => render(job.t === 'cue' ? made(job) : job.t === 'note' ? note(job.by, job.midi) : echo(ECHO[job.place]), hash(...[...idOf(job)].map((c) => c.charCodeAt(0))));

/** About a hundred seconds of sound: past that, what was not heard for the longest time is made again when needed. */
const KEPT_BYTES = 40_000_000;
/** What has been made, and what is being made. */
export class Bank {
  bytes = 0;
  /** Sounds made so far, for the measurements. */
  made = 0;
  readonly #ctx: BaseAudioContext;
  readonly #make: (job: Job) => Float32Array[] | Promise<Float32Array[]>;
  readonly #ready = new Map<string, AudioBuffer>();
  readonly #coming = new Map<string, Promise<AudioBuffer | undefined>>();
  constructor(ctx: BaseAudioContext, make: (job: Job) => Float32Array[] | Promise<Float32Array[]>) {
    this.#ctx = ctx;
    this.#make = make;
  }
  #store(id: string, sides: Float32Array[]): AudioBuffer {
    const buffer = this.#ctx.createBuffer(sides.length, sides[0]!.length, RATE);
    sides.forEach((x, c) => buffer.copyToChannel(x as Float32Array<ArrayBuffer>, c));
    this.#ready.set(id, buffer);
    this.#coming.delete(id);
    this.bytes += sides.length * sides[0]!.length * 4;
    for (const [old, b] of this.#ready) {
      if (this.bytes <= KEPT_BYTES) break;
      this.#ready.delete(old);
      this.bytes -= b.length * b.numberOfChannels * 4;
    }
    this.made++;
    return buffer;
  }
  /** At once when it is there; otherwise it is ordered, and `then` is called when it comes. */
  get(job: Job, then?: (buffer: AudioBuffer) => void): AudioBuffer | undefined {
    const id = idOf(job);
    const ready = this.#ready.get(id);
    if (ready) {
      // Last heard, last forgotten.
      this.#ready.delete(id);
      this.#ready.set(id, ready);
      return ready;
    }
    let coming = this.#coming.get(id);
    if (!coming) {
      const made = this.#make(job);
      if (Array.isArray(made)) return this.#store(id, made);
      coming = made.then((sides) => this.#store(id, sides)).catch(() => void this.#coming.delete(id));
      this.#coming.set(id, coming);
    }
    if (then) void coming.then((buffer) => buffer && then(buffer));
    return undefined;
  }
}

/**
 * Two benches. What has just happened must be heard at once, and a country or a piece of music asks for seconds of work:
 * behind it, the first blow of a fight would come too late to be played.
 */
export function workshop(): (job: Job) => Promise<Float32Array[]> {
  const [quick, slow] = [bench(), bench()];
  return (job) => (job.t === 'cue' && !CUES[job.key]!.loop ? quick : slow)(job);
}
/** Makes the sounds beside the game, which never waits for them. Without a worker, they are made here. */
function bench(): (job: Job) => Promise<Float32Array[]> {
  let next = 0;
  const waiting = new Map<number, { job: Job; done(sides: Float32Array[]): void; failed(reason: unknown): void }>();
  let worker: Worker | undefined;
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener('message', ({ data }: MessageEvent<{ id: number; sides: Float32Array[] }>) => {
      waiting.get(data.id)?.done(data.sides);
      waiting.delete(data.id);
    });
    worker.addEventListener('error', () => {
      worker = undefined;
      for (const { job, done } of waiting.values()) done(produce(job));
      waiting.clear();
    });
  } catch {
    worker = undefined;
  }
  return (job) =>
    new Promise((done, failed) => {
      if (!worker) return setTimeout(() => done(produce(job)));
      waiting.set(next, { job, done, failed });
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker has no origin
      worker.postMessage({ id: next++, job });
    });
}
