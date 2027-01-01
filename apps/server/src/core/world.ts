import { content, tileSolid } from '@bml/content';
import {
  COMPONENT_BIT, type ComponentName, type EntityFull, type EntityKind, type ItemStack, type PartialComponents, type TileChange, type Vec, type ZoneTerrain,
  CHUNK_TILES, ENTITY_KINDS, WORLD_CHUNKS, Writer, chunkIdAt, chunkOf, chunkOrigin, clampY, deltaX, distance, footprint, indexInZone, tileKey, tileOf, wrapX,
  writeComponents, zoneIdAt,
} from '@bml/shared';
import type { Container, Entity, Player, Zone } from './api.ts';

export type Box = Omit<Container, 'slots'> & { slots: (ItemStack | undefined)[] };

/** The object behind `Entity`. Its class is private to the core: modules only see the read-only type. */
export class Ent implements Entity {
  readonly id: number;
  readonly kind: EntityKind;
  readonly def: number;
  pos: Vec;
  comps: PartialComponents;
  ghost = false;
  /** Process that owns it, for a ghost. */
  home = '';
  persistent = false;
  containers: Box[] = [];
  data: Record<string, object> = {};
  chunk = -1;
  zone = -1;
  /** Components changed since the last snapshot. */
  dirty = 0;
  /** Encodings of this tick, shared by all viewers. */
  full: Uint8Array | undefined;
  delta: Uint8Array | undefined;
  constructor(id: number, kind: EntityKind, def: number, pos: Vec, comps: PartialComponents) {
    this.id = id;
    this.kind = kind;
    this.def = def;
    this.pos = pos;
    this.comps = { ...comps, pos };
  }
}

export class PlayerEnt extends Ent implements Player {
  name = '';
  account = 0;
  epoch = 0;
  /** Gateway process, undefined while nobody is connected. */
  gateway: string | undefined;
  detachedAt = 0;
  lingerUntil = 0;
  frozen = false;
  speeds = new Map<string, number>();
  moves: { seq: number; dx: number; dy: number; run: boolean }[] = [];
  moveBudget = 0;
  /** Last movement applied, and the one the client was told about. */
  seq = 0;
  ackedSeq = -1;
  reset = true;
  known = new Set<number>();
  sentChunks = new Set<number>();
  /** Foreign containers on display: container id -> entity id. */
  open = new Map<number, number>();
  get online(): boolean {
    return this.gateway !== undefined;
  }
  get speedFactor(): number {
    let s = 1;
    for (const f of this.speeds.values()) s *= f;
    return s;
  }
}

export type OwnedZone = Zone & { epoch: number; terrain: ZoneTerrain; changes: Map<number, TileChange>; data: Record<string, object>; dataDirty: boolean; wantedAt: number };
type ForeignZone = { proc: string; terrain: ZoneTerrain | undefined; changes: Map<number, TileChange> };

const scratch = new Writer();

/** Everything this process knows of the world: what it owns, and ghosts of what its neighbours own near the border. */
export class World {
  entities = new Map<number, Ent>();
  players = new Map<number, PlayerEnt>();
  zones = new Map<number, OwnedZone>();
  foreign = new Map<number, ForeignZone>();
  /** Foreign chunks whose owner has told us the tile changes: only those can be walked on and shown. */
  foreignChunks = new Set<number>();
  #chunks = new Map<number, Set<Ent>>();
  #structures = new Map<number, Ent>();
  /** Tile changes since the last tick, by chunk. */
  tileEvents = new Map<number, TileChange[]>();
  #touched = new Set<Ent>();

  // To save at the next flush. Containers and entities are written with their latest state.
  dirtyEntities = new Set<Ent>();
  dirtyContainers = new Set<Box>();
  removedEntities = new Set<number>();
  removedContainers = new Set<number>();
  dirtyTiles = new Map<number, TileChange>();

