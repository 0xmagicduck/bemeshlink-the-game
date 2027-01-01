import { content } from '@bml/content';
import { CHUNK_TILES, type EntityKind, type MoveInput, type Pos, type Vec, chunkIdAt, chunkOrigin, daylight, deltaX, distance, roomAround, wrapX } from '@bml/shared';
import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { ClientEntity, View } from './api.ts';
import { drawContours } from './contours.ts';
import type { Sprites } from './sprites.ts';
import type { Chunk, ClientWorld } from './world.ts';

const TILE = 32;
/** A screen never shows more than this many tiles: the server sends one chunk on each side. */
const MAX_TILES = 52;
/** Pixels per tile in the drawing of a chunk. */
const GROUND = 16;
const TAP_TILES = 1.1;
const CONTOUR_METRES = 1;

type Renderer = { create(entity: ClientEntity): Container; update?(view: Container, entity: ClientEntity, ms: number): void };
type Drawn = { version: number; ground: Sprite; objects: Container; roof: Container; /** Sprite of each roofed tile */ tiles: Map<string, Sprite> };
/** What the light of a lamp leaves of the darkness, outside and under the ground. */
const NIGHT = { outside: 0x7094b4, below: 0x24343f };
const LAMP_TILES = 7;

/** Everything is placed relative to the camera: world coordinates do not fit in the float32 of a GPU. */
export class Scene {
  readonly app = new Application();
  #world: ClientWorld;
  #sprites: Sprites;
  #root = new Container();
  #layers = new Map<number, Container>();
  #chunks = new Map<number, Drawn>();
  #views = new Map<number, { view: Container; renderer: Renderer }>();
  #renderers = new Map<EntityKind, { renderer: Renderer; when: ((entity: ClientEntity) => boolean) | undefined }[]>();
  #mouse: Vec | undefined;
  #frames: ((ms: number, view: View) => void)[] = [];
  #taps: { priority: number; handler: (at: Pos, entity: ClientEntity | undefined) => boolean | void }[] = [];
  #night = new Graphics({ blendMode: 'multiply' });
  #lamp = new Sprite({ anchor: 0.5, blendMode: 'multiply' });
  #warmth = new Sprite({ anchor: 0.5, blendMode: 'add' });
  /** Pixels taken by the interface, and how far the world has slid to make room. */
  #covered = { left: 0, bottom: 0 };
  #shift = { x: 0, y: 0 };
  #lifted = { at: 0, key: '', tiles: new Set<string>() };
  view: View = { centre: { x: 0, y: 0, level: 0 }, scale: TILE, width: 1, height: 1 };

