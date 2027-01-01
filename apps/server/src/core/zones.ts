import { chunkOf, chunkOrigin, hash, snapshot, Reader, type Poi, type TileChange, tileOf, zoneIdAt, zoneOf, type PartialComponents, type EntityKind, type ItemStack } from '@bml/shared';
import type { Zone } from './api.ts';
import type { Core } from './core.ts';
import { writeSnapshot } from './interest.ts';
import { type Box, Ent, type OwnedZone, chunksAround, zoneOfChunk } from './world.ts';

/** Chunks sent and simulated around a player: two on each side, one more than what a screen shows. */
export const VIEW_CHUNKS = 2;
const MAINTAIN_MS = 250;
const SUBSCRIPTION_MS = 2000;
/** Between two zones given to another process: it has to generate each of them. */
const BALANCE_PAUSE_MS = 500;
/** Kinds that change process by themselves. */
const CROSSING = new Set<EntityKind>(['vehicle', 'animal']);

type Subscriber = { id: number; chunks: Set<number>; ready: Set<number>; known: Set<number>; at: number };
type GhostFrame = { id: number; chunks: { chunk: number; changes: TileChange[] }[]; tiles: TileChange[]; snapshot?: Uint8Array };

type Watch = { id: number; /** First message of this number */ first: boolean; chunks: number[] };
type Row = { id: number; kind: EntityKind; def: number; x: number; y: number; level: number; zone_id: number; comps: PartialComponents; data: Record<string, object> };

/** Which process simulates which zone, and what neighbours tell each other about their border. */
export class Zones {
  #core: Core;
  #loading = new Map<number, Promise<void>>();
  /** Leases held, loading and closing zones included. Another set after each drop of the state. */
  #held = new Set<number>();
  /** Neighbours that keep ghosts of our entities. */
  #subscribers = new Map<string, Subscriber>();
  /** What we follow at each neighbour. A new number means that we know nothing yet. */
  #subscriptions = new Map<string, { id: number; key: string; at: number }>();
  #nextSubscription = 1;
  #peers: readonly string[] = [];
  #timer: NodeJS.Timeout | undefined;
  #renewedAt = performance.now();
  /** From then on, zones that belong elsewhere may go. */
  #settledAt = 0;
  /** A process has died, or could not hand something over, since the last recovery. One at a time: a second would read again what the first brings back. */
  #orphans = false;
  #recovering = false;