  /** Forgets everything without saving: the truth is in PostgreSQL. */
  clear(): void {
    const all = [this.entities, this.players, this.zones, this.foreign, this.foreignChunks, this.#chunks, this.#structures, this.tileEvents, this.#touched, this.dirtyEntities, this.dirtyContainers, this.removedEntities, this.removedContainers, this.dirtyTiles];
    for (const c of all) c.clear();
  }

  // ---- Entities ----------------------------------------------------------------------------------------------
  add(e: Ent): void {
    this.entities.set(e.id, e);
    if (e instanceof PlayerEnt && !e.ghost) this.players.set(e.id, e);
    this.#index(e);
    this.#cover(e, true);
  }
  /** Forgets an entity without touching the database. */
  forget(e: Ent): void {
    this.#cover(e, false);
    this.#leaveChunk(e);
    this.entities.delete(e.id);
    this.players.delete(e.id);
    this.#touched.delete(e);
    this.dirtyEntities.delete(e);
  }
  remove(e: Ent): void {
    this.forget(e);
    if (!e.persistent) return;
    this.removedEntities.add(e.id);
    for (const c of e.containers) {
      this.dirtyContainers.delete(c);
      this.removedContainers.add(c.id);
    }
  }
  #index(e: Ent): void {
    const chunk = chunkIdAt(e.pos.x, e.pos.y);
    if (chunk === e.chunk) return;
    this.#leaveChunk(e);
    e.chunk = chunk;
    e.zone = zoneIdAt(e.pos.x, e.pos.y);
    const set = this.#chunks.get(chunk);
    if (set) set.add(e);
    else this.#chunks.set(chunk, new Set([e]));
  }
  #leaveChunk(e: Ent): void {
    const set = this.#chunks.get(e.chunk);
    if (set?.delete(e) && !set.size) this.#chunks.delete(e.chunk);
  }
  #cover(e: Ent, on: boolean): void {
    if (e.kind !== 'structure') return;
    const size = content.structures.byId(e.def)?.size ?? { w: 1, h: 1 };
    for (const t of footprint(e.pos.x, e.pos.y, size, e.comps.build?.rot ?? 0)) {
      const key = tileKey(t.x, t.y);
      if (on) this.#structures.set(key, e);
      else if (this.#structures.get(key) === e) this.#structures.delete(key);
    }
  }
  /** Moves to a place this process simulates. */
  place(e: Ent, to: Vec): void {
    const pos = { x: wrapX(to.x), y: clampY(to.y) };
    if (e.kind === 'structure') this.#cover(e, false);
    e.pos = pos;
    this.#index(e);
    this.set(e, { pos });
    if (e.kind === 'structure') this.#cover(e, true);
  }
  set(e: Ent, comps: PartialComponents): void {
    // A value the protocol cannot carry must fail here, in the code that set it, not in the snapshot of everyone.
    scratch.reset();
    writeComponents(scratch, comps);
    const turned = e.kind === 'structure' && comps.build !== undefined && comps.build.rot !== e.comps.build?.rot;
    if (turned) this.#cover(e, false);
    Object.assign(e.comps, comps);
    if (turned) this.#cover(e, true);
    for (const name of Object.keys(comps) as ComponentName[]) e.dirty |= COMPONENT_BIT[name];
    this.#touched.add(e);
    this.save(e);
  }
  /** Marks an entity for the next flush. */
  save(e: Ent): void {
    if (!e.ghost && (e.persistent || e.kind === 'player')) this.dirtyEntities.add(e);
  }
  in(chunk: number): Iterable<Ent> {
    return this.#chunks.get(chunk) ?? [];
  }
  near(pos: Vec, radius: number, kind?: EntityKind): Ent[] {
    const out: Ent[] = [];
    for (const chunk of chunksAround(pos, Math.ceil(radius / CHUNK_TILES))) {
      for (const e of this.in(chunk)) if ((!kind || e.kind === kind) && distance(pos, e.pos) <= radius) out.push(e);
    }
    return out;
  }
  structureAt(x: number, y: number): Ent | undefined {
    return this.#structures.get(tileKey(x, y));
  }

  // ---- Ghosts ------------------------------------------------------------------------------------------------
  upsertGhost(full: EntityFull, from: string): void {
    const existing = this.entities.get(full.id);
    if (existing) {
      // We have just adopted it, and this message was already on its way.
      if (!existing.ghost) return;
      existing.home = from;
      return this.updateGhost(full.id, full.comps, from);
    }
    const e = new Ent(full.id, full.kind, full.def, full.comps.pos ?? { x: 0, y: 0 }, full.comps);
    e.ghost = true;
    e.home = from;
    this.add(e);
  }
  // Only its current owner is listened to: after a handoff, the former one still has messages on their way.
  updateGhost(id: number, comps: PartialComponents, from: string): void {
    const e = this.entities.get(id);
    if (!e?.ghost || e.home !== from) return;
    if (comps.pos) this.place(e, comps.pos);
    this.set(e, comps);
  }
  dropGhost(id: number, from: string): void {
    const e = this.entities.get(id);
    if (e?.ghost && e.home === from) this.forget(e);
  }
  /** The entity now lives in another process. Viewers here keep seeing it without a gap. */
  toGhost(player: PlayerEnt, owner: string): void {
    const { id, kind, def, comps } = player;
    this.forget(player);
    this.upsertGhost({ id, kind, def, comps }, owner);
  }

  // ---- Tiles -------------------------------------------------------------------------------------------------
  /** Terrain of a loaded zone with its changes, owned or foreign. */
  terrainAt(x: number, y: number): ZoneTerrain | undefined {
    const zone = zoneIdAt(x, y);
    const owned = this.zones.get(zone);
    if (owned) return owned.terrain;
    return this.foreignChunks.has(chunkIdAt(x, y)) ? this.foreign.get(zone)?.terrain : undefined;
  }
  tile(x: number, y: number): { ground: number; object: number } | undefined {
    const t = this.terrainAt(x, y);
    const i = indexInZone(x, y);
    return t && { ground: t.ground[i]!, object: t.objects[i]! };
  }
  blocked = (x: number, y: number): boolean => {
    const t = this.terrainAt(x, y);
    if (!t) return true;
    const i = indexInZone(x, y);
    if (tileSolid(t.ground[i]!, t.objects[i]!)) return true;
    const s = this.structureAt(x, y);
    return s !== undefined && !!content.structures.byId(s.def)?.solid && !s.comps.open;
  };
  opaque(x: number, y: number): boolean {
    const t = this.tile(x, y);
    if (!t || content.grounds.byId(t.ground)?.opaque || content.objects.byId(t.object)?.opaque) return true;
    const s = this.structureAt(x, y);
    return s !== undefined && !!content.structures.byId(s.def)?.opaque && !s.comps.open;
  }
  sight(from: Vec, to: Vec): boolean {
    const dx = deltaX(from.x, to.x);
    const dy = to.y - from.y;
    const steps = Math.ceil(Math.hypot(dx, dy) * 4);
    for (let i = 1; i < steps; i++) {
      const x = Math.floor(wrapX(from.x + (dx * i) / steps));
      const y = Math.floor(from.y + (dy * i) / steps);
      // The end tiles do not count: one can look at a wall.
      if ((x !== Math.floor(to.x) || y !== Math.floor(to.y)) && (x !== Math.floor(from.x) || y !== Math.floor(from.y)) && this.opaque(x, y)) return false;
    }
    return true;
  }
  /** Applies a change to whichever copy we hold and tells the viewers. */
  applyTile(change: TileChange): boolean {
    const zone = zoneIdAt(change.x, change.y);
    const holder = this.zones.get(zone) ?? this.foreign.get(zone);
    if (!holder?.terrain) return false;
    applyChange(holder.terrain, change);
    const key = tileKey(change.x, change.y);
    holder.changes.set(key, { ...holder.changes.get(key), ...change });
    const chunk = chunkIdAt(change.x, change.y);
    const events = this.tileEvents.get(chunk);
    if (events) events.push(change);
    else this.tileEvents.set(chunk, [change]);
    return true;
  }
  setTile(change: TileChange): boolean {
    const zone = this.zones.get(zoneIdAt(change.x, change.y));
    if (!zone) return false;
    this.applyTile(change);
    const key = tileKey(change.x, change.y);
    this.dirtyTiles.set(key, zone.changes.get(key)!);
    return true;
  }
  /** Changes of one chunk, to bring a viewer of the terrain up to date. */
  changesIn(chunk: number): TileChange[] {
    const origin = chunkOrigin(chunk);
    const zone = this.zones.get(zoneIdAt(origin.x, origin.y));
    return zone ? [...zone.changes].filter(([key]) => chunkIdAt(tileOf(key).x, tileOf(key).y) === chunk).map(([, c]) => c) : [];
  }

  // ---- Encoding ------------------------------------------------------------------------------------------------
  /** Bytes of an entity entering a view, encoded once per tick. */
  full(e: Ent): Uint8Array {
    if (!e.full) {
      scratch.reset();
      scratch.varint(e.id);
      scratch.u8(ENTITY_KINDS.indexOf(e.kind));
      scratch.u16(e.def);
      writeComponents(scratch, e.comps);
      e.full = scratch.finish();
      this.#touched.add(e);
    }
    return e.full;
  }
  /** Bytes of what changed this tick, the same for everyone who already knows the entity. */
  delta(e: Ent): Uint8Array {
    if (!e.delta) {
      scratch.reset();
      scratch.varint(e.id);
      writeComponents(scratch, e.comps, e.dirty);
      e.delta = scratch.finish();
    }
    return e.delta;
  }
  endTick(): void {
    for (const e of this.#touched) {
      e.dirty = 0;
      e.full = undefined;
      e.delta = undefined;
    }
    this.#touched.clear();
    this.tileEvents.clear();
  }
}

export function applyChange(terrain: ZoneTerrain, { x, y, ground, object }: TileChange): void {
  const i = indexInZone(x, y);
  if (ground !== undefined) terrain.ground[i] = ground;
  if (object !== undefined) terrain.objects[i] = object;
}

/** Chunks within `radius` chunks, nearest first is not guaranteed. */
export function chunksAround(pos: Vec, radius: number): number[] {
  const c = chunkOf(chunkIdAt(pos.x, pos.y));
  const out: number[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    const y = c.y + dy;
    if (y < 0 || y >= WORLD_CHUNKS) continue;
    for (let dx = -radius; dx <= radius; dx++) out.push(y * WORLD_CHUNKS + ((c.x + dx + WORLD_CHUNKS) % WORLD_CHUNKS));
  }
  return out;
}
export const zoneOfChunk = (chunk: number): number => {
  const o = chunkOrigin(chunk);
  return zoneIdAt(o.x, o.y);
};
