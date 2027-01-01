import type { Vec } from '@bml/shared';
import { Container, Sprite, Texture } from 'pixi.js';
import { still } from './motion.ts';

const MAX = 240;
type Bit = { view: Sprite; left: number; life: number; vx: number; vy: number; fall: number; fade: number };
export type Burst = { color: number; count?: number; /** Pixels of the drawing per second */ speed?: number; ms?: number; /** Square, in pixels of the drawing */ size?: number };

/** Dust, splashes, debris, and the prints people leave. All are squares of the drawing grid. */
export class Particles {
  /** On the ground, under everybody. */
  readonly prints = new Container();
  readonly air = new Container();
  #bits: Bit[] = [];
  #place: (at: Vec) => Vec;
  constructor(place: (at: Vec) => Vec) {
    this.#place = place;
  }
  #add(layer: Container, at: Vec, size: Vec, color: number, bit: Omit<Bit, 'view' | 'left'>): void {
    // The oldest gives its place.
    if (this.#bits.length >= MAX) this.#bits.shift()!.view.destroy();
    const view = new Sprite({ texture: Texture.WHITE, tint: color });
    view.setSize(size.x, size.y);
    view.position.copyFrom(this.#place(at));
    layer.addChild(view);
    this.#bits.push({ view, left: bit.life, ...bit });
  }
  burst(at: Vec, { color, count = 5, speed = 34, ms = 420, size = 2 }: Burst): void {
    if (still()) return;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const force = speed * (0.4 + Math.random() * 0.6);
      this.#add(this.air, at, { x: size, y: size }, color, { life: ms * (0.6 + Math.random() * 0.4), vx: Math.cos(angle) * force, vy: Math.sin(angle) * force * 0.5 - speed * 0.7, fall: speed * 4, fade: 1 });
    }
  }
  print(at: Vec, upright: boolean, color: number): void {
    this.#add(this.prints, at, upright ? { x: 2, y: 4 } : { x: 4, y: 2 }, color, { life: 14_000, vx: 0, vy: 0, fall: 0, fade: 0.45 });
  }
  frame(ms: number): void {
    const s = ms / 1000;
    this.#bits = this.#bits.filter((b) => {
      b.left -= ms;
      if (b.left <= 0) return b.view.destroy(), false;
      b.vy += b.fall * s;
      b.view.x += b.vx * s;
      b.view.y += b.vy * s;
      // In four steps: nothing here fades smoothly.
      b.view.alpha = b.fade * (Math.ceil((b.left / b.life) * 4) / 4);
      return true;
    });
  }
  /** The scene has moved its origin. */
  shift(dx: number, dy: number): void {
    for (const { view } of this.#bits) view.position.set(view.x + dx, view.y + dy);
  }
}
