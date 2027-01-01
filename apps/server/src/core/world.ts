import { content, tileSolid } from '@bml/content';
import {
  COMPONENT_BIT, type ComponentName, type EntityFull, type EntityKind, type ItemStack, type PartialComponents, type Pos, type StructureDef, type TileChange, type Vec, type ZoneTerrain,
  CHUNK_TILES, ENTITY_KINDS, WORLD_CHUNKS, WORLD_TILES, Writer, ZONE_TILES, chunkIdAt, chunkOf, chunkOrigin, clampY, deltaX, distance, footprint, indexInZone, isLevel, ROOM_TILES, roomAround, tileKey, tileOf, wrapX,
  entityFull, writeComponents, zoneIdAt, zoneOrigin,
} from '@bml/shared';
import type { Container, Entity, Player, Zone } from './api.ts';

export type Box = Omit<Container, 'slots'> & { slots: (ItemStack | undefined)[] };

/** The object behind `Entity`. Its class is private to the core: modules only see the read-only type. */
export class Ent implements Entity {
  readonly id: number;
  readonly kind: EntityKind;
  readonly def: number;
  pos: Pos;
  comps: PartialComponents;
  ghost = false;
  /** Process that owns it, for a ghost. */
  home = '';
  persistent = false;
  /** Changing process or leaving: nothing may change it any more. */
  frozen = false;
  /** Factors on the speed of a player on foot or of a carrier, by `<lot>:<reason>`. */
  speeds = new Map<string, number>();
  containers: Box[] = [];
  data: Record<string, object> = {};
  chunk = -1;
  zone = -1;
  /** Closed room it is in, as of `rooms` version `roomAt`. Structures that make the wall are in none, and always seen. */
  room = 0;
  roomAt = -1;
  /** Components changed since the last snapshot. */
  dirty = 0;
  /** Encodings of this tick, shared by all viewers. */
  full: Uint8Array | undefined;
  delta: Uint8Array | undefined;
  constructor(id: number, kind: EntityKind, def: number, pos: Pos, comps: PartialComponents) {
    this.id = id;
    this.kind = kind;
    this.def = def;
    this.pos = pos;
    this.comps = { ...comps, pos };
  }
  get speedFactor(): number {
    let s = 1;
    for (const f of this.speeds.values()) s *= f;
    return s;
  }
}

export class PlayerEnt extends Ent implements Player {
  name = '';
  account = 0;
  epoch = 0;
  /** Gateway process, undefined while nobody is connected. */
  gateway: string | undefined;
  detachedAt = 0;
  /** What he sat on when he was last saved, until it is there too. */
  saddle: { carrier: number; seat: number; /** Tiles between the two, at most */ reach: number } | undefined;
  lingerUntil = 0;
  moves: { seq: number; dx: number; dy: number; run: boolean }[] = [];
  moveBudget = 0;
  /** Last movement applied, and the one the client was told about. */
  seq = 0;
  ackedSeq = -1;
  reset = true;
  known = new Set<number>();
  sentChunks = new Set<number>();
  /** Among them, those that changed out of view: sent again when they come back in view. */
  staleChunks = new Set<number>();
  /** Foreign containers on display: container id -> entity id. */
  open = new Map<number, number>();
  get online(): boolean {
    return this.gateway !== undefined;
  }
}

export type OwnedZone = Zone & { epoch: number; /** By level; the ground is always there, the others when somebody is near */ levels: Map<number, ZoneTerrain>; changes: Map<number, TileChange>; data: Record<string, object>; dataDirty: boolean; generated: Generated; wantedAt: number; /** What PostgreSQL showed when its entities were last read: see `inSnapshot` */ read: string };
type ForeignZone = { id: number; proc: string; levels: Map<number, ZoneTerrain>; changes: Map<number, TileChange>; generated: Generated };
/** What the generator had put where something changed since. */
type Generated = Map<number, { ground: number; object: number }>;
/** A rectangle of tiles of one level, its last ones included. */
type Area = { level: number; left: number; top: number; right: number; bottom: number };

