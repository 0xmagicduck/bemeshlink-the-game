import { Redis } from 'ioredis';
import { deserialize, serialize } from 'node:v8';
import type { Config } from './config.ts';
import type { Log } from './log.ts';

type Packet = { k: string; d: unknown; rpc?: number; re?: number; err?: string };
type Handler = (data: never, from: string) => unknown;

/** Keys given to `renew` that this process does not hold any more. */
const RENEW = `local lost = {}
for i, key in ipairs(KEYS) do
  if redis.call('GET', key) == ARGV[1] then redis.call('PEXPIRE', key, ARGV[2]) else lost[#lost + 1] = key end
end
return lost`;
const RELEASE = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;
/** The clock of Valkey is the only one all processes share. */
const HEARTBEAT = `local t = redis.call('TIME')
local now = t[1] * 1000 + math.floor(t[2] / 1000)
redis.call('ZADD', KEYS[1], now + ARGV[2], ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)
return redis.call('ZRANGE', KEYS[1], 0, -1)`;

/**
 * Messages between processes over Valkey pub/sub: one channel per process, everything sent in the same turn of the
 * event loop (a tick, usually) leaves in one publication, or in several when a broadcast comes between direct messages: each
 * process hears both in the order they were sent. Messages to oneself take the same path without the network.
 */
export class Bus {
  readonly id: string;
  readonly valkey: Redis;
  #sub: Redis;
  #prefix: string;
  #leaseMs: number;
  #log: Log;
  #handlers = new Map<string, Handler>();
  /** In the order of departure. A round holds either a broadcast or direct messages, never both. */
  #out: Map<string, Packet[]>[] = [];
  #scheduled = false;
  #calls = new Map<number, { resolve(v: unknown): void; reject(e: Error): void; timer: NodeJS.Timeout }>();
  #nextCall = 1;
  /** Live processes, this one included. */
  peers: readonly string[] = [];
  /** Messages may have been lost, in one direction or the other. */
  #lost = false;
  #left = false;
  #stopped = false;
  /** Valkey answers again after a cut. */
  onLost: () => void = () => undefined;
  /** A message nobody was there to receive: the process is dead, or cut from Valkey. Calls fail by themselves. */
  onUnheard: (to: string, kind: string, data: unknown) => void = () => undefined;

