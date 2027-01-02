import { content } from '@bml/content';
import { CHUNK_TILES, type EntityKind, FLAG, type MoveInput, type ObjectDef, type Pos, type Vec, chunkIdAt, chunkOrigin, deltaX, distance, footprint, hash, roomAround, wrapX } from '@bml/shared';
import { Application, Container, Graphics, type Mesh, type RenderTexture, Sprite, type WebGLRenderer } from 'pixi.js';
import type { ClientEntity, View } from './api.ts';
import { Falling } from './falling.ts';
import { ploughed } from './fields.ts';
import { ART, GroundPainter, picture, quad } from './ground.ts';
import { DEAD_PX } from './input.ts';
import { Labels } from './labels.ts';
import { type Light, LightMap, sky } from './light.ts';
import { still } from './motion.ts';
import { type Effort, Pace, drawnByProcessor } from './pace.ts';
import { type Burst, Particles } from './particles.ts';
import { playerRenderer } from './people.ts';
import type { Walls } from './shade.ts';
import { roofSlope } from './roofs.ts';
import type { Sprites } from './sprites.ts';
import type { Chunk, ClientWorld } from './world.ts';

/** A screen never shows more than this many tiles: the server sends one chunk on each side. */
const MAX_TILES = 52;
/** A wide screen is looked at from farther away. */
const WIDE_PX = 896;
const TAP_TILES = 1.1;
const TAP_MS = 600;
/** Chunks are made ready this far outside of the screen, in tiles, and forgotten one chunk later. */
const AHEAD = 5;
/** Beyond this distance from the origin, a position in pixels would lose its fractions in a float32. */
const FAR_TILES = 2048;
const LAMP_TILES = 5;
type Lamp = (player: ClientEntity) => { tiles: number; strength: number } | undefined;
const WINDOW_TILES = 3.4;
const ROOF_MS = 180;
/** Tiles out of a hundred with a drawing on their ground. */
const STAMPED = 30;
const CHUNK = quad(CHUNK_TILES * ART, CHUNK_TILES * ART);

export type Renderer = { create(entity: ClientEntity): Container; update?(view: Container, entity: ClientEntity, ms: number): void };
type Roof = { view: Sprite; lifted: boolean };
type Drawn = { key: string; ground: Mesh; target: RenderTexture; objects: Sprite[]; /** By tile: a roof, and the shadow of its edge */ roofs: Map<string, Roof[]>; lights: (Vec & { tiles: number })[]; windows: Vec[] };
/** What the main button acts on, or what the mouse is over. */
export type Mark = { at: Vec; tiles: number; /** As tall as wide when absent */ high?: number };

/** Everything is placed relative to an origin near the camera: world coordinates do not fit in the float32 of a GPU. */
export class Scene {
  readonly app = new Application();
  #world: ClientWorld;
  #sprites: Sprites;
  #root = new Container({ sortableChildren: true });
  #layers = new Map<number, Container>();
  /** In pixels of the drawing from `#origin`; moved and enlarged together. */
  #floor = new Container({ isRenderGroup: true });
  #standing = new Container({ isRenderGroup: true, sortableChildren: true });
  #roofs = new Container({ isRenderGroup: true });
  #origin: Vec = { x: 0, y: 0 };
  #chunks = new Map<number, Drawn>();
  #free: RenderTexture[] = [];
  #painter: GroundPainter;
  #views = new Map<number, { view: Container; renderer: Renderer; z: number }>();
  #renderers = new Map<EntityKind, { renderer: Renderer; when: ((entity: ClientEntity) => boolean) | undefined }[]>();
  #mouse: Vec | undefined;
  #frames: ((ms: number, view: View) => void)[] = [];
  #taps: { priority: number; handler: (at: Pos, entity: ClientEntity | undefined) => boolean | void }[] = [];
  #light = new LightMap();
  #lamps: Lamp[] = [];
  #walls: Walls & { key: string } = { key: '', x: 0, y: 0, w: 0, h: 0, cells: new Uint8Array() };
  #falling: Falling;
  #extra: (Vec & { tiles: number; strength: number })[] = [];
  #particles = new Particles((at) => this.#art(at), (key) => (this.#sprites.has(key) ? this.#sprites.get(key) : undefined));
  #labels: Labels;
  #marks = new Graphics();
  mark: Mark | undefined;
  hovered: Mark | undefined;
  /** Pixels taken by the interface, and how far the world has slid to make room. */
  #covered = { left: 0, bottom: 0 };
  #shift = { x: 0, y: 0 };
  #pushed = { x: 0, y: 0 };
  #lifted = { at: 0, key: '', tiles: new Set<string>(), inside: [] as Vec[] };
  #roofsMoving = false;
  #drawings = 0;
  #flash = { next: 0, left: 0 };
  #time = 0;
  #pace = new Pace();
  #byProcessor = false;
  #pressed = 0;
  /** Bodies that were just hit, and how long they stay still. */
  #struck = new Map<number, number>();
  view: View = { centre: { x: 0, y: 0, level: 0 }, scale: ART, width: 1, height: 1 };
  /** For the sounds: lightning strikes, somebody takes a step. */
  onFlash: () => void = () => undefined;
  onStep: (at: Vec, material: string) => void = () => undefined;

