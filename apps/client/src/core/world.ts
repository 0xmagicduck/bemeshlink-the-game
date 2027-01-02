import { content, tileSolid } from '@bml/content';
import { DRIVER, type MoveInput, MOVE_STEP_MS, type Pos, type Readout, type ServerMessages, type Vec, type Weather, WALK_SPEED, chunkIdAt, chunkOf, deltaX, distance, footprint, indexInChunk, stepMovement, tileKey, wrapX } from '@bml/shared';
import { computed, signal } from '@preact/signals';
import type { ClientContainer, ClientEntity } from './api.ts';
import type { Net } from './net.ts';

/** Others are shown this late, so that there is almost always a position on each side to interpolate. */
const DELAY_MS = 150;
const TICK_MS = 100;
/** A snapshot later than this leaves nothing to walk towards: what is left of `DELAY_MS` after one tick. */
const SPARE_MS = DELAY_MS - TICK_MS;
/** Once the line is quick again, others walk this much faster until they are on time, which nobody sees. */
const CATCH_UP = 0.05;
/** The server has stalled for long, or another one speaks: its time starts again. */
const LATE_MS = 400;
/** Between a carrier and the cart it pulls. */
const ROPE_TILES = 1.3;
/** Farther than this, it is a teleport. */
const JUMP_TILES = 4;

/** `at`: in the time of the server, one tick every 100 ms, whatever the network did on the way. */
type Sample = { at: number; pos: Pos };
type Tracked = { -readonly [K in keyof ClientEntity]: ClientEntity[K] } & { trail: Sample[] };
/** `stamp` and `version` change when the ground, or what stands on it, must be drawn again. */
export type Chunk = { id: number; biome: number; ground: Uint8Array; objects: Uint16Array; stamp: number; version: number };

const between = (a: Pos, b: Pos, t: number): Pos => ({ level: b.level,  x: wrapX(a.x + deltaX(a.x, b.x) * t), y: a.y + (b.y - a.y) * t });

/** What the client knows: terrain, entities, containers, and its own predicted movement. */
export class ClientWorld {
  readonly entities = new Map<number, Tracked>();
  readonly chunks = new Map<number, Chunk>();
  readonly revision = signal(0);
  readonly containers = signal<ReadonlyMap<number, ClientContainer>>(new Map());
  readonly hold = signal(0);
  readonly weather = signal<Weather | undefined>(undefined);
  readonly playing = signal(false);
  readonly me = signal<ClientEntity | undefined>(undefined);
  /** What the objects carried let the interface show. */
  readonly readouts = computed<ReadonlySet<Readout>>(() => {
    const own = [...this.containers.value.values()].filter((c) => c.entity === undefined);
    return new Set(own.flatMap((c) => c.slots.flatMap((s) => (s && content.items.byId(s.item)?.readouts) ?? [])));
  });
  #net: Net;
  #clock = { now: Date.now(), real: performance.now(), scale: 1 };
  #solid = new Map<number, number>();
  /** Where the carts that are pulled are shown. */
  #pulled = new Map<number, Pos>();
  /** `performance.now()` at tick 0. */
  #began: number | undefined;
  /** What could still be taken from it, in ms. */
  #behind = 0;
  #stamps = 0;

  // Prediction.
  #id = 0;
  #seq = 0;
  #pending: (MoveInput & { seq: number })[] = [];
  #speed = WALK_SPEED;
  #before: Pos = { x: 0, y: 0, level: 0 };
  #predicted: Pos = { x: 0, y: 0, level: 0 };
  /** Gap left by a correction, absorbed little by little. */
  #error: Vec = { x: 0, y: 0 };
  #rest = 0;
  #moving = false;
  /** Where the player last went, as a unit vector. */
  heading: Vec = { x: 0, y: 1 };

