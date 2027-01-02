import type { Pic } from '../f-art/draw.ts';
import { type Scenery, piece } from '../f-art/scenery.ts';
import { both, box, candle, endOn, fire, hung, leaves, legs, lit, rug, side } from './parts.ts';

const plates = (g: Pic, x: number, y: number, n: number, ramps: readonly ('woad' | 'bone' | 'verdi' | 'rust')[]): void => {
  for (let i = 0; i < n; i++) g.over((g) => g.e(x + i * 9, y, 4, 4, ramps[i % ramps.length]!, 3, 5)).e(x + i * 9, y, 2, 2, ramps[i % ramps.length]!, 2, 3);
};

/** Waxed wood, straw and blue checks. */
export const FARM: Scenery = {
  ...both('box-bed', [
    piece(64, 62, (g) => {
      box(g, 2, 4, 60, 6, 50, ['wood', 2]);
      g.over((g) => g.b(8, 14, 48, 32, 'coal', 1)).f(9, 30, 46, 15, 'bone', 3);
      g.over((g) => g.b(25, 29, 31, 16, 'woad', 3)).f(26, 33, 29, 1, 'bone', 4).f(26, 38, 29, 1, 'bone', 4).f(33, 30, 1, 14, 'bone', 4).f(42, 30, 1, 14, 'bone', 4).f(50, 30, 1, 14, 'bone', 4);
      g.over((g) => g.e(16, 33, 7, 5, 'bone', 3, 5));
      // The two doors, pushed aside, with a heart cut in each.
      for (const x of [4, 50]) g.over((g) => g.b(x, 13, 10, 34, 'wood', 4)).f(x + 2, 29, 6, 1, 'wood', 2).d('coal', 0, [x + 3, 19], [x + 5, 19], [x + 3, 20], [x + 4, 20], [x + 5, 20], [x + 4, 21]);
      g.b(2, 46, 60, 10, 'wood', 3).f(4, 49, 56, 1, 'wood', 2).f(21, 50, 1, 5, 'wood', 1).f(42, 50, 1, 5, 'wood', 1);
    }),
    endOn(40, 26, ['wood', 3], (g) => void g.f(3, 4, 20, 1, 'wood', 3).f(3, 12, 20, 1, 'wood', 3).f(3, 20, 20, 1, 'wood', 3), (g) => void (g.b(4, 5, 18, 29, 'wood', 2, -1).b(6, 8, 14, 10, 'wood', 3).b(6, 21, 14, 10, 'wood', 3), g.d('coal', 0, [11, 12], [14, 12], [11, 13], [12, 13], [13, 13], [14, 13], [12, 14], [13, 14]))),
  ]),
  'milking-stool': piece(32, 26, (g) => {
    g.over((g) => g.l(10, 11, 7, 23, 3, 'wood', 3)).over((g) => g.l(22, 11, 25, 23, 3, 'wood', 2)).over((g) => g.l(16, 12, 16, 24, 3, 'wood', 3));
    g.over((g) => g.e(16, 9, 11, 5.5, 'wood', 3, 4)).e(16, 11.5, 10, 3.4, 'wood', 2, 2).e(16, 8, 9.6, 4.4, 'wood', 4, 5).o(16, 8, 5, 2.2, 1, 'wood', 3);
  }),
  ...both('farm-settle', [
    piece(64, 44, (g) => {
      g.over((g) => g.b(4, 4, 56, 20, 'wood', 3)).f(4, 10, 56, 1, 'wood', 1);
      for (const x of [14, 24, 34, 44, 54]) g.f(x - 2, 12, 1, 12, 'wood', 2);
      g.over((g) => g.p([[4, 24], [60, 24], [62, 30], [2, 30]], 'wood', 4)).over((g) => g.b(3, 30, 58, 11, 'wood', 3)).f(22, 31, 1, 9, 'wood', 1).f(41, 31, 1, 9, 'wood', 1).b(29, 33, 6, 3, 'coal', 3);
      g.over((g) => g.b(2, 16, 5, 25, 'wood', 4)).over((g) => g.b(57, 16, 5, 25, 'wood', 3)).over((g) => g.b(10, 21, 13, 7, 'rust', 3)).f(11, 24, 11, 1, 'bone', 4);
    }),
    piece(34, 66, (g) => {
      box(g, 4, 20, 26, 28, 15, ['wood', 3]);
      g.over((g) => g.b(4, 3, 6, 50, 'wood', 3)).f(5, 4, 1, 47, 'wood', 5).over((g) => g.b(4, 52, 26, 11, 'wood', 3)).f(8, 57, 18, 1, 'wood', 1).over((g) => g.b(13, 24, 12, 12, 'rust', 3)).f(14, 29, 10, 1, 'bone', 4);
    }),
  ]),
  ...both('trestle-table', [
    piece(66, 42, (g) => {
      for (const x of [10, 46]) g.over((g) => g.l(x, 22, x - 4, 39, 3, 'wood', 3).l(x + 6, 22, x + 10, 39, 3, 'wood', 2)).over((g) => g.b(x - 3, 30, 12, 2.4, 'wood', 2));
      g.over((g) => g.b(2, 12, 62, 9, 'wood', 4).b(2, 21, 62, 4, 'wood', 3)).f(5, 15, 24, 1, 'wood', 3).f(33, 18, 27, 1, 'wood', 3);
      for (let i = 0; i < 8; i++) g.f(8 + i * 2, 22, 1, 2, 'wood', 1);
      g.over((g) => g.p([[20, 15], [24, 8], [31, 7], [34, 12], [33, 16], [24, 18]], 'straw', 3)).f(24, 11, 7, 1, 'straw', 5).over((g) => g.b(44, 7, 8, 10, 'rust', 3).b(45, 4, 6, 3, 'rust', 4)).e(12, 15, 4, 2.4, 'bone', 3, 5);
    }),
    piece(36, 66, (g) => {
      legs(g, [5, 27], 48, 15, ['wood', 3], 4);
      g.over((g) => g.b(2, 6, 32, 40, 'wood', 4).b(2, 46, 32, 5, 'wood', 3)).f(12, 8, 1, 36, 'wood', 3).f(23, 8, 1, 36, 'wood', 3);
      g.over((g) => g.p([[8, 26], [10, 17], [17, 16], [20, 22], [17, 30], [11, 31]], 'straw', 3)).f(12, 20, 1, 7, 'straw', 5).over((g) => g.e(26, 14, 4, 4, 'rust', 3, 5)).e(26, 14, 2, 2, 'coal', 1, 1).e(25, 38, 4.6, 4, 'bone', 3, 5);
    }),
  ]),
  ...both('writing-slope', [
    piece(32, 42, (g) => {
      legs(g, [5, 24], 26, 13, ['wood', 3]);
      g.over((g) => g.b(3, 12, 26, 16, 'wood', 3)).over((g) => g.p([[4, 7], [28, 7], [30, 21], [2, 21]], 'wood', 4)).p([[8, 9], [22, 9], [23, 19], [7, 19]], 'bone', 4, 0);
      g.f(10, 11, 10, 1, 'bone', 2).f(10, 13, 8, 1, 'bone', 2).f(9, 15, 11, 1, 'bone', 2).over((g) => g.l(21, 17, 27, 4, 1.6, 'bone', 5)).over((g) => g.b(25, 9, 4, 4, 'woad', 2)).f(14, 24, 4, 1, 'lamp', 4);
    }),
    piece(32, 42, (g) => {
      legs(g, [6, 23], 26, 13, ['wood', 3]);
      g.over((g) => g.p([[6, 8], [25, 18], [25, 28], [6, 28]], 'wood', 3)).over((g) => g.p([[6, 5], [26, 15], [26, 18], [6, 8]], 'wood', 4)).over((g) => g.l(12, 9, 17, 1, 1.6, 'bone', 5));
    }),
  ]),
  ...lit('paraffin-lamp', 24, 40, (g, on) => {
    g.over((g) => g.b(7, 34, 10, 4, 'rust', 3)).over((g) => g.e(12, 29, 7, 5.5, 'rust', 2, 5)).over((g) => g.b(8, 20, 8, 4, 'lamp', 3));
    g.over((g) => g.p([[9, 21], [7, 15], [9, 9], [10, 3], [14, 3], [15, 9], [17, 15], [15, 21]], on ? 'lamp' : 'woad', on ? 4 : 3)).f(9, 12, 1, 6, 'bone', 5);
    if (on) fire(g, 12, 18, 0.7);
  }),
  ...lit('candle-wheel', 44, 52, (g, on) => {
    g.over((g) => g.l(22, 18, 22, 48, 4, 'wood', 3)).over((g) => g.l(22, 46, 12, 49, 3, 'wood', 3).l(22, 46, 32, 49, 3, 'wood', 2));
    g.over((g) => g.o(22, 18, 18, 6, 3.4, 'wood', 4)).l(6, 18, 38, 18, 2, 'wood', 3).l(13, 13.6, 31, 22.4, 2, 'wood', 3).l(13, 22.4, 31, 13.6, 2, 'wood', 3).over((g) => g.e(22, 18, 4, 2.4, 'coal', 3, 4));
    for (const [x, y] of [[22, 12], [5, 17], [39, 17], [12, 22], [32, 22]] as const) candle(g, x, y, 7, on);
  }),
  ...both('plate-dresser', [
    piece(64, 60, (g) => {
      box(g, 4, 2, 56, 4, 27, ['wood', 3], (g) => g.f(7, 7, 50, 25, 'wood', 1));
      plates(g, 13, 14, 5, ['bone', 'bone', 'woad', 'bone', 'bone']);
      g.f(6, 19, 52, 2, 'wood', 4);
      for (const [x, ramp] of [[12, 'rust'], [22, 'woad'], [33, 'rust'], [42, 'bone'], [51, 'verdi']] as const) g.over((g) => g.b(x - 3, 24, 6, 7, ramp, 4)).o(x + 4, 27, 1.6, 2, 1, ramp, 3);
      box(g, 2, 32, 60, 5, 19, ['wood', 4], (g) => { for (const x of [5, 24, 43]) g.b(x, 39, 16, 5, 'wood', 3).f(x + 6, 41, 4, 1, 'lamp', 4).b(x, 46, 16, 8, 'wood', 3).f(x + 13, 49, 1, 2, 'lamp', 4); });
    }),
    piece(34, 76, (g) => {
      box(g, 5, 2, 18, 26, 28, ['wood', 3], (g) => g.f(8, 33, 12, 20, 'wood', 2));
      box(g, 4, 46, 26, 8, 18, ['wood', 4], (g) => g.b(8, 57, 18, 12, 'wood', 3)).over((g) => g.e(26, 48, 3, 2.6, 'woad', 3, 5));
    }),
  ]),
  ...both('flour-hutch', [
    piece(36, 32, (g) => {
      g.over((g) => g.l(8, 20, 5, 29, 3, 'wood', 3).l(28, 20, 31, 29, 3, 'wood', 2)).over((g) => g.p([[3, 11], [33, 11], [29, 24], [7, 24]], 'wood', 3)).f(6, 16, 24, 1, 'wood', 2).f(7, 20, 22, 1, 'wood', 2);
      g.over((g) => g.p([[2, 7], [34, 7], [35, 12], [1.5, 12]], 'wood', 4)).over((g) => g.p([[18, 8], [26, 5], [31, 9], [27, 14], [19, 13]], 'bone', 4)).f(21, 9, 7, 1, 'bone', 3);
    }),
    side(26, ['wood', 3], 12, 18),
  ]),
  ...lit('masonry-stove', 32, 66, (g, on) => {
    box(g, 4, 6, 24, 5, 50, ['verdi', 3], (g) => { for (let y = 12; y < 40; y += 9) for (const x of [5, 13, 21]) g.b(x, y, 7, 8, 'verdi', 3 + ((x + y) % 2)).d('bone', 4, [x + 3, y + 3]); });
    g.over((g) => g.b(2, 3, 28, 5, 'bone', 4)).over((g) => g.b(2, 39, 28, 3, 'bone', 4)).over((g) => g.b(2, 57, 28, 6, 'stone', 3));
    g.over((g) => g.b(9, 44, 14, 11, 'coal', 2));
    if (on) fire(g.f(11, 46, 10, 7, 'lamp', 2), 16, 52, 0.6);
    else g.f(11, 46, 10, 7, 'coal', 0);
  }, 1, [16, 3]),
  ...both('herb-rack', [
    piece(32, 50, (g) => {
      g.over((g) => g.l(5, 10, 3, 47, 2.6, 'wood', 4)).over((g) => g.l(27, 10, 29, 47, 2.6, 'wood', 3)).over((g) => g.l(2, 10, 30, 10, 2.6, 'wood', 4)).over((g) => g.l(4, 30, 28, 30, 2, 'wood', 3));
      for (const [x, y, ramp, n] of [[8, 11, 'leaf', 1], [16, 11, 'plum', 2], [24, 11, 'pine', 3], [11, 31, 'straw', 4], [21, 31, 'leaf', 5]] as const) { g.l(x, y, x, y + 4, 1, 'bone', 4); g.over((g) => leaves(g, x, y + 10, 5.5, ramp, n, 6)); }
    }),
    piece(32, 50, (g) => {
      g.over((g) => g.l(16, 5, 8, 47, 2.6, 'wood', 4)).over((g) => g.l(16, 5, 24, 47, 2.6, 'wood', 3)).over((g) => g.l(11, 32, 21, 32, 2, 'wood', 3));
      for (const [x, y, ramp, n] of [[16, 9, 'plum', 2], [16, 24, 'leaf', 5]] as const) g.over((g) => leaves(g, x, y + 7, 6, ramp, n, 6));
    }),
  ]),
  ...both('hurdy-gurdy', [
    piece(32, 42, (g) => {
      g.over((g) => g.l(8, 24, 5, 39, 2.6, 'wood', 3).l(24, 24, 27, 39, 2.6, 'wood', 2)).over((g) => g.b(4, 24, 24, 3, 'wood', 3));
      g.over((g) => g.p([[4, 17], [8, 11], [14, 13], [19, 10], [24, 14], [24, 21], [18, 24], [13, 21], [8, 24], [4, 21]], 'rust', 3)).over((g) => g.b(7, 13, 14, 5, 'bone', 4));
      for (const x of [9, 11, 13, 15, 17, 19]) g.f(x, 14, 1, 3, 'coal', 1);
      g.over((g) => g.p([[24, 14], [30, 10], [31, 13], [25, 18]], 'wood', 4)).over((g) => g.c([[4, 19], [1.8, 17], [2, 13]], 1.8, 'steel', 4)).e(12, 21, 1.4, 1, 'coal', 0, 0);
    }),
    piece(32, 42, (g) => {
      legs(g, [9, 20], 25, 14, ['wood', 3]);
      g.over((g) => g.e(16, 17, 8, 8, 'rust', 2, 4)).over((g) => g.e(16, 17, 5, 5, 'wood', 3, 5)).l(16, 17, 22, 12, 1.6, 'steel', 5).over((g) => g.e(23, 11, 2, 2, 'bone', 4, 5)).over((g) => g.b(12, 6, 8, 4, 'bone', 4));
    }),
  ]),
  ...both('longcase-clock', [
    piece(32, 66, (g) => {
      box(g, 7, 20, 18, 2, 34, ['wood', 2], (g) => g.b(11, 25, 10, 26, 'coal', 1));
      g.over((g) => g.l(16, 24, 16, 42, 1, 'lamp', 4)).over((g) => g.e(16, 43, 3.6, 3.6, 'lamp', 3, 5)).f(13, 27, 1, 11, 'steel', 4);
      g.over((g) => g.b(5, 54, 22, 9, 'wood', 3)).over((g) => g.p([[4, 21], [4, 8], [10, 3], [22, 3], [28, 8], [28, 21]], 'wood', 3)).over((g) => g.e(16, 12.5, 7, 7, 'bone', 4, 5)).l(16, 12.5, 16, 8, 1, 'coal', 0).l(16, 12.5, 20, 14, 1, 'coal', 0).d('coal', 1, [16, 7], [16, 17], [11, 12], [21, 12]);
    }),
    side(60, ['wood', 3], 6, 14),
  ]),
  'peg-rail': hung((g) => {
    g.over((g) => g.b(2, 8, 28, 5, 'wood', 4)).f(4, 10, 24, 1, 'wood', 3);
    for (const x of [5, 12, 19, 26]) g.over((g) => g.l(x, 11, x, 15, 2.4, 'wood', 5));
    g.over((g) => g.p([[3, 15], [8, 14], [10, 27], [2, 27]], 'woad', 3)).f(5, 17, 1, 9, 'woad', 2).over((g) => g.p([[16, 15], [22, 15], [23, 22], [15, 22]], 'straw', 4)).e(19, 16, 5, 1.6, 'straw', 3, 3).over((g) => g.c([[24, 15], [28, 20], [25, 24]], 1.6, 'rust', 4));
  }),
  'stitched-sampler': hung((g) => {
    g.over((g) => g.b(5, 5, 22, 20, 'wood', 4)).f(7, 7, 18, 16, 'bone', 4);
    for (let i = 0; i < 6; i++) g.d('rust', 3, [9 + i * 2.6, 9], [9 + i * 2.6, 10], [9 + i * 2.6, 12], [9 + i * 2.6, 13]);
    g.p([[12, 21], [12, 17], [16, 15], [20, 17], [20, 21]], 'woad', 3, 0).f(15, 19, 2, 2, 'bone', 5).d('leaf', 3, [9, 19], [9, 20], [8, 20], [10, 20], [22, 19], [22, 20], [23, 20], [21, 20]);
  }),
  ...rug('rag-rug', (g, w, h) => {
    const bands = ['rust', 'bone', 'woad', 'straw', 'rust', 'verdi', 'bone', 'plum'] as const;
    if (w > h) for (let i = 0; i < 14; i++) g.f(4 + i * 4, 5, 4, 22, bands[(i * 3) % 8]!, 3).f(4 + i * 4, 5 + (i % 2), 1, 21, bands[(i * 3) % 8]!, 2);
    else for (let i = 0; i < 14; i++) g.f(5, 4 + i * 4, 22, 4, bands[(i * 3) % 8]!, 3).f(5 + (i % 2), 4 + i * 4, 21, 1, bands[(i * 3) % 8]!, 2);
    if (w > h) for (let y = 6; y < 27; y += 3) g.f(1, y, 3, 1, 'bone', 4).f(60, y, 3, 1, 'bone', 4);
    else for (let x = 6; x < 27; x += 3) g.f(x, 1, 1, 3, 'bone', 4).f(x, 60, 1, 3, 'bone', 4);
  }),
};