  constructor(core: Core) {
    this.#core = core;
    const { bus } = core;
    bus.on<number>('zone.want', (zone) => this.ensure(zone));
    bus.on<Watch>('zone.watch', (watch, from) => this.#watch(from, watch));
    bus.on<number>('zone.forget', (id, from) => this.#forgotten(id, from));
    bus.on<null>('zone.orphans', () => void (this.#orphans = true));
    bus.on<GhostFrame>('zone.ghosts', (frame, from) => this.#ghosts(frame, from));
  }

  start(): void {
    const loop = async (): Promise<void> => {
      try {
        await this.#maintain();
      } catch (e) {
        this.#core.log('warn', 'maintenance failed', { error: (e as Error).message });
        // Leases expire by themselves in Valkey: past that point another process may own our zones.
        if (performance.now() - this.#renewedAt > this.#core.config.leaseMs) {
          this.#renewedAt = performance.now();
          void this.#core.restart('leases expired');
        }
      }
      if (this.#timer) this.#timer = setTimeout(() => void loop(), MAINTAIN_MS);
    };
    this.#timer = setTimeout(() => void loop(), 0);
  }
  stop(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  /** The process that should simulate a zone nobody holds. */
  assigned(zone: number): string {
    const { bus, config } = this.#core;
    const peers = bus.peers.length ? bus.peers : [config.id];
    if (config.parity) {
      const wanted = peers.find((p) => p.startsWith(`p${zoneOf(zone).x % 2}-`));
      if (wanted) return wanted;
    }
    // Rendezvous hashing: when a process comes or goes, only its own zones move.
    const score = (peer: string): number => hash(zone, ...Array.from(peer, (ch) => ch.charCodeAt(0)));
    return peers.reduce((best, p) => (score(p) > score(best) ? p : best));
  }

  /** Makes sure a zone is simulated somewhere and says where. */
  async locate(zone: number): Promise<string> {
    const { bus, config, world } = this.#core;
    for (let attempt = 0; attempt < 40; attempt++) {
      if (world.zones.has(zone)) return config.id;
      const [holder] = await bus.holders([`zone:${zone}`]);
      if (holder && holder !== config.id && bus.peers.includes(holder)) return holder;
      if (!holder) {
        const target = this.assigned(zone);
        if (target === config.id) await this.ensure(zone);
        else await bus.call(target, 'zone.want', zone, 3000).catch(() => undefined);
        continue;
      }
      // Held by a dead process until its lease expires, or loading and closing here.
      await (this.#loading.get(zone) ?? new Promise((r) => setTimeout(r, 300)));
    }
    throw new Error('no process can take this zone');
  }

  /** Takes the lease and loads the zone, unless somebody else holds it. */
  ensure(zone: number): Promise<void> {
    const owned = this.#core.world.zones.get(zone);
    if (owned) {
      owned.wantedAt = performance.now();
      return Promise.resolve();
    }
    const running = this.#loading.get(zone);
    if (running) return running;
    const load = this.#load(zone).finally(() => this.#loading.delete(zone));
    this.#loading.set(zone, load);
    return load;
  }

  async #load(id: number): Promise<void> {
    const { bus, db, world, config, log, clock } = this.#core;
    // Ours, and still being saved by `#unload`: it will be free in a moment.
    const held = this.#held;
    if (held.has(id) || this.#core.leaving || !(await bus.acquire(`zone:${id}`))) return;
    held.add(id);
    try {
      // Waits for a transaction of the previous owner that would be in flight, then shuts the door behind it.
      const { rows } = await db.query<{ epoch: number; last: number | null; data: Record<string, object> }>(
        'INSERT INTO zones (id, epoch, owner) VALUES ($1, 1, $2) ON CONFLICT (id) DO UPDATE SET epoch = zones.epoch + 1, owner = $2 RETURNING epoch, last_simulated_at AS last, data',
        [id, config.id],
      );
      const [terrain, entities, tiles] = await Promise.all([
        this.#core.terrain(id, 0),
        this.#stored([id]),
        db.query<{ tile: number; ground: number | null; object: number | null }>('SELECT tile, ground, object FROM tile_changes WHERE zone_id = $1', [id]),
        ...this.#core.hooks.zonePreload.map((read) => read(id)),
      ]);
      // The state was dropped in the meantime, and the lease given back.
      if (this.#held !== held || this.#core.leaving) throw new Error('dropped while loading');
      const { epoch, last, data } = rows[0]!;
      const zone: OwnedZone = { id, epoch, levels: new Map(), pois: [...terrain.pois], data, dataDirty: false, changes: new Map(), generated: new Map(), wantedAt: performance.now(), read: entities.snapshot };
      for (const { tile, ground, object } of tiles.rows) {
        const change: TileChange = { ...tileOf(tile), ...(ground !== null && { ground }), ...(object !== null && { object }) };
        zone.changes.set(tile, change);
      }
      world.addLevel(zone, 0, terrain);
      this.#dropForeign(id);
      world.zones.set(id, zone);
      // One that cannot be shown stays in PostgreSQL: it must not keep everyone out of the zone.
      for (const e of entities.list) this.#core.guarded('entity load', () => world.add(e));
      for (const hook of this.#core.hooks.zoneLoad) this.#core.guarded('zone load', () => hook(zone, last === null ? 0 : Math.max(clock.now() - last, 0)));
      for (const hook of this.#core.hooks.level) this.#core.guarded('level load', () => hook(zone, 0, terrain));
      log('info', 'zone loaded', { epoch, entities: entities.list.length });
    } catch (e) {
      held.delete(id);
      await bus.release(`zone:${id}`).catch(() => undefined);
      throw e;
    }
  }

  /** Entities of these zones in PostgreSQL, and what the query could see: a handoff saved before brings nothing new. */
  async #stored(zones: number[]): Promise<{ snapshot: string; list: Ent[] }> {
    const { rows } = await this.#core.db.query<(Row | { id: null }) & { snapshot: string; containers: { id: number; kind: Box['kind']; slots: (ItemStack | null)[] }[] | null }>(
      `SELECT s.snapshot, e.id, e.kind, e.def, e.x, e.y, e.level, e.comps, e.data, c.list AS containers
       FROM (SELECT pg_current_snapshot()::text AS snapshot) s LEFT JOIN entities e ON e.zone_id = ANY($1)
       LEFT JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'slots', slots) ORDER BY id) AS list FROM containers WHERE owner_kind = 'entity' AND owner_id = e.id::text) c ON true ORDER BY e.id`,
      [zones],
    );
    const list = rows.flatMap((row) => {
      if (row.id === null) return [];
      const e = new Ent(row.id, row.kind, row.def, { x: row.x, y: row.y, level: row.level }, row.comps);
      // The riders come back one by one: see `Riding.remount`.
      if (e.comps.carrier) e.comps.carrier = { ...e.comps.carrier, riders: [] };
      e.persistent = true;
      e.data = row.data;
      e.containers = (row.containers ?? []).map((c) => ({ ...c, owner: row.id, slots: c.slots.map((s) => s ?? undefined) }));
      return [e];
    });
    return { snapshot: rows[0]!.snapshot, list };
  }
  /**
   * A process that dies between the save of a handoff and its message leaves a cart or an animal in PostgreSQL, in a
   * zone that is already loaded here: nobody would see it again before the zone empties.
   */
  async #recover(): Promise<void> {
    const { world, persistence, log } = this.#core;
    // Ours now, or at any moment until the answer: if one has gone since, the table shows its past.
    const ours = (world.witness = new Set<number>());
    for (const e of world.entities.values()) if (!e.ghost) ours.add(e.id);
    this.#recovering = true;
    this.#orphans = false;
    try {
      await persistence.flush();
      const zones = [...world.zones.values()];
      const { snapshot, list } = await this.#stored(zones.map((z) => z.id));
      for (const z of zones) z.read = snapshot;
      for (const e of list) {
        if (!CROSSING.has(e.kind) || ours.has(e.id) || world.entities.get(e.id)?.ghost === false || !zones.includes(world.zones.get(zoneIdAt(e.pos.x, e.pos.y))!)) continue;
        // Even from a live process: `#adopt` refuses what this has read.
        this.#core.guarded('entity recovery', () => {
          world.add(e);
          for (const p of world.players.values()) if (p.saddle?.carrier === e.id) this.#core.riding.remount(p);
          log('warn', 'entity recovered from a dead process', { kind: e.kind });
        });
      }
    } catch (e) {
      // PostgreSQL was away: tried again at the next maintenance.
      this.#orphans = true;
      throw e;
    } finally {
      this.#recovering = false;
      world.witness = undefined;
    }
  }

  #levels = new Map<string, Promise<void>>();
  /** Generates a level of a zone we simulate, unless it is there. It leaves with its zone. */
  level(id: number, level: number): Promise<void> {
    const { world, hooks } = this.#core;
    const zone = world.zones.get(id);
    if (!zone || zone.levels.has(level)) return Promise.resolve();
    const key = `${id}:${level}`;
    const running = this.#levels.get(key);
    if (running) return running;
    const load = this.#core
      .terrain(id, level)
      .then((terrain) => {
        if (world.zones.get(id) !== zone) return;
        world.addLevel(zone, level, terrain);
        (zone.pois as Poi[]).push(...terrain.pois);
        for (const hook of hooks.level) this.#core.guarded('level load', () => hook(zone, level, terrain));
      })
      .finally(() => this.#levels.delete(key));
    this.#levels.set(key, load);
    return load;
  }

  /** Saves and forgets zones with everyone inside, then gives their lease back. Players enter again where the zone goes. */
  async #unload(zones: OwnedZone[]): Promise<void> {
    const { world, persistence, bus, hooks, players } = this.#core;
    const held = this.#held;
    const ids = new Set(zones.map((z) => z.id));
    for (const z of zones) for (const hook of hooks.zoneUnload) this.#core.guarded('zone unload', () => hook(z));
    const inside = [...world.players.values()].filter((p) => ids.has(p.zone));
    for (const p of inside) this.#core.emit('player.left', { player: p.id });
    const work = (async (): Promise<void> => {
      await persistence.commit(inside.map((entity) => ({ entity, owner: null })), () => {
        for (const e of world.entities.values()) if (!e.ghost && ids.has(e.zone)) world.forget(e);
        for (const id of ids) world.zones.delete(id);
      });
      // Given back with all the others, and perhaps taken again.
      if (this.#held !== held) return;
      await Promise.all(
        [...ids].map(async (id) => {
          // First: a renewal in between would find the lease lost, and drop everything.
          held.delete(id);
          await bus.release(`zone:${id}`);
        }),
      );
    })();
    players.track(inside, work);
    try {
      await work;
    } finally {
      players.sendBack(inside);
    }
  }

  /**
   * A process that has just come, or come back, gets the zones it would have had: after a rolling restart, the last one to
   * stop would otherwise stay empty until the players of the others go home. One zone at a time: its players wait for a moment.
   */
  #balance(now: number): void {
    const { bus, world, config, persistence, players } = this.#core;
    if (bus.peers.join() !== this.#peers.join()) this.#settledAt = now + config.rebalanceMs;
    if (now < this.#settledAt) return;
    // While PostgreSQL is away, those inside would be frozen for as long.
    if (persistence.pending) return;
    // Somebody has just cut his connection there: he must stay as exposed as anywhere else. The zone goes when he has left.
    const ready = (z: OwnedZone): boolean => ![...world.players.values()].some((p) => p.zone === z.id && !p.online);
    const zone = [...world.zones.values()].find((z) => this.assigned(z.id) !== config.id && ready(z));
    if (!zone) return;
    this.#settledAt = now + BALANCE_PAUSE_MS;
    const give = async (): Promise<void> => {
      // Proof that PostgreSQL answers, before anybody is frozen.
      await persistence.flush();
      await players.settled();
      if (this.#core.leaving || world.zones.get(zone.id) !== zone || !ready(zone)) return;
      this.#core.log('info', 'zone given', { players: [...world.players.values()].filter((p) => p.zone === zone.id).length });
      await this.#unload([zone]);
    };
    this.#core.detached('balance', give());
  }

  async #maintain(): Promise<void> {
    const { bus, world, config } = this.#core;
    const now = performance.now();
    await bus.heartbeat();
    const services = this.#core.services.held();
    const lost = await bus.renew([...[...this.#held].map((z) => `zone:${z}`), ...services.map((s) => `service:${s}`)]);
    if (lost.length) return void this.#core.restart('leases lost');
    this.#renewedAt = performance.now();
    // Not awaited: a service may take longer to load than a lease lasts.
    this.#core.detached('election', this.#core.services.elect());
    this.#balance(now);
    if (this.#peers.some((p) => !bus.peers.includes(p))) this.#orphans = true;
    if (this.#orphans && !this.#recovering) this.#core.detached('recovery', this.#recover());
    this.#peers = bus.peers;

    const chunks = new Set<number>();
    for (const p of world.players.values()) for (const c of chunksAround(p.pos, VIEW_CHUNKS)) chunks.add(c);
    const foreign = new Map<number, number[]>();
    const keep = (chunk: number): void => {
      const zone = world.zones.get(zoneOfChunk(chunk));
      if (!zone) return;
      zone.wantedAt = now;
      this.#core.detached('level', this.level(zone.id, chunkOf(chunk).level));
    };
    for (const c of chunks) {
      const zone = zoneOfChunk(c);
      if (world.zones.has(zone)) keep(c);
      else if (foreign.has(zone)) foreign.get(zone)!.push(c);
      else foreign.set(zone, [c]);
    }
    for (const [peer, sub] of this.#subscribers) {
      if (!bus.peers.includes(peer) || now - sub.at > SUBSCRIPTION_MS * 5) this.#subscribers.delete(peer);
      else for (const c of sub.chunks) keep(c);
    }

    const ids = [...foreign.keys()];
    const holders = await bus.holders(ids.map((z) => `zone:${z}`));
    ids.forEach((zone, i) => {
      const holder = holders[i];
      if (holder && holder !== config.id && bus.peers.includes(holder)) this.#follow(zone, holder, new Set(foreign.get(zone)!.map((c) => chunkOf(c).level)));
      else if (!holder) {
        const target = this.assigned(zone);
        if (target === config.id) this.ensure(zone).catch((e: Error) => this.#core.log('error', 'zone load failed', { error: e.message }));
        else bus.send(target, 'zone.want', zone);
      }
    });
    for (const zone of world.foreign.keys()) if (!foreign.has(zone)) this.#dropForeign(zone);

    const perPeer = new Map<string, number[]>([...this.#subscriptions.keys()].map((p) => [p, []]));
    for (const [zone, { proc, levels }] of world.foreign) {
      const list = perPeer.get(proc) ?? [];
      list.push(...(foreign.get(zone) ?? []).filter((c) => levels.has(chunkOf(c).level)));
      perPeer.set(proc, list);
    }
    for (const [peer, list] of perPeer) {
      const key = list.toSorted((a, b) => a - b).join();
      const sent = this.#subscriptions.get(peer);
      if (sent?.key === key && now - sent.at < SUBSCRIPTION_MS) continue;
      const id = sent?.id ?? this.#nextSubscription++;
      bus.send(peer, 'zone.watch', { id, first: !sent, chunks: list } satisfies Watch);
      if (list.length) this.#subscriptions.set(peer, { id, key, at: now });
      else this.#subscriptions.delete(peer);
    }
    // Chunks we no longer watch, and ghosts left behind by a handoff.
    for (const c of world.foreignChunks) if (!chunks.has(c)) world.knowChunk(c, false);
    for (const e of world.entities.values()) if (e.ghost && !world.foreignChunks.has(e.chunk) && !world.zones.has(e.zone)) world.forget(e);

    // Somebody may have arrived since the top of this function.
    const occupied = new Set([...world.players.values()].map((p) => p.zone));
    const idle = [...world.zones.values()].filter((z) => now - z.wantedAt > config.zoneIdleMs && !occupied.has(z.id));
    // Not awaited: the leases must be renewed while PostgreSQL is slow.
    if (idle.length) this.#core.detached('unload', this.#unload(idle));
  }

  #follow(zone: number, proc: string, levels: Set<number>): void {
    const { world } = this.#core;
    let entry = world.foreign.get(zone);
    if (entry?.proc !== proc) {
      // A new owner: everything the former one told us may be out of date.
      if (entry) this.#dropForeign(zone);
      entry = { id: zone, proc, levels: new Map(), changes: new Map(), generated: new Map() };
      world.foreign.set(zone, entry);
    }
    const current = entry;
    for (const level of levels) {
      const key = `${proc}:${zone}:${level}`;
      if (current.levels.has(level) || this.#levels.has(key)) continue;
      const load = this.#core
        .terrain(zone, level)
        .then((terrain) => void (world.foreign.get(zone) === current && world.addLevel(current, level, terrain)))
        .finally(() => this.#levels.delete(key));
      this.#levels.set(key, load);
      this.#core.detached('neighbour level', load);
    }
  }
  #dropForeign(zone: number): void {
    const { world } = this.#core;
    if (!world.foreign.delete(zone)) return;
    for (const c of world.foreignChunks) if (zoneOfChunk(c) === zone) world.knowChunk(c, false);
    for (const e of world.entities.values()) if (e.ghost && e.zone === zone) world.forget(e);
  }

  // ---- Border ------------------------------------------------------------------------------------------------
  #watch(peer: string, { id, first, chunks: list }: Watch): void {
    const chunks = new Set(list);
    const sub = this.#subscribers.get(peer);
    if (!chunks.size) this.#subscribers.delete(peer);
    // One of us has dropped its state since: what he shows of us may not exist any more.
    else if (!first && sub?.id !== id) this.#core.bus.send(peer, 'zone.forget', id);
    else if (sub?.id === id) {
      sub.chunks = chunks;
      sub.at = performance.now();
      for (const c of sub.ready) if (!chunks.has(c)) sub.ready.delete(c);
    } else this.#subscribers.set(peer, { id, chunks, ready: new Set(), known: new Set(), at: performance.now() });
  }

  #forgotten(id: number, peer: string): void {
    if (this.#subscriptions.get(peer)?.id !== id) return;
    this.#subscriptions.delete(peer);
    // Followed again at the next maintenance, from nothing.
    for (const [zone, { proc }] of this.#core.world.foreign) if (proc === peer) this.#dropForeign(zone);
  }

  /** End of tick: the neighbours are viewers like the players. */
  publish(tick: number): void {
    const { world, bus } = this.#core;
    for (const [peer, sub] of this.#subscribers) {
      const chunks: GhostFrame['chunks'] = [];
      for (const chunk of sub.chunks) {
        if (sub.ready.has(chunk) || !world.zones.has(zoneOfChunk(chunk))) continue;
        sub.ready.add(chunk);
        chunks.push({ chunk, changes: world.changesIn(chunk) });
      }
      const fresh = new Set(chunks.map((c) => c.chunk));
      const tiles = [...world.tileEvents].filter(([c]) => sub.ready.has(c) && !fresh.has(c)).flatMap(([, list]) => list);
      const bytes = writeSnapshot(world, tick, { known: sub.known, chunks: sub.ready, reset: false, ghosts: false });
      if (chunks.length || tiles.length || bytes) bus.send(peer, 'zone.ghosts', { id: sub.id, chunks, tiles, ...(bytes && { snapshot: bytes }) } satisfies GhostFrame);
    }
  }
  #ghosts(frame: GhostFrame, from: string): void {
    const { world } = this.#core;
    if (this.#subscriptions.get(from)?.id !== frame.id) return;
    for (const { chunk, changes } of frame.chunks) {
      const o = chunkOrigin(chunk);
      if (world.foreign.get(zoneIdAt(o.x, o.y))?.proc !== from) continue;
      world.forgetChanges(chunk);
      for (const change of changes) world.applyTile(change);
      world.knowChunk(chunk, true);
    }
    for (const change of frame.tiles) if (world.foreign.get(zoneIdAt(change.x, change.y))?.proc === from) world.applyTile(change);
    if (!frame.snapshot) return;
    const snap = snapshot.read(new Reader(frame.snapshot));
    for (const e of snap.enter) world.upsertGhost(e, from);
    for (const e of snap.change) world.updateGhost(e.id, e.comps, from);
    for (const id of snap.leave) world.dropGhost(id, from);
  }

  list(): Iterable<Zone> {
    return this.#core.world.zones.values();
  }
  /** After a reset: the leases that are still ours go back at once. */
  async releaseAll(): Promise<void> {
    const held = [...this.#held];
    this.#held = new Set();
    this.#subscribers.clear();
    this.#subscriptions.clear();
    await Promise.all(held.map((z) => this.#core.bus.release(`zone:${z}`).catch(() => undefined)));
  }
}
