import { Worker } from 'node:worker_threads';
import type { Surface } from './generate.ts';
import type { Done, Job, Setup, Warning } from './worker.ts';

type Waiting = { job: Job; done(result: never): void; fail(e: Error): void };
/** Pictures of the overview that may wait. Zones always may: somebody is at the door. */
const MAX_PICTURES = 96;

/** The thread that generates, started at the first need and again if it dies. */
export class Generator {
  #setup: Setup;
  #warn: (message: string, fields: Record<string, unknown>) => void;
  #worker: Worker | undefined;
  #running: Waiting | undefined;
  #zones: Waiting[] = [];
  #pictures: Waiting[] = [];
  /** Duration of the last zone, in ms. */
  lastMs = 0;
  constructor(setup: Setup, warn: (message: string, fields: Record<string, unknown>) => void) {
    this.#setup = setup;
    this.#warn = warn;
  }
  zone(zone: number): Promise<Surface> {
    const started = performance.now();
    return this.#ask<Surface>(this.#zones, { zone }).finally(() => (this.lastMs = performance.now() - started));
  }
  /** The nearest zones out of the water, as the map of the world shows them. */
  land(around: number): Promise<number[]> {
    return this.#ask<number[]>(this.#zones, { around });
  }
  /** Picture of the overview, or the names to write on it. Fails when too many are waiting. */
  picture(z: number, x: number, y: number, names: boolean): Promise<Uint8Array> {
    return this.#pictures.length >= MAX_PICTURES ? Promise.reject(new Error('too many pictures asked')) : this.#ask<Uint8Array>(this.#pictures, { z, x, y, names });
  }
  #ask<T>(queue: Waiting[], job: Job): Promise<T> {
    return new Promise<T>((done, fail) => {
      queue.push({ job, done: done as Waiting['done'], fail });
      this.#next();
    });
  }
  #next(): void {
    if (this.#running) return;
    this.#running = this.#zones.shift() ?? this.#pictures.shift();
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a thread, not a window
    if (this.#running) this.#thread().postMessage(this.#running.job);
  }
  #thread(): Worker {
    if (this.#worker) return this.#worker;
    // Node alone reads the sources there, whatever runs the rest (tests).
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { workerData: this.#setup, execArgv: [] });
    this.#worker = worker;
    worker.on('message', (m: Done | Warning) => {
      if ('warn' in m) return this.#warn(m.warn, m.fields);
      const job = this.#running;
      this.#running = undefined;
      if (m.ok) job?.done(m.result as never);
      else job?.fail(new Error(m.error));
      this.#next();
    });
    worker.on('error', (e) => this.#warn('terrain thread failed', { error: String((e as Error).stack) }));
    worker.on('exit', () => {
      this.#worker = undefined;
      const job = this.#running;
      this.#running = undefined;
      job?.fail(new Error('the terrain thread has stopped'));
      this.#next();
    });
    // It must not keep the process alive.
    worker.unref();
    return worker;
  }
}