  constructor(world: ClientWorld, sprites: Sprites) {
    this.#world = world;
    this.#sprites = sprites;
    this.#painter = new GroundPainter(sprites);
    this.#falling = new Falling(sprites);
    this.#labels = new Labels(this.layer(400));
    for (const kind of ['structure', 'item', 'corpse', 'mob', 'npc', 'vehicle', 'animal', 'projectile'] as const) this.draw(kind, this.#simple(kind));
  }

  async start(host: HTMLElement, input: () => MoveInput): Promise<void> {
    await this.app.init({ resizeTo: window, background: '#08212a', antialias: false, autoDensity: true, resolution: Math.min(devicePixelRatio, 2), preference: 'webgl' });
    // The processor has the rest of the game to run too.
    if (drawnByProcessor((this.app.renderer as WebGLRenderer).gl)) [this.#byProcessor, this.app.ticker.maxFPS] = [true, 20];
    host.append(this.app.canvas);
    this.app.canvas.setAttribute('aria-hidden', 'true');
    this.app.stage.addChild(this.#root);
    this.layer(0).addChild(this.#floor);
    this.#floor.addChild(this.#particles.prints);
    this.#particles.prints.zIndex = 1;
    this.#floor.sortableChildren = true;
    this.layer(200).addChild(this.#standing);
    this.#standing.addChild(this.#particles.air);
    this.#particles.air.zIndex = 1e9;
    this.layer(250).addChild(this.#roofs);
    this.layer(300).addChild(this.#falling.view, this.#light.view);
    this.layer(350).addChild(this.#marks);
    // Not `click`: a phone gives none to the second finger, and the first one is walking.
    const down = new Map<number, { x: number; y: number; at: number }>();
    host.addEventListener('pointerdown', (e) => void (e.button === 0 && down.set(e.pointerId, { x: e.clientX, y: e.clientY, at: e.timeStamp })));
    host.addEventListener('pointercancel', (e) => void down.delete(e.pointerId));
    host.addEventListener('pointerup', (e) => {
      const from = down.get(e.pointerId);
      down.delete(e.pointerId);
      if (from && e.timeStamp - from.at < TAP_MS && Math.hypot(e.clientX - from.x, e.clientY - from.y) < DEAD_PX) this.#tap(e);
    });
    for (const name of ['pointerdown', 'pointermove'] as const) this.app.canvas.addEventListener(name, (e) => (this.#mouse = { x: e.clientX, y: e.clientY }));
    // What was drawn on the graphics card is gone with its context: a phone does that to sleeping pages.
    this.app.canvas.addEventListener('webglcontextrestored', () => {
      for (const id of this.#chunks.keys()) this.#dropChunk(id);
      this.#free = [];
    });
    // `deltaMS` stops at 100: below ten images a second, one would walk more slowly than the server allows.
    this.app.ticker.add(({ elapsedMS }) => this.#frame(Math.min(elapsedMS, 250), input()));
  }

  get #effort(): Effort {
    return this.#byProcessor ? 2 : this.#pace.saved;
  }
  layer(z: number): Container {
    let layer = this.#layers.get(z);
    if (!layer) {
      layer = new Container({ zIndex: z });
      this.#layers.set(z, layer);
      this.#root.addChild(layer);
    }
    return layer;
  }
  onFrame(run: (ms: number, view: View) => void): void {
    this.#frames.push(run);
  }
  draw(kind: EntityKind, renderer: Renderer, when?: (entity: ClientEntity) => boolean): void {
    this.#renderers.set(kind, [...(this.#renderers.get(kind) ?? []), { renderer, when }]);
    for (const [id, v] of this.#views) if (this.#world.entities.get(id)?.kind === kind) this.#drop(id, v.view);
  }
  /** The interface covers a part of the screen: the world is centred in the rest. */
  cover(left: number, bottom: number): void {
    this.#covered = { left, bottom };
  }
  onTap(priority: number, handler: (at: Pos, entity: ClientEntity | undefined) => boolean | void): void {
    this.#taps.push({ priority, handler });
    this.#taps.sort((a, b) => b.priority - a.priority);
  }
  lamp(of: Lamp): void {
    this.#lamps.push(of);
  }
  light(at: Vec, tiles: number, strength = 1): void {
    this.#extra.push({ x: at.x, y: at.y, tiles, strength });
  }
  burst(at: Vec, burst: Burst): void {
    this.#particles.burst(at, burst);
  }
  /** Roofs that a lot draws: no light comes through those that are shut, no rain under those that are lifted. */
  #built: { shut: ReadonlySet<string>; under: readonly Vec[] } = { shut: new Set(), under: [] };
  roofed(shut: ReadonlySet<string>, under: readonly Vec[]): void {
    this.#built = { shut, under };
    this.#walls.key = '';
  }
  print(at: Vec, upright: boolean, color: number): void {
    this.#particles.print(at, upright, color);
  }
  push(x: number, y: number): void {
    const far = Math.max(Math.hypot(x, y) / 3, 1);
    if (!still()) this.#pushed = { x: x / far, y: y / far };
  }
  strike(id: number, ms: number): void {
    if (!still()) this.#struck.set(id, ms);
  }
  toScreen = (at: Vec): Vec => ({ x: deltaX(this.view.centre.x, at.x) * this.view.scale, y: (at.y - this.view.centre.y) * this.view.scale });

  toWorld = ({ x, y }: Vec): Pos => {
    const { centre, scale, width, height } = this.view;
    const { left, top } = this.app.canvas.getBoundingClientRect();
    return { x: wrapX(centre.x + (x - left - width / 2 - this.#shift.x) / scale), y: centre.y + (y - top - height / 2 - this.#shift.y) / scale, level: centre.level };
  };
  /** The other way round, for what the interface puts next to a place. */
  toPage(at: Vec): Vec {
    const { x, y } = this.toScreen(at);
    return { x: x + this.#root.x, y: y + this.#root.y };
  }
  get pointer(): Pos | undefined {
    return this.#mouse && this.toWorld(this.#mouse);
  }
  /** The mark closes on its target: the hand answers before the server does. */
  confirm(): void {
    this.#pressed = 120;
  }
  /** Whoever is drawn under a place. */
  under(at: Pos): ClientEntity | undefined {
    let nearest: ClientEntity | undefined;
    let best = TAP_TILES;
    for (const entity of this.#world.entities.values()) {
      const def = entity.kind === 'structure' ? content.structures.byId(entity.def) : undefined;
      // Lifted or not, a roof is over everything one may mean: nobody touches it, its owner arranges it with the crate.
      if (def?.roof) continue;
      // A body stands above its feet.
      // What hangs on a wall is meant, not the wall; what stands on a rug, not the rug.
      const gap = distance(at, { x: entity.shown.x, y: entity.shown.y - 0.4 }) + (def?.encloses ? 0.01 : def?.category === 'floor' ? 0.02 : 0);
      if (gap < best && entity.id !== this.#world.me.peek()?.id) [nearest, best] = [entity, gap];
    }
    return nearest;
  }
  #tap(e: MouseEvent): void {
    const at = this.toWorld({ x: e.clientX, y: e.clientY });
    const entity = this.under(at);
    for (const { handler } of this.#taps) if (handler(at, entity)) return;
  }

  /** Pixels of the drawing from the origin. */
  #art(at: Vec): Vec {
    return { x: deltaX(this.#origin.x, at.x) * ART, y: (at.y - this.#origin.y) * ART };
  }
  /** After a teleport or a long walk. */
  #recentre({ x, y }: Vec): void {
    if (Math.abs(deltaX(this.#origin.x, x)) < FAR_TILES && Math.abs(y - this.#origin.y) < FAR_TILES) return;
    const before = this.#origin;
    this.#origin = { x: Math.floor(x / CHUNK_TILES) * CHUNK_TILES, y: Math.floor(y / CHUNK_TILES) * CHUNK_TILES };
    for (const id of this.#chunks.keys()) this.#dropChunk(id);
    this.#particles.shift(deltaX(this.#origin.x, before.x) * ART, (before.y - this.#origin.y) * ART);
  }

  #frame(ms: number, input: MoveInput): void {
    const { width, height } = this.app.screen;
    this.#time += ms;
    this.#world.frame(ms, input);
    const centre = this.#world.centre;
    const zoom = Math.max(width >= WIDE_PX ? 1.5 : 1, Math.ceil((Math.max(width, height) / MAX_TILES / ART) * 2) / 2);
    const scale = ART * zoom;
    if (document.visibilityState === 'visible') this.#pace.frame(ms);
    // Never under one dot per pixel of the page: a name must stay readable. Except for a processor, which would leave nothing for the rest: one dot per pixel of the drawing.
    const resolution = this.#byProcessor ? 1 / zoom : this.#effort ? 1 : Math.min(devicePixelRatio, 2);
    if (this.app.renderer.resolution !== resolution) this.app.renderer.resize(width, height, resolution);
    this.view = { centre, scale, width, height };
    this.#recentre(centre);
    const ease = still() ? 1 : 1 - Math.exp(-ms / 60);
    this.#shift.x += (this.#covered.left / 2 - this.#shift.x) * ease;
    this.#shift.y += (-this.#covered.bottom / 2 - this.#shift.y) * ease;
    const back = Math.exp(-ms / 70);
    this.#pushed = { x: this.#pushed.x * back, y: this.#pushed.y * back };
    // Whole pixels of the screen: the ground never shimmers, no gap opens between two walls, and the player stays still in the middle.
    const dots = this.app.renderer.resolution;
    const whole = (v: number): number => Math.round(v * dots) / dots;
    this.#root.position.set(whole(width / 2 + this.#shift.x + this.#pushed.x), whole(height / 2 + this.#shift.y + this.#pushed.y));
    const at = this.#art(centre);
    const camera = { x: whole(-at.x * zoom), y: whole(-at.y * zoom) };
    for (const part of [this.#floor, this.#standing, this.#roofs]) {
      part.position.copyFrom(camera);
      part.scale.set(zoom);
    }
    this.#drawChunks();
    this.#drawEntities(ms, { x: -camera.x / zoom, y: -camera.y / zoom }, zoom * dots);
    this.#liftRoofs(ms);
    this.#particles.frame(ms);
    for (const run of this.#frames) run(ms, this.view);
    this.#drawSky(ms, zoom);
    this.#pressed = Math.max(this.#pressed - ms, 0);
    this.#drawMarks(zoom);
  }

  // ---- Ground, walls, roofs ----------------------------------------------------------------------------------------
  #drawChunks(): void {
    const { scale, centre, width, height } = this.view;
    const w = (width / 2 + Math.abs(this.#covered.left / 2)) / scale;
    const h = (height / 2 + Math.abs(this.#covered.bottom / 2)) / scale;
    const outside = (id: number): number => {
      const o = chunkOrigin(id);
      // After a stair, the chunks of the new level arrive just before the news of being there.
      if (o.level !== centre.level) return Infinity;
      const [x, y] = [deltaX(centre.x, o.x), o.y - centre.y];
      return Math.max(x - w, -w - x - CHUNK_TILES, y - h, -h - y - CHUNK_TILES);
    };
    for (const id of this.#chunks.keys()) if (!this.#world.chunks.has(id) || outside(id) > AHEAD + CHUNK_TILES) this.#dropChunk(id);
    // Two at most in a frame, the nearest first: a new place unfolds instead of freezing.
    let budget = 2;
    const todo = [...this.#world.chunks.values()].map((c) => ({ c, away: outside(c.id) })).filter(({ away }) => away < AHEAD).toSorted((a, b) => a.away - b.away);
    for (const { c, away } of todo) {
      const key = this.#keyOf(c);
      const drawn = this.#chunks.get(c.id);
      if (drawn?.key === key || budget <= 0 || (away > 0 && budget < 2)) continue;
      budget--;
      this.#chunks.set(c.id, this.#drawChunk(c, key, drawn));
      this.#lifted.key = '';
    }
  }
  /** Changes when a chunk must be drawn again: shores, roads and walls go on in the next one. */
  #keyOf(c: Chunk): string {
    const o = chunkOrigin(c.id);
    let around = 0;
    for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) around += this.#world.chunks.get(chunkIdAt(o.x + dx * CHUNK_TILES, o.y + dy * CHUNK_TILES, o.level))?.stamp ?? 0;
    return `${this.#sprites.version}/${around}:${c.version}:${this.#world.chunks.get(chunkIdAt(o.x, o.y + CHUNK_TILES, o.level))?.version}`;
  }
  #dropChunk(id: number): void {
    const drawn = this.#chunks.get(id);
    if (!drawn) return;
    this.#clear(drawn);
    drawn.ground.shader?.destroy();
    drawn.ground.destroy();
    if (this.#free.length < 4) this.#free.push(drawn.target);
    else drawn.target.destroy(true);
    this.#chunks.delete(id);
  }
  #clear({ objects, roofs }: Drawn): void {
    for (const s of objects) s.destroy();
    for (const list of roofs.values()) for (const r of list) r.view.destroy();
  }
  #drawChunk(c: Chunk, key: string, old: Drawn | undefined): Drawn {
    const origin = chunkOrigin(c.id);
    const at = this.#art(origin);
    const tile = (x: number, y: number) => this.#world.tile(origin.x + x, origin.y + y);
    const sameGround = old?.key.split(':')[0] === key.split(':')[0];
    const target = sameGround ? old!.target : this.#painter.paint(this.app.renderer, origin, (x, y) => tile(x, y)?.ground, old?.target ?? this.#free.pop());
    if (!sameGround) this.#stampGround(origin, tile, target);
    const ground = old?.ground ?? picture(target, CHUNK);
    if (old) this.#clear(old);
    else {
      ground.position.copyFrom(at);
      this.#floor.addChild(ground);
    }
    const drawn: Drawn = { key, ground, target, objects: [], roofs: new Map(), lights: [], windows: [] };
    const cover = (x: number, y: number): boolean => !!content.grounds.byId(tile(x, y)?.ground ?? 0)?.cover;
    const slope = roofSlope(cover);
    const objectAt = (x: number, y: number): ObjectDef | undefined => content.objects.byId(tile(x, y)?.object ?? 0);
    for (let y = 0; y < CHUNK_TILES; y++) {
      for (let x = 0; x < CHUNK_TILES; x++) {
        const object = content.objects.byId(c.objects[y * CHUNK_TILES + x]!);
        if (object) this.#drawObject(drawn, object, { x: origin.x + x, y: origin.y + y }, { x: at.x + x * ART, y: at.y + y * ART }, !!object.encloses && !object.toggles && !!objectAt(x, y + 1)?.encloses);
        // Floors of the map have a roof over them, down to the front wall. Roofs players build: lot Q.
        if (origin.level < 0 || !cover(x, y) || !cover(x, y + 1)) continue;
        // A door on another street than the front one is under the roof: a porch says where it is. Without that drawing, it stays in view.
        const hidden = object?.toggles && !(cover(x - 1, y) && cover(x + 1, y) && cover(x, y - 1)) ? `${object.sprite ?? `objects.${object.key}`}.${cover(x, y - 1) ? 'side' : 'back'}` : undefined;
        if (!hidden || this.#sprites.has(hidden)) this.#drawRoof(drawn, origin, x, y, at, cover, slope, hidden);
      }
    }
    return drawn;
  }
  /** Tufts, stones, ripples: drawings `grounds.<key>` scattered by place, so that no grid shows. Nothing at a border: it is not square. */
  #stampGround(origin: Pos, tile: (x: number, y: number) => { ground: number } | undefined, target: RenderTexture): void {
    const stamps = new Container();
    const put = (key: string, x: number, y: number): void => {
      const s = new Sprite(this.#sprites.get(key));
      s.anchor.set(0.5);
      s.position.set(Math.round(x * ART), Math.round(y * ART));
      stamps.addChild(s);
    };
    for (let j = 0; j < CHUNK_TILES; j++) {
      for (let i = 0; i < CHUNK_TILES; i++) {
        const id = tile(i, j)?.ground;
        const key = `grounds.${content.grounds.byId(id ?? 0)?.key}`;
        const same = (dx: number, dy: number): boolean => tile(i + dx, j + dy)?.ground === id;
        // Furrows run from west to east, over the bare rows that part them: a field is ploughed whole.
        if (ploughed((dx) => content.grounds.byId(tile(i + dx, j)?.ground ?? 0)?.key) && this.#sprites.has('grounds.furrows.h')) {
          if (!this.#painter.underRoad(i, j)) put(this.#sprites.variant('grounds.furrows.h', hash(wrapX(origin.x + i), origin.y + j, 7) >>> 8), i + 0.5, j + 0.5);
          continue;
        }
        // Sleepers follow their line.
        if (this.#sprites.has(`${key}.h`)) {
          const run = (dx: number, dy: number): number => [1, 2, 3].filter((n) => same(dx * n, dy * n)).length + [1, 2, 3].filter((n) => same(-dx * n, -dy * n)).length;
          put(`${key}.${run(0, 1) > run(1, 0) ? 'v' : 'h'}`, i + 0.5, j + 0.5);
          continue;
        }
        const pick = hash(wrapX(origin.x + i), origin.y + j, 7);
        // A find: a manhole in a street.
        const rare = pick % 300 === 0 && this.#sprites.has(`${key}.rare`);
        if ((pick % 100 >= STAMPED && !rare) || !this.#sprites.has(key) || [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => !same(dx, dy)))) continue;
        put(rare ? `${key}.rare` : this.#sprites.variant(key, pick >>> 16), i + 0.3 + ((pick >> 8) & 15) / 40, j + 0.3 + ((pick >> 12) & 15) / 40);
      }
    }
    if (stamps.children.length) this.app.renderer.render({ container: stamps, target, clear: false });
    stamps.destroy({ children: true });
  }
  #drawObject(drawn: Drawn, def: ObjectDef, tile: Vec, at: Vec, top: boolean): void {
    const key = def.sprite ?? `objects.${def.key}`;
    // A wall that goes on towards the viewer shows its top, not its face.
    const pick = hash(tile.x, tile.y);
    const s = new Sprite(this.#sprites.get(top ? `${key}.top` : this.#sprites.variant(key, pick >>> 12)));
    s.anchor.set(0.5, 1);
    const wild = !def.encloses && !def.leads;
    s.position.set(at.x + ART / 2 + (wild ? (pick % 9) - 4 : 0), at.y + ART - (wild ? (pick >> 5) & 3 : 0));
    // Flat things under the feet of whoever stands on them; the others by their base.
    s.zIndex = at.y + (def.leads ? 0 : def.solid ? ART / 2 : ART * 0.7);
    this.#standing.addChild(s);
    drawn.objects.push(s);
    if (def.light) drawn.lights.push({ x: tile.x + 0.5, y: tile.y + 0.5, tiles: def.light });
    // One sees through it, one does not walk through it.
    if (def.encloses && !def.opaque && !def.toggles) drawn.windows.push({ x: tile.x + 0.5, y: tile.y + 0.5 });
  }
  /** Two slopes, from the ridge to the eaves, whatever the plan of the building. */
  #drawRoof(drawn: Drawn, origin: Vec, x: number, y: number, at: Vec, cover: (x: number, y: number) => boolean, { light, ridge, deep }: ReturnType<typeof roofSlope>, porch?: string): void {
    const list: Roof[] = [];
    const where = `${wrapX(origin.x + x)},${origin.y + y}`;
    // Drawn again because of a door or of a neighbour: it stays as open as it was.
    const lifted = this.#lifted.tiles.has(where);
    const put = (key: string, dy = 0, tint = 0xffffff, mirror = false): void => {
      const view = new Sprite({ texture: this.#sprites.get(key), tint, alpha: lifted ? 0 : 1, visible: !lifted });
      view.position.set(at.x + (mirror ? x + 1 : x) * ART, at.y + y * ART + dy);
      if (mirror) view.scale.x = -1;
      this.#roofs.addChild(view);
      list.push({ view, lifted });
    };
    const v = Math.round(light(x, y) * 255);
    const tint = (v << 16) | (v << 8) | v;
    const draw = hash(wrapX(origin.x + x), origin.y + y) >>> 8;
    const top = ridge(x, y);
    put(top ? 'fx.roof-ridge' : this.#sprites.variant('fx.roof', draw), 0, tint);
    // What stands on a wide roof, so that it is not one flat sheet.
    if (!top && deep(x, y) && (draw >>> 4) % 17 === 0 && this.#sprites.has('fx.roof-thing')) put(this.#sprites.variant('fx.roof-thing', draw >>> 9), 0, tint);
    if (!cover(x, y + 2)) put('fx.roof-eave', ART);
    if (!cover(x - 1, y)) put('fx.roof-edge');
    if (!cover(x + 1, y)) put('fx.roof-edge', 0, 0xffffff, true);
    if (porch) put(porch, 0, 0xffffff, porch.endsWith('.side') && cover(x - 1, y));
    drawn.roofs.set(where, list);
  }

  /** The roof goes away over the room where the player is, and over those where he sees somebody. */
  #liftRoofs(ms: number): void {
    if (performance.now() - this.#lifted.at >= 100) {
      const { tile, entities } = this.#world;
      const ground = (x: number, y: number) => content.grounds.byId(tile(x, y)?.ground ?? 0);
      const probe = {
        covered: (x: number, y: number) => !!ground(x, y)?.cover,
        encloses: (x: number, y: number) => !!ground(x, y)?.opaque || !!content.objects.byId(tile(x, y)?.object ?? 0)?.encloses,
      };
      const tiles = new Set<string>();
      const inside: Vec[] = [];
      const open = (x: number, y: number): void => {
        if (tiles.has(`${x},${y}`)) return;
        for (const t of roomAround(x, y, probe) ?? []) {
          inside.push(t);
          // With the walls around it.
          for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) tiles.add(`${t.x + dx},${t.y + dy}`);
        }
      };
      for (const e of entities.values()) open(Math.floor(e.shown.x), Math.floor(e.shown.y));
      const [x, y] = [Math.floor(this.view.centre.x), Math.floor(this.view.centre.y)];
      // On a doorstep, one sees the room.
      if (probe.encloses(x, y)) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) open(x + dx, y + dy);
      const key = [...tiles].join(' ');
      const changed = key !== this.#lifted.key;
      this.#lifted = { at: performance.now(), key, tiles, inside };
      if (changed) {
        for (const c of this.#chunks.values()) for (const [at, list] of c.roofs) for (const r of list) r.lifted = tiles.has(at);
        this.#roofsMoving = true;
        this.#walls.key = '';
      }
    }
    if (!this.#roofsMoving) return;
    this.#roofsMoving = false;
    const step = still() ? 1 : ms / ROOF_MS;
    for (const c of this.#chunks.values()) {
      for (const list of c.roofs.values()) {
        for (const r of list) {
          const goal = r.lifted ? 0 : 1;
          if (r.view.alpha === goal) continue;
          r.view.alpha = r.lifted ? Math.max(r.view.alpha - step, 0) : Math.min(r.view.alpha + step, 1);
          r.view.visible = r.view.alpha > 0;
          this.#roofsMoving = true;
        }
      }
    }
  }

  // ---- Those who move ----------------------------------------------------------------------------------------------
  #drop(id: number, view: Container): void {
    view.destroy({ children: true });
    this.#views.delete(id);
  }
  #drawEntities(ms: number, middle: Vec, dots: number): void {
    if (this.#drawings !== this.#sprites.version) {
      this.#drawings = this.#sprites.version;
      for (const [id, { view }] of this.#views) this.#drop(id, view);
    }
    if (!this.#renderers.has('player')) this.draw('player', playerRenderer(this, this.#world, this.#sprites));
    const me = this.#world.me.peek()?.id;
    const names: Parameters<Labels['frame']>[1] = [];
    // A hat rises higher than the provisional heads.
    const tall = this.#sprites.dressed ? 1.4 : 1.1;
    const { width, height, scale } = this.view;
    for (const e of this.#world.entities.values()) {
      let v = this.#views.get(e.id);
      if (!v) {
        const { renderer } = this.#renderers.get(e.kind)!.findLast(({ when }) => !when || when(e))!;
        v = { view: renderer.create(e), renderer, z: NaN };
        this.#views.set(e.id, v);
        this.#standing.addChild(v.view);
      }
      const held = this.#struck.get(e.id);
      if (held !== undefined) {
        v.view.blendMode = held > 0 ? 'add' : 'normal';
        if (held > 0) this.#struck.set(e.id, held - ms);
        else this.#struck.delete(e.id);
        // Who one is oneself never freezes: the camera goes with him.
        if (held > 0 && e.id !== me) continue;
      }
      const at = this.#art(e.shown);
      if (e.id === me) v.view.position.copyFrom(middle);
      else v.view.position.set(Math.round(at.x * dots) / dots, Math.round(at.y * dots) / dots);
      // By whole pixels: an order that changes costs a sort.
      const z = Math.round(at.y + this.#base(e));
      if (z !== v.z) v.view.zIndex = v.z = z;
      v.renderer.update?.(v.view, e, ms);
      const text = e.kind === 'player' ? e.comps.name && (e.comps.clan ? `${e.comps.name} [${e.comps.clan.tag}]` : e.comps.name) : e.comps.label;
      if (!text || e.id === me) continue;
      const on = this.toScreen(e.shown);
      if (Math.abs(on.x) < width && Math.abs(on.y) < height) names.push({ id: e.id, text, x: on.x, y: on.y - scale * (tall + (e.comps.ride ? 0.45 : 0)), feet: on.y + scale * 0.15, faded: ((e.comps.flags ?? 0) & FLAG.offline) !== 0 });
    }
    for (const [id, { view }] of this.#views) if (!this.#world.entities.has(id)) this.#drop(id, view);
    for (const id of this.#struck.keys()) if (!this.#views.has(id)) this.#struck.delete(id);
    const own = this.toScreen(this.view.centre);
    this.#labels.frame(ms, names, { left: own.x - scale * 0.3, right: own.x + scale * 0.3, top: own.y - scale * tall, bottom: own.y + scale * 0.1 });
  }
  /** From its position to the line where it touches the ground. */
  #base(e: ClientEntity): number {
    if (e.comps.ride) return 1;
    const def = e.kind === 'structure' ? content.structures.byId(e.def) : undefined;
    if (!def) return 0;
    // Under the feet, unless it hangs on a wall: then just in front of it.
    if (!def.solid) return def.category === 'decor' && def.furniture ? 1 : -ART;
    return ((e.comps.build?.rot ?? 0) % 2 ? def.size.w : def.size.h) * ART - ART;
  }
  #simple(kind: EntityKind): Renderer {
    // What a kind may be: the ids of these collections never meet.
    const collections = { structure: ['structures'], item: ['items'], mob: ['mobs', 'bosses'], npc: ['merchants', 'characters'], vehicle: ['vehicles'], animal: ['animals'] }[kind as string] ?? [];
    const before = new WeakMap<Container, number>();
    return {
      create: (e) => {
        const collection = collections.find((c) => content[c as 'items'].byId(e.def)) ?? collections[0];
        const def = collection ? content[collection as 'items'].byId(e.def) : undefined;
        const s = new Sprite(this.#sprites.get(def?.sprite ?? `${collection ?? 'fx'}.${def?.key ?? kind}`));
        s.anchor.set(0.5, 0.85);
        // A structure covers its tiles from the top left one, whose centre is its position.
        const size = kind === 'structure' && content.structures.byId(e.def)?.size;
        if (size) {
          const [w, h] = (e.comps.build?.rot ?? 0) % 2 ? [size.h, size.w] : [size.w, size.h];
          s.anchor.set(0.5, 1);
          s.pivot.set((-(w - 1) * ART) / 2, -(h - 0.5) * ART);
        }
        before.set(s, e.shown.x);
        return s;
      },
      // Drawn looking right.
      update: (view, e) => {
        if (kind !== 'animal' && kind !== 'vehicle' && kind !== 'mob') return;
        const way = deltaX(before.get(view)!, e.shown.x);
        before.set(view, e.shown.x);
        if (Math.abs(way) > 0.001) view.scale.x = Math.sign(way);
      },
    };
  }

  // ---- Sky ---------------------------------------------------------------------------------------------------------
  #drawSky(ms: number, zoom: number): void {
    const { width, height, centre, scale } = this.view;
    const weather = centre.level < 0 ? undefined : this.#world.weather.peek();
    const light = sky(this.#world.now(), centre.x, centre.level, weather?.kind);
    // The map of light is aligned with the grid of the drawings, one pixel larger on each side.
    const corner = this.toWorld({ x: 0, y: 0 });
    const origin = [Math.floor(corner.x * ART), Math.floor(corner.y * ART)] as const;
    const size = [Math.ceil(width / zoom) + 2, Math.ceil(height / zoom) + 2] as const;
    const at = this.toScreen({ x: origin[0] / ART, y: origin[1] / ART });
    this.#light.view.position.set(at.x, at.y);
    this.#light.view.scale.set(zoom);

    const lights: Light[] = [];
    // Near the camera, so that a wall on the other side of the antimeridian has its place.
    const near = (p: Vec): Vec => ({ x: centre.x + deltaX(centre.x, p.x), y: p.y });
    const add = (p: Vec, tiles: number, strength = 1): void => void lights.push({ x: deltaX(corner.x, p.x) * ART, y: (p.y - corner.y) * ART, radius: tiles * ART, strength, at: near(p) });
    if (light.dark > 0) {
      // A flame breathes, by steps and a little.
      const breath = still() ? 1 : 1 + 0.03 * Math.sin(Math.floor(this.#time / 140) * 1.7);
      for (const c of this.#chunks.values()) {
        for (const l of c.lights) add(l, l.tiles * breath);
        // A window is lit when somebody is in the room.
        for (const w of c.windows) if (this.#lifted.tiles.has(`${Math.floor(w.x)},${Math.floor(w.y)}`)) add(w, WINDOW_TILES, 0.9);
      }
      for (const e of this.#world.entities.values()) {
        const { flags = 0, power, pos } = e.comps;
        const lit = e.kind === 'structure' ? (power && !(power.on && power.supplied) ? 0 : (content.structures.byId(e.def)?.light ?? 0)) : 0;
        if (lit && pos) add(e.shown, lit * breath);
        else if (e.kind === 'player' && !(flags & (FLAG.dead | FLAG.offline))) {
          const lamp = this.#lamps.map((of) => of(e)).findLast((l) => l);
          add({ x: e.shown.x, y: Math.max(e.shown.y - 0.4, Math.floor(e.shown.y)) }, lamp?.tiles ?? LAMP_TILES, lamp?.strength ?? 0.85);
        }
      }
      for (const l of this.#extra) add(l, l.tiles, l.strength);
    }
    this.#extra = [];

    if (weather?.kind === 'storm' && !still()) {
      this.#flash.next -= ms;
      if (this.#flash.next < 0) {
        if (this.#flash.next > -ms * 2) this.onFlash();
        this.#flash = { next: 9000 + Math.random() * 16_000, left: 160 };
      }
    }
    this.#flash.left = Math.max(this.#flash.left - ms, 0);
    const fog = weather?.kind === 'fog' ? 0.35 + (weather.intensity / 255) * 0.3 : 0;
    this.#light.draw(this.app.renderer, size, origin, lights, light.dark > 0 && this.#effort < 2 ? this.#wallsAround() : undefined, light, { amount: fog, drift: still() ? 0 : (this.#time / 60_000) % 64 }, this.#flash.left > 0 ? 1 : 0, this.#effort < 2);

    this.#falling.view.position.set(-this.#root.x, -this.#root.y);
    const dry = [...this.#lifted.inside, ...this.#built.under].map((t) => {
      const p = this.toScreen(t);
      return { x: p.x + this.#root.x, y: p.y + this.#root.y, side: scale };
    });
    this.#falling.frame(ms, weather?.kind, (weather?.intensity ?? 0) / 255, { width, height }, zoom, origin, dry);
  }

  /** What stops the light of a lamp, on the screen and a little beyond. Trees do not: a forest at night would be all stripes. */
  #wallsAround(): Walls {
    const { centre, width, height, scale } = this.view;
    const [w, h] = [Math.ceil(width / scale) + 16, Math.ceil(height / scale) + 16];
    const [x, y] = [Math.floor(centre.x - w / 2), Math.floor(centre.y - h / 2)];
    const key = `${x},${y},${w},${h},${centre.level},${this.#world.revision.peek()}`;
    if (key === this.#walls.key) return this.#walls;
    const cells = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const tile = this.#world.tile(x + i, y + j);
        const object = content.objects.byId(tile?.object ?? 0);
        const ground = content.grounds.byId(tile?.ground ?? 0);
        // A closed roof too: light that comes in by the door is under it.
        if (ground?.opaque || (object?.encloses && object.opaque) || (centre.level >= 0 && ground?.cover && !this.#lifted.tiles.has(`${wrapX(x + i)},${y + j}`)) || this.#built.shut.has(`${wrapX(x + i)},${y + j}`)) cells[j * w + i] = 1;
      }
    }
    for (const e of this.#world.entities.values()) {
      const def = e.kind === 'structure' ? content.structures.byId(e.def) : undefined;
      if (!def?.encloses || !def.opaque || e.comps.open) continue;
      for (const t of footprint(e.shown.x, e.shown.y, def.size, e.comps.build?.rot ?? 0)) {
        const [i, j] = [Math.floor(deltaX(centre.x, t.x) + centre.x) - x, t.y - y];
        if (i >= 0 && j >= 0 && i < w && j < h) cells[j * w + i] = 1;
      }
    }
    this.#walls = { key, x, y, w, h, cells };
    return this.#walls;
  }

  /** Four corners, as a surveyor frames a detail. */
  #drawMarks(zoom: number): void {
    this.#marks.clear();
    for (const [mark, color] of [[this.hovered, 0xe0eee6], [this.mark, 0xf2b65c]] as const) {
      if (!mark) continue;
      const { x, y } = this.toScreen(mark.at);
      const [rx, ry] = [mark.tiles, mark.high ?? mark.tiles].map((n) => Math.round((n * this.view.scale) / 2 + zoom * (mark === this.mark && this.#pressed ? -3 : 2))) as [number, number];
      const [long, thick] = [Math.round(6 * zoom), Math.round(2 * zoom)];
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const [cx, cy] = [Math.round(x + sx * rx), Math.round(y + sy * ry)];
          this.#marks.rect(sx < 0 ? cx : cx - long, sy < 0 ? cy : cy - thick, long, thick).rect(sx < 0 ? cx : cx - thick, sy < 0 ? cy : cy - long, thick, long);
        }
      }
      this.#marks.fill(color);
    }
  }
}