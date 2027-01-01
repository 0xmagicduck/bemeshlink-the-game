import { RADIO_RED, RAMPS, type Ramp, TONES } from '@bml/shared/rules/f-art/index';

/** Index 0 is nothing, 1 the shadow on the ground, 2 the red of the radio; then the ramps, six tones each. */
const NAMES = Object.keys(RAMPS) as Ramp[];
export const SHADOW = 1;
export const RADIO = 2;
const FIRST = 3;
export const PALETTE: readonly (readonly [color: number, alpha: number])[] = [[0, 0], [0x04161c, 110], [RADIO_RED, 255], ...NAMES.flatMap((n) => RAMPS[n].map((c) => [c, 255] as const))];
export const ink = (ramp: Ramp, tone: number): number => FIRST + NAMES.indexOf(ramp) * TONES + Math.min(Math.max(Math.round(tone), 0), TONES - 1);
const darkest = (index: number): number => (index < FIRST ? ink('coal', 0) : index - ((index - FIRST) % TONES));

export type Point = readonly [x: number, y: number];
type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];
/** The light comes from the top left, and a little more from the top. */
const [LX, LY] = [-0.6, -0.8];
const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/** Integers from a seed: the same drawing on every machine. */
export function dice(seed: number): (below: number) => number {
  let s = Math.imul(seed + 1, 0x9e3779b1) >>> 0;
  return (below) => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    return ((s ^ (s >>> 13)) >>> 0) % below;
  };
}

/**
 * A drawing in indexes of the palette. Shapes are given in pixels, may be turned and scaled before they are sampled (a tool in a
 * hand is the same shape as its icon, never a shrunk picture), and take their light by themselves. Names are one letter because
 * a drawing is a long list of them: `p` polygon, `b` block, `f` flat, `e` ball, `l` stick, `c` rope, `o` ring, `d` dots.
 */
export class Pic {
  readonly w: number;
  readonly h: number;
  readonly px: Uint8Array;
  /** Where its smoke comes out. */
  vent?: Point;
  /** Small marks wanted as they are: `clean` leaves them. */
  #kept: Uint8Array;
  #m: Matrix = [1, 0, 0, 1, 0, 0];

