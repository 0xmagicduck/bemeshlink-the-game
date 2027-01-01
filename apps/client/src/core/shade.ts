/** Directions in which the reach of a lamp is known. */
export const RAYS = 256;
/** A rectangle of tiles; 1 in `cells` stops light. Outside of it, nothing does. */
export type Walls = { x: number; y: number; w: number; h: number; cells: Uint8Array };
const DIRECTIONS = Array.from({ length: RAYS }, (_, i) => [Math.cos(((i + 0.5) / RAYS) * 2 * Math.PI), Math.sin(((i + 0.5) / RAYS) * 2 * Math.PI)] as const);

/**
 * How far a lamp at `x`, `y` lights in each direction, in tiles: to the far side of the first wall, so that one sees the
 * wall. False when nothing stops it. The tile of the lamp never does: a torch may hang on a wall.
 */
export function cast({ x: x0, y: y0, w, h, cells }: Walls, x: number, y: number, radius: number, out: Float32Array): boolean {
  const stops = (tx: number, ty: number): boolean => tx >= x0 && ty >= y0 && tx < x0 + w && ty < y0 + h && cells[(ty - y0) * w + tx - x0] === 1;
  const [cx, cy] = [Math.floor(x), Math.floor(y)];
  let near = false;
  for (let ty = Math.floor(y - radius); !near && ty <= y + radius; ty++) for (let tx = Math.floor(x - radius); !near && tx <= x + radius; tx++) near = (tx !== cx || ty !== cy) && stops(tx, ty);
  if (!near) return false;
  for (let i = 0; i < RAYS; i++) {
    const [dx, dy] = DIRECTIONS[i]!;
    let [tx, ty] = [cx, cy];
    const [sx, sy] = [Math.sign(dx), Math.sign(dy)];
    // Distance to the next column, and to the next row.
    let toX = (dx > 0 ? cx + 1 - x : cx - x) / dx;
    let toY = (dy > 0 ? cy + 1 - y : cy - y) / dy;
    // Once in a wall: as deep as one tile, whatever the slant, and no farther than the wall goes.
    let deep = radius;
    let inside = false;
    for (;;) {
      const far = Math.min(toX, toY);
      if (far >= deep) break;
      const sideways = toX < toY;
      if (sideways) {
        tx += sx;
        toX += Math.abs(1 / dx);
      } else {
        ty += sy;
        toY += Math.abs(1 / dy);
      }
      if (stops(tx, ty)) {
        if (!inside) deep = Math.min(radius, sideways ? toX : toY);
        inside = true;
      } else if (inside) {
        deep = far;
        break;
      }
    }
    out[i] = deep;
  }
  return true;
}
