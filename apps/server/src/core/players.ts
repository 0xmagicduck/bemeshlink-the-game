import {
  COMPONENT_BIT, type ClientMessage, type Components, DRIVER, type Effects, type EntityKind, FLAG, GEAR_SLOTS, type ItemStack, MOVE_STEP_MS, type PartialComponents, type Pos, type Vec, WALK_SPEED, type Weather, clampY, indexInChunk,
  indexInZone, CHUNK_AREA, CHUNK_TILES, ZONE_CHUNKS, chunkOf, chunkOrigin, distance, reaches, stepMovement, wrapX, zoneIdAt,
} from '@bml/shared';
import type { Core } from './core.ts';
import { type Effect, Held } from './held.ts';
import { TICK_MS } from './clock.ts';
import { writeSnapshot } from './interest.ts';
import { REACH } from './inventory.ts';
import { inSnapshot } from './persist.ts';
import { type Box, Ent, PlayerEnt, chunksAround } from './world.ts';
import { VIEW_CHUNKS } from './zones.ts';

const STEPS_PER_TICK = TICK_MS / MOVE_STEP_MS;
/** Steps one may catch up after a network hiccup. */
const MOVE_BURST = 10;
const CHUNKS_PER_TICK = 6;
const ADOPT_TIMEOUT_MS = 3000;
const ADOPT_ATTEMPTS = 3;
const ADOPT_RETRY_MS = 300;
/** Well after the last attempt. */
const ADOPT_MEMORY_MS = 60_000;
/** Entities are shown one chunk around: wider than any screen, and the limit of what a client may know. */
export const SIGHT_CHUNKS = 1;
/** Between a carrier and a rider who comes back after it. */
const CATCH_UP_TILES = 64;
const START_BAG = 24;
const HOTBAR = 8;

type Waiting = { t: 'intent'; m: ClientMessage } | { t: 'effect'; name: keyof Effects; payload: unknown };
/** Everything an entity is, when it changes process. */
type Travel = {
  id: number; kind: EntityKind; def: number; comps: PartialComponents; data: Record<string, object>; containers: Box[]; speeds: [string, number][]; waiting: Waiting[];
  player?: { name: string; account: number; epoch: number; gateway: string | undefined; moves: PlayerEnt['moves']; moveBudget: number; seq: number; detachedAt: number; lingerUntil: number };
};
type Handoff = { id: number; /** Transaction that saved it */ tx: number; group: Travel[] };
/** The target has read the saved group from PostgreSQL before the message came. */
const TOO_LATE = 'handoff already read';
/** Without a host he changes process, and his socket waits at `gateway`. With neither he has left. */
export type Presence = { player: number; gateway?: string; host?: string };
/** `missing`: process that was told first, and does not have him. */
export type Unplaced = [player: number, name: keyof Effects, payload: unknown, hops: number, missing?: string];
/** He may be gone again at each of them. */
export const MAX_HOPS = 5;
/** Longer than what was sent before one knew where he is takes to get here. */
export const SETTLE_MS = 100;

/** Players of the zones of this process: arrival, movement, view, departure and change of process. */
export class Players {
  #core: Core;
  /** Where every connected player is, in the whole game. Never shown to anyone. */
  // shortcut: broadcast to every process; a lookup in Valkey when players count in the tens of thousands.
  directory = new Map<number, Presence>();
  #entering = new Map<number, Promise<void>>();
  /** What reached an entity while it was changing process. */
  #waiting = new Map<number, Waiting[]>();
  /** Effects for those who have just arrived: what was sent before, and came through others, goes first. */
  #early = new Map<number, { held: Held; done: Promise<void> }>();
  #sky = new Map<number, string>();
  /** Players being saved on their way out: until it is done, PostgreSQL holds their old state. */
  #moving = new Map<number, Promise<unknown>>();
  /** Groups received, by handoff. */
  #adopted = new Map<number, number>();

