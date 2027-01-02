import type { Pic } from '../f-art/draw.ts';
import { type Scenery, bricks, piece } from '../f-art/scenery.ts';
import { both, box, candle, endOn, fire, hung, leaves, legs, lit, rug, side, turned } from './parts.ts';

const books = (g: Pic, x: number, y: number, w: number, seed: number): void => {
  const ramps = ['rust', 'plum', 'woad', 'pine', 'wood', 'straw'] as const;
  for (let i = 0, at = x; at < x + w - 2; i++) {
    const [wide, tall] = [2 + ((i * 7 + seed) % 2), 6 + ((i * 5 + seed * 3) % 3)];
    g.f(at, y - tall, wide, tall, ramps[(i * 3 + seed) % 6]!, 3).f(at, y - tall, 1, tall, ramps[(i * 3 + seed) % 6]!, 4).f(at, y - tall + 2, wide, 1, 'lamp', 3);
    at += wide + ((i + seed) % 5 === 0 ? 1 : 0);
  }
};

/** Steel, grey paint and one warm bulb. */
export const WORKS: Scenery = {
  ...both('bunk-bed', [
    piece(64, 68, (g) => {
      for (const y of [13, 42]) {
        g.over((g) => g.b(4, y + 9, 56, 4, 'steel', 3));
        g.over((g) => g.b(6, y, 52, 10, 'bone', 4)).over((g) => g.p([[22, y - 1], [58, y - 1], [58, y + 10], [22, y + 9]], y > 20 ? 'verdi' : 'rust', 3)).f(23, y, 4, 9, y > 20 ? 'verdi' : 'rust', 4).over((g) => g.e(14, y + 3, 6, 4, 'bone', 3, 5));
      }
      for (const x of [2, 58]) g.over((g) => g.b(x, 4, 4, 61, 'steel', x > 9 ? 3 : 4));
      g.over((g) => g.b(4, 8, 20, 2, 'steel', 4)).over((g) => g.l(46, 20, 44, 64, 2, 'steel', 4).l(54, 20, 54, 64, 2, 'steel', 3));
      for (const y of [28, 35, 53, 60]) g.over((g) => g.b(44.5, y, 10, 2, 'steel', 5));
    }),
    piece(34, 86, (g) => {
      g.over((g) => g.b(4, 10, 26, 46, 'bone', 4)).over((g) => g.b(3, 26, 28, 30, 'rust', 3)).f(4, 26, 26, 4, 'rust', 4).over((g) => g.e(17, 18, 9, 5, 'bone', 3, 5)).over((g) => g.b(3, 55, 28, 4, 'steel', 4));
      g.f(6, 59, 22, 10, 'coal', 1).over((g) => g.b(4, 68, 26, 8, 'verdi', 3)).over((g) => g.b(3, 75, 28, 4, 'steel', 3));
      for (const x of [2, 28]) g.over((g) => g.b(x, 3, 4, 80, 'steel', x > 9 ? 3 : 4));
      for (const y of [62, 70]) g.over((g) => g.b(10, y, 14, 2, 'steel', 5));
    }),
  ]),
  'lab-stool': piece(28, 38, (g) => {
    for (const [x, t] of [[4, 4], [24, 2]] as const) g.over((g) => g.l(14, 22, x, 35, 2.2, 'steel', t));
    g.over((g) => g.l(14, 22, 14, 36, 2.2, 'steel', 3)).over((g) => g.o(14, 29, 7, 2.4, 1.4, 'steel', 4)).over((g) => g.l(14, 10, 14, 23, 3.4, 'steel', 4));
    for (const y of [14, 17, 20]) g.f(12.5, y, 3, 1, 'steel', 2);
    g.over((g) => g.e(14, 8, 11, 4.6, 'wood', 2, 3)).e(14, 7, 10, 3.8, 'wood', 4, 5).e(14, 7, 4, 1.4, 'wood', 3, 3);
  }),
  ...both('locker-bench', [
    piece(64, 30, (g) => {
      for (const x of [8, 50]) g.over((g) => g.b(x, 13, 3, 13, 'steel', 4)).over((g) => g.b(x - 4, 25, 11, 2.4, 'steel', 3));
      for (const [y, t] of [[4, 4], [8, 4], [12, 3]] as const) g.over((g) => g.b(2, y, 60, 4, 'straw', t));
      g.over((g) => g.p([[22, 20], [27, 20], [27, 26], [31, 26], [31, 28], [22, 28]], 'wood', 3)).over((g) => g.p([[31, 20], [36, 20], [36, 26], [40, 26], [40, 28], [31, 28]], 'wood', 2)).over((g) => g.p([[40, 4], [51, 3], [53, 9], [41, 11]], 'bone', 4)).f(42, 7, 9, 1, 'woad', 3);
    }),
    piece(28, 62, (g) => { legs(g, [6, 19], 48, 11, ['steel', 4]); for (const [x, t] of [[3, 4], [10.5, 4], [18, 3]] as const) g.over((g) => g.b(x, 3, 7, 44, 'straw', t).b(x, 47, 7, 3, 'straw', t - 1)); g.over((g) => g.p([[5, 12], [20, 10], [22, 20], [6, 22]], 'bone', 4)).f(7, 16, 13, 1, 'woad', 3); }),
  ]),
  ...both('canteen-table', [
    piece(66, 40, (g) => {
      for (const x of [8, 55]) g.over((g) => g.b(x, 22, 3, 15, 'steel', 3));
      g.over((g) => g.b(8, 31, 50, 2, 'steel', 2)).over((g) => g.b(2, 10, 62, 10, 'steel', 4).b(2, 20, 62, 3, 'steel', 2)).f(5, 13, 20, 1, 'steel', 5).f(30, 16, 24, 1, 'steel', 3);
      g.over((g) => g.b(10, 11, 18, 7, 'verdi', 3)).e(15, 14, 3, 1.8, 'bone', 4, 5).b(21, 12, 5, 4, 'bone', 4).over((g) => g.b(38, 6, 6, 9, 'steel', 5)).over((g) => g.b(47, 8, 5, 7, 'bone', 4)).f(48, 10, 3, 1, 'rust', 3);
    }),
    piece(36, 66, (g) => {
      legs(g, [5, 28], 47, 15, ['steel', 3]); g.over((g) => g.b(7, 54, 22, 2, 'steel', 2));
      g.over((g) => g.b(2, 5, 32, 40, 'steel', 4).b(2, 45, 32, 3, 'steel', 2)).p([[5, 8], [14, 8], [6, 24], [5, 24]], 'steel', 5, 0).over((g) => g.b(6, 26, 12, 15, 'verdi', 3)).e(12, 31, 3.4, 3, 'bone', 4, 5).b(8, 36, 7, 3, 'bone', 4).over((g) => g.e(26, 14, 3, 3, 'steel', 4, 5)).over((g) => g.e(26, 24, 2.6, 2.6, 'bone', 4, 5));
    }),
  ]),
  ...both('drafting-table', [
    piece(64, 50, (g) => {
      for (const x of [12, 48]) g.over((g) => g.l(x + 2, 26, x - 5, 47, 2.6, 'steel', 4).l(x + 2, 26, x + 9, 47, 2.6, 'steel', 3));
      g.over((g) => g.b(12, 38, 40, 2, 'steel', 2)).over((g) => g.p([[6, 6], [58, 6], [62, 30], [2, 30]], 'straw', 4)).p([[10, 8], [54, 8], [57, 27], [7, 27]], 'woad', 2, 0);
      g.c([[11, 22], [20, 15], [32, 12], [44, 15], [54, 22]], 1, 'bone', 5).l(10, 22, 55, 22, 1, 'bone', 4); for (const x of [18, 25, 32, 39, 46]) g.l(x, 22, x, 13 + Math.abs(x - 32) / 5, 1, 'bone', 3);
      g.over((g) => g.b(2, 28, 60, 3, 'wood', 3)).over((g) => g.b(14, 18, 2, 14, 'lamp', 4)).over((g) => g.c([[56, 10], [60, 4], [50, 2.6]], 1.6, 'coal', 4)).over((g) => g.p([[44, 2], [51, 2], [53, 7], [43, 7]], 'coal', 3)).f(44, 7, 8, 1, 'lamp', 5);
    }),
    piece(34, 64, (g) => {
      legs(g, [6, 25], 44, 17, ['steel', 4], 2.6);
      g.over((g) => g.p([[3, 4], [31, 10], [31, 46], [3, 40]], 'straw', 4)).p([[6, 8], [28, 13], [28, 42], [6, 37]], 'woad', 2, 0).c([[10, 12], [17, 20], [18, 26], [16, 33], [11, 38]], 1, 'bone', 5).l(10, 11, 10, 37, 1, 'bone', 4).over((g) => g.p([[3, 40], [31, 46], [31, 49], [3, 44]], 'wood', 3));
    }),
  ]),
  ...lit('cage-lamp', 24, 40, (g, on) => {
    g.over((g) => g.b(5, 34, 14, 3, 'coal', 3)).over((g) => g.l(12, 34, 12, 24, 3, 'lamp', 2)).over((g) => g.b(8, 20, 8, 5, 'coal', 3)).over((g) => g.e(12, 12, 6, 8.5, on ? 'lamp' : 'bone', on ? 4 : 2, on ? 5 : 4));
    g.o(12, 12, 7.4, 9.4, 1, 'steel', 4).l(12, 3, 12, 20, 1, 'steel', 3).l(5, 9, 19, 9, 1, 'steel', 4).l(5, 15, 19, 15, 1, 'steel', 3).over((g) => g.o(12, 2.6, 2, 1.4, 1, 'steel', 5));
  }),
  ...lit('tripod-lamp', 36, 62, (g, on) => {
    g.over((g) => g.l(18, 28, 6, 58, 2.8, 'wood', 4)).over((g) => g.l(18, 28, 30, 58, 2.8, 'wood', 3)).over((g) => g.l(18, 28, 18, 59, 2.8, 'wood', 3)).over((g) => g.e(18, 28, 4, 3, 'lamp', 2, 4)).over((g) => g.b(11, 42, 14, 2, 'steel', 3));
    g.over((g) => g.p([[6, 8], [14, 3], [30, 6], [30, 23], [14, 26], [6, 21]], 'steel', 3)).over((g) => g.e(10, 14.5, 7, 9.5, 'steel', 3, 5)).e(10, 14.5, 5, 7.4, on ? 'lamp' : 'woad', on ? 4 : 1, on ? 5 : 3).f(20, 7, 1, 16, 'steel', 2).f(24, 7, 1, 16, 'steel', 2);
  }),
  ...both('roller-cabinet', [
    piece(32, 46, (g) => {
      for (const x of [6, 22]) g.over((g) => g.e(x + 2, 41, 2.6, 2.6, 'coal', 1, 4));
      box(g, 3, 6, 26, 5, 27, ['rust', 3], (g) => { for (const [y, h] of [[13, 4], [18, 4], [23, 6], [30, 7]] as const) g.b(5, y, 22, h, 'rust', 3).f(8, y + 1, 16, 1, 'steel', 5); });
      g.over((g) => g.l(7, 9, 15, 7, 1.8, 'steel', 5)).over((g) => g.b(19, 2, 6, 6, 'coal', 3)).d('steel', 5, [20, 3], [22, 3]);
    }),
    side(38, ['rust', 3], 7, 18),
  ]),
  ...both('bolt-pigeonholes', [
    piece(32, 54, (g) => {
      box(g, 3, 3, 26, 3, 45, ['wood', 3], (g) => {
        for (let j = 0; j < 6; j++) for (let i = 0; i < 4; i++) { const [x, y] = [5 + i * 5.6, 8 + j * 7]; g.f(x, y, 5, 6, 'coal', 1).f(x, y + 4, 5, 2, (['steel', 'lamp', 'rust', 'steel'] as const)[(i * 3 + j) % 4]!, 3 + ((i + j) % 2)).d('steel', 5, [x + 1 + (j % 3), y + 3]); }
      });
      g.over((g) => g.b(2, 49, 28, 3, 'wood', 2));
    }),
    side(50, ['wood', 3], 4, 14),
  ]),
  ...both('cast-radiator', [
    piece(34, 38, (g) => {
      for (let i = 0; i < 6; i++) g.over((g) => g.b(3 + i * 4.6, 7, 4.6, 24, 'bone', 3).e(5.3 + i * 4.6, 7, 2.4, 2, 'bone', 4, 5)).f(5 + i * 4.6, 10, 1, 18, 'bone', 2);
      g.over((g) => g.b(3, 30, 4, 5, 'bone', 2).b(26, 30, 4, 5, 'bone', 2)).over((g) => g.e(31, 27, 1.8, 2.4, 'rust', 3, 4));
    }),
    piece(28, 38, (g) => void (g.over((g) => g.b(7, 5, 13, 26, 'bone', 3).e(13.5, 5, 6.4, 2.4, 'bone', 4, 5)).f(11, 9, 1, 20, 'bone', 2).f(15, 9, 1, 20, 'bone', 2), g.over((g) => g.b(7, 30, 4, 5, 'bone', 2).b(16, 30, 4, 5, 'bone', 2)), g.over((g) => g.e(22, 27, 2.6, 2.6, 'rust', 3, 5)))),
  ]),
  ...both('pipe-garden', [
    piece(34, 52, (g) => {
      for (const x of [3, 27]) g.over((g) => g.l(x + 2, 6, x + 2, 49, 2.6, 'steel', 4));
      for (const [y, n] of [[13, 1], [27, 2], [41, 3]] as const) { g.over((g) => leaves(g, 10, y - 4, 5, 'leaf', n, 6)).over((g) => leaves(g, 22, y - 5, 5.6, 'pine', n + 5, 6)); g.over((g) => g.l(4, y + 2, 30, y + 2, 6, 'bone', 4)); g.e(4.5, y + 2, 1.6, 2.4, 'coal', 1, 2); for (const x of [10, 16, 22]) g.f(x - 1, y - 0.6, 3, 1, 'coal', 2); }
      g.over((g) => g.c([[30, 15], [32, 20], [30, 29]], 1.6, 'bone', 3));
    }),
    piece(26, 52, (g) => { g.over((g) => g.l(13, 4, 5, 49, 2.4, 'steel', 4)).over((g) => g.l(13, 4, 21, 49, 2.4, 'steel', 3)); for (const [y, n] of [[13, 1], [27, 2], [41, 3]] as const) { g.over((g) => leaves(g, 13, y - 5, 5, 'leaf', n, 6)); g.over((g) => g.e(13, y + 2, 4.4, 4, 'bone', 4, 5)).e(13, y + 2, 2.6, 2.4, 'coal', 1, 2); } }),
  ]),
  ...lit('coin-jukebox', 34, 58, (g, on, i) => {
    g.over((g) => g.p([[4, 55], [4, 15], [9, 6], [17, 3], [25, 6], [30, 15], [30, 55]], 'wood', 3));
    g.p([[7, 52], [7, 17], [11, 9], [17, 6], [23, 9], [27, 17], [27, 52]], on ? (i ? 'rust' : 'lamp') : 'coal', on ? 3 : 2, 0).p([[10, 50], [10, 18], [13, 12], [17, 10], [21, 12], [24, 18], [24, 50]], 'coal', 1, 0);
    g.over((g) => g.b(10, 14, 14, 11, on ? 'lamp' : 'woad', on ? 4 : 2)).over((g) => g.e(17, 20, 5, 2.4, 'coal', 2, 4)).d('lamp', 5, [17, 19]).over((g) => g.l(21, 15, 18, 19, 1.2, 'steel', 5));
    g.b(10, 27, 14, 6, 'bone', 4); for (let k = 0; k < 4; k++) g.f(11 + k * 3.2, 29, 2, 1, k % 2 ? 'rust' : 'woad', 3).f(11 + k * 3.2, 31, 2, 1, 'coal', 3);
    for (let y = 36; y < 50; y += 3) g.f(11, y, 12, 1, 'lamp', 2).f(11 + ((y + i) % 4), y, 4, 1, 'lamp', on ? 5 : 3);
  }, 2),
  ...turned('coin-jukebox', { 'coin-jukebox': side(54, ['wood', 3], 8, 18) }),
  ...both('table-football', [
    piece(66, 42, (g) => {
      for (const x of [8, 53]) g.over((g) => g.b(x, 24, 5, 15, 'wood', 2));
      g.over((g) => g.b(4, 8, 58, 13, 'wood', 3).b(4, 21, 58, 7, 'wood', 2)).b(7, 10, 52, 10, 'leaf', 3, -1).f(33, 10, 1, 10, 'bone', 5).o(33, 15, 5, 3, 1, 'bone', 5);
      [12, 20, 28, 37, 45, 53].forEach((x, i) => { g.f(x, 5, 1.4, 21, 'steel', 5); for (const y of i % 2 ? [11, 15] : [13, 17]) g.over((g) => g.b(x - 1, y - 1, 3.4, 4, i % 2 ? 'rust' : 'woad', 4)); g.over((g) => g.b(x - 1, 25, 3.4, 4, 'coal', 3)); });
      g.e(32, 12, 1.4, 1.2, 'bone', 5, 5);
    }),
    piece(42, 64, (g) => {
      legs(g, [9, 28], 48, 13, ['wood', 2], 5);
      g.over((g) => g.b(7, 4, 28, 41, 'wood', 3).b(7, 45, 28, 7, 'wood', 2)).b(10, 7, 22, 35, 'leaf', 3, -1).f(10, 24, 22, 1, 'bone', 5).o(21, 24, 4, 3.6, 1, 'bone', 5);
      [10, 16, 21, 28, 33, 39].forEach((y, i) => { g.f(4, y, 34, 1.4, 'steel', 5); for (const x of i % 2 ? [16, 24] : [13, 20, 27]) g.over((g) => g.b(x, y - 1.4, 3, 4, i % 2 ? 'rust' : 'woad', 4)); g.over((g) => g.b(i % 2 ? 36 : 2.4, y - 1, 3.4, 3.4, 'coal', 3)); });
    }),
  ]),
  'framed-blueprint': hung((g) => {
    g.over((g) => g.b(2, 5, 28, 21, 'coal', 3)).f(4, 7, 24, 17, 'woad', 2);
    g.p([[8, 21], [10, 11], [14, 11], [16, 21]], 'woad', 3, 0).l(8, 21, 10, 11, 1, 'bone', 5).l(16, 21, 14, 11, 1, 'bone', 5).l(10, 11, 14, 11, 1, 'bone', 5).l(6, 21, 26, 21, 1, 'bone', 5).f(18, 15, 7, 6, 'woad', 3).f(18, 15, 7, 1, 'bone', 5).f(24, 15, 1, 6, 'bone', 5).c([[11, 9], [13, 8], [15, 9]], 1, 'bone', 4).f(19, 9, 6, 1, 'bone', 4).f(19, 11, 4, 1, 'bone', 4);
  }),
  'gear-plinth': piece(32, 50, (g) => {
    box(g, 6, 31, 20, 4, 12, ['stone', 3], (g) => g.f(11, 39, 10, 4, 'lamp', 3).f(12, 41, 8, 1, 'lamp', 1));
    for (let i = 0; i < 12; i++) if (i !== 9) g.over((g) => g.at(16, 18, i * 30, 1, (g) => g.b(10, -2, 5, 4, 'steel', 3)));
    g.over((g) => g.o(16, 18, 9.4, 9.4, 4.4, 'steel', 3)).e(16, 18, 7, 7, 'coal', 0, 1); for (const a of [0, 60, 120]) g.at(16, 18, a, 1, (g) => g.l(-8, 0, 8, 0, 2.4, 'steel', 4)); g.over((g) => g.e(16, 18, 3.4, 3.4, 'rust', 3, 5)).e(16, 18, 1.3, 1.3, 'coal', 0, 0);
  }),
  ...rug('rubber-mat', (g, w, h) => {
    g.b(2, 3, w - 4, h - 6, 'coal', 2).f(4, 5, w - 8, 1, 'lamp', 3).f(4, h - 6, w - 8, 1, 'lamp', 3).f(4, 5, 1, h - 10, 'lamp', 3).f(w - 5, 5, 1, h - 10, 'lamp', 3);
    for (let y = 9; y < h - 8; y += 4) for (let x = 8 + (y % 8 ? 0 : 2); x < w - 8; x += 4) g.d('coal', 4, [x, y]).d('coal', 0, [x + 1, y + 1]);
  }),
};

