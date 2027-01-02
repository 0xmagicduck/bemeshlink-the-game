/** Where the floor of a gallery ends on screen: the outline that `core/ground.ts` gives to the rock, computed here for what lies on the floor. */
const fract = (v: number): number => v - Math.floor(v);
const hash = (x: number, y: number): number => {
  let [a, b] = [fract(x * 0.1031), fract(y * 0.103)];
  const d = a * (b + 33.33) + b * (a + 33.33);
  [a, b] = [a + d, b + d];
  return fract((a + b) * a * 7.13);
};
const wave = (x: number, y: number): number => {
  const [bx, by] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - bx, y - by].map((f) => f * f * (3 - 2 * f)) as [number, number];
  return (hash(bx, by) * (1 - u) + hash(bx + 1, by) * u) * (1 - v) + (hash(bx, by + 1) * (1 - u) + hash(bx + 1, by + 1) * u) * v;
};
const spline = (t: number): readonly number[] => {
  const s = 1 - t;
  return [s * s * s, 3 * t * t * t - 6 * t * t + 4, 3 * s * s * s - 6 * s * s + 4, t * t * t].map((w) => w / 6);
};
const CHUNK = 32;
/** 0 in the middle of a wide gallery, 0.5 on the line of the wall, 1 in the rock. */
export function rockShare(rock: (x: number, y: number) => boolean, x: number, y: number): number {
  // The noise of the shader starts again at each chunk, 1024 tiles at most from zero.
  const near = (v: number): number => ((Math.floor(v / CHUNK) * CHUNK) % 1024) + v - Math.floor(v / CHUNK) * CHUNK;
  const [wx, wy] = [near(x) * 0.9, near(y) * 0.9];
  const [ox, oy] = [(wave(wx, wy) - 0.5) * 0.7, (wave(wx + 37, wy + 37) - 0.5) * 0.7];
  const [qx, qy] = [x - 0.5 + ox, y - 0.5 + oy];
  const [bx, by] = [Math.floor(qx), Math.floor(qy)];
  const [sx, sy] = [spline(qx - bx), spline(qy - by)];
  let share = 0;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (rock(bx + i - 1, by + j - 1)) share += sx[i]! * sy[j]!;
  share = 1 - (1 - share) * 1.3;
  const [tx, ty] = [Math.floor(x), Math.floor(y)];
  // A pillar, or a wall of one tile: in no block of two by two.
  if (!rock(tx, ty) || [-1, 1].some((i) => [-1, 1].some((j) => rock(tx + i, ty) && rock(tx, ty + j) && rock(tx + i, ty + j)))) return share;
  const [dx, dy] = [x - tx - 0.5 + ox * 0.3, y - ty - 0.5 + oy * 0.3];
  return Math.max(share, 0.95 - Math.hypot(rock(tx + Math.sign(dx), ty) ? 0 : dx, rock(tx, ty + Math.sign(dy)) ? 0 : dy));
}
