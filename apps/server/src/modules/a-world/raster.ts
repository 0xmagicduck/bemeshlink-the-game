import { hash } from '@bml/shared';

export type Point = { x: number; y: number };
/** Window of a grid, and the value to write. Coordinates of shapes are in cells of the whole grid. */
export type Grid = { data: Uint8Array | Uint16Array; width: number; x0: number; y0: number; x1: number; y1: number };

/** Fills the cells whose centre is inside the rings, by the even-odd rule. Only + - * / and floor: same bytes on every engine. */
export function fill(g: Grid, rings: Point[][], value: number): void {
  let [top, bottom] = [Infinity, -Infinity];
  for (const ring of rings) for (const p of ring) {
    if (p.y < top) top = p.y;
    if (p.y > bottom) bottom = p.y;
  }
  const first = Math.max(Math.floor(top), g.y0);
  const last = Math.min(Math.floor(bottom), g.y1 - 1);
  if (last < first) return;
  const rows: number[][] = Array.from({ length: last - first + 1 }, () => []);
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      let a = ring[i]!;
      let b = ring[(i + 1) % ring.length]!;
      if (a.y === b.y) continue;
      if (a.y > b.y) [a, b] = [b, a];
      const slope = (b.x - a.x) / (b.y - a.y);
      // Rows whose centre is in [a.y, b.y).
      for (let y = Math.max(Math.ceil(a.y - 0.5), first); y <= last && y + 0.5 < b.y; y++) rows[y - first]!.push(a.x + (y + 0.5 - a.y) * slope);
    }
  }
  rows.forEach((cuts, i) => {
    cuts.sort((a, b) => a - b);
    const at = (first + i - g.y0) * g.width - g.x0;
    for (let k = 0; k + 1 < cuts.length; k += 2) {
      const from = Math.max(Math.ceil(cuts[k]! - 0.5), g.x0);
      const to = Math.min(Math.ceil(cuts[k + 1]! - 0.5), g.x1);
      if (to > from) g.data.fill(value, at + from, at + to);
    }
  });
}

/** Writes the cells whose centre is within half the width of the line. `over` keeps what is stronger. */
export function stroke(g: Grid, line: Point[], width: number, value: number, over = (_old: number, _index: number): boolean => true): void {
  const r = width / 2;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i]!, line[i + 1]!];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const long = dx * dx + dy * dy;
    for (let y = Math.max(Math.floor(Math.min(a.y, b.y) - r), g.y0); y < Math.min(Math.max(a.y, b.y) + r, g.y1); y++) {
      for (let x = Math.max(Math.floor(Math.min(a.x, b.x) - r), g.x0); x < Math.min(Math.max(a.x, b.x) + r, g.x1); x++) {
        const [px, py] = [x + 0.5 - a.x, y + 0.5 - a.y];
        const t = long ? Math.min(Math.max((px * dx + py * dy) / long, 0), 1) : 0;
        const [ex, ey] = [px - t * dx, py - t * dy];
        const at = (y - g.y0) * g.width + x - g.x0;
        if (ex * ex + ey * ey <= r * r && over(g.data[at]!, at)) g.data[at] = value;
      }
    }
  }
}

/** `valueNoise` over one square of the world, its lattice drawn once. `cell` is a power of two. 0..1 */
export function noiseField(ox: number, oy: number, size: number, cell: number, seed: number): (x: number, y: number) => number {
  const [gx, gy] = [Math.floor(ox / cell), Math.floor(oy / cell)];
  const n = Math.ceil(size / cell) + 2;
  const columns = 2 ** 23 / cell;
  const lattice = new Float64Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) lattice[y * n + x] = hash(seed, (((gx + x) % columns) + columns) % columns, gy + y) / 2 ** 32;
  return (x, y) => {
    const [lx, ly] = [(ox + x) / cell - gx, (oy + y) / cell - gy];
    const [ix, iy] = [Math.floor(lx), Math.floor(ly)];
    const [fx, fy] = [lx - ix, ly - iy];
    const u = fx * fx * (3 - 2 * fx);
    const i = iy * n + ix;
    const top = lattice[i]! + (lattice[i + 1]! - lattice[i]!) * u;
    const low = lattice[i + n]! + (lattice[i + n + 1]! - lattice[i + n]!) * u;
    return top + (low - top) * fy * fy * (3 - 2 * fy);
  };
}
