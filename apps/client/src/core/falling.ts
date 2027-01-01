import { hash } from '@bml/shared';
import { Container, Graphics, Texture, TilingSprite } from 'pixi.js';
import { still } from './motion.ts';

const SIZE = 256;
type Layer = { view: TilingSprite; speed: number; slant: number };

/** One drop or flake in many, drawn once, then repeated over the screen. */
function pattern(seed: number, count: number, drop: (ctx: CanvasRenderingContext2D, x: number, y: number, pick: number) => void): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < count; i++) drop(ctx, hash(seed, i, 1) % SIZE, hash(seed, i, 2) % SIZE, hash(seed, i, 3) % 8);
  const texture = Texture.from(canvas);
  texture.source.scaleMode = 'nearest';
  return texture;
}
const streak = (length: number) => (ctx: CanvasRenderingContext2D, x: number, y: number): void => {
  ctx.fillStyle = '#b4dcdc';
  // Wraps by hand: a streak cut at the edge of the pattern would show a grid.
  for (let k = 0; k < length; k++) ctx.fillRect((x + SIZE - Math.floor(k / 3)) % SIZE, (y + k) % SIZE, 1, 1);
};
const flake = (ctx: CanvasRenderingContext2D, x: number, y: number, pick: number): void => {
  ctx.fillStyle = '#e0eee6';
  ctx.fillRect(x, y, pick > 5 ? 2 : 1, pick > 5 ? 2 : 1);
};

/** Rain and snow. They stay outside of the rooms that are open to the eye. */
export class Falling {
  readonly view = new Container();
  #rooms = new Graphics();
  #sets: Partial<Record<string, Layer[]>> = {};
  #fallen = 0;

  constructor() {
    this.view.addChild(this.#rooms);
    this.#rooms.visible = false;
  }
  #layers(kind: string): Layer[] {
    return (this.#sets[kind] ??= (kind === 'snow'
      ? [{ texture: pattern(5, 46, flake), speed: 26, slant: 0.5 }, { texture: pattern(6, 70, flake), speed: 15, slant: -0.3 }]
      : [{ texture: pattern(1, kind === 'storm' ? 44 : 23, streak(9)), speed: 300, slant: -0.33 }, { texture: pattern(2, kind === 'storm' ? 60 : 36, streak(5)), speed: 210, slant: -0.33 }]
    ).map(({ texture, ...rest }) => {
      const view = new TilingSprite({ texture, width: 1, height: 1 });
      this.view.addChild(view);
      return { view, ...rest };
    }));
  }
  /** `rooms`: what to keep dry, in pixels from the top left of the screen, when it has changed. */
  frame(ms: number, kind: string | undefined, intensity: number, size: { width: number; height: number }, grain: number, origin: readonly [number, number], rooms: { x: number; y: number; side: number }[]): void {
    const falls = kind === 'rain' || kind === 'storm' || kind === 'snow' ? kind : undefined;
    for (const [name, layers] of Object.entries(this.#sets)) for (const l of layers!) l.view.visible = name === falls;
    if (!falls) return;
    if (!still()) this.#fallen = (this.#fallen + ms / 1000) % 3600;
    for (const { view, speed, slant } of this.#layers(falls)) {
      view.setSize(size.width, size.height);
      view.tileScale.set(grain);
      view.alpha = 0.3 + 0.35 * intensity;
      const way = this.#fallen * speed;
      // The pattern repeats: a world coordinate would not fit in a float32.
      const wrap = (v: number): number => (Math.round(v) % SIZE) * grain;
      view.tilePosition.set(wrap(way * slant - origin[0]), wrap(way - origin[1]));
    }
    this.#rooms.clear();
    for (const r of rooms) this.#rooms.rect(r.x, r.y, r.side, r.side);
    if (rooms.length) this.#rooms.fill(0xffffff);
    // The mask costs a pass: only when there is a room to keep dry.
    if (rooms.length && !this.view.mask) this.view.setMask({ mask: this.#rooms, inverse: true });
    else if (!rooms.length && this.view.mask) this.view.mask = null;
    this.#rooms.visible = rooms.length > 0;
  }
}