  constructor(w = 32, h = 32) {
    [this.w, this.h] = [w, h];
    this.px = new Uint8Array(w * h);
    this.#kept = new Uint8Array(w * h);
  }
  get(x: number, y: number): number {
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.px[y * this.w + x]!;
  }
  set(x: number, y: number, index: number): void {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = index;
  }
  /** What `draw` does is moved, turned by so many degrees, and scaled. */
  at(x: number, y: number, deg: number, scale: number | Point, draw: (g: Pic) => void): this {
    const before = this.#m;
    const [a, b, c, d, e, f] = before;
    const [sx, sy] = typeof scale === 'number' ? [scale, scale] : scale;
    const [cos, sin] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    this.#m = [(a * cos + c * sin) * sx, (b * cos + d * sin) * sx, (c * cos - a * sin) * sy, (d * cos - b * sin) * sy, a * x + c * y + e, b * x + d * y + f];
    draw(this);
    this.#m = before;
    return this;
  }
  /** A part of its own, with a dark line around it: what it hides stays apart. */
  over(draw: (g: Pic) => void, rim = true): this {
    const layer = new Pic(this.w, this.h);
    layer.#m = this.#m;
    draw(layer);
    if (rim) layer.rim();
    return this.blit(layer);
  }
  blit(from: Pic, dx = 0, dy = 0, mirror = false): this {
    for (let y = 0; y < from.h; y++) {
      for (let x = 0; x < from.w; x++) {
        const v = from.px[y * from.w + x]!;
        const tx = mirror ? from.w - 1 - x + dx : x + dx;
        if (!v || tx < 0 || y + dy < 0 || tx >= this.w || y + dy >= this.h) continue;
        this.px[(y + dy) * this.w + tx] = v;
        this.#kept[(y + dy) * this.w + tx] = from.#kept[y * from.w + x]!;
      }
    }
    return this;
  }
  #to([x, y]: Point): Point {
    const [a, b, c, d, e, f] = this.#m;
    return [a * x + c * y + e, b * x + d * y + f];
  }
  get #scale(): number {
    return Math.hypot(this.#m[0], this.#m[1]);
  }
  #scan(points: readonly Point[], grow: number, color: (x: number, y: number) => number): void {
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    for (let y = Math.max(Math.floor(Math.min(...ys) - grow), 0); y < Math.min(Math.ceil(Math.max(...ys) + grow), this.h); y++) {
      for (let x = Math.max(Math.floor(Math.min(...xs) - grow), 0); x < Math.min(Math.ceil(Math.max(...xs) + grow), this.w); x++) {
        // A hair to the side: a shape with a corner on the middle of a pixel falls the same way everywhere.
        const index = color(x + 0.499, y + 0.499);
        if (index) {
          this.px[y * this.w + x] = index;
          this.#kept[y * this.w + x] = 0;
        }
      }
    }
  }
  /** Polygon, lit on its top left edges and dark on the others unless `bevel` is 0. */
  p(points: readonly Point[], ramp: Ramp, tone = 3, bevel = 1): this {
    const at = points.map((p) => this.#to(p));
    const edges = at.map((a, i) => {
      const b = at[(i + 1) % at.length]!;
      return { a, dx: b[0] - a[0], dy: b[1] - a[1], long: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1 };
    });
    const turn = Math.sign(at.reduce((sum, [x, y], i) => sum + x * at[(i + 1) % at.length]![1] - at[(i + 1) % at.length]![0] * y, 0)) || 1;
    this.#scan(at, 0, (x, y) => {
      let inside = false;
      let [near, lit] = [1, 0];
      for (const { a, dx, dy, long } of edges) {
        if (a[1] > y !== a[1] + dy > y && x < (dx * (y - a[1])) / dy + a[0]) inside = !inside;
        const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (long * long), 0, 1);
        const away = Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
        const facing = ((dy * LX - dx * LY) / long) * turn;
        // Two edges in a corner: the light wins.
        if (away < near - 0.01 || (Math.abs(away - near) <= 0.01 && facing > lit)) [near, lit] = [away, facing];
      }
      if (!inside) return 0;
      return ink(ramp, tone + (near < 0.99 ? (lit > 0.3 ? bevel : lit < -0.3 ? -bevel : 0) : 0));
    });
    return this;
  }
  b(x: number, y: number, w: number, h: number, ramp: Ramp, tone = 3, bevel = 1): this {
    return this.p([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], ramp, tone, bevel);
  }
  f(x: number, y: number, w: number, h: number, ramp: Ramp, tone = 3): this {
    return this.b(x, y, w, h, ramp, tone, 0);
  }
  /** Ball or disc: tones go from `lo` to `hi` across it. */
  e(cx: number, cy: number, rx: number, ry: number, ramp: Ramp, lo = 1, hi = 4): this {
    const [a, b, c, d] = this.#m;
    const det = a * d - b * c;
    const s = this.#scale;
    const [x0, y0] = this.#to([cx, cy]);
    const reach = Math.max(rx, ry) * s;
    this.#scan([[x0 - reach, y0 - reach], [x0 + reach, y0 + reach]], 0, (x, y) => {
      const [dx, dy] = [x - x0, y - y0];
      const [u, v] = [(d * dx - c * dy) / det / rx, (a * dy - b * dx) / det / ry];
      const far = u * u + v * v;
      if (far >= 1) return 0;
      const [nx, ny] = [(a * u + c * v) / s, (b * u + d * v) / s];
      const lit = (nx * LX + ny * LY) * 0.75 + Math.sqrt(1 - far) * 0.5;
      return ink(ramp, lo + clamp(Math.floor(((lit + 0.5) / 1.35) * (hi - lo + 1)), 0, hi - lo));
    });
    return this;
  }
  /** Flesh: balls that melt into one body, under one light. */
  m(parts: readonly (readonly [cx: number, cy: number, rx: number, ry: number])[], ramp: Ramp, lo = 1, hi = 4): this {
    const [a, b, c, d] = this.#m;
    const det = a * d - b * c;
    const s = this.#scale;
    const at = parts.map(([cx, cy, rx, ry]) => ({ o: this.#to([cx, cy]), rx, ry, r: Math.max(rx, ry) * s }));
    this.#scan(at.flatMap(({ o, r }) => [[o[0] - r, o[1] - r], [o[0] + r, o[1] + r]] as const), 0, (x, y) => {
      let [nx, ny, sum] = [0, 0, 0];
      for (const { o, rx, ry } of at) {
        const [dx, dy] = [x - o[0], y - o[1]];
        const [u, v] = [(d * dx - c * dy) / det / rx, (a * dy - b * dx) / det / ry];
        const far = u * u + v * v;
        if (far >= 1) continue;
        const k = (1 - far) ** 2 + 1e-6;
        [nx, ny, sum] = [nx + k * ((a * u + c * v) / s), ny + k * ((b * u + d * v) / s), sum + k];
      }
      if (!sum) return 0;
      [nx, ny] = [nx / sum, ny / sum];
      const lit = (nx * LX + ny * LY) * 0.75 + Math.sqrt(Math.max(1 - nx * nx - ny * ny, 0)) * 0.5;
      return ink(ramp, lo + clamp(Math.floor(((lit + 0.5) / 1.35) * (hi - lo + 1)), 0, hi - lo));
    });
    return this;
  }
  /** Stick from a point to another, `w` wide and `w2` at the end, with the light of a cylinder. */
  l(x0: number, y0: number, x1: number, y1: number, w: number, ramp: Ramp, tone = 3, w2 = w): this {
    const [a, b] = [this.#to([x0, y0]), this.#to([x1, y1])];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const long = Math.hypot(dx, dy) || 1;
    const facing = (dy * LX - dx * LY) / long;
    const s = this.#scale;
    this.#scan([a, b], Math.max(w, w2) * s, (x, y) => {
      const t = ((x - a[0]) * dx + (y - a[1]) * dy) / (long * long);
      if (t < 0 || t > 1) return 0;
      const half = Math.max(((w + (w2 - w) * t) * s) / 2, 0.5);
      const off = ((x - a[0]) * dy - (y - a[1]) * dx) / long / half;
      if (Math.abs(off) > 1) return 0;
      const lit = half < 0.9 ? 0 : off * facing;
      return ink(ramp, tone + (lit > 0.3 ? 1 : lit < -0.3 ? -1 : 0));
    });
    return this;
  }
  /** Rope, wire or stalk through points, round everywhere. */
  c(points: readonly Point[], w: number, ramp: Ramp, tone = 3): this {
    const at = points.map((p) => this.#to(p));
    const half = Math.max((w * this.#scale) / 2, 0.5);
    this.#scan(at, half + 1, (x, y) => {
      let [near, lit] = [Infinity, 0];
      for (let i = 1; i < at.length; i++) {
        const [a, b] = [at[i - 1]!, at[i]!];
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        const [ox, oy] = [x - a[0] - dx * t, y - a[1] - dy * t];
        const away = Math.hypot(ox, oy);
        if (away < near) [near, lit] = [away, (ox * LX + oy * LY) / half];
      }
      if (near > half) return 0;
      return ink(ramp, tone + (half < 0.9 ? 0 : lit > 0.3 ? 1 : lit < -0.3 ? -1 : 0));
    });
    return this;
  }
  /** Ring, `w` thick, lit like a tyre; `from` and `to` in degrees leave a part of it, clockwise from the right. */
  o(cx: number, cy: number, rx: number, ry: number, w: number, ramp: Ramp, tone = 3, from = 0, to = 360): this {
    const [a, b, c, d] = this.#m;
    const det = a * d - b * c;
    const s = this.#scale;
    const [x0, y0] = this.#to([cx, cy]);
    const reach = (Math.max(rx, ry) + w) * s;
    const half = Math.max((w * s) / 2, 0.5);
    this.#scan([[x0 - reach, y0 - reach], [x0 + reach, y0 + reach]], 0, (x, y) => {
      const [dx, dy] = [x - x0, y - y0];
      const [u, v] = [(d * dx - c * dy) / det / rx, (a * dy - b * dx) / det / ry];
      const r = Math.hypot(u, v) || 1e-6;
      const off = ((r - 1) * Math.hypot((u / r) * rx, (v / r) * ry) * s) / half;
      if (Math.abs(off) > 1) return 0;
      const angle = ((Math.atan2(v, u) * 180) / Math.PI + 360) % 360;
      if (to - from < 360 && (angle - from + 720) % 360 > to - from) return 0;
      const lit = half < 0.9 ? 0 : off * (((a * u + c * v) / r / s) * LX + ((b * u + d * v) / r / s) * LY);
      return ink(ramp, tone + (lit > 0.3 ? 1 : lit < -0.3 ? -1 : 0));
    });
    return this;
  }
  /** Single pixels, kept as they are. */
  d(ramp: Ramp | 'radio', tone: number, ...points: readonly Point[]): this {
    for (const p of points) {
      const [x, y] = this.#to([p[0] + 0.5, p[1] + 0.5]);
      const [i, j] = [Math.floor(x), Math.floor(y)];
      if (i < 0 || j < 0 || i >= this.w || j >= this.h) continue;
      this.px[j * this.w + i] = ramp === 'radio' ? RADIO : ink(ramp, tone);
      this.#kept[j * this.w + i] = 1;
    }
    return this;
  }
  /** Rows of characters, each a colour of `key`; a space leaves what is there. For faces and small signs. */
  rows(x: number, y: number, key: Record<string, readonly [Ramp | 'radio', number]>, rows: readonly string[]): this {
    rows.forEach((row, j) => Array.from(row, (ch, i) => key[ch] && this.d(...key[ch], [x + i, y + j])));
    return this;
  }
  /** Changes the tone of what is already drawn there. */
  tone(x: number, y: number, w: number, h: number, by: number): this {
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        const v = this.get(i, j);
        if (v >= FIRST) this.set(i, j, darkest(v) + clamp(((v - FIRST) % TONES) + by, 0, TONES - 1));
      }
    }
    return this;
  }
  /** Takes away what is there. */
  cut(x: number, y: number, w: number, h: number): this {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, 0);
    return this;
  }
  /** Keeps only what is where `keep` says, in the coordinates of the drawing. Not for a turned one. */
  clip(keep: (x: number, y: number) => boolean): this {
    const [a, , , d, e, f] = this.#m;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.px[y * this.w + x] && !keep((x + 0.5 - e) / a, (y + 0.5 - f) / d)) this.px[y * this.w + x] = 0;
    return this;
  }
  /** One dark pixel around everything, in the colour of what it touches. */
  rim(): this {
    const before = this.px.slice();
    const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : before[y * this.w + x]!);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (at(x, y) > SHADOW) continue;
        const by = [at(x, y - 1), at(x - 1, y), at(x + 1, y), at(x, y + 1)].find((v) => v > SHADOW);
        if (by) this.set(x, y, darkest(by));
      }
    }
    return this;
  }
  /** A pixel alone among others is noise: it takes the colour around it. */
  clean(): this {
    const before = this.px.slice();
    const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : before[y * this.w + x]!);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const v = at(x, y);
        if (v <= SHADOW || this.#kept[y * this.w + x]) continue;
        const sides = [at(x - 1, y), at(x, y - 1), at(x + 1, y), at(x, y + 1)];
        if (sides.includes(v) || [at(x - 1, y - 1), at(x + 1, y - 1), at(x - 1, y + 1), at(x + 1, y + 1)].includes(v)) continue;
        const most = sides.filter((s) => s > SHADOW).toSorted((a, b) => sides.filter((s) => s === b).length - sides.filter((s) => s === a).length)[0];
        if (most) this.set(x, y, most);
      }
    }
    return this;
  }
  /** Where the light does not reach the ground. Only under what is there. */
  shadow(cx: number, cy: number, rx: number, ry: number): this {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const [u, v] = [(x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry];
        if (u * u + v * v < 1 && !this.get(x, y)) this.set(x, y, SHADOW);
      }
    }
    return this;
  }
}
export type Draw = (g: Pic) => void;
/** An object of the game: cleaned, then outlined. */
export const draw = (w: number, h: number, paint: Draw): Pic => {
  const g = new Pic(w, h);
  paint(g);
  return g.clean().rim();
};