/** Dark polish, plum velvet, brass: what a family kept for Sundays. */
export const PARLOUR: Scenery = {
  ...both('canopy-bed', [
    piece(68, 72, (g) => {
      g.over((g) => g.b(6, 46, 56, 16, 'bone', 4)).over((g) => g.p([[24, 45], [60, 45], [60, 63], [24, 61]], 'plum', 3)).f(25, 46, 4, 15, 'plum', 4);
      for (const [x, y] of [[34, 50], [44, 54], [54, 50], [38, 58], [50, 59]] as const) g.d('lamp', 4, [x, y], [x + 1, y], [x, y + 1]);
      g.over((g) => g.e(15, 50, 7.5, 5.5, 'bone', 3, 5)).over((g) => g.b(5, 61, 58, 6, 'wood', 2));
      for (const x of [3, 61]) g.over((g) => g.b(x, 12, 4, 57, 'wood', x > 9 ? 2 : 3)).over((g) => g.e(x + 2, 11, 2.8, 2.4, 'lamp', 3, 5));
      g.over((g) => g.p([[2, 8], [66, 8], [66, 17], [2, 17]], 'plum', 2)).f(3, 9, 62, 2, 'plum', 4); for (let x = 3; x < 64; x += 7) g.over((g) => g.e(x + 3.4, 17, 3.6, 3, 'plum', 2, 3)).d('lamp', 4, [x + 3, 20]);
      for (const [x, s] of [[7, 1], [60, -1]] as const) g.over((g) => g.p([[x, 18], [x + 7 * s, 18], [x + 5 * s, 32], [x + 2 * s, 40], [x + 6 * s, 62], [x, 62]], 'plum', 3)).l(x + 3 * s, 20, x + 2 * s, 38, 1, 'plum', 1).f(s > 0 ? x : x - 4, 39, 4, 2, 'lamp', 4);
    }),
    piece(36, 84, (g) => {
      g.over((g) => g.b(5, 46, 26, 22, 'plum', 3)).f(6, 52, 24, 1, 'plum', 2); for (const [x, y] of [[10, 56], [18, 60], [26, 55]] as const) g.d('lamp', 4, [x, y], [x + 1, y], [x, y + 1]);
      g.over((g) => g.b(4, 67, 28, 10, 'wood', 2)).f(8, 71, 20, 1, 'wood', 4).over((g) => g.b(3, 4, 30, 36, 'plum', 3)).f(6, 7, 24, 30, 'plum', 2).f(6, 7, 24, 1, 'plum', 1).o(18, 22, 7, 8, 1, 'lamp', 3).over((g) => g.b(2, 38, 32, 9, 'plum', 2)).f(3, 39, 30, 2, 'plum', 4); for (let x = 3; x < 30; x += 7.4) g.over((g) => g.e(x + 3.4, 47, 3.7, 3, 'plum', 2, 3)).d('lamp', 4, [x + 3, 50]);
      for (const x of [2, 30]) g.over((g) => g.b(x, 47, 4, 34, 'wood', x > 9 ? 2 : 3)).over((g) => g.e(x + 2, 5, 2.8, 2.4, 'lamp', 3, 5));
    }),
  ]),
  ...both('wing-chair', [
    piece(34, 46, (g) => {
      for (const x of [7, 25]) g.over((g) => g.b(x, 38, 3, 6, 'wood', 2));
      g.over((g) => g.p([[6, 30], [6, 9], [10, 3], [24, 3], [28, 9], [28, 30]], 'plum', 3)); for (const [x, y] of [[13, 10], [20, 10], [16.5, 15], [13, 20], [20, 20]] as const) g.d('plum', 1, [x, y]).d('plum', 5, [x - 1, y - 1]);
      for (const s of [0, 1]) g.over((g) => g.p(s ? [[31, 7], [27, 10], [26, 26], [31, 26]] : [[3, 7], [7, 10], [8, 26], [3, 26]], 'plum', s ? 2 : 4)).over((g) => g.b(s ? 26 : 2, 24, 6, 15, 'plum', s ? 2 : 4).e(s ? 29 : 5, 24, 3.2, 2.6, 'plum', 3, 5));
      g.over((g) => g.b(8, 26, 18, 6, 'plum', 4).b(8, 32, 18, 7, 'plum', 2)).f(9, 27, 16, 1, 'plum', 5);
    }),
    piece(34, 46, (g) => {
      for (const x of [7, 25]) g.over((g) => g.b(x, 38, 3, 6, 'wood', 2));
      g.over((g) => g.p([[4, 38], [4, 9], [8, 3], [15, 4], [18, 12], [17, 24], [13, 38]], 'plum', 3)).f(6, 8, 1, 28, 'plum', 5).over((g) => g.b(12, 27, 17, 12, 'plum', 2)).over((g) => g.b(10, 22, 19, 6, 'plum', 4)).over((g) => g.e(28, 25, 3.2, 3.4, 'plum', 3, 5)).d('lamp', 4, [28, 24]);
    }),
  ]),
  ...both('button-sofa', [
    piece(66, 42, (g) => {
      for (const x of [7, 55]) g.over((g) => g.e(x + 2, 37, 2.4, 2.6, 'wood', 2, 4));
      g.over((g) => g.p([[6, 24], [6, 7], [12, 3], [54, 3], [60, 7], [60, 24]], 'rust', 2)).f(10, 4, 46, 1, 'rust', 4);
      for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) { const [x, y] = [12 + i * 6 + (j % 2) * 3, 8 + j * 5]; if (x < 56) g.d('rust', 1, [x, y], [x - 1, y + 1], [x + 1, y + 1]).d('rust', 5, [x, y - 1]); }
      for (const x of [9, 25.5, 42]) g.over((g) => g.b(x, 22, 16, 7, 'rust', 3)).f(x + 1, 23, 14, 1, 'rust', 5);
      g.over((g) => g.b(8, 29, 50, 7, 'rust', 2)); for (const x of [2, 56]) g.over((g) => g.b(x, 15, 8, 21, 'rust', x > 9 ? 2 : 3).e(x + 4, 15, 4.2, 3.6, 'rust', 3, 5)).e(x + 4, 15, 1.6, 1.4, 'rust', 1, 2).d('lamp', 4, [x + 1, 22], [x + 1, 26], [x + 1, 30], [x + 1, 34]);
    }),
    piece(34, 66, (g) => {
      g.over((g) => g.e(8, 60, 2.4, 2.6, 'wood', 2, 4).e(27, 60, 2.4, 2.6, 'wood', 2, 3)).over((g) => g.b(4, 4, 9, 54, 'rust', 3)).f(5, 5, 1, 51, 'rust', 5); for (let y = 10; y < 54; y += 7) g.d('rust', 1, [8, y], [10, y + 3]);
      for (const y of [12, 27]) g.over((g) => g.b(12, y, 18, 15, 'rust', 3)).f(13, y + 1, 16, 1, 'rust', 5); g.over((g) => g.b(11, 4, 19, 8, 'rust', 3).e(20, 5, 9, 2.6, 'rust', 3, 5)); g.over((g) => g.b(11, 42, 20, 16, 'rust', 2).e(21, 42, 10, 4, 'rust', 3, 5)); for (const x of [14, 19, 24, 28]) g.d('lamp', 4, [x, 55]);
    }),
  ]),
  ...both('dining-table', [
    piece(68, 46, (g) => {
      for (const x of [9, 52]) g.over((g) => g.p([[x, 24], [x + 7, 24], [x + 5, 31], [x + 6, 40], [x + 1, 40], [x + 2, 31]], 'wood', 2)).over((g) => g.e(x + 3.5, 41, 3.4, 2, 'lamp', 2, 4));
      g.over((g) => g.b(2, 12, 64, 10, 'wood', 3).b(2, 22, 64, 4, 'wood', 2)).over((g) => g.p([[18, 12], [50, 12], [52, 30], [16, 30]], 'bone', 4)).f(17, 27, 34, 1, 'plum', 4).f(20, 22, 28, 1, 'bone', 3);
      g.over((g) => g.e(34, 15, 5, 2.4, 'lamp', 3, 5)).over((g) => g.e(32, 12, 2.6, 2.6, 'rust', 3, 5).e(36, 12.4, 2.4, 2.4, 'leaf', 3, 5).e(34, 10, 2.4, 2.4, 'lamp', 3, 5)); for (const x of [9, 24, 46, 59]) g.over((g) => g.e(x, 17, 4, 2.2, 'bone', 4, 5)).e(x, 17, 2, 1, 'woad', 4, 4);
    }),
    piece(38, 70, (g) => {
      for (const x of [6, 26]) g.over((g) => g.p([[x, 49], [x + 6, 49], [x + 4.4, 55], [x + 5, 64], [x + 1, 64], [x + 1.6, 55]], 'wood', 2)).over((g) => g.e(x + 3, 65, 3, 1.8, 'lamp', 2, 4));
      g.over((g) => g.b(2, 5, 34, 42, 'wood', 3).b(2, 47, 34, 4, 'wood', 2)).over((g) => g.b(9, 5, 20, 46, 'bone', 4)).f(11, 5, 1, 45, 'plum', 4).f(26, 5, 1, 45, 'plum', 4).over((g) => g.e(19, 26, 5, 4, 'lamp', 3, 5)).over((g) => g.e(17.6, 25, 2.4, 2.4, 'rust', 3, 5).e(21, 26, 2.4, 2.4, 'leaf', 3, 5)); for (const [x, y] of [[6, 14], [6, 37], [32, 14], [32, 37], [19, 11], [19, 42]] as const) g.over((g) => g.e(x, y, 3.2, 3, 'bone', 4, 5)).e(x, y, 1.6, 1.4, 'woad', 4, 4);
    }),
  ]),
  ...both('roll-top-desk', [
    piece(64, 56, (g) => {
      box(g, 3, 30, 58, 4, 19, ['wood', 2], (g) => { for (const x of [5, 43]) for (const y of [36, 42, 48]) g.b(x, y, 16, 5, 'wood', 3).f(x + 6, y + 2, 4, 1, 'lamp', 4); g.f(23, 35, 18, 18, 'coal', 1); });
      g.over((g) => g.p([[5, 30], [5, 12], [12, 4], [52, 4], [59, 12], [59, 30]], 'wood', 3)); for (let y = 7; y < 15; y += 2) g.f(9 - (y - 7) * 0.3, y, 46 + (y - 7) * 0.6, 1, 'wood', 2);
      g.f(8, 16, 48, 12, 'coal', 1); for (let i = 0; i < 6; i++) g.b(9 + i * 8, 16, 7, 6, 'wood', 2, -1).f(10 + i * 8, 18, 4, 4, i % 2 ? 'bone' : 'woad', 3);
      g.over((g) => g.b(2, 27, 60, 5, 'wood', 4)).p([[23, 23], [38, 23], [40, 29], [21, 29]], 'bone', 5, 0).f(25, 25, 11, 1, 'bone', 2).f(24, 27, 8, 1, 'bone', 2).over((g) => g.l(41, 28, 46, 19, 1.6, 'rust', 4));
    }),
    piece(34, 72, (g) => { box(g, 4, 34, 26, 14, 20, ['wood', 2], (g) => g.b(8, 51, 18, 13, 'wood', 3)); g.over((g) => g.p([[4, 4], [14, 4], [26, 22], [26, 46], [4, 46]], 'wood', 3)).f(6, 6, 1, 38, 'wood', 5); for (let k = 0; k < 5; k++) g.l(15 + k * 2.4, 7 + k * 3.7, 15 + k * 2.4, 44, 1, 'wood', 2); }),
  ]),
  ...lit('bankers-lamp', 30, 34, (g, on) => {
    g.over((g) => g.e(15, 29, 8, 2.8, 'lamp', 2, 4)).over((g) => g.c([[15, 29], [15, 18], [20, 13], [15, 8]], 2, 'lamp', 3)).over((g) => g.p([[2, 14], [5, 6], [25, 6], [28, 14]], on ? 'leaf' : 'pine', 3)).f(7, 7, 14, 1, on ? 'leaf' : 'pine', 5).f(3, 14, 24, 2, on ? 'lamp' : 'bone', on ? 5 : 3).l(21, 16, 21, 21, 1, 'lamp', 4);
    if (on) g.d('lamp', 5, [9, 18], [15, 19], [18, 18]);
  }),
  ...lit('candelabra', 32, 56, (g, on) => {
    g.over((g) => g.p([[9, 53], [13, 48], [19, 48], [23, 53]], 'lamp', 3)).over((g) => g.l(16, 49, 16, 18, 2.6, 'lamp', 3)).over((g) => g.e(16, 36, 3, 2.6, 'lamp', 2, 5)).over((g) => g.c([[5, 20], [7, 28], [16, 31], [25, 28], [27, 20]], 2, 'lamp', 3)).over((g) => g.c([[10.5, 17], [11.5, 23], [16, 26], [20.5, 23], [21.5, 17]], 2, 'lamp', 3));
    for (const [x, y] of [[5, 19], [10.5, 16], [16, 14], [21.5, 16], [27, 19]] as const) { g.over((g) => g.e(x, y + 1, 2.8, 1.4, 'lamp', 3, 5)); candle(g, x, y, 5, on); }
  }, 1),
  ...both('glazed-bookcase', [
    piece(64, 66, (g) => {
      g.over((g) => g.p([[4, 7], [32, 2], [60, 7]], 'wood', 3)); box(g, 3, 7, 58, 3, 42, ['wood', 2], (g) => g.f(6, 12, 52, 36, 'coal', 1));
      for (const [y, s] of [[23, 1], [35, 4], [47, 2]] as const) { books(g, 8, y, 21, s); books(g, 36, y, 20, s + 7); g.f(6, y, 52, 1, 'wood', 3); }
      for (const x of [6, 33]) { g.p([[x + 2, 12], [x + 9, 12], [x + 2, 26]], 'woad', 4, 0); g.over((g) => g.b(x + 24, 12, 2, 36, 'wood', 3)); } g.f(31, 27, 1, 4, 'lamp', 4).f(34, 27, 1, 4, 'lamp', 4);
      g.over((g) => g.b(2, 50, 60, 13, 'wood', 3)).b(6, 53, 24, 8, 'wood', 2).b(34, 53, 24, 8, 'wood', 2).f(27, 56, 1, 2, 'lamp', 4).f(36, 56, 1, 2, 'lamp', 4);
    }),
    endOn(48, 26, ['wood', 2], (g) => void g.f(4, 4, 18, 18, 'wood', 2).over((g) => g.e(13, 13, 4, 4, 'bone', 3, 5)), (g) => void g.b(4, 4, 18, 26, 'wood', 1, -1).b(4, 34, 18, 11, 'wood', 3), 22),
  ]),
  ...both('linen-chest', [
    piece(36, 46, (g) => {
      for (const x of [5, 27]) g.over((g) => g.b(x, 38, 4, 5, 'wood', 2)); box(g, 3, 9, 30, 5, 25, ['wood', 3], (g) => { for (const [y, o] of [[16, 0], [24, 1], [32, 0]] as const) g.b(5, y, 26, 6, 'wood', 3 + o * 0.6).e(11, y + 3, 1.4, 1.2, 'lamp', 4, 5).e(25, y + 3, 1.4, 1.2, 'lamp', 4, 5); g.f(7, 23, 12, 1, 'bone', 4); });
      g.over((g) => g.b(13, 3, 9, 8, 'bone', 4)).e(17.5, 7, 2, 2.4, 'plum', 3, 4).over((g) => g.e(27, 10, 2.6, 2, 'plum', 3, 5)).over((g) => g.b(6, 7, 4, 4, 'woad', 4));
    }),
    side(40, ['wood', 3], 12, 20),
  ]),
  ...lit('marble-hearth', 66, 58, (g, on) => {
      g.over((g) => g.b(6, 12, 54, 41, 'bone', 3)).f(18, 23, 30, 30, 'coal', 0); bricks(g, 19, 23, 28, 12, 'rust', 1, 3);
      for (const x of [8, 48]) g.over((g) => g.b(x, 16, 10, 37, 'bone', 4)).f(x + 3, 20, 1, 29, 'bone', 2).f(x + 6, 20, 1, 29, 'bone', 2);
      g.over((g) => g.b(3, 9, 60, 5, 'bone', 4)).over((g) => g.b(2, 51, 62, 4, 'stone', 3)).over((g) => g.b(18, 16, 30, 7, 'bone', 4)).e(33, 19.5, 4, 2, 'bone', 2, 3);
      g.over((g) => g.l(23, 49, 44, 46, 4, 'wood', 2)).over((g) => g.l(24, 45, 42, 49, 4, 'wood', 3)); if (on) { fire(g, 29, 46, 1.1); fire(g, 37, 47, 0.9); } g.over((g) => g.l(20, 50, 46, 50, 1.4, 'lamp', 3).l(22, 44, 22, 51, 1.4, 'lamp', 3).l(44, 44, 44, 51, 1.4, 'lamp', 3));
      for (const [x, w] of [[12, 6], [20, 5]] as const) g.over((g) => g.b(x, 3, w, 7, 'wood', 2)).over((g) => g.p([[x + w - 1, 10], [x + w + 2, 10], [x + w - 1, 4]], 'wood', 3)); candle(g, 50, 9, 4, false); g.over((g) => g.e(40, 6.4, 3, 3, 'lamp', 2, 5)).e(40, 6.4, 1.8, 1.8, 'bone', 5, 5);
  }),
  ...turned('marble-hearth', lit('marble-hearth', 34, 72, (g) => { box(g, 6, 8, 22, 34, 26, ['bone', 3], (g) => g.b(10, 46, 14, 20, 'bone', 4)); g.over((g) => g.b(3, 5, 28, 36, 'bone', 4)).f(5, 8, 1, 30, 'bone', 5).over((g) => g.b(3, 40, 28, 4, 'bone', 3)); candle(g, 22, 16, 5, false); g.over((g) => g.b(8, 20, 10, 9, 'wood', 3)).f(10, 22, 6, 5, 'coal', 1); })),
  ...both('potted-apple', [piece(34, 62, (g) => {
    g.over((g) => g.l(17, 42, 17, 22, 3.4, 'wood', 3)).over((g) => leaves(g, 17, 16, 14, 'leaf', 11, 14)); for (const [x, y] of [[9, 14], [18, 9], [25, 17], [14, 22]] as const) g.over((g) => g.e(x, y, 2.6, 2.6, 'flesh', 2, 5));
    box(g, 6, 40, 22, 4, 15, ['woad', 3], (g) => g.f(8, 42, 18, 2, 'wood', 1).b(9, 47, 16, 9, 'bone', 4).p([[13, 51], [17, 48], [21, 51], [17, 55]], 'woad', 3, 0));
  }), piece(34, 62, (g) => {
    g.over((g) => g.l(17, 42, 16, 22, 3.4, 'wood', 3)).over((g) => leaves(g, 17, 17, 13, 'leaf', 29, 14)); for (const [x, y] of [[11, 11], [22, 13], [20, 22]] as const) g.over((g) => g.e(x, y, 2.6, 2.6, 'flesh', 2, 5));
    box(g, 6, 40, 22, 4, 15, ['woad', 3], (g) => g.f(8, 42, 18, 2, 'wood', 1).b(9, 47, 16, 9, 'bone', 4));
  })]),
  ...both('upright-piano', [
    piece(66, 54, (g) => {
      box(g, 3, 6, 60, 4, 40, ['coal', 2], (g) => g.f(6, 12, 54, 11, 'coal', 1).f(6, 12, 54, 1, 'coal', 4));
      g.over((g) => g.b(24, 11, 18, 11, 'bone', 4)).f(26, 14, 14, 1, 'bone', 2).f(26, 16, 14, 1, 'bone', 2).f(26, 18, 10, 1, 'bone', 2).f(33, 11, 1, 11, 'bone', 2);
      g.over((g) => g.b(2, 26, 62, 9, 'coal', 3)).f(5, 27, 56, 5, 'bone', 5); for (let x = 7; x < 60; x += 3) g.f(x, 27, 1, 5, 'bone', 2); for (let i = 0; i < 18; i++) if (i % 7 !== 2 && i % 7 !== 6) g.f(6.4 + i * 3, 27, 2, 3, 'coal', 0);
      g.f(8, 38, 50, 9, 'coal', 1).f(31, 46, 1, 3, 'lamp', 4).f(34, 46, 1, 3, 'lamp', 4); for (const x of [10, 54]) { candle(g, x, 20, 5, false); g.over((g) => g.e(x, 21, 2.6, 1.3, 'lamp', 3, 5)); }
    }),
    piece(34, 74, (g) => { box(g, 4, 4, 14, 26, 40, ['coal', 2], (g) => g.f(6, 34, 9, 32, 'coal', 1)); g.over((g) => g.b(16, 14, 13, 26, 'coal', 3).b(16, 40, 13, 5, 'coal', 2)).f(18, 15, 9, 24, 'bone', 5); for (let y = 17; y < 39; y += 3) g.f(18, y, 9, 1, 'bone', 2); for (let i = 0; i < 8; i++) if (i % 7 !== 2) g.f(18, 16 + i * 3, 5, 2, 'coal', 0); g.over((g) => g.b(25, 45, 4, 25, 'coal', 3)).over((g) => g.b(7, 8, 7, 9, 'plum', 3)); }),
  ]),
  'chess-table': piece(34, 44, (g) => {
    g.over((g) => g.p([[14, 22], [20, 22], [19, 34], [26, 40], [8, 40], [15, 34]], 'wood', 2)).over((g) => g.p([[6, 10], [28, 10], [32, 22], [2, 22]], 'wood', 3).b(2, 22, 30, 3, 'wood', 2));
    for (let j = 0; j < 6; j++) for (let i = 0; i < 8; i++) { const k = j / 6; g.f(7 - k * 3.4 + i * (2.5 + k * 0.85), 11 + j * 1.7, 2.6 + k * 0.7, 1.7, (i + j) % 2 ? 'coal' : 'bone', (i + j) % 2 ? 2 : 5); }
    for (const [x, y, r, t] of [[10, 11, 'coal', 2], [15, 11, 'coal', 2], [22, 12, 'coal', 2], [12, 20, 'bone', 5], [20, 19, 'bone', 5], [26, 20, 'bone', 5]] as const) g.over((g) => g.b(x, y - 5, 2.4, 5, r, t).e(x + 1.2, y - 6, 1.6, 1.5, r, t - 1, t));
  }),
  'oil-portrait': hung((g) => {
    g.over((g) => g.b(5, 2, 22, 26, 'lamp', 3)).f(6, 3, 20, 1, 'lamp', 5).f(8, 5, 16, 20, 'pine', 1).over((g) => g.p([[8, 25], [10, 18], [16, 16], [22, 18], [24, 25]], 'coal', 2)).p([[14, 17], [18, 17], [16, 22]], 'bone', 4, 0).over((g) => g.e(16, 12, 4, 5, 'skin', 2, 5)).e(16, 8.6, 4.2, 2.4, 'hair', 2, 4).d('coal', 0, [14, 12], [18, 12]).f(14, 14, 4, 1, 'hair', 2).d('lamp', 5, [5, 2], [26, 2], [5, 27], [26, 27]);
  }),
  ...both('curio-cabinet', [
    piece(32, 58, (g) => {
      g.over((g) => g.p([[4, 6], [16, 2], [28, 6]], 'wood', 3)); box(g, 4, 6, 24, 3, 44, ['wood', 2], (g) => g.f(7, 11, 18, 30, 'pine', 1));
      for (const y of [20, 30, 40]) g.f(7, y, 18, 1, 'lamp', 3); g.over((g) => g.e(12, 17, 2.4, 2.8, 'bone', 3, 5)).over((g) => g.p([[18, 20], [20, 14], [22, 20]], 'lamp', 4)).over((g) => g.b(9, 25, 5, 5, 'rust', 3)).over((g) => g.e(20, 27, 3, 2.6, 'verdi', 3, 5)).over((g) => g.c([[10, 39], [12, 35], [15, 39]], 1.4, 'bone', 5)).over((g) => g.b(19, 34, 3, 6, 'plum', 4));
      g.p([[8, 11], [13, 11], [8, 21]], 'woad', 4, 0).f(25, 24, 1, 4, 'lamp', 5).b(7, 44, 18, 7, 'wood', 3);
    }),
    side(54, ['wood', 2], 5, 14),
  ]),
  ...rug('knotted-carpet', (g, w, h) => {
    g.b(2, 3, w - 4, h - 6, 'rust', 2).f(4, 5, w - 8, h - 10, 'woad', 2).f(6, 7, w - 12, h - 14, 'rust', 2).f(7, 8, w - 14, h - 16, 'rust', 1).f(8, 9, w - 16, h - 18, 'rust', 2);
    for (let i = 6; i < w - 6; i += 4) g.d('straw', 4, [i, 5], [i + 1, 6], [i, h - 6], [i + 1, h - 7]); for (let i = 8; i < h - 8; i += 4) g.d('straw', 4, [4, i], [5, i + 1], [w - 5, i], [w - 6, i + 1]);
    for (let k = 0; k < 3; k++) { const [x, y] = w > h ? [16 + k * 16, 16] : [16, 16 + k * 16]; g.p([[x - 7, y], [x, y - 6], [x + 7, y], [x, y + 6]], 'woad', 3, 0).p([[x - 4.4, y], [x, y - 3.6], [x + 4.4, y], [x, y + 3.6]], 'straw', 4, 0).p([[x - 2, y], [x, y - 1.8], [x + 2, y], [x, y + 1.8]], 'rust', 3, 0); }
    if (w > h) for (let y = 4; y < h - 4; y += 2) g.f(1, y, 2, 1, 'bone', 4).f(w - 3, y, 2, 1, 'bone', 4); else for (let x = 4; x < w - 4; x += 2) g.f(x, 0.5, 1, 2, 'bone', 4).f(x, h - 2, 1, 1.6, 'bone', 4);
  }),
};