const scratch = new Writer();
/** Tiles one may look from before the oldest is forgotten. */
const MAX_VIEWS = 2048;
/** Further than any client is told about: beyond, an answer is not kept. */
const VIEW_TILES = 64;
/** Changes sorted out one by one. Beyond, when a base loads or a tower falls, all that is known around them is forgotten. */
const MAX_CHANGED = 32;

/** Everything this process knows of the world: what it owns, and ghosts of what its neighbours own near the border. */
export class World {
  entities = new Map<number, Ent>();
  players = new Map<number, PlayerEnt>();
  zones = new Map<number, OwnedZone>();
  foreign = new Map<number, ForeignZone>();
  /** Foreign chunks whose owner has told us the tile changes: only those can be walked on and shown. */
  foreignChunks = new Set<number>();
  #chunks = new Map<number, Set<Ent>>();
  /** Several share a tile: a rug under a table, a curtain on a window. */
  #structures = new Map<number, Ent[]>();
  #roofs = new Map<number, Ent[]>();
  /** Closed room of each tile already asked about: 0 = none. What a change may have altered is forgotten before the next question. */
  #rooms = new Map<number, number>();
  /** Tiles around a closed room that let light through: windows, open doors. */
  #openings = new Map<number, Vec[]>();
  /** Same life: a ray asks for the same tiles at every tick. */
  #opaque = new Map<number, boolean>();
  /**
   * Same life: what one sees of other rooms, by tile of the observer, then by tile of the target. Nearly all of it is the
   * answer of a ray, and stays true when rooms change; `walls` lists the targets for which the rooms count too.
   */
  #views = new Map<number, { asOf: number; rooms: number; seen: Map<number, boolean>; walls: Set<number> }>();
  #roomVersion = 0;
  /** Tiles changed since those answers were given, with what may differ: the walls of a room, or only what one sees through. */
  #changed = new Map<number, { at: Pos; walls: boolean }>();
  /** The last changes, the first being number `#passed`: what was seen from a tile is sorted out when somebody looks from there again. */
  #past: Pos[][] = [];
  #passed = 0;
  /** Where everything may have changed: a zone that loads, a chunk that a neighbour tells us about. */
  #areas: Area[] = [];
  #nextRoom = 1;
  /** Tile changes since the last tick, by chunk. */
  tileEvents = new Map<number, TileChange[]>();
  #touched = new Set<Ent>();
  /** While somebody reads entities from PostgreSQL: receives those that leave in the meantime. */
  witness: Set<number> | undefined;

  // To save at the next flush. Containers and entities are written with their latest state.
  dirtyEntities = new Set<Ent>();
  dirtyContainers = new Set<Box>();
  removedEntities = new Set<number>();
  removedContainers = new Set<number>();
  dirtyTiles = new Map<number, TileChange>();

