import type { Ramp } from '@bml/shared/rules/f-art/index';
import type { Sprites } from '../f-art/book.ts';
import type { Draw, Pic } from '../f-art/draw.ts';
import { bricks, piece } from '../f-art/scenery.ts';

/** Cells, stalls and the charger. See tools/f-art/README.md. */

/** Chalk on a slate: a price. */
const slate = (x: number, y: number, rows = 1): Draw => (g) => void (g.over((g) => g.b(x, y, 9, 4 + rows * 2, 'coal', 2)), g.f(x + 2, y + 2, 3, 1, 'bone', 5).f(x + 6, y + 2, 1, 1, 'lamp', 5), rows > 1 && g.f(x + 2, y + 4, 4, 1, 'bone', 4));
/** Canvas in stripes, scalloped along its edge. */
const awning = (g: Pic, x: number, y: number, w: number, h: number, a: Ramp, b: Ramp): void => {
  const n = Math.round(w / 8);
  g.over((g) => {
    for (let i = 0; i < n; i++) {
      const [ramp, tone]: [Ramp, number] = i % 2 ? [b, 4] : [a, 3];
      const at = (k: number, s: number): number => x + s + ((w - 2 * s) * k) / n;
      g.p([[at(i, 4), y], [at(i + 1, 4), y], [at(i + 1, 0), y + h], [at(i, 0), y + h]], ramp, tone, 0).f(at(i, 4), y, w / n, 1, ramp, tone + 1);
      g.e((at(i, 0) + at(i + 1, 0)) / 2, y + h, w / n / 2, 3.4, ramp, tone - 1, tone);
    }
  });
};
const crate = (g: Pic, x: number, y: number, fill: (g: Pic) => void): Pic => (g.over((g) => g.b(x, y, 13, 3, 'wood', 1)), fill(g), g.over((g) => g.b(x, y + 3, 13, 6, 'wood', 4)).f(x + 1, y + 6, 11, 1, 'wood', 2));
const balls = (g: Pic, x: number, y: number, ramp: Ramp): void => void [[2, 2], [6, 1], [10, 2], [4, 0], [8, 0]].forEach(([dx, dy]) => g.over((g) => g.e(x + dx! + 0.5, y + dy!, 2.3, 2.3, ramp, 2, 5)));
const cells = (g: Pic, x: number, y: number, n = 3): void => void Array.from({ length: n }, (_, i) => g.over((g) => g.b(x + i * 4, y - 6, 3, 6, 'verdi', 3)).f(x + i * 4, y - 4, 3, 2, 'lamp', 4).f(x + i * 4 + 1, y - 7, 1, 1, 'steel', 5));
/** Two pans and a beam: the sign of the trade. */
const scales = (g: Pic, x: number, y: number): void => void g.over((g) => g.l(x, y, x, y - 12, 1.6, 'lamp', 3).b(x - 3, y - 1, 7, 2, 'lamp', 3)).over((g) => g.l(x - 7, y - 10, x + 7, y - 12, 1.4, 'lamp', 4)).l(x - 7, y - 10, x - 7, y - 5, 1, 'lamp', 3).l(x + 7, y - 12, x + 7, y - 7, 1, 'lamp', 3).over((g) => g.e(x - 7, y - 4.4, 3.6, 1.6, 'lamp', 2, 5)).over((g) => g.e(x + 7, y - 6.4, 3.6, 1.6, 'lamp', 2, 5));

