import type { Pic, Point } from '../f-art/draw.ts';
import type { Sprites } from '../f-art/book.ts';
import { piece } from '../f-art/scenery.ts';

/** The mark of a blow in the air: a crescent that thins out, drawn to the right of who strikes. */
const slash = (i: number) => (g: Pic): void => {
  const at = (r: number, deg: number): Point => [12 + Math.cos((deg * Math.PI) / 180) * r, 24 + Math.sin((deg * Math.PI) / 180) * r];
  const [from, to] = [[-70, -10], [-55, 45], [-5, 62]][i]!;
  const edge = Array.from({ length: 12 }, (_, n) => from! + ((to! - from!) * n) / 11);
  const thick = [5, 8, 4][i]!;
  g.p([...edge.map((d) => at(26, d)), ...edge.toReversed().map((d, n) => at(26 - thick * Math.sin((n / 11) * Math.PI), d))], 'bone', 5 - i, 0);
};
/** Where it lands: short rays that leave the middle, never a stain. */
const hit = (i: number) => (g: Pic): void => {
  for (let n = 0; n < 7; n++) {
    const a = (n / 7) * Math.PI * 2 + 0.3;
    const [near, far] = [[2, 7], [5, 11], [9, 12]][i]!;
    const long = n % 2 ? 1 : 0.75;
    g.l(13 + Math.cos(a) * near!, 13 + Math.sin(a) * near!, 13 + Math.cos(a) * far! * long, 13 + Math.sin(a) * far! * long, [3, 2, 1][i]!, i ? 'lamp' : 'bone', 5 - i, 1);
  }
  if (!i) g.e(13, 13, 3, 3, 'bone', 5, 5);
};
const boom = (i: number) => (g: Pic): void => {
  if (i === 0) return void g.p([[32, 6], [38, 20], [56, 14], [45, 28], [60, 36], [44, 38], [48, 54], [34, 44], [22, 56], [22, 40], [4, 38], [18, 29], [8, 14], [26, 20]], 'lamp', 5, 0);
  const r = [0, 17, 21, 24][i]!;
  const puffs = Array.from({ length: 9 }, (_, n) => [32 + Math.cos(n * 2.4) * r * (0.35 + (n % 3) * 0.24), 32 + Math.sin(n * 2.4) * r * (0.35 + (n % 3) * 0.24), 10 - i + (n % 3), 9 - i + (n % 2)] as const);
  g.m(puffs, i === 1 ? 'rust' : 'stone', i === 1 ? 2 : 1, i === 1 ? 4 : 3);
  if (i === 1) g.m(puffs.slice(0, 4).map(([x, y, a, b]) => [x, y - 1, a * 0.6, b * 0.6] as const), 'lamp', 3, 5);
  // It tears as it goes.
  if (i === 3) g.clip((x, y) => (x * 7 + y * 3 + ((x * y) >> 3)) % 11 > 3 || Math.hypot(x - 32, y - 32) > 19);
};
const flame = (i: number) => (g: Pic): void => {
  for (const [x, h, n] of [[7, 11, 0], [14, 17, 1], [21, 12, 2]] as const) {
    const lean = ((i + n) % 3) - 1;
    const top = 26 - h - ((i + n) % 2) * 2;
    g.p([[x - 4, 23], [x - 3, top + 7], [x + lean * 2, top], [x + 3, top + 6], [x + 4, 23]], 'lamp', 2, 0);
    g.p([[x - 2, 24], [x - 1, top + 9], [x + lean, top + 5], [x + 2, top + 9], [x + 2, 24]], 'lamp', 5, 0);
  }
  g.e(14, 24, 11, 2.4, 'rust', 1, 2);
};
const frames = (key: string, n: number, w: number, h: number, paint: (i: number) => (g: Pic) => void): Sprites =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [`${key}.${i}`, { ...piece(w, h, paint(i), false), soft: true }]));

export const SPRITES: Sprites = {
  'items.fire-bottle': piece(32, 32, (g) => void (
    g.over((g) => g.p([[13, 11], [19, 11], [23, 16], [23, 29], [9, 29], [9, 16]], 'leaf', 2)),
    g.p([[10, 19], [22, 19], [22, 28], [10, 28]], 'lamp', 2, 0).f(10, 19, 12, 1, 'lamp', 4).f(11, 16, 2, 11, 'leaf', 5),
    g.over((g) => g.p([[13, 5], [19, 5], [20, 12], [12, 12]], 'bone', 3)), g.f(14, 7, 4, 1, 'bone', 1).f(14, 9, 5, 1, 'bone', 1),
    g.p([[15, 5], [12, 3], [15, 0], [17, 2], [20, 1], [18, 5]], 'lamp', 5, 0)
  ), false),
  'items.nail-bomb': piece(32, 32, (g) => void (
    g.over((g) => g.b(7, 11, 18, 17, 'steel', 3)), g.e(16, 11, 9, 3.2, 'steel', 4, 5), g.e(16, 11, 7, 2.1, 'steel', 2, 2),
    g.f(7, 17, 18, 6, 'rust', 3).f(7, 17, 18, 1, 'rust', 4).f(7, 22, 18, 1, 'rust', 1), g.l(10, 20, 14, 20, 1, 'bone', 5).l(17, 20, 22, 20, 1, 'bone', 5),
    g.over((g) => g.l(12, 10, 10, 4, 1.4, 'steel', 5)).over((g) => g.l(20, 10, 23, 6, 1.4, 'steel', 5)),
    g.c([[16, 11], [17, 6], [14, 4], [17, 1]], 1.6, 'straw', 4), g.f(16, 0, 2, 2, 'lamp', 5)
  ), false),
  'items.demolition-charge': piece(32, 32, (g) => void (
    [[7, 9], [13, 7], [19, 9]].forEach(([x, y]) => void g.over((g) => g.b(x!, y!, 7, 20, 'rust', 3).f(x! + 1, y! + 1, 2, 18, 'rust', 4).f(x!, y! + 1, 7, 1, 'bone', 4))),
    g.over((g) => g.b(5, 15, 23, 3, 'coal', 3)).over((g) => g.b(5, 23, 23, 3, 'coal', 3)), g.over((g) => g.b(11, 14, 11, 9, 'bone', 3)), g.e(16.5, 18.5, 3.4, 3.4, 'bone', 5, 5), g.l(16, 18, 16, 16, 1, 'coal', 0).l(16, 18, 18, 19, 1, 'coal', 0),
    g.c([[16, 7], [18, 3], [23, 3], [25, 9]], 1.2, 'lamp', 3)
  ), false),
  'fx.shot.ball': piece(7, 7, (g) => void g.e(3.5, 3.5, 2, 2, 'stone', 3, 5), false),
  'fx.shot.bullet': piece(18, 5, (g) => void g.l(1, 2, 12, 2, 1, 'bone', 3).l(10, 2, 16, 2, 2, 'bone', 5), false),
  'fx.shot.flare': piece(18, 9, (g) => void g.l(2, 4, 11, 4, 3, 'lamp', 3, 1).e(13, 4.5, 3, 3, 'lamp', 4, 5), false),
  ...frames('fx.slash', 3, 44, 48, slash),
  ...frames('fx.hit', 3, 26, 26, hit),
  ...frames('fx.boom', 4, 64, 64, boom),
  ...frames('fx.flame', 3, 28, 28, flame),
};