  constructor(config: Config, log: Log) {
    this.id = config.id;
    this.#prefix = config.prefix;
    this.#leaseMs = config.leaseMs;
    this.#log = log;
    this.valkey = new Redis(config.valkeyUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
    this.#sub = new Redis(config.valkeyUrl, { lazyConnect: true });
    // At once: those who come in through it before our next heartbeat would pass for the clients of a dead process.
    this.on<null>('bus.hello', (_d, from) => void (this.peers = [...new Set([...this.peers, from])].toSorted()));
    // At once: until its lease of life ends, the others would go on asking this one.
    this.on<null>('bus.bye', (_d, from) => void (this.peers = this.peers.filter((p) => p !== from)));
    for (const c of [this.valkey, this.#sub]) c.on('error', (e: Error) => log('warn', 'valkey', { error: e.message }));
  }

  key(name: string): string {
    return `${this.#prefix}:${name}`;
  }

  async start(): Promise<void> {
    await Promise.all([this.valkey.connect(), this.#sub.connect()]);
    this.#sub.on('messageBuffer', (_channel: Buffer, message: Buffer) => {
      const [from, packets] = deserialize(message) as [string, Packet[]];
      if (from !== this.id) this.#receive(packets, from);
    });
    await this.#sub.subscribe(this.key(`to:${this.id}`), this.key('to:all'));
    this.#sub.on('close', () => (this.#lost = true));
    await this.heartbeat();
    this.broadcast('bus.hello', null);
  }

  /** The others stop counting on this process, which still has things to tell them. */
  async leave(): Promise<void> {
    this.#left = true;
    await this.valkey.zrem(this.key('procs'), this.id).catch(() => undefined);
    this.broadcast('bus.bye', null);
  }
  async stop(): Promise<void> {
    this.#send();
    this.#stopped = true;
    for (const call of this.#calls.values()) {
      clearTimeout(call.timer);
      call.reject(new Error('stopping'));
    }
    this.#sub.disconnect();
    await this.valkey.quit().catch(() => undefined);
  }

  async heartbeat(): Promise<void> {
    if (this.#left) return;
    this.peers = ((await this.valkey.eval(HEARTBEAT, 1, this.key('procs'), this.id, this.#leaseMs)) as string[]).toSorted();
    if (!this.#lost) return;
    // Nothing is worth doing while we do not hear the others.
    if (this.#sub.status !== 'ready') throw new Error('not listening yet');
    this.#lost = false;
    this.onLost();
  }

  // ---- Leases ---------------------------------------------------------------------------------------------------
  async acquire(name: string): Promise<boolean> {
    return (await this.valkey.set(this.key(name), this.id, 'PX', this.#leaseMs, 'NX')) === 'OK';
  }
  async release(name: string): Promise<void> {
    await this.valkey.eval(RELEASE, 1, this.key(name), this.id);
  }
  /** Extends the leases and returns the names of those that are lost. */
  async renew(names: string[]): Promise<string[]> {
    if (!names.length) return [];
    const lost = (await this.valkey.eval(RENEW, names.length, ...names.map((n) => this.key(n)), this.id, this.#leaseMs)) as string[];
    return lost.map((key) => key.slice(this.#prefix.length + 1));
  }
  /** Current holder of each lease. */
  async holders(names: string[]): Promise<(string | null)[]> {
    return names.length ? this.valkey.mget(names.map((n) => this.key(n))) : [];
  }

  // ---- Messages -------------------------------------------------------------------------------------------------
  /** One handler per kind. What it returns answers a `call`. */
  on<T>(kind: string, handler: (data: T, from: string) => unknown): void {
    if (this.#handlers.has(kind)) throw new Error(`bus message ${kind} already has a handler`);
    this.#handlers.set(kind, handler as Handler);
  }
  send(to: string, kind: string, data: unknown): void {
    this.#queue(to, { k: kind, d: data });
  }
  /** Every process, this one included. */
  broadcast(kind: string, data: unknown): void {
    this.#queue('all', { k: kind, d: data });
  }
  call<T>(to: string, kind: string, data: unknown, timeoutMs = 5000): Promise<T> {
    return new Promise((resolve, reject) => {
      const rpc = this.#nextCall++;
      const timer = setTimeout(() => {
        this.#calls.delete(rpc);
        reject(new Error(`${kind}: no answer from ${to}`));
      }, timeoutMs);
      this.#calls.set(rpc, { resolve: resolve as (v: unknown) => void, reject, timer });
      this.#queue(to, { k: kind, d: data, rpc });
    });
  }

  #queue(to: string, packet: Packet): void {
    let round = this.#out.at(-1);
    if (!round || round.has('all') !== (to === 'all')) this.#out.push((round = new Map()));
    const queue = round.get(to);
    if (queue) queue.push(packet);
    else round.set(to, [packet]);
    if (this.#scheduled) return;
    this.#scheduled = true;
    setImmediate(() => this.#send());
  }
  #send(): void {
    this.#scheduled = false;
    const out = this.#out;
    this.#out = [];
    for (const [to, packets] of out.flatMap((round) => [...round])) {
      if (to !== this.id && !this.#stopped) {
        // Lost if Valkey is away: what matters goes through PostgreSQL.
        this.valkey.publish(this.key(`to:${to}`), serialize([this.id, packets])).then((listeners) => {
          // Dead, or cut from Valkey: whoever waits for an answer may try elsewhere at once.
          if (listeners) return;
          for (const { rpc, k, d } of packets) {
            if (rpc === undefined) this.onUnheard(to, k, d);
            else this.#answered(rpc)?.reject(new Error(`${k}: ${to} is not there`));
          }
        }, (e: Error) => {
          if (!this.#lost) this.#log('warn', 'bus messages lost', { error: e.message });
          this.#lost = true;
        });
      }
      if (to === this.id || to === 'all') this.#receive(packets, this.id);
    }
  }
  #answered(rpc: number): { resolve(v: unknown): void; reject(e: Error): void } | undefined {
    const call = this.#calls.get(rpc);
    this.#calls.delete(rpc);
    clearTimeout(call?.timer);
    return call;
  }
  #receive(packets: Packet[], from: string): void {
    for (const p of packets) {
      if (p.re !== undefined) {
        const call = this.#answered(p.re);
        if (p.err === undefined) call?.resolve(p.d);
        else call?.reject(new Error(p.err));
        continue;
      }
      void this.#handle(p, from);
    }
  }
  async #handle(p: Packet, from: string): Promise<void> {
    let answer: Packet;
    try {
      const handler = this.#handlers.get(p.k);
      if (!handler) throw new Error(`no handler for ${p.k}`);
      // Synchronous handlers run before the next packet is looked at: order is kept.
      const result = handler(p.d as never, from);
      if (p.rpc === undefined) {
        if (result instanceof Promise) await result;
        return;
      }
      answer = { k: '', d: await result, re: p.rpc };
    } catch (e) {
      if (p.rpc === undefined) {
        this.#log('error', 'bus handler failed', { kind: p.k, error: String((e as Error).stack) });
        return;
      }
      answer = { k: '', d: undefined, re: p.rpc, err: (e as Error).message };
    }
    this.#queue(from, answer);
  }
}
