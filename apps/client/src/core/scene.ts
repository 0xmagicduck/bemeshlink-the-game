import { content } from '@bml/content';
import { CHUNK_TILES, type EntityKind, type MoveInput, type Vec, chunkIdAt, chunkOrigin, daylight, deltaX, distance, wrapX } from '@bml/shared';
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
const CONTOUR_METRES = 2;

type Renderer = { create(entity: ClientEntity): Container; update?(view: Container, entity: ClientEntity, ms: number): void };
type Drawn = { version: number; ground: Sprite; objects: Container };

/** Everything is placed relative to the camera: world coordinates do not fit in the float32 of a GPU. */
export class Scene {
  readonly app = new Application();
  #world: ClientWorld;
  #sprites: Sprites;
  #root = new Container();
  #layers = new Map<number, Container>();
  #chunks = new Map<number, Drawn>();
  #views = new Map<number, { view: Container; renderer: Renderer }>();
  #renderers = new Map<EntityKind, Renderer>();
  #frames: ((ms: number, view: View) => void)[] = [];
  #taps: { priority: number; handler: (at: Vec, entity: ClientEntity | undefined) => boolean | void }[] = [];
  #night = new Graphics();
  #lamp = new Sprite();
  view: View = { centre: { x: 0, y: 0 }, scale: TILE, width: 1, height: 1 };