  constructor(core: Core) {
    this.#core = core;
    const { bus, world } = core;
    bus.on<Presence>('player.presence', (p, from) => {
      if (p.host || p.gateway) this.directory.set(p.player, p);
      else this.directory.delete(p.player);
      if (!p.host && p.gateway === bus.id) core.gateway.adrift(p.player, from);
    });
    // His socket closed while nobody had him. Since then he may have come back through another process.
    bus.on<number>('player.away', (id, from) => {
      const p = this.directory.get(id);
      if (p && !p.host && p.gateway === from) this.directory.delete(id);
    });
    bus.on<null>('player.presence?', (_d, from) => {
      for (const p of world.players.values()) bus.send(from, 'player.presence', this.#presence(p));
      for (const [id, p] of this.directory) if (!p.host && p.gateway === bus.id) bus.send(from, 'player.presence', { player: id, gateway: bus.id } satisfies Presence);
    });
    bus.on<{ player: number; gateway: string }>('player.enter', ({ player, gateway }) => this.#enter(player, gateway));
    bus.on<{ player: number; gateway: string }>('player.attach', ({ player, gateway }) => {
      const moving = this.#moving.get(player);
      return moving ? moving.then(() => this.#attachById(player, gateway)) : this.#attachById(player, gateway);
    });
    bus.on<number>('player.detach', (id, from) => this.#detach(id, from));
    bus.on<number>('player.evict', (id) => this.#evictLocal(id));
    bus.on<[number, ClientMessage, number]>('player.intent', ([id, message, hops]) => this.intent(id, message, hops));
    bus.on<[number, keyof Effects, unknown, number]>('entity.effect', ([id, name, payload, hops]) => this.effect(id, name, payload, hops));
    bus.on<Handoff>('entity.adopt', (handoff) => this.#adopt(handoff));
    bus.onUnheard = (to, kind, data) => {
      if (kind !== 'entity.effect') return;
      const [id, name, payload, hops] = data as [number, keyof Effects, unknown, number];
      const gateway = this.directory.get(id)?.gateway;
      if (gateway) bus.send(gateway, 'gate.effect', [id, name, payload, hops + 1, to] satisfies Unplaced);
    };
  }

  #presence = (p: PlayerEnt): Presence => ({ player: p.id, host: this.#core.config.id, ...(p.gateway && { gateway: p.gateway }) });
  #announce(p: PlayerEnt): void {
    // In the channel of the gateway, so before the first snapshot.
    if (p.gateway) this.#core.bus.send(p.gateway, 'gate.route', p.id);
    const presence = this.#presence(p);
    this.directory.set(p.id, presence);
    this.#core.bus.broadcast('player.presence', presence);
  }
  /** Nobody simulates him any more. While his socket is open, what one tells him still gets there. */
  #announceGone(id: number, gateway: string | undefined): void {
    const presence: Presence = { player: id, ...(gateway && { gateway }) };
    if (gateway) this.directory.set(id, presence);
    else this.directory.delete(id);
    this.#core.bus.broadcast('player.presence', presence);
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
    await this.#moving.get(id);
    await this.#early.get(id)?.done;
    if (this.#attachById(id, gateway)) return;
    const { rows: places } = await db.query<{ x: number; y: number; level: number }>('SELECT x, y, level FROM players WHERE id = $1', [id]);
    // The lease may be ours and the zone still loading.
    if (places[0]) {
      const zone = zoneIdAt(places[0].x, places[0].y);
      await zones.ensure(zone);
      await zones.level(zone, places[0].level);
      // Before the epoch is raised: it would shut out the process that does simulate him.
      if (!world.zones.has(zone)) throw new Error('not simulated here');
      if (this.#attachById(id, gateway)) return;
    }
    const { rows } = await db.query<{ name: string; account_id: number; x: number; y: number; level: number; epoch: number; comps: PartialComponents; data: Record<string, object>; recent: boolean }>(
      "UPDATE players SET epoch = epoch + 1, owner = $2 WHERE id = $1 RETURNING name, account_id, x, y, level, epoch, comps, data, updated_at > now() - interval '1 minute' AS recent",
      [id, config.id],
    );
    const row = rows[0];
    if (!row) throw new Error('unknown player');
    const boxes = await db.query<{ id: number; kind: Box['kind']; slots: (ItemStack | null)[] }>("SELECT id, kind, slots FROM containers WHERE owner_kind = 'player' AND owner_id = $1 ORDER BY id", [String(id)]);
    if (!world.zones.has(zoneIdAt(row.x, row.y))) throw new Error('not simulated here');
    const adopted = world.players.get(id);
    if (adopted) {
      // Received from a neighbour during the query: his state is the last one, under the epoch we have just taken.
      adopted.epoch = row.epoch;
      return void this.#attachById(id, gateway);
    }
    const firstTime = !boxes.rows.length;
    const saved = { x: row.x, y: row.y, level: row.level };
    // Nobody appears inside the closed house of somebody else: neither a newcomer, nor one whose place has become a wall.
    const outside = firstTime || world.blocked(Math.floor(saved.x), Math.floor(saved.y), saved.level);
    const p = new PlayerEnt(id, 'player', 0, this.#freeSpot(saved, outside ? (at) => !world.roomOf(at) : undefined), row.comps);
    // The driver may be back before his passenger. After a long absence, the horse must still be at hand.
    if (p.comps.ride) p.saddle = { ...p.comps.ride, reach: row.recent ? CATCH_UP_TILES : REACH };
    delete p.comps.ride;
    p.name = row.name;
    p.account = row.account_id;
    p.epoch = row.epoch;
    p.data = row.data;
    p.containers = boxes.rows.map((c) => ({ id: c.id, kind: c.kind, owner: id, slots: c.slots.map((s) => s ?? undefined) }));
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
    this.#core.riding.remount(p);
    this.#core.emit('player.entered', { player: id, firstTime });
    this.#collect(id, gateway);
    this.#attach(p, gateway);
    void mailbox.poll();
  }
  /** What the others wanted to do to him on his way: `first`, then what his gateway kept. */
  #collect(id: number, gateway: string | undefined, first: Effect[] = []): void {
    const early = new Held();
    const held = gateway ? this.#core.bus.call<Effect[]>(gateway, 'gate.held', id, 1000).catch((): Effect[] => []) : [];
    const done = Promise.all([held, new Promise((r) => setTimeout(r, SETTLE_MS))]).then(([list]) => {
      // He may have crossed twice since.
      if (this.#early.get(id)?.held === early) this.#early.delete(id);
      // If he has gone again: older than what others send straight to where he is now.
      for (const [name, payload] of [...first, ...list, ...early.take()]) this.effect(id, name, payload, 1);
    });
    this.#early.set(id, { held: early, done });
  }
  /** Nothing waits here any more for those who have just arrived. */
  async settled(): Promise<void> {
    await Promise.all([...this.#early.values()].map(({ done }) => done));
  }
  /** Around a place, without going through a wall. */
  #freeSpot(pos: Pos, fits = (at: Pos): boolean => this.#core.world.canPerceive(at, pos)): Pos {
    const { world } = this.#core;
    for (let r = 0; r < 24; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = Math.floor(wrapX(pos.x + dx));
          const y = Math.floor(clampY(pos.y + dy));
          if (world.zones.has(zoneIdAt(x, y)) && !world.blocked(x, y, pos.level) && fits({ x, y, level: pos.level })) return r === 0 ? pos : { x: x + 0.5, y: y + 0.5, level: pos.level };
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
    const { bus, clock, world } = this.#core;
    if (p.gateway && p.gateway !== gateway) bus.send(p.gateway, 'session.replaced', p.id);
    p.gateway = gateway;
    p.sentChunks.clear();
    p.staleChunks.clear();
    p.reset = true;
    p.seq = 0;
    p.ackedSeq = -1;
    p.moves = [];
    p.open.clear();
    this.#sky.delete(p.id);
    world.set(p, { flags: (p.comps.flags ?? 0) & ~FLAG.offline });
    this.#announce(p);
    this.#core.send(p.id, 'welcome', { player: p.id, name: p.name, pos: p.pos, now: clock.now(), scale: clock.scale });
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
    this.#core.riding.dismount(p);
    p.frozen = true;
    this.#core.emit('player.left', { player: p.id });
    const saved = this.#core.persistence.commit([{ entity: p, owner: null }], () => this.#core.world.forget(p));
    this.track([p], saved);
    try {
      await saved;
    } finally {
      this.#announceGone(p.id, p.gateway);
    }
  }
  /** Whoever asks for these players meanwhile waits for the end, good or bad. */
  track(group: Ent[], work: Promise<unknown>): void {
    const settled = work.catch(() => undefined).finally(() => {
      for (const e of group) if (this.#moving.get(e.id) === settled) this.#moving.delete(e.id);
    });
    for (const e of group) this.#moving.set(e.id, settled);
  }
  /** Saved and forgotten here: they enter again wherever their zone is now. */
  sendBack(list: PlayerEnt[]): void {
    for (const p of list) {
      this.#announceGone(p.id, p.gateway);
      if (p.gateway) this.#core.bus.send(p.gateway, 'session.reenter', p.id);
    }
  }
  async #evictLocal(id: number): Promise<void> {
    await this.#moving.get(id);
    const p = this.#core.world.players.get(id);
    if (p) return this.#leave(p);
    // He crossed a border in the meantime.
    const host = this.directory.get(id)?.host;
    if (host && host !== this.#core.config.id) await this.evict(id);
  }
  async evict(id: number): Promise<void> {
    const host = this.directory.get(id)?.host;
    if (host) await this.#core.bus.call(host, 'player.evict', id);
  }

  async teleport(p: PlayerEnt, to: Pos): Promise<void> {
    const { world, bus, zones, riding } = this.#core;
    const pos = { x: wrapX(to.x), y: clampY(to.y), level: to.level };
    const zone = zoneIdAt(pos.x, pos.y);
    riding.dismount(p);
    // He had only just arrived: what is still being put in order here must not reach him after what comes next.
    if (!world.zones.has(zone)) await this.#early.get(p.id)?.done;
    if (world.zones.has(zone)) await zones.level(zone, pos.level);
    if (p.frozen || world.players.get(p.id) !== p) return;
    if (world.zones.has(zone)) return this.#put([p], this.#freeSpot(pos));
    world.place(p, pos);
    const { gateway } = p;
    try {
      await this.#leave(p);
    } finally {
      // Refused or not, he is no longer in memory: only PostgreSQL can bring him back.
      if (gateway) bus.send(gateway, 'session.reenter', p.id);
    }
  }
  /** Same place (or the stair, `at`), other level, with everything that moves with it. False when there is no room to stand. */
  async changeLevel(e: Ent, level: number, at: Vec = e.pos): Promise<boolean> {
    const { world, zones, riding } = this.#core;
    const { zone, pos: from } = e;
    await zones.level(zone, level);
    if (e.frozen || world.entities.get(e.id) !== e || e.zone !== zone || !world.zones.get(zone)?.levels.has(level)) return false;
    // Generating the level takes time, and he may have gone elsewhere.
    if (!reaches(e.pos, { ...at, level: from.level }, REACH)) return false;
    const to = this.#freeSpot({ x: at.x, y: at.y, level });
    if (distance(to, at) > 2) return false;
    const group = riding.group(e);
    this.#put(group, to);
    for (const p of group) if (p instanceof PlayerEnt) this.#core.emit('level.changed', { player: p.id, level });
    return true;
  }
  #put(group: Ent[], pos: Pos): void {
    for (const e of group) {
      this.#core.world.place(e, pos);
      if (!(e instanceof PlayerEnt)) continue;
      e.reset = true;
      e.moves = [];
    }
  }

  // ---- Change of process ---------------------------------------------------------------------------------------
  /** Moves an entity and its group to a place of a neighbouring process. False when nobody simulates it yet. */
  cross(e: Ent, to: Pos): boolean {
    const { world, riding } = this.#core;
    const target = world.foreign.get(zoneIdAt(to.x, to.y))?.proc;
    const group = riding.group(e);
    // Without a copy in PostgreSQL, a lost message would lose the entity.
    if (!target || group.some((m) => m.frozen || !(m.persistent || m instanceof PlayerEnt))) return false;
    // Still on this side: what a module drops or gives back here must find the ground.
    for (const m of group) if (m instanceof PlayerEnt) this.#core.emit('player.departed', { player: m.id });
    for (const m of group) world.place(m, to);
    const handoff = this.#handoff(group, target);
    this.track(group, handoff);
    this.#core.detached('handoff', handoff);
    return true;
  }
  async #handoff(group: Ent[], target: string): Promise<void> {
    const { world, persistence, bus, log, ids } = this.#core;
    for (const e of group) {
      e.frozen = true;
      this.#waiting.set(e.id, []);
    }
    // Taken with the copy that goes to PostgreSQL: the target receives exactly what is saved, in one transaction.
    let states: Travel[] = [];
    const saved = persistence.commit(group.map((entity) => ({ entity, owner: target })), () => {
      states = group.map((e) => ({
        id: e.id, kind: e.kind, def: e.def, comps: structuredClone(e.comps), data: structuredClone(e.data), containers: structuredClone(e.containers), speeds: [...e.speeds], waiting: [],
        ...(e instanceof PlayerEnt && { player: { name: e.name, account: e.account, epoch: e.epoch + 1, gateway: e.gateway, moves: [], moveBudget: e.moveBudget, seq: e.seq, detachedAt: e.detachedAt, lingerUntil: e.lingerUntil } }),
      }));
    });
    const tx = await saved.catch((e: unknown) => {
      // Somebody has taken over, and the memory was dropped: nobody else knows of those on their way.
      const waiting = group.map((m) => [m.id, this.#waiting.get(m.id) ?? []] as const);
      for (const m of group) this.#waiting.delete(m.id);
      this.sendBack(group.filter((m) => m instanceof PlayerEnt));
      for (const [id, list] of waiting) for (const w of list) if (w.t === 'effect') this.effect(id, w.name, w.payload, 1);
      throw e;
    });
    // He had only just arrived: what is still being put in order here joins `#waiting`, and goes with him.
    await Promise.all(group.map((m) => this.#early.get(m.id)?.done));
    const gateways: [number, string][] = [];
    group.forEach((e, i) => {
      const state = states[i]!;
      state.waiting = this.#waiting.get(e.id) ?? [];
      this.#waiting.delete(e.id);
      if (state.player && e instanceof PlayerEnt) {
        // He may have disconnected in the meantime.
        state.player.gateway = e.gateway;
        state.player.detachedAt = e.detachedAt;
        if (!e.gateway) state.comps.flags = (state.comps.flags ?? 0) | FLAG.offline;
        state.player.moves = e.moves;
        if (e.gateway) gateways.push([e.id, e.gateway]);
        // From now on, whatever still arrives here is forwarded.
        this.directory.set(e.id, { player: e.id, host: target, ...(e.gateway && { gateway: e.gateway }) });
      }
      world.toGhost(e, target);
    });
    const id = ids.next();
    for (let attempt = 1; ; attempt++) {
      try {
        return void (await bus.call(target, 'entity.adopt', { id, tx, group: states } satisfies Handoff, ADOPT_TIMEOUT_MS));
      } catch (e) {
        log('warn', 'handoff not acknowledged', { error: (e as Error).message, attempt });
        // A carrier is only in the memory of a zone: insist while the target lives, and only with him. Another owner
        // has read the group from PostgreSQL, and may have let it go since.
        if ((e as Error).message !== TOO_LATE && attempt < ADOPT_ATTEMPTS && bus.peers.includes(target)) {
          await new Promise((r) => setTimeout(r, ADOPT_RETRY_MS));
          continue;
        }
      }
      // Everything is in PostgreSQL: the players start again from there, the zone is reloaded by its next owner.
      // If the target wakes up late, its epoch is stale.
      for (const { id, player } of states) {
        world.dropGhost(id, target);
        if (player) this.#announceGone(id, player.gateway);
      }
      // Its zone has gone to somebody who may have read it before this was written.
      if (states.some((s) => !s.player)) bus.broadcast('zone.orphans', null);
      for (const [id, gateway] of gateways) bus.send(gateway, 'session.reenter', id);
      return;
    }
  }
  /** Synchronous: between two messages the group is either there or not. */
  #adopt({ id: handoff, tx, group }: Handoff): void {
    const { world } = this.#core;
    // Only the answer was lost. The group may have left since: creating it again would make two of everything.
    if (this.#adopted.has(handoff)) return;
    const pos = group[0]!.comps.pos!;
    const zone = world.zones.get(zoneIdAt(pos.x, pos.y));
    if (!zone) throw new Error('zone not simulated here');
    // The sender has slept longer than its leases: the carriers have been brought back, and may have gone since.
    if (inSnapshot(tx, zone.read)) throw new Error(TOO_LATE);
    const fresh: Ent[] = [];
    for (const s of group) {
      const existing = world.entities.get(s.id);
      // Read from PostgreSQL with its zone: what is here may have changed since.
      if (existing && !existing.ghost) continue;
      if (existing) world.forget(existing);
      const e = s.player ? new PlayerEnt(s.id, s.kind, s.def, pos, s.comps) : new Ent(s.id, s.kind, s.def, pos, s.comps);
      Object.assign(e, { data: s.data, containers: s.containers, speeds: new Map(s.speeds), persistent: !s.player }, s.player);
      world.add(e);
      if (e instanceof PlayerEnt) {
        this.#collect(e.id, e.gateway, s.waiting.flatMap((w) => (w.t === 'effect' ? [[w.name, w.payload, 0]] : [])));
        this.#announce(e);
      }
      fresh.push(e);
    }
    this.#adopted.set(handoff, performance.now());
    for (const e of fresh) if (e instanceof PlayerEnt) this.#core.emit('player.arrived', { player: e.id });
    for (const { id, waiting } of group) {
      for (const w of waiting) {
        if (w.t === 'intent') this.intent(id, w.m, 0);
        else if (!fresh.some((e) => e.id === id && e instanceof PlayerEnt)) this.effect(id, w.name, w.payload, 0);
      }
    }
  }

  // ---- Inputs ----------------------------------------------------------------------------------------------------
  /**
   * The entity an intent names, if the player may know of it. Any other answers like one that does not exist: a
   * different refusal would tell where somebody is to whoever tries ids.
   */
  seen(p: PlayerEnt, id: number): Ent | undefined {
    const e = this.#core.world.entities.get(id);
    return e && chunksAround(p.pos, SIGHT_CHUNKS).includes(e.chunk) && this.#core.world.canPerceive(p, e) ? e : undefined;
  }
  /** An intent from a gateway. If the player has just left, it follows him. */
  intent(id: number, m: ClientMessage, hops: number): void {
    const { world, bus, config, hooks } = this.#core;
    const p = world.players.get(id);
    if (!p) {
      const host = this.directory.get(id)?.host;
      if (host && host !== config.id && hops < MAX_HOPS) bus.send(host, 'player.intent', [id, m, hops + 1]);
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
    const { world, bus, config, hooks } = this.#core;
    const e = world.entities.get(id);
    // Even if he has left since: what came first goes on first.
    const early = this.#early.get(id)?.held;
    if (early) return void (early.add([name, payload, hops]) || this.#core.log('warn', 'effect dropped, too many wait', { name }));
    if (e && !e.ghost) {
      if (e.frozen && this.#waiting.has(id)) return void this.#waiting.get(id)?.push({ t: 'effect', name, payload });
      for (const handler of hooks.effects.get(name) ?? []) this.#core.guarded(`effect ${name}`, () => handler(e, payload as never));
      return;
    }
    const at = this.directory.get(id);
    const host = e ? e.home : at?.host;
    if (host && host !== config.id && hops < MAX_HOPS) bus.send(host, 'entity.effect', [id, name, payload, hops + 1]);
    // On his way: his gateway is the first to know where he arrives.
    else if (at?.gateway) bus.send(at.gateway, 'gate.effect', [id, name, payload, hops + 1, ...(at.host || hops ? [config.id] : [])] as Unplaced);
  }

  // ---- Tick ------------------------------------------------------------------------------------------------------
  move(now: number): void {
    for (const p of this.#core.world.players.values()) if (!p.frozen) this.#core.guarded('movement', () => this.#advance(p, now));
  }
  #advance(p: PlayerEnt, now: number): void {
    const { world, config, clock, riding } = this.#core;
    p.moveBudget = Math.min(p.moveBudget + STEPS_PER_TICK, MOVE_BURST);
    const stuck = ((p.comps.flags ?? 0) & (FLAG.dead | FLAG.stunned | FLAG.sleeping)) !== 0;
    const carrier = riding.carrierOf(p);
    if (!carrier && p.comps.ride) world.set(p, { ride: undefined });
    const carried = carrier && p.comps.ride?.seat !== DRIVER;
    let { pos } = p;
    let dir = p.comps.dir ?? 0;
    while (p.moves.length && p.moveBudget >= 1) {
      const m = p.moves.shift()!;
      p.moveBudget--;
      p.seq = Math.max(p.seq, m.seq);
      if (stuck || carried || (!m.dx && !m.dy)) continue;
      // An engine or a mount has no second pace: `run` is for legs.
      pos = stepMovement(pos, carrier ? { ...m, run: false } : m, carrier ? riding.speed(carrier, pos) : WALK_SPEED * p.speedFactor, world.blockedOn(pos.level));
      dir = Math.round((Math.atan2(m.dy, m.dx) / (2 * Math.PI)) * 256) & 255;
    }
    if (dir !== p.comps.dir) world.set(p, { dir });
    if (carrier && !carried && dir !== carrier.comps.dir) world.set(carrier, { dir });
    if (pos.x !== p.pos.x || pos.y !== p.pos.y) {
      if (world.zones.has(zoneIdAt(pos.x, pos.y))) for (const e of riding.group(p)) world.place(e, pos);
      else this.cross(p, pos);
    }
    if (!p.online && now >= Math.max(p.lingerUntil, p.detachedAt + config.lingerMs * clock.scale)) this.#core.detached('leave', this.#leave(p));
  }

  /** End of tick: what each connected player sees. */
  publish(tick: number, now: number): void {
    const { world } = this.#core;
    for (const p of world.players.values()) {
      if (p.gateway && !p.frozen) this.#core.guarded('view', () => this.#show(p, p.gateway!, tick, now));
    }
  }
  #show(p: PlayerEnt, gateway: string, tick: number, now: number): void {
    const { world, riding } = this.#core;
    this.#terrain(p);
    if (tick % 10 === p.id % 10) this.#weather(p, now);
    const carrier = riding.carrierOf(p);
    // Pushed or carried without a step of his own: his client only knows it from here.
    const moved = p.seq !== p.ackedSeq || p.reset || carrier?.dirty || (p.dirty & COMPONENT_BIT.pos) !== 0;
    const bytes = writeSnapshot(world, tick, {
      known: p.known,
      chunks: chunksAround(p.pos, SIGHT_CHUNKS),
      reset: p.reset,
      ghosts: true,
      eye: p,
      ...(moved && { self: { seq: p.seq, pos: p.pos, speed: carrier ? riding.speed(carrier, p.pos) : WALK_SPEED * p.speedFactor } }),
    });
    p.reset = false;
    p.ackedSeq = p.seq;
    if (bytes) this.#core.outbox.snapshot(gateway, p.id, bytes);
  }
  #terrain(p: PlayerEnt): void {
    const { world } = this.#core;
    const wanted = chunksAround(p.pos, VIEW_CHUNKS);
    // One more around, for those who walk back and forth on an edge. Nothing of another level.
    const keep = new Set(chunksAround(p.pos, VIEW_CHUNKS + 1));
    const behind = [...p.sentChunks].filter((c) => !keep.has(c));
    if (behind.length) this.#dropChunks(p, behind);
    for (const [chunk, changes] of world.tileEvents) {
      if (!p.sentChunks.has(chunk)) continue;
      // Out of view, a change would tell that someone is at work there: not a word until he comes back.
      if (!wanted.includes(chunk)) {
        p.staleChunks.add(chunk);
        continue;
      }
      const list = changes.map((t) => {
        const o = world.tile(t.x, t.y, t.level);
        return { at: indexInChunk(t.x, t.y), ground: o?.ground ?? 0, object: o?.object ?? 0 };
      });
      for (let i = 0; i < list.length; i += 1024) this.#core.send(p.id, 'tiles', { chunk, changes: list.slice(i, i + 1024) });
    }
    const missing = wanted.filter((c) => !p.sentChunks.has(c) || p.staleChunks.has(c));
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
        p.staleChunks.delete(chunk);
        if (--left === 0) break;
      }
    }
  }
  #dropChunks(p: PlayerEnt, chunks: number[]): void {
    for (const c of chunks) {
      p.sentChunks.delete(c);
      p.staleChunks.delete(c);
    }
    for (let i = 0; i < chunks.length; i += 256) this.#core.send(p.id, 'chunk.drop', { chunks: chunks.slice(i, i + 256) });
  }
  #chunk(chunk: number): { chunk: number; biome: number; ground: Uint8Array; objects: Uint16Array } | undefined {
    const { world } = this.#core;
    const o = chunkOrigin(chunk);
    const t = world.terrainAt(o.x, o.y, o.level);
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

  /** The gateways must load them again from PostgreSQL. Those on their way out are the business of their `#handoff`. */
  dropAll(): { player: number; gateway: string }[] {
    const staying = [...this.#core.world.players.values()].filter((p) => !p.frozen);
    for (const p of staying) this.#announceGone(p.id, p.gateway);
    return staying.flatMap((p) => (p.gateway ? [{ player: p.id, gateway: p.gateway }] : []));
  }
  /** Processes that died: their gateways hold no socket any more, their players are in PostgreSQL. */
  forgetDead(peers: readonly string[]): void {
    for (const p of this.#core.world.players.values()) if (p.gateway && !peers.includes(p.gateway)) this.#detach(p.id, p.gateway);
    for (const [id, { host, gateway }] of this.directory) {
      if (host && peers.includes(host)) continue;
      if (gateway && peers.includes(gateway)) this.directory.set(id, { player: id, gateway });
      else this.directory.delete(id);
    }
    for (const [id, at] of this.#adopted) if (performance.now() - at > ADOPT_MEMORY_MS) this.#adopted.delete(id);
    for (const id of this.#sky.keys()) if (!this.#core.world.players.has(id)) this.#sky.delete(id);
  }
}
