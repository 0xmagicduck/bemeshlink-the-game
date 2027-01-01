import type { Replicas, ReplicaTopic, ServiceName } from '@bml/shared';
import { deserialize, serialize } from 'node:v8';
import type { ServiceDefinition, ServiceHandle } from './api.ts';
import type { Core } from './core.ts';

const NOT_HERE = 'service not here';
const CALL_TIMEOUT_MS = 5000;
// oxlint-disable-next-line typescript/no-explicit-any
type Definition = ServiceDefinition<any>;
type Change = { topic: ReplicaTopic; reset?: [string, unknown][]; key?: string; value?: unknown };

/** Global services: one process runs each, found through its lease. Their published state is copied everywhere. */
export class Services {
  #core: Core;
  #defined = new Map<string, Definition>();
  #running = new Map<string, number>();
  #starting = new Set<string>();
  /** Stopped, and their lease is still ours. */
  #halted: string[] = [];
  /** Times the state was dropped. */
  #drops = 0;
  /** Services nobody ran a moment ago. Their callers try again together: one at his own pace would overtake who called first. */
  #pauses = new Map<string, Promise<unknown>>();
  #topics = new Map<ReplicaTopic, Map<string, unknown>>();
  watchers = new Map<ReplicaTopic, ((key: string, value: unknown) => void)[]>();