/** Nothing bought, nothing matching, nothing wasted. */
export const SALVAGE: Scenery = {
  ...both('pallet-bed', [
    piece(64, 40, (g) => {
      for (const y of [25, 32]) { g.over((g) => g.b(3, y, 58, 3, 'straw', 3)); for (const x of [4, 28, 52]) g.over((g) => g.b(x, y + 3, 8, 4, 'straw', 2)); }
      g.over((g) => g.b(4, 12, 56, 14, 'bone', 3)).over((g) => g.p([[22, 11], [60, 11], [61, 28], [22, 26]], 'rust', 3)).b(30, 12, 9, 14, 'woad', 3, 0).b(47, 14, 9, 11, 'straw', 3, 0).f(39, 12, 1, 14, 'bone', 4).f(29, 12, 1, 14, 'bone', 4);
      g.over((g) => g.b(7, 12, 12, 9, 'woad', 4)).f(8, 16, 10, 1, 'woad', 2).f(9, 33, 9, 1, 'coal', 1).f(34, 33, 12, 1, 'coal', 1);
    }),
    piece(34, 70, (g) => {
      for (const y of [56, 62]) { g.over((g) => g.b(3, y, 28, 3, 'straw', 3)); for (const x of [4, 14, 24]) g.over((g) => g.b(x, y + 3, 6, 3, 'straw', 2)); }
      g.over((g) => g.b(4, 5, 26, 51, 'bone', 3)).over((g) => g.b(3, 22, 28, 35, 'rust', 3)).b(5, 30, 11, 10, 'woad', 3, 0).b(18, 42, 11, 10, 'straw', 3, 0).f(4, 22, 26, 3, 'rust', 4).over((g) => g.b(9, 8, 16, 9, 'woad', 4)).f(10, 12, 14, 1, 'woad', 2);
    }),
  ]),
  'tyre-pouf': piece(32, 28, (g) => {
    g.over((g) => g.b(4, 10, 24, 13, 'coal', 2).e(16, 23, 12, 3.4, 'coal', 2, 2));
    for (let x = 5; x < 28; x += 3) g.f(x, 13, 1, 9, 'coal', 4);
    g.over((g) => g.e(16, 10, 13, 6, 'coal', 2, 4)).over((g) => g.e(16, 9, 10, 4.4, 'straw', 3, 4)).o(16, 9, 6, 2.6, 1, 'straw', 2).o(16, 9, 2.4, 1, 1, 'straw', 2);
  }),
  ...both('back-seat', [
    piece(64, 38, (g) => {
      g.over((g) => g.p([[6, 4], [58, 4], [61, 22], [3, 22]], 'coal', 3)).f(6, 7, 52, 1, 'coal', 5).f(22, 5, 1, 17, 'coal', 1).f(41, 5, 1, 17, 'coal', 1);
      for (const x of [9, 26, 45]) g.f(x, 10, 9, 1, 'coal', 2).f(x, 14, 9, 1, 'coal', 2);
      g.over((g) => g.p([[3, 21], [61, 21], [62, 29], [2, 29]], 'coal', 4).b(2, 29, 60, 5, 'coal', 2)).f(22, 22, 1, 8, 'coal', 2).f(41, 22, 1, 8, 'coal', 2).over((g) => g.b(5, 33, 5, 3, 'straw', 2).b(54, 33, 5, 3, 'straw', 2));
      g.over((g) => g.c([[28, 6], [33, 15], [36, 24]], 2, 'steel', 4)).over((g) => g.b(34, 22, 4, 4, 'rust', 4)).p([[48, 23], [55, 22], [56, 26], [49, 27]], 'straw', 4, 0);
    }),
    piece(34, 64, (g) => {
      g.over((g) => g.b(4, 12, 26, 38, 'coal', 4).b(4, 50, 26, 8, 'coal', 2)).f(10, 24, 19, 1, 'coal', 2).f(10, 37, 19, 1, 'coal', 2).over((g) => g.p([[3, 4], [11, 4], [12, 54], [3, 56]], 'coal', 3)).f(4, 5, 1, 48, 'coal', 5).over((g) => g.b(8, 57, 5, 4, 'straw', 2).b(23, 57, 5, 4, 'straw', 2)).over((g) => g.c([[10, 28], [18, 30], [22, 31]], 2, 'steel', 4)).over((g) => g.b(21, 29, 4, 4, 'rust', 4));
    }),
  ]),
  'cable-drum-table': piece(36, 38, (g) => {
    g.over((g) => g.e(18, 32, 13, 4, 'straw', 2, 3)).over((g) => g.b(11, 14, 14, 17, 'straw', 2)).f(14, 15, 1, 15, 'straw', 1).f(18, 15, 1, 15, 'straw', 1).f(22, 15, 1, 15, 'straw', 1);
    g.over((g) => g.e(18, 11, 16, 7.4, 'straw', 2, 2)).over((g) => g.e(18, 9, 16, 7, 'straw', 3, 4)).f(4, 9, 28, 1, 'straw', 2).f(8, 5, 20, 1, 'straw', 2).f(8, 13, 20, 1, 'straw', 2).e(18, 9, 2, 1, 'coal', 0, 0).over((g) => g.b(23, 3, 5, 6, 'verdi', 3)).e(10, 9, 3, 1.6, 'rust', 3, 5);
  }),
  ...both('door-desk', [
    piece(64, 42, (g) => {
      for (const x of [8, 50]) g.over((g) => g.l(x, 20, x - 3, 39, 2.4, 'steel', 4).l(x + 5, 20, x + 8, 39, 2.4, 'steel', 3));
      g.over((g) => g.b(3, 10, 58, 11, 'verdi', 4).b(3, 21, 58, 3, 'verdi', 2)).b(7, 12, 20, 7, 'verdi', 3, -1).b(31, 12, 20, 7, 'verdi', 3, -1).over((g) => g.e(56, 15, 2, 2, 'lamp', 4, 5)).f(53, 12, 3, 1, 'bone', 5);
      g.p([[11, 11], [22, 10], [24, 16], [13, 17]], 'bone', 4, 0).f(14, 13, 7, 1, 'bone', 2).over((g) => g.o(40, 13, 5, 5, 1.8, 'coal', 4, 170, 370)).over((g) => g.b(33, 13, 4, 5, 'rust', 4).b(43, 13, 4, 5, 'rust', 3));
    }),
    piece(34, 64, (g) => {
      legs(g, [6, 26], 46, 15, ['steel', 4], 2.4);
      g.over((g) => g.b(4, 5, 26, 40, 'verdi', 4).b(4, 45, 26, 4, 'verdi', 2)).b(8, 9, 18, 13, 'verdi', 3, -1).b(8, 26, 18, 13, 'verdi', 3, -1).over((g) => g.e(26, 42, 1.8, 1.8, 'lamp', 4, 5)).p([[9, 11], [19, 10], [20, 20], [10, 21]], 'bone', 4, 0).f(11, 13, 7, 1, 'bone', 2).f(11, 16, 5, 1, 'bone', 2);
    }),
  ]),
  ...lit('bottle-lamp', 24, 36, (g, on) => {
    g.over((g) => g.p([[6, 33], [6, 19], [9, 14], [9, 10], [15, 10], [15, 14], [18, 19], [18, 33]], 'leaf', 2)).f(8, 20, 1, 11, 'leaf', 4).b(8, 23, 9, 6, 'bone', 4, 0).f(10, 25, 5, 1, 'rust', 3);
    candle(g, 12, 10, 4, on);
    g.d('bone', 4, [8, 11], [8, 12], [15, 12], [15, 13], [15, 14]);
  }),
  ...lit('headlight-lamp', 32, 54, (g, on) => {
    g.over((g) => g.l(16, 24, 16, 48, 3, 'rust', 3)).over((g) => g.b(8, 47, 16, 4, 'rust', 2)).over((g) => g.c([[18, 40], [24, 44], [23, 50]], 1.4, 'coal', 4));
    g.over((g) => g.e(16, 15, 12, 12, 'steel', 2, 5)).over((g) => g.e(16, 15, 9, 9, on ? 'lamp' : 'steel', on ? 4 : 2, on ? 5 : 4));
    for (const x of [11, 16, 21]) g.f(x - 0.5, 9, 1, 12, on ? 'lamp' : 'steel', on ? 3 : 3);
    g.d('bone', 5, [11, 9], [12, 8]);
  }),
  ...both('crate-shelves', [
    piece(34, 54, (g) => {
      for (const [x, y, w, h, t] of [[4, 4, 26, 15, 3], [4, 19, 14, 16, 4], [18, 19, 12, 16, 3], [4, 35, 26, 15, 3]] as const) g.over((g) => g.b(x, y, w, h, 'straw', t)).f(x + 2, y + 2, w - 4, h - 4, 'wood', 0);
      g.over((g) => g.b(7, 9, 4, 8, 'rust', 3)).over((g) => g.b(11, 8, 4, 9, 'woad', 3)).over((g) => g.b(15, 10, 3, 7, 'verdi', 3)).over((g) => g.e(24, 14, 3.4, 3.2, 'lamp', 2, 4)).over((g) => g.b(7, 27, 8, 6, 'steel', 3)).over((g) => g.p([[21, 33], [22, 25], [27, 25], [27, 33]], 'leaf', 3)).over((g) => g.b(7, 41, 10, 7, 'rust', 4)).f(8, 44, 8, 1, 'bone', 4).over((g) => g.o(23, 45, 3, 3, 1.6, 'coal', 4));
    }),
    side(50, ['straw', 3], 6, 16),
  ]),
  'drum-cupboard': piece(32, 46, (g) => {
    g.over((g) => g.b(4, 8, 24, 32, 'woad', 3).e(16, 40, 12, 3.4, 'woad', 2, 3)).over((g) => g.e(16, 7.5, 12, 4.4, 'woad', 3, 5)).e(16, 7.5, 9, 2.8, 'woad', 2, 3);
    for (const y of [17, 30]) g.f(4, y, 24, 2, 'woad', 4).f(4, y + 2, 24, 1, 'woad', 1);
    g.over((g) => g.b(9, 13, 14, 25, 'woad', 3)).f(20, 24, 1, 4, 'steel', 5).p([[13, 21], [16, 16], [19, 21]], 'lamp', 4, 0).f(5, 32, 3, 6, 'rust', 3).d('rust', 4, [25, 34], [24, 36], [26, 20]);
  }),
  ...lit('drum-stove', 32, 54, (g, on) => {
    g.over((g) => g.l(20, 20, 20, 3, 5, 'coal', 4)).over((g) => g.b(17, 2, 7, 3, 'coal', 3)).over((g) => g.b(5, 47, 22, 4, 'stone', 3));
    g.over((g) => g.b(5, 20, 22, 26, 'rust', 3).e(16, 46, 11, 2, 'rust', 2, 3)).over((g) => g.e(16, 20, 11, 4, 'coal', 2, 4)).f(5, 29, 22, 1, 'rust', 1).f(5, 28, 22, 1, 'rust', 4);
    g.over((g) => g.b(9, 32, 13, 10, 'coal', 2));
    if (on) { fire(g.f(11, 34, 9, 6, 'lamp', 2), 15.5, 40, 0.6); for (const x of [8, 12, 16, 20, 23]) g.d('lamp', 4, [x, 25], [x, 26]); }
    else { g.f(11, 34, 9, 6, 'coal', 0); for (const x of [8, 12, 16, 20, 23]) g.d('coal', 0, [x, 25], [x, 26]); }
  }, 1, [20, 2]),
  'boot-planter': piece(32, 36, (g) => {
    for (const [x, d] of [[2, 0], [15, 1]] as const) {
      g.over((g) => leaves(g, x + 6, 9 + d, 7, 'leaf', 3 + d * 4, 8)).d('rust', 4, [x + 3, 8 + d], [x + 8, 6 + d], [x + 6, 12 + d], [x + 9, 11 + d]).d('flesh', 4, [x + 3, 9 + d], [x + 8, 7 + d]);
      g.over((g) => g.p([[x + 1, 15 + d], [x + 10, 15 + d], [x + 10, 25 + d], [x + 15, 28 + d], [x + 15, 33], [x + 1, 33]], 'wood', 3)).f(x + 1, 31, 14, 2, 'coal', 1).d('bone', 4, [x + 8, 19 + d], [x + 8, 22 + d], [x + 9, 25 + d]).f(x + 2, 17 + d, 1, 12, 'wood', 5);
    }
  }),
  ...both('tin-guitar', [
    piece(32, 46, (g) => {
      g.over((g) => g.b(8, 24, 17, 18, 'lamp', 3)).f(9, 27, 15, 1, 'lamp', 5).f(9, 38, 15, 1, 'lamp', 1).e(16, 32, 3.6, 3.6, 'coal', 0, 1).over((g) => g.b(14, 5, 4, 20, 'wood', 4)).over((g) => g.b(13, 2, 6, 5, 'wood', 3));
      for (const x of [14, 15.4, 16.8]) g.l(x, 5, x, 39, 1, 'steel', 5);
      for (const y of [10, 14, 18]) g.f(14, y, 4, 1, 'coal', 1);
      g.over((g) => g.b(12, 37, 8, 2, 'bone', 4)).over((g) => g.l(8, 41, 5, 43.6, 2, 'wood', 3).l(25, 41, 28, 43.6, 2, 'wood', 2));
    }),
    piece(32, 46, (g) => void (g.over((g) => g.b(12, 24, 8, 18, 'lamp', 3)).over((g) => g.p([[14, 3], [18, 3], [18, 25], [14, 25]], 'wood', 4)).l(19, 6, 20, 38, 1, 'steel', 5), g.over((g) => g.l(12, 38, 8, 43.6, 2, 'wood', 3).l(20, 38, 24, 43.6, 2, 'wood', 2)))),
  ]),
  'bottle-cap-draughts': piece(34, 34, (g) => {
    g.over((g) => g.b(5, 22, 24, 9, 'straw', 2)).f(7, 26, 9, 1, 'coal', 1);
    g.over((g) => g.p([[6, 5], [28, 5], [31, 21], [3, 21]], 'wood', 4));
    for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) if ((i + j) % 2) g.f(7 - j * 0.5 + i * (3.5 + j * 0.15), 6 + j * 2.9, 3.4, 2.6, 'wood', 2);
    for (const [x, y] of [[9, 8], [16, 8], [23, 8], [12, 11]] as const) g.over((g) => g.e(x, y, 1.9, 1.5, 'lamp', 4, 5));
    for (const [x, y] of [[8, 19], [15, 19], [22, 19], [26, 16]] as const) g.over((g) => g.e(x, y, 1.9, 1.5, 'rust', 3, 4));
  }),
  'number-plates': hung((g) => {
    for (const [x, y, w, r, t, d] of [[2, 5, 15, 'bone', 4, 0], [18, 4, 12, 'lamp', 4, 1], [3, 13, 12, 'woad', 3, 1], [16, 12, 14, 'bone', 5, 0], [2, 21, 14, 'lamp', 3, 0], [17, 20, 12, 'verdi', 3, 1]] as const) {
      g.over((g) => g.b(x, y, w, 6, r, t));
      for (let i = 2; i < w - 2; i += 3) g.f(x + i, y + 2, 2, 2 + ((i + d) % 2 ? 0 : 0.6), r === 'woad' || r === 'verdi' ? 'bone' : 'coal', r === 'woad' || r === 'verdi' ? 5 : 1);
    }
  }),
  'road-sign-shelf': piece(32, 46, (g) => {
    g.over((g) => g.l(16, 24, 16, 42, 3, 'steel', 3)).over((g) => g.b(9, 41, 14, 3, 'steel', 2));
    g.over((g) => g.p([[2, 12], [30, 12], [16, 32]], 'rust', 3)).p([[7, 15], [25, 15], [16, 28]], 'bone', 4, 0);
    g.over((g) => g.b(3, 9, 26, 3, 'steel', 4)).over((g) => g.b(7, 3, 5, 6, 'verdi', 3)).over((g) => g.e(20, 5.6, 3, 3, 'lamp', 2, 5));
  }),
  ...rug('tarp-rug', (g, w, h) => {
    g.b(2, 3, w - 4, h - 6, 'woad', 3);
    for (let i = 8; i < Math.max(w, h) - 6; i += 9) void (w > h ? g.f(i, 4, 1, h - 8, 'woad', 2) : g.f(3, i, w - 6, 1, 'woad', 2));
    for (const [x, y] of [[4, 5], [w - 6, 5], [4, h - 7], [w - 6, h - 7]] as const) g.e(x + 1, y + 1, 1.6, 1.6, 'steel', 4, 5);
    const big = (x: number, y: number, deg: number): void => void g.at(x, y, deg, 1, (g) => g.p([[0, 0], [3, 0], [3, 7], [7, 7], [7, 10], [0, 10]], 'bone', 4, 0).p([[10, 0], [17, 0], [17, 10], [10, 10]], 'bone', 4, 0).f(13, 3, 1.6, 4, 'woad', 3).p([[20, 0], [23, 0], [26, 5], [23, 10], [20, 10], [22, 5]], 'bone', 4, 0));
    void (w > h ? big(20, 11, 0) : big(21, 18, 90));
  }),
};
