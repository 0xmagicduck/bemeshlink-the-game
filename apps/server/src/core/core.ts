import {
  type ClientMessageName, type Effects, type Mail, type MailTarget, type Pos, type Questions, type Rng, type ServerEvents, type ServerMessageName, type ServerMessages, type Vec, type Weather, type ZoneTerrain,
  Writer, container, rngFrom, serverProtocol, weatherAt, zoneIdAt,
} from '@bml/shared';
import { randomInt } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { Pool } from 'pg';
import type { Entity, Guards, Player, Session, Spawn, TextParams, Veto, Zone } from './api.ts';
import { Bus } from './bus.ts';
import { Clock, TICK_MS } from './clock.ts';
import type { Config } from './config.ts';
import { Ids, migrate, openDb } from './db.ts';
import { Gateway } from './gateway.ts';
import { Http } from './http.ts';
import { Inventory, checkStack } from './inventory.ts';
import { type Log, makeLog } from './log.ts';
import { Mailbox } from './mailbox.ts';
import { Persistence } from './persist.ts';
import { Players, SETTLE_MS } from './players.ts';
import { Riding } from './riding.ts';
import { Services } from './services.ts';
import { Ent, World } from './world.ts';
import { Zones } from './zones.ts';

/** Kinds saved with their zone unless the caller says otherwise. */
const PERSISTENT = new Set(['structure', 'item', 'corpse', 'vehicle', 'animal']);

/** Terrains kept for `readTerrain`, 0.8 MB each. */
const READ_CACHE = 16;

const RESTART_PAUSE_MS = 1000;
/** Ten minutes. */
const TICKS_KEPT = 6000;
/** Node counts it in every delay it reports. */
const LOOP_SAMPLE_MS = 1;

type AnyHandler<A extends unknown[]> = (...args: A) => unknown;
/** What the modules registered. */
class Hooks {
  intents = new Map<string, { handler: AnyHandler<[Player, never]>; dead: boolean }>();
  uses = new Map<string, { order: number; handler: (player: Player, data: never) => boolean }[]>();
  sessions = new Map<ClientMessageName, AnyHandler<[Session, never]>>();
  commands = new Map<string, { test: boolean; role?: 'moderator'; handler: (session: Session, args: string[]) => string[] | void | Promise<string[] | void> }>();
  systems: { order: number; run: (now: number, dt: number) => void; name: string }[] = [];
  terrain: ((zone: number, level: number, terrain: ZoneTerrain) => void | Promise<void>)[] = [];
  zonePreload: ((zone: number) => Promise<void>)[] = [];
  zoneLoad: ((zone: Zone, elapsed: number) => void)[] = [];
  level: ((zone: Zone, level: number, terrain: ZoneTerrain) => void)[] = [];
  zoneUnload: ((zone: Zone) => void)[] = [];
  effects = new Map<keyof Effects, AnyHandler<[Entity, never]>[]>();
  answers = new Map<keyof Questions, (about: never) => unknown>();
  guards = new Map<keyof Guards, AnyHandler<never[]>[]>();
  events = new Map<keyof ServerEvents, AnyHandler<[never]>[]>();
  lastEvents = new Map<keyof ServerEvents, AnyHandler<[never]>[]>();
  mail = new Map<keyof Mail, AnyHandler<[MailTarget, never]>>();
  text: ((text: string) => string)[] = [];
  weather: ((weather: Weather, pos: Vec, now: number) => Weather)[] = [];
  gauges = new Map<string, () => number>();
  reset: (() => void)[] = [];
}

/** One server process: gateway, zone host and service host. */
export class Core {
  readonly config: Config;
  readonly log: Log;
  readonly db: Pool;
  readonly bus: Bus;
  readonly ids: Ids;
  readonly clock = new Clock();
  readonly world = new World();
  readonly hooks = new Hooks();
  /** From the system: a generator with a small state is guessed from a few draws seen in game. */
  readonly rng: Rng = rngFrom(() => randomInt(2 ** 32) / 2 ** 32);
  readonly persistence: Persistence;
  readonly zones: Zones;
  readonly players: Players;
  readonly riding: Riding;
  readonly services: Services;
  readonly mailbox: Mailbox;
  readonly inventory: Inventory;
  readonly gateway: Gateway;
  readonly http: Http;
  terrainSource: (zone: number, level: number) => Promise<ZoneTerrain> | ZoneTerrain = () => {
    throw new Error('no terrain generator: ctx.terrain.provide was never called');
  };
  stopping = false;
  #restarting = false;
  /** Saving for the last time before everything in memory goes: nothing new may be taken. */
  get leaving(): boolean {
    return this.stopping || this.#restarting;
  }
  tick = 0;
  /** Of the last ticks: what each took, and the longest time anything else (messages, a save, a zone being made) held the event loop since the one before. */
  readonly ticks = { ms: [] as number[], blocked: [] as number[] };
  #loopDelay = monitorEventLoopDelay({ resolution: LOOP_SAMPLE_MS });
  /** What a stall that began right after the last tick cost. */
  #afterTick = 0;
  #forcedWeather: Weather | null = null;
  #frames = new Map<string, [number, Uint8Array, boolean][]>();
  #framesScheduled = false;
  #loop: NodeJS.Timeout | undefined;
  #flushing = false;
  #flushedAt = 0;

