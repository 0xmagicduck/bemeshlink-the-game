import {
  type ClientMessage, type Components, type Effects, FLAG, GEAR_SLOTS, type ItemStack, MOVE_STEP_MS, type PartialComponents, type Vec, WALK_SPEED, type Weather, clampY, indexInChunk,
  indexInZone, CHUNK_AREA, CHUNK_TILES, ZONE_CHUNKS, chunkOf, chunkOrigin, distance, stepMovement, wrapX, zoneIdAt,
} from '@bml/shared';
import type { Core } from './core.ts';
import { TICK_MS } from './clock.ts';
import { writeSnapshot } from './interest.ts';
import { type Box, PlayerEnt, chunksAround } from './world.ts';
import { VIEW_CHUNKS } from './zones.ts';

const STEPS_PER_TICK = TICK_MS / MOVE_STEP_MS;
/** Steps one may catch up after a network hiccup. */
const MOVE_BURST = 10;
const CHUNKS_PER_TICK = 6;
const ADOPT_TIMEOUT_MS = 3000;
/** Entities are shown one chunk around: wider than any screen, and the limit of what a client may know. */
export const SIGHT_CHUNKS = 1;
const START_BAG = 24;
const HOTBAR = 8;

type Waiting = { t: 'intent'; m: ClientMessage } | { t: 'effect'; name: keyof Effects; payload: unknown };
/** Everything a player is, when he changes process. */
type Travel = {
  id: number; name: string; account: number; epoch: number; gateway: string | undefined; comps: PartialComponents; data: Record<string, object>; containers: Box[];
  speeds: [string, number][]; moves: PlayerEnt['moves']; moveBudget: number; seq: number; detachedAt: number; lingerUntil: number; waiting: Waiting[];
};
export type Presence = { player: number; gateway?: string; host?: string };

/** Players of the zones of this process: arrival, movement, view, departure and change of process. */
export class Players {
  #core: Core;
  /** Where every connected player is, in the whole game. Never shown to anyone. */
  // shortcut: broadcast to every process; a lookup in Valkey when players count in the tens of thousands.
  directory = new Map<number, Presence>();
  #entering = new Map<number, Promise<void>>();
  /** What reached a player while he was changing process. */
  #waiting = new Map<number, Waiting[]>();
  #sky = new Map<number, string>();