  constructor(world: ClientWorld, sprites: Sprites) {
    this.#world = world;
    this.#sprites = sprites;
    for (const kind of ['structure', 'item', 'corpse', 'mob', 'npc', 'vehicle', 'projectile'] as const) this.draw(kind, this.#simple(kind));
    this.draw('player', this.#player());
  }

  async start(host: HTMLElement, input: () => MoveInput): Promise<void> {
    await this.app.init({ resizeTo: window, background: '#081418', antialias: false, autoDensity: true, resolution: Math.min(devicePixelRatio, 2), preference: 'webgl' });
    host.append(this.app.canvas);
    this.app.stage.addChild(this.#root);
    this.layer(200).sortableChildren = true;
    this.#lamp.texture = lampTexture();
    this.#lamp.anchor.set(0.5);
    this.#lamp.blendMode = 'add';
    this.layer(300).addChild(this.#night, this.#lamp);
    this.app.canvas.addEventListener('click', (e) => this.#tap(e));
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
  draw(kind: EntityKind, renderer: Renderer): void {
    this.#renderers.set(kind, renderer);
    for (const [id, v] of this.#views) if (this.#world.entities.get(id)?.kind === kind) this.#drop(id, v.view);
  }
  onTap(priority: number, handler: (at: Vec, entity: ClientEntity | undefined) => boolean | void): void {
    this.#taps.push({ priority, handler });
    this.#taps.sort((a, b) => b.priority - a.priority);
  }
  toScreen = (at: Vec): Vec => ({ x: deltaX(this.view.centre.x, at.x) * this.view.scale, y: (at.y - this.view.centre.y) * this.view.scale });

  #tap(e: MouseEvent): void {
    const { centre, scale, width, height } = this.view;
    const at = { x: wrapX(centre.x + (e.offsetX - width / 2) / scale), y: centre.y + (e.offsetY - height / 2) / scale };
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
    this.#root.position.set(Math.round(width / 2), Math.round(height / 2));
    this.#drawChunks();
    this.#drawEntities(ms);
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
      const visible = at.x < width / 2 && at.x + side > -width / 2 && at.y < height / 2 && at.y + side > -height / 2;
      // Drawing one costs a few milliseconds: those out of sight wait for a quiet frame.
      if (drawn?.version !== c.version && (visible || (budget > 0 && c.id !== chunkIdAt(centre.x, centre.y)))) {
        if (!visible) budget--;
        this.#dropChunk(c.id);
        drawn = this.#drawChunk(c);
        this.#chunks.set(c.id, drawn);
      }
      if (!drawn) continue;
      for (const part of [drawn.ground, drawn.objects]) {
        part.position.set(Math.round(at.x), Math.round(at.y));
        part.visible = visible;
      }
      drawn.ground.scale.set(scale / GROUND);
      drawn.objects.scale.set(scale / TILE);
    }
    for (const id of this.#chunks.keys()) if (!this.#world.chunks.has(id)) this.#dropChunk(id);
  }
  #dropChunk(id: number): void {
    const drawn = this.#chunks.get(id);
    drawn?.ground.destroy({ texture: true, textureSource: true });
    drawn?.objects.destroy({ children: true });
    this.#chunks.delete(id);
  }
  #drawChunk(c: Chunk): Drawn {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = CHUNK_TILES * GROUND;
    const ctx = canvas.getContext('2d')!;
    const objects = new Container();
    for (let i = 0; i < c.ground.length; i++) {
      const [x, y] = [i % CHUNK_TILES, Math.floor(i / CHUNK_TILES)];
      ctx.fillStyle = `#${(content.grounds.byId(c.ground[i]!)?.color ?? 0xff00ff).toString(16).padStart(6, '0')}`;
      ctx.fillRect(x * GROUND, y * GROUND, GROUND, GROUND);
      const object = content.objects.byId(c.objects[i]!);
      if (!object) continue;
      const s = new Sprite(this.#sprites.get(object.sprite ?? `objects.${object.key}`));
      s.position.set(x * TILE, y * TILE);
      objects.addChild(s);
    }
    drawContours(ctx, chunkOrigin(c.id), CHUNK_TILES, canvas.width, { cell: 2, step: CONTOUR_METRES, color: 'rgba(150, 200, 180, .13)', strong: 'rgba(170, 215, 190, .3)' });
    const ground = new Sprite(Texture.from(canvas));
    ground.texture.source.scaleMode = 'nearest';
    this.layer(0).addChild(ground);
    this.layer(100).addChild(objects);
    return { version: c.version, ground, objects };
  }

  #drop(id: number, view: Container): void {
    view.destroy({ children: true });
    this.#views.delete(id);
  }
  #drawEntities(ms: number): void {
    const layer = this.layer(200);
    for (const e of this.#world.entities.values()) {
      const renderer = this.#renderers.get(e.kind)!;
      let v = this.#views.get(e.id);
      if (!v) {
        v = { view: renderer.create(e), renderer };
        this.#views.set(e.id, v);
        layer.addChild(v.view);
      }
      const at = this.toScreen(e.shown);
      v.view.position.set(Math.round(at.x), Math.round(at.y));
      v.view.scale.set(this.view.scale / TILE);
      v.view.zIndex = at.y;
      renderer.update?.(v.view, e, ms);
    }
    for (const [id, { view }] of this.#views) if (!this.#world.entities.has(id)) this.#drop(id, view);
  }
  #simple(kind: EntityKind): Renderer {
    const collection = { structure: 'structures', item: 'items', mob: 'mobs', npc: 'merchants', vehicle: 'vehicles' }[kind as string];
    return {
      create: (e) => {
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
        const label = new Text({ text: e.comps.name ?? '', resolution: 2, style: { fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: 13, fill: '#d8e6e1', stroke: { color: '#081418', width: 3 } } });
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

  #drawNight(): void {
    const { width, height, centre } = this.view;
    const dark = 1 - daylight(this.#world.now(), centre.x);
    this.#night.clear();
    this.#lamp.visible = dark > 0;
    if (dark === 0) return;
    this.#night.rect(-width / 2, -height / 2, width, height).fill({ color: 0x04101a, alpha: dark * 0.5 });
    this.#lamp.alpha = dark * 0.55;
    this.#lamp.scale.set((this.view.scale * 11) / 256);
  }
}

function lampTexture(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(242, 178, 92, .55)');
  g.addColorStop(0.5, 'rgba(242, 160, 80, .18)');
  g.addColorStop(1, 'rgba(242, 160, 80, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return Texture.from(canvas);
}