const stall: Draw = (g) => {
  g.over((g) => g.l(8, 12, 8, 60, 3, 'wood', 3)).over((g) => g.l(62, 12, 62, 60, 3, 'wood', 2));
  // Hung at the back, in the shade of the canvas.
  g.f(10, 18, 50, 16, 'coal', 1);
  g.over((g) => g.l(18, 18, 18, 27, 1, 'bone', 3).p([[15, 26], [21, 26], [20, 33], [16, 33]], 'rust', 4)).over((g) => g.p([[29, 20], [38, 20], [37, 32], [34, 29], [31, 32]], 'woad', 3)).over((g) => g.o(49, 26, 4.5, 5, 1.8, 'straw', 4));
  g.over((g) => g.b(5, 40, 60, 5, 'wood', 4)).over((g) => g.b(7, 45, 56, 13, 'wood', 2)).f(7, 50, 56, 1, 'wood', 1).f(25, 45, 1, 13, 'wood', 1).f(44, 45, 1, 13, 'wood', 1);
  crate(g, 9, 32, (g) => balls(g, 9, 33, 'rust'));
  crate(g, 25, 33, (g) => balls(g, 25, 34, 'leaf'));
  cells(g, 43, 41, 4);
  slate(14, 47, 2)(g);
  slate(47, 47, 2)(g);
  awning(g, 2, 5, 66, 13, 'rust', 'bone');
};
/** From its end: the canvas covers it all, and only the near trestle shows. */
const stallAlong: Draw = (g) => {
  g.over((g) => g.l(6, 30, 6, 70, 3, 'wood', 3)).over((g) => g.l(32, 30, 32, 70, 3, 'wood', 2)).f(8, 40, 22, 9, 'coal', 1);
  g.over((g) => g.b(4, 50, 30, 5, 'wood', 4)).over((g) => g.b(6, 55, 26, 13, 'wood', 2)).f(6, 60, 26, 1, 'wood', 1);
  crate(g, 7, 42, (g) => balls(g, 7, 43, 'rust'));
  cells(g, 23, 51, 2);
  slate(14, 57, 2)(g);
  for (let i = 0; i < 4; i++) g.over((g) => g.p([[3, 6 + i * 8], [35, 6 + i * 8], [36, 14 + i * 8], [2, 14 + i * 8]], i % 2 ? 'bone' : 'rust', i % 2 ? 4 : 3, 0), false);
  g.f(4, 6, 30, 1, 'rust', 5).f(18, 6, 1, 32, 'rust', 1);
  g.over((g) => [6, 14.5, 23, 31.5].forEach((x, i) => g.e(x, 38, 4.5, 3.4, i % 2 ? 'bone' : 'rust', 2, i % 2 ? 4 : 3)));
};
const post: Draw = (g) => {
  // Shelves at the back, under the roof.
  g.over((g) => g.b(8, 24, 50, 30, 'wood', 2)).f(10, 26, 46, 24, 'coal', 1).f(10, 33, 46, 2, 'wood', 3);
  ([['rust', 12], ['verdi', 18], ['straw', 24], ['plum', 38], ['woad', 44], ['bone', 50]] as const).forEach(([ramp, x], i) => g.over((g) => g.b(x, 28 - (i % 2), 4, 5 + (i % 2), ramp, 4)));
  g.e(33, 29, 3.4, 3.4, 'lamp', 4, 5).d('lamp', 5, [33, 24], [33, 25]);
  g.over((g) => bricks(g, 5, 50, 56, 16, 'rust', 3, 11)).over((g) => g.b(3, 45, 60, 6, 'wood', 4)).f(4, 45, 58, 1, 'wood', 5);
  scales(g, 17, 45);
  g.over((g) => g.p([[28, 44], [40, 42], [42, 46], [30, 48]], 'bone', 4)).f(31, 45, 8, 1, 'bone', 2);
  cells(g, 47, 46, 3);
  slate(10, 53, 2)(g);
  slate(46, 53, 2)(g);
  g.over((g) => g.b(28, 54, 10, 9, 'steel', 2)).e(33, 58, 2, 2, 'steel', 4, 5);
  // Roof of plates with a lantern of glass.
  g.over((g) => g.p([[8, 6], [58, 6], [65, 24], [1, 24]], 'verdi', 3));
  for (let x = 12; x < 58; x += 8) g.l(x + (33 - x) * 0.0, 7, x + (x - 33) * 0.18, 23, 1, 'verdi', 2);
  g.f(2, 23, 62, 2, 'verdi', 1).f(9, 6, 48, 1, 'verdi', 5);
  g.over((g) => g.p([[24, 9], [42, 9], [44, 18], [22, 18]], 'woad', 3)).f(33, 9, 1, 9, 'steel', 4).f(24, 13, 18, 1, 'steel', 4);
};
const charger = (on: number | undefined): Draw => (g) => {
  g.over((g) => g.b(4, 10, 28, 9, 'steel', 4)).over((g) => g.b(4, 19, 28, 26, 'steel', 3));
  g.over((g) => g.b(7, 2, 9, 9, 'coal', 3)).e(11.5, 6, 3.2, 3.2, 'bone', 4, 5).l(11.5, 8, on === undefined ? 9 : 13, 4, 1, 'coal', 0);
  g.over((g) => g.c([[22, 12], [24, 5], [30, 4], [31, 14]], 1.6, 'rust', 4)).d('lamp', 5, [22, 11], [31, 14]);
  // Two rows of five; a lamp under each.
  for (let i = 0; i < 10; i++) {
    const [x, y] = [6.5 + (i % 5) * 5, 22 + Math.floor(i / 5) * 11];
    g.f(x - 0.5, y - 1, 4, 8, 'coal', 0).b(x, y, 3, 6, on === undefined ? 'coal' : 'verdi', 3);
    if (on !== undefined) g.f(x, y + 2, 3, 2, 'lamp', 4);
    g.d(on !== undefined && (i * 3 + on * 5) % 10 < 7 ? 'leaf' : 'coal', on !== undefined ? 5 : 4, [Math.floor(x) + 1, y + 7]);
  }
  g.f(5, 44, 26, 1, 'steel', 1);
};

export const SPRITES: Sprites = {
  // The case of the charged one, grey: what was amber is a window on nothing.
  'items.empty-cell': piece(32, 32, (g) => void (g.b(13, 2, 6, 4, 'steel', 4), g.over((g) => g.p([[9, 7], [11, 5], [21, 5], [23, 7], [23, 28], [21, 29], [11, 29], [9, 28]], 'steel', 2)), g.b(9, 11, 14, 13, 'coal', 2).f(10, 12, 2, 11, 'coal', 4), g.p([[18, 12], [12, 18.5], [15.5, 18.5], [14, 23], [20, 16.5], [16.5, 16.5]], 'coal', 0, 0), g.f(10, 7, 2, 3, 'steel', 5)), false),
  'structures.market-stall': piece(70, 62, stall),
  'structures.market-stall.r': piece(38, 72, stallAlong),
  'structures.trading-post': piece(66, 68, post),
  'structures.cell-charger': piece(36, 48, charger(undefined)),
  'structures.cell-charger.on.0': piece(36, 48, charger(0)),
  'structures.cell-charger.on.1': piece(36, 48, charger(1)),
};