  constructor(core: Core) {
    this.#core = core;
    const { bus, world } = core;
    bus.on<Presence>('player.presence', (p) => {
      if (p.host) this.directory.set(p.player, p);
      else this.directory.delete(p.player);
    });
    bus.on<null>('player.presence?', (_d, from) => {
      for (const p of world.players.values()) bus.send(from, 'player.presence', this.#presence(p));
    });
    bus.on<{ player: number; gateway: string }>('player.enter', ({ player, gateway }) => this.#enter(player, gateway));
    bus.on<{ player: number; gateway: string }>('player.attach', ({ player, gateway }) => this.#attachById(player, gateway));
    bus.on<number>('player.detach', (id, from) => this.#detach(id, from));
    bus.on<number>('player.evict', (id) => this.#evictLocal(id));
    bus.on<[number, ClientMessage, number]>('player.intent', ([id, message, hops]) => this.intent(id, message, hops));
    bus.on<[number, keyof Effects, unknown, number]>('entity.effect', ([id, name, payload, hops]) => this.effect(id, name, payload, hops));
    bus.on<Travel>('player.adopt', (state) => this.#adopt(state));
  }

  #presence = (p: PlayerEnt): Presence => ({ player: p.id, host: this.#core.config.id, ...(p.gateway && { gateway: p.gateway }) });
  #announce(p: PlayerEnt): void {
    // In the channel of the gateway, so before the first snapshot.
    if (p.gateway) this.#core.bus.send(p.gateway, 'gate.route', p.id);
    const presence = this.#presence(p);
    this.directory.set(p.id, presence);
    this.#core.bus.broadcast('player.presence', presence);
  }
  #announceGone(id: number): void {
    this.directory.delete(id);
    this.#core.bus.broadcast('player.presence', { player: id });
  }

  // ---- Arrival ---------------------------------------------------------------------------------------------------
  /** Asked by a gateway, to the process that holds the zone where the player stands. */
  #enter(id: number, gateway: string): Promise<void> {
    const running = this.#entering.get(id);
    if (running) return running.then(() => void this.#attachById(id, gateway));
    const enter = this.#load(id, gateway).finally(() => this.#entering.delete(id));
    this.#entering.set(id, enter);
    return enter;
  }
  async #load(id: number, gateway: string): Promise<void> {
    const { db, world, config, clock, mailbox, zones } = this.#core;
    if (this.#attachById(id, gateway)) return;
    const { rows: places } = await db.query<{ x: number; y: number }>('SELECT x, y FROM players WHERE id = $1', [id]);
    // The lease may be ours and the zone still loading.
    if (places[0]) await zones.ensure(zoneIdAt(places[0].x, places[0].y));
    const { rows } = await db.query<{ name: string; account_id: number; x: number; y: number; epoch: number; comps: PartialComponents; data: Record<string, object> }>(
      'UPDATE players SET epoch = epoch + 1, owner = $2 WHERE id = $1 RETURNING name, account_id, x, y, epoch, comps, data',
      [id, config.id],
    );
    const row = rows[0];
    if (!row) throw new Error('unknown player');
    const boxes = await db.query<{ id: number; kind: Box['kind']; slots: (ItemStack | null)[] }>("SELECT id, kind, slots FROM containers WHERE owner_kind = 'player' AND owner_id = $1 ORDER BY id", [String(id)]);
    if (!world.zones.has(zoneIdAt(row.x, row.y))) throw new Error('not simulated here');
    const p = new PlayerEnt(id, 'player', 0, this.#freeSpot({ x: row.x, y: row.y }), row.comps);
    p.name = row.name;
    p.account = row.account_id;
    p.epoch = row.epoch;
    p.data = row.data;
    p.containers = boxes.rows.map((c) => ({ id: c.id, kind: c.kind, owner: id, slots: c.slots.map((s) => s ?? undefined) }));
    const firstTime = !p.containers.length;
    world.add(p);
    const defaults: Partial<Components> = { dir: 64, flags: 0, look: { body: 0, skin: 0, hair: 0, hairTint: 0, top: 0, bottom: 0 }, hp: { now: 100, max: 100 }, held: 0, gear: [] };
    world.set(p, { ...defaults, ...p.comps, name: p.name, flags: (p.comps.flags ?? 0) & ~FLAG.offline });
    if (firstTime) {
      const { inventory } = this.#core;
      inventory.resize(p, 'bag', START_BAG);
      inventory.resize(p, 'hotbar', HOTBAR);
      inventory.resize(p, 'gear', GEAR_SLOTS.length);
    }
    p.lingerUntil = clock.now();
    this.#core.emit('player.entered', { player: id, firstTime });
    this.#attach(p, gateway);
    void mailbox.poll();
  }
  #freeSpot(pos: Vec): Vec {
    const { world } = this.#core;
    for (let r = 0; r < 24; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = Math.floor(wrapX(pos.x + dx));
          const y = Math.floor(clampY(pos.y + dy));
          if (world.zones.has(zoneIdAt(x, y)) && !world.blocked(x, y)) return r === 0 ? pos : { x: x + 0.5, y: y + 0.5 };
        }
      }
    }
    return pos;
  }
  /** False if the avatar is not here. */
  #attachById(id: number, gateway: string): boolean {
    const p = this.#core.world.players.get(id);
    if (!p || p.frozen) return false;
    this.#attach(p, gateway);
    return true;
  }
  #attach(p: PlayerEnt, gateway: string): void {
    const { bus, config, clock, world } = this.#core;
    if (p.gateway && p.gateway !== gateway) bus.send(p.gateway, 'session.replaced', p.id);
    p.gateway = gateway;
    p.sentChunks.clear();
    p.reset = true;
    p.seq = 0;
    p.ackedSeq = -1;
    p.moves = [];
    p.open.clear();
    this.#sky.delete(p.id);
    world.set(p, { flags: (p.comps.flags ?? 0) & ~FLAG.offline });
    this.#announce(p);
    this.#core.send(p.id, 'welcome', { player: p.id, name: p.name, pos: p.pos, seed: config.seed, now: clock.now(), scale: clock.scale });
    this.#core.inventory.sendAll(p);
    this.#core.emit('player.connected', { player: p.id });
  }
  #detach(id: number, gateway: string): void {
    const p = this.#core.world.players.get(id);
    if (!p || p.gateway !== gateway) return;
    p.gateway = undefined;
    p.detachedAt = this.#core.clock.now();
    p.moves = [];
    this.#core.world.set(p, { flags: (p.comps.flags ?? 0) | FLAG.offline });
    this.#announce(p);
  }

  // ---- Departure --------------------------------------------------------------------------------------------------
  /** Saves, forgets, and only then tells the others: until then, nobody must load the old state. */
  async #leave(p: PlayerEnt): Promise<void> {
    if (p.frozen) return;
    p.frozen = true;
    this.#core.emit('player.left', { player: p.id });
    await this.#core.persistence.commit([{ player: p, owner: null }], () => this.#core.world.forget(p));
    this.#announceGone(p.id);
  }
  async #evictLocal(id: number): Promise<void> {
    const p = this.#core.world.players.get(id);
    if (!p) return;
    await this.#leave(p);
  }
  async evict(id: number): Promise<void> {
    const host = this.directory.get(id)?.host;
    if (host) await this.#core.bus.call(host, 'player.evict', id);
  }

  async teleport(p: PlayerEnt, to: Vec): Promise<void> {
    const { world, bus } = this.#core;
    const pos = { x: wrapX(to.x), y: clampY(to.y) };
    if (world.zones.has(zoneIdAt(pos.x, pos.y))) {
      world.place(p, this.#freeSpot(pos));
      p.reset = true;
      p.moves = [];
      return;
    }
    world.place(p, pos);
    const { gateway } = p;
    await this.#leave(p);
    if (gateway) bus.send(gateway, 'session.reenter', p.id);
  }

  // ---- Change of process ---------------------------------------------------------------------------------------
  async #handoff(p: PlayerEnt, target: string): Promise<void> {
    const { world, persistence, bus, log } = this.#core;
    p.frozen = true;
    this.#waiting.set(p.id, []);
    // Taken with the copy that goes to PostgreSQL: the target receives exactly what is saved.
    let state!: Omit<Travel, 'waiting' | 'moves'>;
    await persistence.commit([{ player: p, owner: target }], () => {
      state = {
        id: p.id, name: p.name, account: p.account, epoch: p.epoch + 1, gateway: p.gateway, comps: structuredClone(p.comps), data: structuredClone(p.data), containers: structuredClone(p.containers),
        speeds: [...p.speeds], moveBudget: p.moveBudget, seq: p.seq, detachedAt: p.detachedAt, lingerUntil: p.lingerUntil,
      };
    });
    const waiting = this.#waiting.get(p.id) ?? [];
    this.#waiting.delete(p.id);
    // He may have disconnected in the meantime.
    const { gateway, moves } = p;
    world.toGhost(p, target);
    // From now on, whatever still arrives here is forwarded.
    this.directory.set(p.id, { player: p.id, host: target, ...(gateway && { gateway }) });
    try {
      await bus.call(target, 'player.adopt', { ...state, gateway, moves, waiting } satisfies Travel, ADOPT_TIMEOUT_MS);
    } catch (e) {
      // Everything is in PostgreSQL: the player starts again from there. If the target wakes up late, its epoch is stale.
      log('warn', 'handoff not acknowledged', { error: (e as Error).message });
      world.dropGhost(p.id, target);
      this.#announceGone(p.id);
      if (gateway) bus.send(gateway, 'session.reenter', p.id);
    }
  }
  /** Synchronous: between two messages the player is either there or not. */
  #adopt(s: Travel): void {
    const { world } = this.#core;
    const pos = s.comps.pos!;
    if (!world.zones.has(zoneIdAt(pos.x, pos.y))) throw new Error('zone not simulated here');
    const ghost = world.entities.get(s.id);
    if (ghost) world.forget(ghost);
    const p = new PlayerEnt(s.id, 'player', 0, pos, s.comps);
    Object.assign(p, { name: s.name, account: s.account, epoch: s.epoch, gateway: s.gateway, data: s.data, containers: s.containers, speeds: new Map(s.speeds), moves: s.moves, moveBudget: s.moveBudget, seq: s.seq, detachedAt: s.detachedAt, lingerUntil: s.lingerUntil });
    world.add(p);
    this.#announce(p);
    for (const w of s.waiting) {
      if (w.t === 'intent') this.intent(p.id, w.m, 0);
      else this.effect(p.id, w.name, w.payload, 0);
    }
  }

  // ---- Inputs ----------------------------------------------------------------------------------------------------
  /** An intent from a gateway. If the player has just left, it follows him. */
  intent(id: number, m: ClientMessage, hops: number): void {
    const { world, bus, config, hooks } = this.#core;
    const p = world.players.get(id);
    if (!p) {
      const host = this.directory.get(id)?.host;
      if (host && host !== config.id && hops < 3) bus.send(host, 'player.intent', [id, m, hops + 1]);
      return;
    }
    if (m.name === 'move') {
      // A flood only delays its author: the surplus is dropped, and acknowledged with the next ones.
      if (p.moves.length < MOVE_BURST * 2) p.moves.push(m.data);
      return;
    }
    if (p.frozen) return void this.#waiting.get(id)?.push({ t: 'intent', m });
    const entry = hooks.intents.get(m.name);
    if (!entry) return;
    if ((p.comps.flags ?? 0) & FLAG.dead && !entry.dead) return;
    this.#core.guarded(`intent ${m.name}`, () => entry.handler(p, m.data as never));
  }

  effect(id: number, name: keyof Effects, payload: unknown, hops = 0): void {
    const { world, bus, hooks } = this.#core;
    const e = world.entities.get(id);
    const host = e?.ghost ? e.home : e ? undefined : this.directory.get(id)?.host;
    if (e && !e.ghost) {
      if (e instanceof PlayerEnt && e.frozen) return void this.#waiting.get(id)?.push({ t: 'effect', name, payload });
      for (const handler of hooks.effects.get(name) ?? []) this.#core.guarded(`effect ${name}`, () => handler(e, payload as never));
    } else if (host && hops < 3) bus.send(host, 'entity.effect', [id, name, payload, hops + 1]);
  }

  // ---- Tick ------------------------------------------------------------------------------------------------------
  move(now: number): void {
    const { world, config, clock } = this.#core;
    for (const p of world.players.values()) {
      if (p.frozen) continue;
      p.moveBudget = Math.min(p.moveBudget + STEPS_PER_TICK, MOVE_BURST);
      const stuck = ((p.comps.flags ?? 0) & (FLAG.dead | FLAG.stunned | FLAG.sleeping)) !== 0;
      let { pos } = p;
      let dir = p.comps.dir ?? 0;
      while (p.moves.length && p.moveBudget >= 1) {
        const m = p.moves.shift()!;
        p.moveBudget--;
        p.seq = Math.max(p.seq, m.seq);
        if (stuck || (!m.dx && !m.dy)) continue;
        pos = stepMovement(pos, m, WALK_SPEED * p.speedFactor, world.blocked);
        dir = Math.round((Math.atan2(m.dy, m.dx) / (2 * Math.PI)) * 256) & 255;
      }
      if (dir !== p.comps.dir) world.set(p, { dir });
      if (pos.x !== p.pos.x || pos.y !== p.pos.y) {
        world.place(p, pos);
        const zone = zoneIdAt(pos.x, pos.y);
        if (!world.zones.has(zone)) {
          const target = world.foreign.get(zone)?.proc;
          if (target) this.#core.detached('handoff', this.#handoff(p, target));
        }
      }
      if (!p.online && now >= Math.max(p.lingerUntil, p.detachedAt + config.lingerMs * clock.scale)) this.#core.detached('leave', this.#leave(p));
    }
  }

  /** End of tick: what each connected player sees. */
  publish(tick: number, now: number): void {
    const { world } = this.#core;
    for (const p of world.players.values()) {
      if (!p.gateway || p.frozen) continue;
      this.#terrain(p);
      if (tick % 10 === p.id % 10) this.#weather(p, now);
      const moved = p.seq !== p.ackedSeq || p.reset;
      const bytes = writeSnapshot(world, tick, {
        known: p.known,
        chunks: chunksAround(p.pos, SIGHT_CHUNKS),
        reset: p.reset,
        ghosts: true,
        ...(moved && { self: { seq: p.seq, pos: p.pos, speed: WALK_SPEED * p.speedFactor } }),
      });
      p.reset = false;
      p.ackedSeq = p.seq;
      if (bytes) this.#core.outbox.snapshot(p.gateway, p.id, bytes);
    }
  }
  #terrain(p: PlayerEnt): void {
    const { world } = this.#core;
    for (const [chunk, changes] of world.tileEvents) {
      if (!p.sentChunks.has(chunk)) continue;
      const list = changes.map((t) => {
        const o = world.tile(t.x, t.y);
        return { at: indexInChunk(t.x, t.y), ground: o?.ground ?? 0, object: o?.object ?? 0 };
      });
      for (let i = 0; i < list.length; i += 1024) this.#core.send(p.id, 'tiles', { chunk, changes: list.slice(i, i + 1024) });
    }
    const wanted = chunksAround(p.pos, VIEW_CHUNKS);
    const missing = wanted.filter((c) => !p.sentChunks.has(c));
    if (missing.length) {
      const near = (c: number): number => {
        const o = chunkOrigin(c);
        return distance(p.pos, { x: o.x + CHUNK_TILES / 2, y: o.y + CHUNK_TILES / 2 });
      };
      let left = CHUNKS_PER_TICK;
      for (const chunk of missing.toSorted((a, b) => near(a) - near(b))) {
        const data = this.#chunk(chunk);
        if (!data) continue;
        this.#core.send(p.id, 'chunk', data);
        p.sentChunks.add(chunk);
        if (--left === 0) break;
      }
    }
    if (p.sentChunks.size > (VIEW_CHUNKS * 2 + 3) ** 2) {
      const keep = new Set(chunksAround(p.pos, VIEW_CHUNKS + 1));
      const chunks = [...p.sentChunks].filter((c) => !keep.has(c));
      for (const c of chunks) p.sentChunks.delete(c);
      for (let i = 0; i < chunks.length; i += 256) this.#core.send(p.id, 'chunk.drop', { chunks: chunks.slice(i, i + 256) });
    }
  }
  #chunk(chunk: number): { chunk: number; biome: number; ground: Uint8Array; objects: Uint16Array } | undefined {
    const { world } = this.#core;
    const o = chunkOrigin(chunk);
    const t = world.terrainAt(o.x, o.y);
    if (!t) return undefined;
    const ground = new Uint8Array(CHUNK_AREA);
    const objects = new Uint16Array(CHUNK_AREA);
    for (let y = 0; y < CHUNK_TILES; y++) {
      const from = indexInZone(o.x, o.y + y);
      ground.set(t.ground.subarray(from, from + CHUNK_TILES), y * CHUNK_TILES);
      objects.set(t.objects.subarray(from, from + CHUNK_TILES), y * CHUNK_TILES);
    }
    const c = chunkOf(chunk);
    return { chunk, biome: t.biomes[(c.y % ZONE_CHUNKS) * ZONE_CHUNKS + (c.x % ZONE_CHUNKS)] ?? 0, ground, objects };
  }
  #weather(p: PlayerEnt, now: number): void {
    const w: Weather = this.#core.weatherNow(p.pos, now);
    const key = Object.values(w).join();
    if (this.#sky.get(p.id) === key) return;
    this.#sky.set(p.id, key);
    this.#core.send(p.id, 'weather', w);
  }

  /** The gateways must load their players again from PostgreSQL. */
  dropAll(): { player: number; gateway: string }[] {
    const out = [...this.#core.world.players.values()].flatMap((p) => (p.gateway ? [{ player: p.id, gateway: p.gateway }] : []));
    for (const p of this.#core.world.players.values()) this.#announceGone(p.id);
    this.#waiting.clear();
    return out;
  }
  /** Processes that died: their gateways hold no socket any more, their players are in PostgreSQL. */
  forgetDead(peers: readonly string[]): void {
    for (const p of this.#core.world.players.values()) if (p.gateway && !peers.includes(p.gateway)) this.#detach(p.id, p.gateway);
    for (const [id, { host }] of this.directory) if (host && !peers.includes(host)) this.directory.delete(id);
    for (const id of this.#sky.keys()) if (!this.#core.world.players.has(id)) this.#sky.delete(id);
  }
}