  constructor(core: Core) {
    this.#core = core;
    core.bus.on<{ service: string; method: string; payload: unknown }>('service', ({ service, method, payload }) => {
      if (!this.#running.has(service)) throw new Error(NOT_HERE);
      const run = (this.#defined.get(service)!.methods as Record<string, (p: unknown) => unknown>)[method];
      if (!run) throw new Error(`${service} has no method ${method}`);
      const drops = this.#drops;
      const result = run(payload);
      if (!(result instanceof Promise)) return result;
      return result.then((answer: unknown) => {
        // What it has just changed is saved nowhere.
        if (drops !== this.#drops) throw new Error(`${service} stopped during the call`);
        return answer;
      });
    });
    core.bus.on<Change>('replica', (change) => this.#apply(change));
  }

  define(name: ServiceName, definition: Definition): void {
    if (this.#defined.has(name)) throw new Error(`service ${name} defined twice`);
    this.#defined.set(name, definition);
    if (definition.persist) this.#core.persistence.hooks.push({ hook: definition.persist, active: () => this.#running.has(name) });
  }
  running = (): { name: string; epoch: number }[] => [...this.#running].map(([name, epoch]) => ({ name, epoch }));
  /** Leases to keep, loading services included: those do not take calls or mail yet. */
  held = (): string[] => [...this.#running.keys(), ...this.#starting];

  /** What the other processes have already published: before the first tick, and after messages were lost. */
  async start(): Promise<void> {
    const { valkey } = this.#core.bus;
    const key = this.#core.bus.key('replicas');
    for (const topic of await valkey.smembers(key)) {
      const entries = await valkey.hgetallBuffer(this.#core.bus.key(`replica:${topic}`));
      this.#apply({ topic: topic as ReplicaTopic, reset: Object.entries(entries).map(([k, v]) => [k, deserialize(v)]) });
    }
  }

  async elect(): Promise<void> {
    const { bus, db, config, log } = this.#core;
    for (const [name, definition] of this.#defined) {
      if (this.#running.has(name) || this.#starting.has(name) || this.#core.leaving) continue;
      if (!(await bus.acquire(`service:${name}`))) continue;
      this.#starting.add(name);
      const drops = this.#drops;
      try {
        const { rows } = await db.query<{ epoch: number }>('INSERT INTO services (name, epoch, owner) VALUES ($1, 1, $2) ON CONFLICT (name) DO UPDATE SET epoch = services.epoch + 1, owner = $2 RETURNING epoch', [name, config.id]);
        await definition.start(this.#handle());
        if (drops !== this.#drops) {
          definition.stop();
          throw new Error('state dropped while loading');
        }
        this.#running.set(name, rows[0]!.epoch);
        this.#starting.delete(name);
        log('info', 'service started', { service: name });
      } catch (e) {
        log('error', 'service failed to start', { service: name, error: String((e as Error).stack) });
        // Before the release: a renewal in between would find the lease lost, and drop everything.
        this.#starting.delete(name);
        await bus.release(`service:${name}`).catch(() => undefined);
      }
    }
  }

  tick(now: number): void {
    for (const name of this.#running.keys()) this.#core.guarded(`service ${name}`, () => this.#defined.get(name)!.tick?.(now));
  }

  /** From now on, calls and mail wait for the next holder. */
  halt(): void {
    const names = [...this.#running.keys()];
    this.#halted.push(...names);
    this.#running.clear();
    this.#drops++;
    // All of them before the first await: one that came back in between would be stopped with its new state.
    for (const name of names) this.#core.guarded(`stop ${name}`, () => this.#defined.get(name)!.stop());
  }
  async stop(): Promise<void> {
    this.halt();
    await Promise.all(this.#halted.splice(0).map((name) => this.#core.bus.release(`service:${name}`).catch(() => undefined)));
  }

  async call(service: string, method: string, payload: unknown): Promise<unknown> {
    const { bus } = this.#core;
    const until = performance.now() + CALL_TIMEOUT_MS;
    for (;;) {
      await this.#pauses.get(service);
      const [holder] = this.#running.has(service) ? [bus.id] : await bus.holders([`service:${service}`]);
      try {
        // A dead one keeps its lease for a while: wait for the next.
        if (holder && bus.peers.includes(holder)) return await bus.call(holder, 'service', { service, method, payload }, CALL_TIMEOUT_MS);
      } catch (e) {
        // Only when the service certainly did not run the method: a call must not count twice.
        if ((e as Error).message !== NOT_HERE) throw e;
      }
      if (performance.now() > until) throw new Error(`service ${service} unavailable`);
      if (!this.#pauses.has(service)) this.#pauses.set(service, new Promise((r) => setTimeout(r, 200)).then(() => this.#pauses.delete(service)));
    }
  }

  // ---- Replicas --------------------------------------------------------------------------------------------------
  topic(name: ReplicaTopic): Map<string, unknown> {
    let map = this.#topics.get(name);
    if (!map) this.#topics.set(name, (map = new Map()));
    return map;
  }
  #apply({ topic, reset, key, value }: Change): void {
    const map = this.topic(topic);
    const notify = (k: string, v: unknown): void => {
      for (const w of this.watchers.get(topic) ?? []) this.#core.guarded(`replica ${topic}`, () => w(k, v));
    };
    if (reset) {
      const before = new Set(map.keys());
      map.clear();
      for (const [k, v] of reset) {
        map.set(k, v);
        before.delete(k);
        notify(k, v);
      }
      for (const k of before) notify(k, undefined);
    } else if (key !== undefined) {
      if (value === undefined) map.delete(key);
      else map.set(key, value);
      notify(key, value);
    }
  }
  #handle(): ServiceHandle {
    const { bus, log } = this.#core;
    const redisKey = (topic: string): string => bus.key(`replica:${topic}`);
    const fail = (e: Error): void => log('warn', 'replica not stored', { error: e.message });
    return {
      reset: <T extends ReplicaTopic>(topic: T, entries: Iterable<readonly [string | number, Replicas[T]]>) => {
        const list = [...entries].map(([k, v]): [string, unknown] => [String(k), v]);
        const batch = bus.valkey.multi().sadd(bus.key('replicas'), topic).del(redisKey(topic));
        for (const [k, v] of list) batch.hset(redisKey(topic), k, serialize(v));
        batch.exec().catch(fail);
        bus.broadcast('replica', { topic, reset: list } satisfies Change);
      },
      publish: (topic, key, value) => {
        const k = String(key);
        (value === undefined ? bus.valkey.hdel(redisKey(topic), k) : bus.valkey.hset(redisKey(topic), k, serialize(value))).catch(fail);
        bus.broadcast('replica', { topic, key: k, value } satisfies Change);
      },
    };
  }
}