  /** Forgets everything without saving: the truth is in PostgreSQL. */
  clear(): void {
    const all = [this.entities, this.players, this.zones, this.foreign, this.foreignChunks, this.#chunks, this.#structures, this.#roofs, this.tileEvents, this.#touched, this.dirtyEntities, this.dirtyContainers, this.removedEntities, this.removedContainers, this.dirtyTiles];
    for (const c of [...all, this.#rooms, this.#openings, this.#opaque, this.#views, this.#changed]) c.clear();
    this.#areas = [];
    this.#roomVersion++;
  }

  // ---- Entities ----------------------------------------------------------------------------------------------
  add(e: Ent): void {
    // A value the protocol cannot carry must fail here, not in the snapshot of everyone around.
    scratch.reset();
    entityFull.write(scratch, e);
    // The ghost it was, seen from a neighbour.
    const before = this.entities.get(e.id);
    if (before) this.forget(before);
    this.entities.set(e.id, e);
    if (e instanceof PlayerEnt && !e.ghost) this.players.set(e.id, e);
    this.#index(e);
    this.#cover(e, true);
  }
  /** False for an object kept after its entity has left, or after the state was dropped: writing it would bring the past back. */
  has(e: Ent): boolean {
    return this.entities.get(e.id) === e;
  }
  /** Forgets an entity without touching the database. */
  forget(e: Ent): void {
    if (!this.has(e)) return;
    if (!e.ghost) this.witness?.add(e.id);
    this.#cover(e, false);
    this.#leaveChunk(e);
    this.entities.delete(e.id);
    this.players.delete(e.id);
    this.#touched.delete(e);
    this.dirtyEntities.delete(e);
  }
  remove(e: Ent): void {
    if (!this.has(e)) return;
    this.forget(e);
    if (!e.persistent) return;
    this.removedEntities.add(e.id);
    for (const c of e.containers) {
      this.dirtyContainers.delete(c);
      this.removedContainers.add(c.id);
    }
  }
  #index(e: Ent): void {
    e.roomAt = -1;
    const chunk = chunkIdAt(e.pos.x, e.pos.y, e.pos.level);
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
    const def = content.structures.byId(e.def);
    const size = def?.size ?? { w: 1, h: 1 };
    const index = def?.roof ? this.#roofs : this.#structures;
    for (const t of footprint(e.pos.x, e.pos.y, size, e.comps.build?.rot ?? 0)) {
      const key = tileKey(t.x, t.y, e.pos.level);
      if (def?.roof || def?.encloses || def?.opaque) this.#change({ x: t.x, y: t.y, level: e.pos.level }, !!(def.roof || def.encloses));
      const others = (index.get(key) ?? []).filter((s) => s !== e);
      if (on) others.push(e);
      if (others.length) index.set(key, others);
      else index.delete(key);
    }
  }
  /** Moves to a place this process simulates. */
  place(e: Ent, to: Pos): void {
    if (!this.has(e)) return;
    const pos = { x: wrapX(to.x), y: clampY(to.y), level: to.level };
    if (!Number.isFinite(pos.x + pos.y) || !isLevel(pos.level)) throw new Error('not a position');
    if (e.kind === 'structure') this.#cover(e, false);
    e.pos = pos;
    this.#index(e);
    this.set(e, { pos });
    if (e.kind === 'structure') this.#cover(e, true);
  }
  set(e: Ent, comps: PartialComponents): void {
    if (!this.has(e)) return;
    // A value the protocol cannot carry must fail here, in the code that set it, not in the snapshot of everyone.
    scratch.reset();
    writeComponents(scratch, comps);
    const turned = e.kind === 'structure' && comps.build !== undefined && comps.build.rot !== e.comps.build?.rot;
    if (turned) this.#cover(e, false);
    const def = comps.open !== undefined && comps.open !== !!e.comps.open && e.kind === 'structure' ? content.structures.byId(e.def) : undefined;
    Object.assign(e.comps, comps);
    if (def?.opaque) for (const t of footprint(e.pos.x, e.pos.y, def.size, e.comps.build?.rot ?? 0)) this.#change({ x: t.x, y: t.y, level: e.pos.level }, false);
    if (turned) this.#cover(e, true);
    for (const name of Object.keys(comps) as ComponentName[]) e.dirty |= COMPONENT_BIT[name];
    this.#touched.add(e);
    this.save(e);
  }
  /** Marks an entity for the next flush. */
  save(e: Ent): void {
    if (this.saves(e) && this.has(e)) this.dirtyEntities.add(e);
  }
  /** Whether an entity and its containers are written in PostgreSQL by this process. */
  saves(e: Ent): boolean {
    return !e.ghost && (e.persistent || e.kind === 'player');
  }
  in(chunk: number): Iterable<Ent> {
    return this.#chunks.get(chunk) ?? [];
  }
  /** On the same level: chunks belong to one. */
  near(pos: Pos, radius: number, kind?: EntityKind): Ent[] {
    const out: Ent[] = [];
    for (const chunk of chunksAround(pos, Math.ceil(radius / CHUNK_TILES))) {
      for (const e of this.in(chunk)) if ((!kind || e.kind === kind) && distance(pos, e.pos) <= radius) out.push(e);
    }
    return out;
  }
  /** What stands in the way first: a wall before the rug it stands on. Roofs are only in `structuresAt`. */
  structureAt(x: number, y: number, level: number): Ent | undefined {
    const all = this.#structures.get(tileKey(x, y, level));
    if (!all || all.length === 1) return all?.[0];
    return all.find((s) => content.structures.byId(s.def)?.solid || content.structures.byId(s.def)?.encloses) ?? all.at(-1);
  }
  structuresAt(x: number, y: number, level: number): Ent[] {
    const key = tileKey(x, y, level);
    return [...(this.#structures.get(key) ?? []), ...(this.#roofs.get(key) ?? [])];
  }
  #stands(x: number, y: number, level: number, test: (def: StructureDef, e: Ent) => unknown): boolean {
    const all = this.#structures.get(tileKey(x, y, level));
    if (!all) return false;
    return all.some((e) => {
      const def = content.structures.byId(e.def);
      return def && test(def, e);
    });
  }

  // ---- Rooms -------------------------------------------------------------------------------------------------
  /** A neighbour has told us about this chunk, or we stop following it. */
  knowChunk(chunk: number, known: boolean): void {
    if (known === this.foreignChunks.has(chunk)) return;
    if (known) this.foreignChunks.add(chunk);
    else this.foreignChunks.delete(chunk);
    this.#changeArea(chunkOrigin(chunk), CHUNK_TILES);
  }
  #change(at: Pos, walls: boolean): void {
    const key = tileKey(at.x, at.y, at.level);
    this.#changed.set(key, { at, walls: walls || !!this.#changed.get(key)?.walls });
  }
  /** What is less than a zone apart makes one area: each of them costs a look at all that is known. */
  #changeArea({ x, y, level }: Pos, tiles: number): void {
    const fresh: Area = { level, left: x, top: y, right: x + tiles - 1, bottom: y + tiles - 1 };
    for (const a of this.#areas) {
      const both: Area = { level, left: Math.min(a.left, fresh.left), top: Math.min(a.top, fresh.top), right: Math.max(a.right, fresh.right), bottom: Math.max(a.bottom, fresh.bottom) };
      if (a.level === level && Math.max(both.right - both.left, both.bottom - both.top) < ZONE_TILES) return void Object.assign(a, both);
    }
    this.#areas.push(fresh);
  }
  /**
   * Forgets what the changes may have altered, and only that: neither a door that moves in a glass house nor a zone that
   * loads far away must cost the view of everyone on everything. Called before each answer.
   */
  #refresh(): void {
    if (!this.#changed.size && !this.#areas.length) return;
    if (this.#changed.size > MAX_CHANGED) {
      for (const { at } of this.#changed.values()) this.#changeArea(at, 1);
      this.#changed.clear();
    }
    const areas = this.#areas;
    const changes = [...this.#changed].map(([key, { at, walls }]) => ({ key, at, walls }));
    this.#areas = [];
    this.#changed.clear();
    const around = (key: number, tiles: number): boolean => areas.some((a) => within(a, tileOf(key), tiles));
    if (areas.length) {
      for (const key of this.#opaque.keys()) if (around(key, 0)) this.#opaque.delete(key);
      for (const eye of this.#views.keys()) if (around(eye, VIEW_TILES + 1)) this.#views.delete(eye);
    }
    for (const { key } of changes) this.#opaque.delete(key);
    const walls = changes.filter((c) => c.walls);
    const beside = ({ x, y, level }: Pos): number[] => [-1, 0, 1].flatMap((dy) => [-1, 0, 1].flatMap((dx) => this.#rooms.get(tileKey(wrapX(x + dx), clampY(y + dy), level)) || []));
    const redone = new Set(walls.flatMap((c) => beside(c.at)));
    if (areas.length) for (const [key, room] of this.#rooms) if (room && !redone.has(room) && around(key, 1)) redone.add(room);
    for (const { at, key } of changes) {
      for (const room of new Set(beside(at))) {
        if (redone.has(room) || this.#rooms.get(key) === room) continue;
        const others = this.#openings.get(room)!.filter((t) => t.x !== at.x || t.y !== at.y);
        this.#openings.set(room, this.opaque(at.x, at.y, at.level) ? others : [...others, { x: at.x, y: at.y }]);
      }
    }
    if (walls.length || areas.length) {
      for (const [key, room] of this.#rooms) {
        // Where there was no room, one may have just been closed: it holds the tile that changed, hence is not far.
        if (room ? redone.has(room) : around(key, ROOM_TILES) || walls.some(({ at }) => near(at, tileOf(key), ROOM_TILES))) this.#rooms.delete(key);
      }
      for (const room of redone) this.#openings.delete(room);
      this.#roomVersion++;
    }
    if (!changes.length) return;
    this.#past.push(changes.map((c) => c.at));
    if (this.#past.length > MAX_CHANGED) {
      this.#past.shift();
      this.#passed++;
    }
  }
  /** What one has already seen from a tile, and that nothing has changed since. */
  #viewsFrom(eye: number, from: Pos): { seen: Map<number, boolean>; walls: Set<number> } {
    const now = this.#passed + this.#past.length;
    const known = this.#views.get(eye);
    if (!known || known.asOf < this.#passed) {
      if (!known && this.#views.size >= MAX_VIEWS) this.#views.delete(this.#views.keys().next().value!);
      const fresh = { asOf: now, rooms: this.#roomVersion, seen: new Map<number, boolean>(), walls: new Set<number>() };
      this.#views.set(eye, fresh);
      return fresh;
    }
    if (known.rooms !== this.#roomVersion) {
      for (const target of known.walls) known.seen.delete(target);
      known.walls.clear();
      known.rooms = this.#roomVersion;
    }
    if (known.asOf === now) return known;
    const tiles = this.#past.slice(known.asOf - this.#passed).flat().filter((t) => near(t, from, VIEW_TILES + 1));
    known.asOf = now;
    if (tiles.length) {
      for (const target of known.seen.keys()) {
        const to = tileOf(target);
        // One tile more on each side: a ray also looks at the corners it brushes.
        if (tiles.some((t) => crosses(from, { x: to.x + 0.5, y: to.y + 0.5 }, t, 1.5))) known.seen.delete(target);
      }
    }
    return known;
  }
  #covered(x: number, y: number, level: number): boolean {
    if (level < 0) return true;
    const t = this.tile(x, y, level);
    return (!!t && !!content.grounds.byId(t.ground)?.cover) || this.#roofs.has(tileKey(x, y, level));
  }
  /** A tile we know nothing about counts as a wall: better to hide too much at the edge of what we know. */
  #encloses(x: number, y: number, level: number): boolean {
    const t = this.tile(x, y, level);
    if (!t || content.grounds.byId(t.ground)?.opaque || content.objects.byId(t.object)?.encloses) return true;
    return this.#stands(x, y, level, (def) => def.encloses);
  }
  /** Number of the closed room around a place, 0 outside. Valid until something is built or dug. */
  roomOf(at: Pos): number {
    this.#refresh();
    const [x, y] = [Math.floor(at.x), Math.floor(at.y)];
    if (!this.#covered(x, y, at.level)) return 0;
    const key = tileKey(x, y, at.level);
    const known = this.#rooms.get(key);
    if (known !== undefined) return known;
    const open: { x: number; y: number }[] = [];
    const room = roomAround(x, y, { covered: (tx, ty) => this.#covered(wrapX(tx), ty, at.level), encloses: (tx, ty) => this.#encloses(wrapX(tx), ty, at.level) }, open);
    const id = room ? this.#nextRoom++ : 0;
    this.#rooms.set(key, id);
    for (const t of room ?? open) this.#rooms.set(tileKey(wrapX(t.x), t.y, at.level), id);
    if (room) this.#openings.set(id, this.#openingsOf(room, at.level));
    return id;
  }
  #openingsOf(room: Vec[], level: number): Vec[] {
    const inside = new Set(room.map((t) => tileKey(wrapX(t.x), t.y, level)));
    const out = new Map<number, Vec>();
    for (const t of room) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const [x, y] = [wrapX(t.x + dx), clampY(t.y + dy)];
          const key = tileKey(x, y, level);
          if (!inside.has(key) && !out.has(key) && !this.opaque(x, y, level)) out.set(key, { x, y });
        }
      }
    }
    return [...out.values()];
  }
  /** One sees in or out of a room through its openings only. Spares a ray for nearly everything a house contains. */
  #opens(room: number, from: Pos, to: Pos): boolean {
    return !room || this.#openings.get(room)!.some((t) => crosses(from, to, t));
  }
  /** Whether a tile touches a room, corners included. */
  #borders(at: Pos, room: number): boolean {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (this.roomOf({ x: wrap(at.x + dx), y: clampY(at.y + dy), level: at.level }) === room) return true;
    return false;
  }
  #roomOfEntity(e: Ent): number {
    this.#refresh();
    if (e.roomAt !== this.#roomVersion) {
      e.room = this.roomOf(e.pos);
      e.roomAt = this.#roomVersion;
    }
    return e.room;
  }
  /**
   * The only answer to "may this one know about that?": snapshots, voice, hands and weapons all ask it. Same level, and
   * either in the same room (a wall is in all those it closes), both outside, or with an opening in view: an open door, a window. Walls and doors
   * themselves are always seen. It says nothing about range. Every place counts as the centre of its tile.
   */
  canPerceive(observer: Pos | Ent, target: Pos | Ent): boolean {
    const [from, to] = [observer instanceof Ent ? observer.pos : observer, target instanceof Ent ? target.pos : target];
    if (from.level !== to.level) return false;
    if (target instanceof Ent && target.kind === 'structure') {
      const def = content.structures.byId(target.def);
      if (def?.encloses || def?.roof) return true;
    }
    const [a, b] = [observer, target].map((x) => (x instanceof Ent ? this.#roomOfEntity(x) : this.roomOf(x)));
    return a === b || this.#sees(a!, b!, from, to);
  }
  #sees(a: number, b: number, from: Pos, to: Pos): boolean {
    const [fx, fy, tx, ty] = [Math.floor(from.x), Math.floor(from.y), Math.floor(to.x), Math.floor(to.y)];
    const [eye, target] = [tileKey(fx, fy, from.level), tileKey(tx, ty, to.level)];
    const [p, q] = [{ x: fx + 0.5, y: fy + 0.5, level: from.level }, { x: tx + 0.5, y: ty + 0.5, level: to.level }];
    const views = this.#viewsFrom(eye, p);
    let seen = views.seen.get(target);
    if (seen === undefined) {
      // A wall is in no room: what hangs on it is seen from all those it closes, and without any opening.
      const hung = this.#encloses(tx, ty, to.level);
      const onWall = hung || this.#encloses(fx, fy, from.level);
      seen = (hung && !!a && this.#borders(q, a)) || ((onWall || (this.#opens(a, p, q) && this.#opens(b, p, q))) && this.sight(p, q));
      if (near(from, to, VIEW_TILES)) {
        views.seen.set(target, seen);
        // From any other tile, a ray that goes through a wall goes through an opening: the rooms only spare it.
        if (onWall || this.opaque(fx, fy, from.level) || this.opaque(tx, ty, to.level)) views.walls.add(target);
      }
    }
    return seen;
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
    const e = new Ent(full.id, full.kind, full.def, full.comps.pos ?? { x: 0, y: 0, level: 0 }, full.comps);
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
  toGhost(e: Ent, owner: string): void {
    const { id, kind, def, comps } = e;
    this.forget(e);
    this.upsertGhost({ id, kind, def, comps }, owner);
  }

  // ---- Tiles -------------------------------------------------------------------------------------------------
  /** Terrain of a loaded zone with its changes, owned or foreign. */
  terrainAt(x: number, y: number, level: number): ZoneTerrain | undefined {
    const zone = zoneIdAt(x, y);
    const owned = this.zones.get(zone);
    if (owned) return owned.levels.get(level);
    return this.foreignChunks.has(chunkIdAt(x, y, level)) ? this.foreign.get(zone)?.levels.get(level) : undefined;
  }
  tile(x: number, y: number, level: number): { ground: number; object: number } | undefined {
    const t = this.terrainAt(x, y, level);
    const i = indexInZone(x, y);
    return t && { ground: t.ground[i]!, object: t.objects[i]! };
  }
  #walls = new Map<number, (x: number, y: number) => boolean>();
  /** `blocked` on one level, for `stepMovement`. */
  blockedOn(level: number): (x: number, y: number) => boolean {
    let on = this.#walls.get(level);
    if (!on) this.#walls.set(level, (on = (x, y) => this.blocked(x, y, level)));
    return on;
  }
  blocked = (x: number, y: number, level: number): boolean => {
    const t = this.terrainAt(x, y, level);
    if (!t) return true;
    const i = indexInZone(x, y);
    if (tileSolid(t.ground[i]!, t.objects[i]!)) return true;
    return this.#stands(x, y, level, (def, e) => def.solid && !e.comps.open);
  };
  opaque(x: number, y: number, level: number): boolean {
    this.#refresh();
    const key = tileKey(x, y, level);
    let known = this.#opaque.get(key);
    if (known === undefined) this.#opaque.set(key, (known = this.#isOpaque(x, y, level)));
    return known;
  }
  #isOpaque(x: number, y: number, level: number): boolean {
    const t = this.tile(x, y, level);
    if (!t || content.grounds.byId(t.ground)?.opaque || content.objects.byId(t.object)?.opaque) return true;
    return this.#stands(x, y, level, (def, e) => def.opaque && !e.comps.open);
  }
  /** Nothing opaque in between, and no passing where two walls touch by a corner. With `blocked`, whether a body gets there straight: a window or a fence stops it. */
  sight(from: Pos, to: Pos, stops: 'opaque' | 'blocked' = 'opaque'): boolean {
    if (from.level !== to.level) return false;
    const dx = offset(from.x, to.x);
    const dy = to.y - from.y;
    const steps = Math.ceil(Math.hypot(dx, dy) * 4);
    let [lastX, lastY] = [Math.floor(from.x), Math.floor(from.y)];
    for (let i = 1; i <= steps; i++) {
      const x = Math.floor(wrap(from.x + (dx * i) / steps));
      const y = Math.floor(from.y + (dy * i) / steps);
      if (x === lastX && y === lastY) continue;
      if (x !== lastX && y !== lastY && this[stops](lastX, y, from.level) && this[stops](x, lastY, from.level)) return false;
      [lastX, lastY] = [x, y];
      // The end tiles do not count: one can look at a wall.
      if ((x !== Math.floor(to.x) || y !== Math.floor(to.y)) && this[stops](x, y, from.level)) return false;
    }
    return true;
  }
  /** Applies a change to whichever copy we hold and tells the viewers. */
  applyTile(change: TileChange): boolean {
    const zone = zoneIdAt(change.x, change.y);
    const holder = this.zones.get(zone) ?? this.foreign.get(zone);
    if (!holder) return false;
    const terrain = holder.levels.get(change.level);
    const key = tileKey(change.x, change.y, change.level);
    if (terrain) {
      const { ground, objects } = terrain;
      const i = indexInZone(change.x, change.y);
      const look = (): boolean[] => {
        const [g, o] = [content.grounds.byId(ground[i]!), content.objects.byId(objects[i]!)];
        return [!!g?.cover, !!(g?.opaque || o?.encloses), !!(g?.opaque || o?.opaque)];
      };
      const before = look();
      if (!holder.generated.has(key)) holder.generated.set(key, { ground: ground[i]!, object: objects[i]! });
      applyChange(terrain, change);
      const after = look();
      // A flower picked or a stone cut hides nothing and shows nothing.
      if (after.some((v, n) => v !== before[n])) this.#change({ x: change.x, y: change.y, level: change.level }, after[0] !== before[0] || after[1] !== before[1]);
    }
    holder.changes.set(key, { ...holder.changes.get(key), ...change });
    const chunk = chunkIdAt(change.x, change.y, change.level);
    const events = this.tileEvents.get(chunk);
    if (events) events.push(change);
    else this.tileEvents.set(chunk, [change]);
    return true;
  }
  setTile(change: TileChange): boolean {
    const zone = this.zones.get(zoneIdAt(change.x, change.y));
    if (!zone) return false;
    this.applyTile(change);
    const key = tileKey(change.x, change.y, change.level);
    this.dirtyTiles.set(key, zone.changes.get(key)!);
    return true;
  }
  /** As the generator made it, and nothing is saved about it any more. False where this process does not simulate that level. */
  restoreTile(x: number, y: number, level: number): boolean {
    const zone = this.zones.get(zoneIdAt(x, y));
    if (!zone?.levels.has(level)) return false;
    if (this.#undo(zone, { x, y, level })) this.dirtyTiles.set(tileKey(x, y, level), { x, y, level });
    return true;
  }
  #undo(zone: OwnedZone | ForeignZone, at: Pos): boolean {
    const key = tileKey(at.x, at.y, at.level);
    const first = zone.generated.get(key);
    if (!first) return false;
    this.applyTile({ ...at, ...first });
    zone.generated.delete(key);
    return zone.changes.delete(key);
  }
  /** A neighbour tells us the changes of a chunk from the start: one that we knew may have been restored since. */
  forgetChanges(chunk: number): void {
    const o = chunkOrigin(chunk);
    const zone = this.foreign.get(zoneIdAt(o.x, o.y));
    for (const { x, y, level } of zone?.changes.values() ?? []) if (chunkIdAt(x, y, level) === chunk) this.#undo(zone!, { x, y, level });
  }
  /** Changes of one chunk, to bring a viewer of the terrain up to date. */
  changesIn(chunk: number): TileChange[] {
    const origin = chunkOrigin(chunk);
    const zone = this.zones.get(zoneIdAt(origin.x, origin.y));
    return zone ? [...zone.changes].filter(([key]) => chunkIdAt(tileOf(key).x, tileOf(key).y, tileOf(key).level) === chunk).map(([, c]) => c) : [];
  }
  /** A level has just been generated: applies what players changed there. */
  addLevel(zone: OwnedZone | ForeignZone, level: number, terrain: ZoneTerrain): void {
    for (const [key, change] of zone.changes) {
      if (change.level !== level) continue;
      const i = indexInZone(change.x, change.y);
      zone.generated.set(key, { ground: terrain.ground[i]!, object: terrain.objects[i]! });
      applyChange(terrain, change);
    }
    zone.levels.set(level, terrain);
    this.#changeArea({ ...zoneOrigin(zone.id), level }, ZONE_TILES);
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

/** `wrapX` and `deltaX` without their divisions, in the loops that run for every pair of tiles in view. */
const wrap = (x: number): number => (x >= 0 && x < WORLD_TILES ? x : wrapX(x));
const offset = (a: number, b: number): number => (Math.abs(b - a) < WORLD_TILES / 2 ? b - a : deltaX(a, b));

/** Same level, and within so many tiles along each axis. */
const near = (a: Pos, b: Pos, tiles: number): boolean => a.level === b.level && Math.abs(a.y - b.y) <= tiles && Math.abs(offset(a.x, b.x)) <= tiles;

const within = (a: Area, at: Pos, tiles: number): boolean => a.level === at.level && at.y >= a.top - tiles && at.y <= a.bottom + tiles && Math.abs(offset((a.left + a.right) / 2, at.x)) <= (a.right - a.left) / 2 + tiles;

/** Whether the line between two places touches a tile, or a square of `half` tiles around its centre. */
function crosses(from: Vec, to: Vec, tile: Vec, half = 0.5): boolean {
  const [dx, dy] = [offset(from.x, to.x), to.y - from.y];
  const [x, y] = [offset(from.x, tile.x + 0.5), tile.y + 0.5 - from.y];
  if (Math.abs(x - dx / 2) > Math.abs(dx) / 2 + half || Math.abs(y - dy / 2) > Math.abs(dy) / 2 + half) return false;
  return Math.abs(dx * y - dy * x) <= (Math.abs(dx) + Math.abs(dy)) * half + 1e-6;
}

export function applyChange(terrain: ZoneTerrain, { x, y, ground, object }: TileChange): void {
  const i = indexInZone(x, y);
  if (ground !== undefined) terrain.ground[i] = ground;
  if (object !== undefined) terrain.objects[i] = object;
}

/** Chunks of the same level within `radius` chunks, nearest first is not guaranteed. */
export function chunksAround(pos: Pos, radius: number): number[] {
  const c = chunkOf(chunkIdAt(pos.x, pos.y, pos.level));
  const out: number[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    const y = c.y + dy;
    if (y < 0 || y >= WORLD_CHUNKS) continue;
    for (let dx = -radius; dx <= radius; dx++) out.push(chunkIdAt((c.x + dx) * CHUNK_TILES, y * CHUNK_TILES, pos.level));
  }
  return out;
}
export const zoneOfChunk = (chunk: number): number => {
  const o = chunkOrigin(chunk);
  return zoneIdAt(o.x, o.y);
};