  constructor(world: ClientWorld, sprites: Sprites) {
    this.#world = world;
    this.#sprites = sprites;
    for (const kind of ['structure', 'item', 'corpse', 'mob', 'npc', 'vehicle', 'animal', 'projectile'] as const) this.draw(kind, this.#simple(kind));
    this.draw('player', this.#player());
  }

  async start(host: HTMLElement, input: () => MoveInput): Promise<void> {
    await this.app.init({ resizeTo: window, background: '#08212a', antialias: false, autoDensity: true, resolution: Math.min(devicePixelRatio, 2), preference: 'webgl' });
    host.append(this.app.canvas);
    this.app.stage.addChild(this.#root);
    this.layer(200).sortableChildren = true;
    this.layer(300).addChild(this.#night, this.#lamp, this.#warmth);
    this.app.canvas.addEventListener('click', (e) => this.#tap(e));
    for (const name of ['pointerdown', 'pointermove'] as const) this.app.canvas.addEventListener(name, (e) => (this.#mouse = { x: e.clientX, y: e.clientY }));
    this.app.ticker.add(({ deltaMS }) => this.#frame(deltaMS, input()));
  }

  layer(z: number): Container {
    let layer = this.#layers.get(z);
    if (!layer) {
      layer = new Container({ zIndex: z });
      this.#layers.set(z, layer);
      this.#root.sortableChildren = true;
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
  toScreen = (at: Vec): Vec => ({ x: deltaX(this.view.centre.x, at.x) * this.view.scale, y: (at.y - this.view.centre.y) * this.view.scale });

  toWorld = ({ x, y }: Vec): Pos => {
    const { centre, scale, width, height } = this.view;
    const { left, top } = this.app.canvas.getBoundingClientRect();
    return { x: wrapX(centre.x + (x - left - width / 2 - this.#shift.x) / scale), y: centre.y + (y - top - height / 2 - this.#shift.y) / scale, level: centre.level };
  };
  get pointer(): Pos | undefined {
    return this.#mouse && this.toWorld(this.#mouse);
  }

  #tap(e: MouseEvent): void {
    const at = this.toWorld({ x: e.clientX, y: e.clientY });
    let nearest: ClientEntity | undefined;
    for (const entity of this.#world.entities.values()) {
      // A body stands above its feet.
      const gap = distance(at, { x: entity.shown.x, y: entity.shown.y - 0.3 });
      if (gap < TAP_TILES && entity.id !== this.#world.me.peek()?.id && (!nearest || gap < distance(at, nearest.shown))) nearest = entity;
    }
    for (const { handler } of this.#taps) if (handler(at, nearest)) return;
  }

  #frame(ms: number, input: MoveInput): void {
    const { width, height } = this.app.screen;
    this.#world.frame(ms, input);
    const scale = Math.max(TILE, Math.ceil(Math.max(width, height) / MAX_TILES));
    this.view = { centre: this.#world.centre, scale, width, height };
    const ease = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 1 - Math.exp(-ms / 60);
    this.#shift.x += (this.#covered.left / 2 - this.#shift.x) * ease;
    this.#shift.y += (-this.#covered.bottom / 2 - this.#shift.y) * ease;
    this.#root.position.set(Math.round(width / 2 + this.#shift.x), Math.round(height / 2 + this.#shift.y));
    this.#drawChunks();
    this.#drawEntities(ms);
    this.#liftRoofs();
    this.#drawNight();
    for (const run of this.#frames) run(ms, this.view);
  }

  #drawChunks(): void {
    const { scale, centre, width, height } = this.view;
    let budget = 1;
    for (const c of this.#world.chunks.values()) {
      let drawn = this.#chunks.get(c.id);
      const at = this.toScreen(chunkOrigin(c.id));
      const side = CHUNK_TILES * scale;
      const [w, h] = [width / 2 + Math.abs(this.#shift.x), height / 2 + Math.abs(this.#shift.y)];
      // After a stair, the chunks of the new level arrive just before the news of being there.
      const visible = chunkOrigin(c.id).level === centre.level && at.x < w && at.x + side > -w && at.y < h && at.y + side > -h;
      // Drawing one costs a few milliseconds: those out of sight wait for a quiet frame.
      if (drawn?.version !== c.version && (visible || (budget > 0 && c.id !== chunkIdAt(centre.x, centre.y, centre.level)))) {
        if (!visible) budget--;
        this.#dropChunk(c.id);
        drawn = this.#drawChunk(c);
        this.#chunks.set(c.id, drawn);
        this.#lifted.key = '';
      }
      if (!drawn) continue;
      for (const part of [drawn.ground, drawn.objects, drawn.roof]) {
        part.position.set(Math.round(at.x), Math.round(at.y));
        part.visible = visible;
      }
      drawn.ground.scale.set(scale / GROUND);
      drawn.objects.scale.set(scale / TILE);
      drawn.roof.scale.set(scale / TILE);
    }
    for (const id of this.#chunks.keys()) if (!this.#world.chunks.has(id)) this.#dropChunk(id);
  }
  #dropChunk(id: number): void {
    const drawn = this.#chunks.get(id);
    drawn?.ground.destroy({ texture: true, textureSource: true });
    drawn?.objects.destroy({ children: true });
    drawn?.roof.destroy({ children: true });
    this.#chunks.delete(id);
  }
  #drawChunk(c: Chunk): Drawn {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = CHUNK_TILES * GROUND;
    const ctx = canvas.getContext('2d')!;
    const objects = new Container();
    const roof = new Container();
    const tiles = new Map<string, Sprite>();
    const origin = chunkOrigin(c.id);
    for (let i = 0; i < c.ground.length; i++) {
      const [x, y] = [i % CHUNK_TILES, Math.floor(i / CHUNK_TILES)];
      ctx.fillStyle = `#${(content.grounds.byId(c.ground[i]!)?.color ?? 0xff00ff).toString(16).padStart(6, '0')}`;
      ctx.fillRect(x * GROUND, y * GROUND, GROUND, GROUND);
      const object = content.objects.byId(c.objects[i]!);
      // Floors of the map have a roof over them; walls and doors stay in view. Roofs players build: lot Q.
      if (origin.level >= 0 && content.grounds.byId(c.ground[i]!)?.cover && !object?.encloses) {
        const s = new Sprite(this.#sprites.get('fx.roof'));
        s.position.set(x * TILE, y * TILE);
        tiles.set(`${origin.x + x},${origin.y + y}`, s);
        roof.addChild(s);
      }
      if (!object) continue;
      const s = new Sprite(this.#sprites.get(object.sprite ?? `objects.${object.key}`));
      s.position.set(x * TILE, y * TILE);
      objects.addChild(s);
    }
    // The relief is that of the surface.
    if (origin.level === 0) drawContours(ctx, origin, CHUNK_TILES, canvas.width, { cell: 2, step: CONTOUR_METRES, color: 'rgba(95, 165, 152, .85)', strong: '#9fd6c2' });
    const ground = new Sprite(Texture.from(canvas));
    ground.texture.source.scaleMode = 'nearest';
    this.layer(0).addChild(ground);
    this.layer(100).addChild(objects);
    this.layer(250).addChild(roof);
    return { version: c.version, ground, objects, roof, tiles };
  }

  /** The roof goes away over the room where the player is, and over those where he sees somebody. */
  #liftRoofs(): void {
    if (performance.now() - this.#lifted.at < 100) return;
    const { tile, entities } = this.#world;
    const ground = (x: number, y: number) => content.grounds.byId(tile(x, y)?.ground ?? 0);
    const probe = {
      covered: (x: number, y: number) => !!ground(x, y)?.cover,
      encloses: (x: number, y: number) => !!ground(x, y)?.opaque || !!content.objects.byId(tile(x, y)?.object ?? 0)?.encloses,
    };
    const tiles = new Set<string>();
    const open = (x: number, y: number): void => {
      if (!tiles.has(`${x},${y}`)) for (const t of roomAround(x, y, probe) ?? []) tiles.add(`${t.x},${t.y}`);
    };
    for (const e of entities.values()) open(Math.floor(e.shown.x), Math.floor(e.shown.y));
    const [x, y] = [Math.floor(this.view.centre.x), Math.floor(this.view.centre.y)];
    // On a doorstep, one sees the room.
    if (probe.encloses(x, y)) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) open(x + dx, y + dy);
    const key = [...tiles].join(' ');
    const changed = key !== this.#lifted.key;
    this.#lifted = { at: performance.now(), key, tiles };
    if (changed) for (const c of this.#chunks.values()) for (const [at, s] of c.tiles) s.visible = !tiles.has(at);
  }

  #drop(id: number, view: Container): void {
    view.destroy({ children: true });
    this.#views.delete(id);
  }
  #drawEntities(ms: number): void {
    const layer = this.layer(200);
    for (const e of this.#world.entities.values()) {
      let v = this.#views.get(e.id);
      if (!v) {
        const { renderer } = this.#renderers.get(e.kind)!.findLast(({ when }) => !when || when(e))!;
        v = { view: renderer.create(e), renderer };
        this.#views.set(e.id, v);
        layer.addChild(v.view);
      }
      const at = this.toScreen(e.shown);
      v.view.position.set(Math.round(at.x), Math.round(at.y));
      v.view.scale.set(this.view.scale / TILE);
      v.view.zIndex = at.y;
      v.renderer.update?.(v.view, e, ms);
    }
    for (const [id, { view }] of this.#views) if (!this.#world.entities.has(id)) this.#drop(id, view);
  }
  #simple(kind: EntityKind): Renderer {
    // What a kind may be: the ids of these collections never meet.
    const collections = { structure: ['structures'], item: ['items'], mob: ['mobs', 'bosses'], npc: ['merchants', 'characters'], vehicle: ['vehicles'], animal: ['animals'] }[kind as string] ?? [];
    return {
      create: (e) => {
        const collection = collections.find((c) => content[c as 'items'].byId(e.def)) ?? collections[0];
        const def = collection ? content[collection as 'items'].byId(e.def) : undefined;
        const s = new Sprite(this.#sprites.get(def?.sprite ?? `${collection ?? 'fx'}.${def?.key ?? kind}`));
        // A structure covers its tiles from the top left one; the rest stands on its position.
        if (kind !== 'structure') s.anchor.set(0.5, 0.85);
        return s;
      },
    };
  }
  #player(): Renderer {
    let time = 0;
    return {
      create: (e) => {
        const c = new Container();
        const body = new Sprite(this.#sprites.get('player.body'));
        body.anchor.set(0.5, 0.88);
        const label = new Text({ text: e.comps.name ?? '', resolution: 2, style: { fontFamily: 'B612, sans-serif', fontSize: 13, fill: '#e0eee6', stroke: { color: '#08212a', width: 3 } } });
        label.anchor.set(0.5, 1);
        label.y = -30;
        c.addChild(body, label);
        return c;
      },
      update: (view, e, ms) => {
        time += ms;
        const moving = e.id === this.#world.me.peek()?.id ? this.#world.walking : (e as { trail?: unknown[] }).trail!.length > 1;
        view.children[0]!.y = moving ? -Math.abs(Math.sin(time / 90)) * 2 : 0;
        view.alpha = (e.comps.flags ?? 0) & 8 ? 0.5 : 1;
      },
    };
  }

  /** The sky darkens in cold; the lamp gives the ground back its colours and adds a little warmth. */
  #drawNight(): void {
    const { width, height, centre, scale } = this.view;
    const below = centre.level < 0;
    const dark = below ? 1 : 1 - daylight(this.#world.now(), centre.x);
    this.#night.clear();
    this.#lamp.visible = this.#warmth.visible = dark > 0;
    if (dark === 0) return;
    const color = below ? NIGHT.below : NIGHT.outside;
    // Whole pixels of the drawing, as large as those of the sprites.
    const pixel = Math.max(Math.round(scale / 16), 1);
    const half = Math.round((LAMP_TILES * scale) / pixel);
    this.#lamp.texture = lampTexture(color, half);
    this.#warmth.texture = lampTexture(undefined, half);
    for (const s of [this.#lamp, this.#warmth]) s.scale.set(pixel);
    this.#lamp.alpha = dark;
    this.#warmth.alpha = dark;
    const r = half * pixel;
    const [x, y] = [width, height];
    for (const [left, top, w, h] of [[-x, -y, 2 * x, y - r], [-x, r, 2 * x, y - r], [-x, -r, x - r, 2 * r], [r, -r, x - r, 2 * r]] as const) if (w > 0 && h > 0) this.#night.rect(left, top, w, h);
    this.#night.fill({ color, alpha: dark });
  }
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const LEVELS = 4;
const lamps = new Map<string, Texture>();
/** Light falling in a few steps, each dissolved in the next by an ordered dither. `dark`: what to multiply by where it does not reach; without it, the warmth to add. */
function lampTexture(dark: number | undefined, half: number): Texture {
  const key = `${dark}:${half}`;
  const known = lamps.get(key);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = half * 2;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(half * 2, half * 2);
  const night = [16, 8, 0].map((s) => ((dark ?? 0) >> s) & 255);
  const lit = [255, 236, 200];
  for (let y = 0; y < half * 2; y++) {
    for (let x = 0; x < half * 2; x++) {
      const away = Math.hypot(x + 0.5 - half, y + 0.5 - half) / half;
      const light = Math.min(Math.floor(Math.max(1 - away, 0) ** 1.2 * 1.15 * LEVELS + (BAYER[(y % 4) * 4 + (x % 4)]! + 0.5) / 16), LEVELS) / LEVELS;
      const i = (y * half * 2 + x) * 4;
      if (dark === undefined) image.data.set([242, 182, 92, light * 34], i);
      else image.data.set([...night.map((n, c) => n + (lit[c]! - n) * light), 255], i);
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = Texture.from(canvas);
  texture.source.scaleMode = 'nearest';
  lamps.set(key, texture);
  return texture;
}