  constructor(config: Config) {
    this.config = config;
    this.log = makeLog(config.id);
    this.db = openDb(config.databaseUrl);
    this.db.on('error', (e) => this.log('warn', 'postgres', { error: e.message }));
    this.bus = new Bus(config, this.log);
    this.bus.onLost = () => void this.restart('messages lost');
    this.ids = new Ids(this.db);
    this.persistence = new Persistence(this.db, this.world, this.log, this.clock.now);
    this.persistence.onFenced = (e) => this.reset(e.message);
    this.services = new Services(this);
    this.persistence.services = this.services.running;
    this.zones = new Zones(this);
    this.players = new Players(this);
    this.riding = new Riding(this);
    this.mailbox = new Mailbox(this);
    this.inventory = new Inventory(this);
    this.gateway = new Gateway(this);
    this.http = new Http(this);
    this.bus.on<{ game: number; real: number; scale: number }>('clock', (setting) => {
      this.clock.set(setting);
      for (const p of this.world.players.values()) this.send(p.id, 'clock', { now: this.clock.now(), scale: this.clock.scale });
    });
    this.bus.on<Weather | null>('core.weather', (w) => (this.#forcedWeather = w));
  }

  // ---- Life -------------------------------------------------------------------------------------------------------
  async start(setup: (core: Core) => Promise<void>): Promise<number> {
    const applied = await migrate(this.db);
    if (applied.length) this.log('info', 'migrations applied', { applied });
    await this.ids.start();
    await this.bus.start();
    const clock = this.config.testMode ? await this.bus.valkey.get(this.bus.key('clock')) : null;
    if (clock) this.clock.set(JSON.parse(clock));
    await setup(this);
    this.hooks.systems.sort((a, b) => a.order - b.order);
    await this.services.start();
    // `stop` came first, and found nothing to save.
    if (this.stopping) throw new Error('stopped before it was ready');
    this.bus.broadcast('player.presence?', null);
    this.zones.start();
    this.gateway.start();
    this.#flushedAt = performance.now();
    this.#loopDelay.enable();
    this.#schedule(performance.now() + TICK_MS);
    const port = await this.http.listen();
    this.log('info', 'listening', { port });
    return port;
  }

  /** Saves everything and gives every lease back: another process can take over at once. Rejects, at the very end, if the last seconds could not be saved. Asked twice, it ends once. */
  stop(): Promise<void> {
    return (this.#stopped ??= this.#stop());
  }
  #stopped: Promise<void> | undefined;
  async #stop(): Promise<void> {
    this.stopping = true;
    clearTimeout(this.#loop);
    this.#loopDelay.disable();
    this.gateway.stop();
    this.zones.stop();
    for (const z of this.world.zones.values()) for (const hook of this.hooks.zoneUnload) this.guarded('zone unload', () => hook(z));
    const leaving = [...this.world.players.values()].filter((p) => !p.frozen);
    const close = (): void => {
      this.world.clear();
      this.services.halt();
    };
    // With the last copy: nothing that still arrives may act on what is already saved.
    const saved = this.#loop ? this.persistence.commit(leaving.map((entity) => ({ entity, owner: null })), close) : Promise.resolve(close());
    const failure = await Promise.race([saved, new Promise((_, reject) => setTimeout(() => reject(new Error('shutdown flush timed out')), 10_000).unref())]).then(() => undefined, (e: Error) => e);
    if (failure) this.log('error', 'last flush failed', { error: failure.message });
    await this.players.settled();
    await this.bus.leave();
    await Promise.all([this.services.stop(), this.zones.releaseAll()]);
    // Those connected through another process play on, without waiting for it to notice.
    this.players.sendBack(leaving);
    // What is on its way to them still goes through here.
    if (leaving.length) await new Promise((done) => setTimeout(done, SETTLE_MS));
    await this.bus.stop();
    await this.http.close();
    const closed = this.db.end();
    // The last transaction may still hold its connection: no use waiting for it.
    if (failure) throw failure;
    await closed;
  }

  /**
   * Another process owns something we thought was ours, so nothing in memory can be trusted: a chest and the bag
   * beside it may come from two versions of the world. Forget everything and start again from PostgreSQL. The
   * sockets stay.
   */
  reset(why: string): void {
    if (this.stopping) return;
    this.log('error', 'state dropped', { why });
    const players = this.players.dropAll();
    this.persistence.forget();
    this.#clear();
    // Both stop using their leases at once; only the giving back takes time.
    void Promise.all([this.services.stop(), this.zones.releaseAll()]).then(() => {
      for (const { player, gateway } of players) this.bus.send(gateway, 'session.reenter', player);
    });
  }

  /**
   * Leases or messages were lost, but PostgreSQL may still take us for the owner: save first, then start again like `reset`.
   * If somebody has taken over, the save is refused, and only the last seconds are lost.
   */
  async restart(why: string): Promise<void> {
    if (this.leaving) return;
    this.#restarting = true;
    this.log('warn', 'starting again', { why });
    const inside = [...this.world.players.values()].filter((p) => !p.frozen);
    try {
      await this.persistence.commit([], () => {
        this.#clear();
        this.services.halt();
      });
      // Written, or dropped by `reset`, which has then done the rest.
      await Promise.all([this.services.stop(), this.zones.releaseAll()]);
      // When Valkey has restarted, it has forgotten everyone: the others need a moment to save too, before anybody takes their zones.
      await new Promise((done) => setTimeout(done, RESTART_PAUSE_MS));
    } catch (e) {
      this.log('error', 'not saved before starting again', { error: (e as Error).message });
    } finally {
      this.#restarting = false;
      this.players.sendBack(inside);
      this.gateway.refresh();
      this.bus.broadcast('player.presence?', null);
      this.detached('replicas', this.services.start());
    }
  }
  #clear(): void {
    this.mailbox.forget();
    this.inventory.forget();
    this.world.clear();
    for (const hook of this.hooks.reset) this.guarded('reset', hook);
  }

  // ---- Simulation --------------------------------------------------------------------------------------------------
  #schedule(next: number): void {
    // In two steps: timers that fall due together, after a stall, run in any order, and the one of Node that measures it has to be first.
    this.#loop = setTimeout(() => setImmediate(() => {
      if (this.stopping) return;
      const started = performance.now();
      this.#step();
      this.ticks.ms.push(performance.now() - started);
      // Without the tick itself, which Node has not counted yet and forgets here: it is measured above, and would hide the rest.
      // Nor does it know of a stall that began just before a tick was due: what that one cost is how late the tick starts.
      this.ticks.blocked.push(Math.max(this.#loopDelay.max / 1e6 - LOOP_SAMPLE_MS, started - next, this.#afterTick, 0));
      this.#loopDelay.reset();
      // Once reset, Node measures from its next sample on: what stalls before it is seen by this timer alone.
      this.#afterTick = 0;
      const ended = performance.now();
      setTimeout(() => void (this.#afterTick = performance.now() - ended - 2 * LOOP_SAMPLE_MS), 2 * LOOP_SAMPLE_MS);
      if (this.ticks.ms.length > TICKS_KEPT) for (const list of Object.values(this.ticks)) list.shift();
      // After a long stall the missed ticks are dropped: catching up would only prolong it.
      if (!this.stopping) this.#schedule(Math.max(next + TICK_MS, performance.now() - TICK_MS));
    }), Math.max(next - performance.now(), 0));
  }
  #step(): void {
    const now = this.clock.now();
    const dt = TICK_MS * this.clock.scale;
    this.tick++;
    this.players.move(now);
    for (const s of this.hooks.systems) this.guarded(s.name, () => s.run(now, dt));
    this.services.tick(now);
    this.guarded('inventory', () => this.inventory.publish());
    if (this.tick % 50 === 0) this.guarded('expire', () => this.inventory.expire(now));
    this.players.publish(this.tick, now);
    this.guarded('border', () => this.zones.publish(this.tick));
    this.world.endTick();
    if (this.tick % 10 === 0) {
      this.players.forgetDead(this.bus.peers);
      this.gateway.rescue();
    }
    if (performance.now() - this.#flushedAt >= this.config.flushMs && !this.#flushing) {
      this.#flushing = true;
      this.#flushedAt = performance.now();
      void (this.persistence.pending ? this.persistence.retry() : this.persistence.flush())
        .then(() => this.mailbox.poll())
        .catch(() => undefined)
        .finally(() => (this.#flushing = false));
    }
  }

  /** A module that fails must not take the others with it. */
  guarded(what: string, run: () => unknown): void {
    const report = (e: unknown): void => this.log('error', 'module failed', { what, error: String((e as Error).stack) });
    try {
      const result = run();
      if (result instanceof Promise) result.catch(report);
    } catch (e) {
      report(e);
    }
  }
  detached(what: string, work: Promise<unknown>): void {
    work.catch((e: Error) => this.log('warn', `${what} failed`, { error: e.message }));
  }

  // ---- Services to the modules --------------------------------------------------------------------------------------
  /** A private, writable copy: the generator may keep its own. */
  async terrain(zone: number, level: number): Promise<ZoneTerrain> {
    const t = await this.terrainSource(zone, level);
    const copy = { ground: t.ground.slice(), objects: t.objects.slice(), biomes: t.biomes.slice(), pois: [...t.pois] };
    for (const shape of this.hooks.terrain) await shape(zone, level, copy);
    return copy;
  }
  #read = new Map<string, Promise<ZoneTerrain>>();
  /** The last few places asked about: whoever looks for a cave asks about the same zones again. */
  readTerrain(zone: number, level: number): Promise<ZoneTerrain> {
    const key = `${zone}:${level}`;
    const terrain = this.#read.get(key) ?? this.terrain(zone, level);
    this.#read.delete(key);
    this.#read.set(key, terrain);
    if (this.#read.size > READ_CACHE) this.#read.delete(this.#read.keys().next().value!);
    terrain.catch(() => this.#read.delete(key));
    return terrain;
  }
  zoneAt = (pos: Vec): number => zoneIdAt(pos.x, pos.y);
  spawn(what: Spawn, lot: string, data?: object): Ent | undefined {
    const { world } = this;
    if (!world.zones.has(zoneIdAt(what.pos.x, what.pos.y))) return undefined;
    const e = new Ent(this.ids.next(), what.kind, what.def, what.pos, what.comps ?? {});
    e.persistent = what.persistent ?? PERSISTENT.has(what.kind);
    if (data) e.data[lot] = data;
    for (const c of what.containers ?? []) {
      const box = { id: this.ids.next(), kind: c.kind, owner: e.id, slots: typeof c.slots === 'number' ? Array.from({ length: c.slots }, () => undefined) : [...c.slots] };
      for (const s of box.slots) if (s) checkStack(s);
      // One the protocol cannot carry would be saved, and never open.
      container.write(new Writer(), box);
      e.containers.push(box);
    }
    world.add(e);
    world.set(e, e.comps);
    if (e.persistent) for (const c of e.containers) world.dirtyContainers.add(c);
    return e;
  }
  emit<K extends keyof ServerEvents>(name: K, data: ServerEvents[K]): void {
    for (const handler of [...(this.hooks.events.get(name) ?? []), ...(this.hooks.lastEvents.get(name) ?? [])]) this.guarded(`event ${name}`, () => handler(data as never));
  }
  allowed<K extends keyof Guards>(name: K, ...args: Guards[K]): Veto {
    for (const check of this.hooks.guards.get(name) ?? []) {
      const veto = check(...(args as unknown as never[])) as Veto;
      if (veto) return veto;
    }
    return undefined;
  }
  weatherNow(pos: Pos, now = this.clock.now()): Weather {
    // The same temperature all year round, and no sky.
    if (pos.level < 0) return { kind: 'clear', intensity: 0, wind: 0, windDir: 0, celsius: 11 };
    if (this.#forcedWeather) return this.#forcedWeather;
    return this.hooks.weather.reduce((w, change) => change(w, pos, now), weatherAt(now, pos.x, pos.y));
  }

  // ---- To the clients ------------------------------------------------------------------------------------------------
  readonly outbox = {
    snapshot: (gateway: string, player: number, body: Uint8Array): void => {
      const bytes = new Uint8Array(body.length + 1);
      bytes[0] = serverProtocol.id('snapshot');
      bytes.set(body, 1);
      this.#post(gateway, [player, bytes, true]);
    },
  };
  #post(gateway: string, frame: [number, Uint8Array, boolean]): void {
    const list = this.#frames.get(gateway);
    if (list) list.push(frame);
    else this.#frames.set(gateway, [frame]);
    if (this.#framesScheduled) return;
    this.#framesScheduled = true;
    // Everything a tick produces for one gateway leaves together.
    queueMicrotask(() => {
      this.#framesScheduled = false;
      for (const [to, frames] of this.#frames) this.bus.send(to, 'gate.frames', frames);
      this.#frames.clear();
    });
  }
  send<K extends ServerMessageName>(player: number, name: K, data: ServerMessages[K]): boolean {
    const gateway = this.world.players.get(player)?.gateway ?? this.players.directory.get(player)?.gateway;
    if (gateway) this.#post(gateway, [player, serverProtocol.encode(name, data), false]);
    return gateway !== undefined;
  }
  toast(player: number, level: ServerMessages['toast']['level'], key: string, params: TextParams = {}): void {
    this.send(player, 'toast', { level, text: textOf(key, params) });
  }
}

export const textOf = (key: string, params: TextParams = {}): ServerMessages['toast']['text'] => ({
  key,
  params: Object.entries(params).map(([k, v]) => ({ key: k, value: typeof v === 'number' ? { t: 'number', v } : typeof v === 'string' ? { t: 'text', v } : v })),
});