  constructor(net: Net) {
    this.#net = net;
    net.on('welcome', (w) => {
      this.#id = w.player;
      this.#clock = { now: w.now, real: performance.now(), scale: w.scale };
      this.#pending = [];
      this.#correct(w.pos, w.pos);
      this.containers.value = new Map();
      this.playing.value = true;
    });
    net.on('clock', (c) => (this.#clock = { ...c, real: performance.now() }));
    net.on('weather', (w) => (this.weather.value = w));
    net.on('chunk', ({ chunk, biome, ground, objects }) => {
      const old = this.chunks.get(chunk);
      // Sent again after a change of server process: nothing to redraw if it is the same.
      const same = old && old.ground.every((v, i) => v === ground[i]) && old.objects.every((v, i) => v === objects[i]);
      if (!same) this.chunks.set(chunk, { id: chunk, biome, ground, objects, stamp: ++this.#stamps, version: this.#stamps });
    });
    net.on('tiles', ({ chunk, changes }) => {
      const c = this.chunks.get(chunk);
      if (!c) return;
      c.version = ++this.#stamps;
      for (const { at, ground, object } of changes) {
        if (c.ground[at] !== ground) c.stamp = this.#stamps;
        c.ground[at] = ground;
        c.objects[at] = object;
      }
    });
    net.on('chunk.drop', ({ chunks }) => chunks.forEach((id) => this.chunks.delete(id)));
    net.on('snapshot', (s) => this.#snapshot(s));
    net.on('inv.container', ({ container, entity }) => this.#containers((m) => m.set(container.id, { id: container.id, kind: container.kind, slots: container.slots, ...(entity !== undefined && { entity }) })));
    net.on('inv.slots', ({ container, slots }) =>
      this.#containers((m) => {
        const c = m.get(container);
        if (!c) return;
        const next = [...c.slots];
        for (const { slot, stack } of slots) next[slot] = stack;
        m.set(container, { ...c, slots: next });
      }),
    );
    net.on('inv.close', ({ container }) => this.#containers((m) => m.delete(container)));
    net.on('hold', ({ slot }) => (this.hold.value = slot));
    net.session.subscribe((s) => {
      if (s?.spawned) return;
      this.playing.value = false;
      this.entities.clear();
      this.chunks.clear();
      this.#solid.clear();
    });
  }
  #containers(change: (m: Map<number, ClientContainer>) => void): void {
    const next = new Map(this.containers.peek());
    change(next);
    this.containers.value = next;
  }

  now = (): number => Math.floor(this.#clock.now + (performance.now() - this.#clock.real) * this.#clock.scale);

  /** On the level where the player stands: the client knows nothing of the others. */
  tile = (x: number, y: number): { ground: number; object: number } | undefined => {
    const c = this.chunks.get(chunkIdAt(x, y, this.#predicted.level));
    const i = indexInChunk(wrapX(x), y);
    return c && { ground: c.ground[i]!, object: c.objects[i]! };
  };
  blocked = (x: number, y: number): boolean => {
    const t = this.tile(x, y);
    return !t || tileSolid(t.ground, t.object) || this.#solid.has(tileKey(wrapX(x), y, this.#predicted.level));
  };

  opaque = (x: number, y: number): boolean => {
    const t = this.tile(x, y);
    if (!t || content.grounds.byId(t.ground)?.opaque || content.objects.byId(t.object)?.opaque) return true;
    const e = this.entities.get(this.#solid.get(tileKey(wrapX(x), y, this.#predicted.level)) ?? 0);
    return !!e && !!content.structures.byId(e.def)?.opaque;
  };

  #snapshot(s: ServerMessages['snapshot']): void {
    const at = s.tick * TICK_MS;
    this.#follow(performance.now() - at);
    if (s.reset) {
      const told = new Set(s.enter.map((e) => e.id));
      for (const id of this.entities.keys()) if (!told.has(id)) this.#forget(id);
    }
    for (const e of s.enter) {
      this.#cover(this.entities.get(e.id), false);
      const pos = e.comps.pos ?? { x: 0, y: 0, level: 0 };
      const known = this.entities.get(e.id);
      const entity: Tracked = { id: e.id, kind: e.kind, def: e.def, comps: e.comps, shown: known?.shown ?? pos, trail: [...(known?.trail ?? []), { at, pos }] };
      this.entities.set(e.id, entity);
      this.#cover(entity, true);
    }
    for (const { id, comps } of s.change) {
      const e = this.entities.get(id);
      if (!e) continue;
      this.#cover(e, false);
      e.comps = { ...e.comps, ...comps };
      this.#cover(e, true);
      if (comps.pos) e.trail.push({ at, pos: comps.pos });
    }
    for (const id of s.leave) this.#forget(id);
    if (s.self) this.#reconcile(s.self);
    const me = this.entities.get(this.#id);
    // A new object: signals compare by identity. The place is the one of now: between two snapshots one walks, and a cage arrives.
    this.me.value = me && { id: me.id, kind: me.kind, def: me.def, comps: me.comps, get shown() { return me.shown; } };
    this.revision.value++;
  }
  /**
   * Sets the time of the server by the arrival of its snapshots. Late within the margin: nothing changes. Later: everybody
   * already stands still for want of news, so time goes on from there instead of jumping at each snapshot.
   */
  #follow(began: number): void {
    const before = this.#began;
    const late = began - (before ?? began);
    if (before !== undefined && Math.abs(late) < LATE_MS) {
      this.#began = late > SPARE_MS ? began - SPARE_MS : before;
      this.#behind = Math.max(-late, 0);
    }
    else {
      this.#began = began;
      this.#behind = 0;
      for (const e of this.entities.values()) for (const sample of e.trail) sample.at += (before ?? began) - began;
    }
  }
  #forget(id: number): void {
    this.#cover(this.entities.get(id), false);
    this.entities.delete(id);
  }
  #cover(e: Tracked | undefined, on: boolean): void {
    const def = e?.kind === 'structure' ? content.structures.byId(e.def) : undefined;
    if (!e || !def?.solid || !e.comps.pos || (on && e.comps.open)) return;
    for (const t of footprint(e.comps.pos.x, e.comps.pos.y, def.size, e.comps.build?.rot ?? 0)) {
      const key = tileKey(t.x, t.y, e.comps.pos.level);
      if (on) this.#solid.set(key, e.id);
      else if (this.#solid.get(key) === e.id) this.#solid.delete(key);
    }
  }

  // ---- Own movement ------------------------------------------------------------------------------------------------
  #warp(pos: Pos): void {
    if (pos.level !== this.#predicted.level) for (const id of this.chunks.keys()) if (chunkOf(id).level !== pos.level) this.chunks.delete(id);
    this.#before = pos;
    this.#predicted = pos;
    this.#error = { x: 0, y: 0 };
  }
  /** The server said where we were at `seq`: replay what it has not seen yet from there. */
  #reconcile({ seq, pos, speed }: { seq: number; pos: Pos; speed: number }): void {
    this.#speed = speed;
    this.#pending = this.#pending.filter((m) => m.seq > seq);
    let p = pos;
    // Never the old place: `#error` already carries the whole gap.
    let before = pos;
    for (const m of this.#pending) {
      before = p;
      p = stepMovement(p, m, speed, this.blocked);
    }
    this.#correct(p, before);
  }
  /** Goes to `p` at once in the rules, and little by little on the screen. */
  #correct(p: Pos, before: Pos): void {
    const gap = distance(this.#predicted, p);
    if (gap > JUMP_TILES || p.level !== this.#predicted.level) return this.#warp(p);
    if (gap > 0) {
      this.#error = { x: this.#error.x + deltaX(p.x, this.#predicted.x), y: this.#error.y + this.#predicted.y - p.y };
      this.#before = before;
    }
    this.#predicted = p;
  }

  /** Each frame: sends one intent per fixed step and moves everything that is shown. */
  frame(ms: number, wanted: MoveInput): void {
    if (!this.playing.peek()) return;
    const ride = this.me.peek()?.comps.ride;
    // Same rules as the server: a carrier has one pace, and a passenger does not steer.
    const input = !ride ? wanted : ride.seat === DRIVER ? { ...wanted, run: false } : { dx: 0, dy: 0, run: false };
    this.#rest = Math.min(this.#rest + ms, MOVE_STEP_MS * 5);
    while (this.#rest >= MOVE_STEP_MS) {
      this.#rest -= MOVE_STEP_MS;
      const active = input.dx !== 0 || input.dy !== 0;
      if (active) this.heading = { x: input.dx / Math.hypot(input.dx, input.dy), y: input.dy / Math.hypot(input.dx, input.dy) };
      if (active || this.#moving) {
        const m = { ...input, seq: ++this.#seq };
        this.#net.send('move', m);
        this.#pending.push(m);
        // Offline, the avatar waits rather than walking into what it cannot know.
        this.#before = this.#predicted;
        if (this.#pending.length > 40) this.#pending.length = 40;
        else this.#predicted = stepMovement(this.#predicted, m, this.#speed, this.blocked);
      } else this.#before = this.#predicted;
      this.#moving = active;
    }
    const fade = Math.exp(-ms / 90);
    this.#error = { x: this.#error.x * fade, y: this.#error.y * fade };
    const gained = Math.min(this.#behind, ms * CATCH_UP);
    this.#behind -= gained;
    if (this.#began !== undefined) this.#began -= gained;
    const late = performance.now() - (this.#began ?? 0) - DELAY_MS;
    for (const e of this.entities.values()) {
      if (e.id === this.#id) {
        const p = between(this.#before, this.#predicted, this.#rest / MOVE_STEP_MS);
        e.shown = { x: wrapX(p.x + this.#error.x), y: p.y + this.#error.y, level: p.level };
        continue;
      }
      const { trail } = e;
      while (trail.length > 1 && trail[1]!.at <= late) trail.shift();
      const [a, b] = trail;
      if (!a) continue;
      if (!b || distance(a.pos, b.pos) > JUMP_TILES) e.shown = a.pos;
      // Someone who starts walking after a pause has an old first sample: one tick is the longest honest interval.
      else {
        const from = Math.max(a.at, b.at - TICK_MS);
        e.shown = between(a.pos, b.pos, Math.min(Math.max((late - from) / (b.at - from || 1), 0), 1));
      }
    }
    // The driver is shown ahead of the server, and what carries him goes with him. A passenger predicts nothing: he goes with what carries him.
    const mount = ride && this.entities.get(ride.carrier);
    if (mount) {
      const at = ride.seat === DRIVER ? this.centre : mount.shown;
      // So that he glides from there when he gets off.
      this.#error = ride.seat === DRIVER ? this.#error : { x: deltaX(this.#predicted.x, at.x), y: at.y - this.#predicted.y };
      for (const id of [this.#id, mount.id, ...(mount.comps.carrier?.riders ?? [])]) if (this.entities.has(id)) this.entities.get(id)!.shown = at;
    }
    // For the server, a cart is where its carrier is. On the screen, it is pulled.
    for (const id of this.#pulled.keys()) if (this.entities.get(id)?.comps.carrier?.towedBy === undefined) this.#pulled.delete(id);
    for (const e of this.entities.values()) {
      const cart = this.entities.get(e.comps.carrier?.tows ?? 0);
      if (!cart) continue;
      const last = this.#pulled.get(cart.id) ?? { ...e.shown, x: e.shown.x - ROPE_TILES };
      const away = distance(e.shown, last);
      cart.shown = between(e.shown, { ...last, level: e.shown.level }, away > JUMP_TILES ? 0 : Math.min(ROPE_TILES / (away || 1), 1));
      this.#pulled.set(cart.id, cart.shown);
    }
  }
  get centre(): Pos {
    return this.entities.get(this.#id)?.shown ?? this.#predicted;
  }
  get predicted(): Pos {
    return this.#predicted;
  }
}
