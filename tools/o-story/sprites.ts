import type { Sprites } from '../f-art/book.ts';
import type { Pic } from '../f-art/draw.ts';
import { stone } from '../f-art/items.ts';
import { piece } from '../f-art/scenery.ts';
import { SIGNS } from './signs.ts';

/** What the stories leave, and the small scenes of the places that tell. */
const flame = (g: Pic, x: number, y: number): Pic => g.f(x, y, 1, 3, 'lamp', 4).f(x, y + 1, 1, 1, 'lamp', 5);
/** The green box: a hinge, a handset on its hook, a short whip. */
const relay = (lit: boolean) => piece(36, 58, (g) => {
  g.over((g) => g.b(15, 30, 5, 27, 'wood', 3)).f(17, 44, 1, 11, 'wood', 1);
  g.l(26, 20, 29, 3, 1, 'steel', 4).f(28, 2, 2, 2, 'steel', 5);
  g.over((g) => g.b(6, 16, 23, 25, 'verdi', 3)).over((g) => g.p([[4, 17], [7, 12], [28, 12], [31, 17]], 'verdi', 4));
  g.b(9, 20, 9, 18, 'verdi', 1).over((g) => g.l(13.5, 22, 13.5, 34, 2.4, 'coal', 3)).over((g) => g.b(10.5, 20.5, 6, 4, 'coal', 3)).over((g) => g.b(10.5, 32, 6, 4, 'coal', 3));
  g.c([[14, 36], [11, 42], [16, 45], [15, 49]], 1, 'coal', 2);
  g.f(20, 21, 7, 5, lit ? 'lamp' : 'coal', lit ? 4 : 1).f(20, 29, 6, 1, 'bone', 4).f(20, 31, 4, 1, 'bone', 3).d('steel', 5, [19, 18], [19, 37], [27, 37]).f(8, 38, 4, 2, 'rust', 3);
});
const scrap = (g: Pic, x: number, y: number, w: number, tone = 4): Pic => g.p([[x, y], [x + w, y - 1], [x + w - 1, y + 5], [x + 1, y + 6]], 'bone', tone, 0).f(x + 2, y + 1, w - 4, 1, 'bone', 2).f(x + 2, y + 3, w - 5, 1, 'bone', 2);

export const SPRITES: Sprites = {
  ...SIGNS,
  'structures.watch-relay': relay(false),
  'structures.watch-relay.on.0': relay(true),
  'structures.cairn': piece(34, 36, (g) => {
    for (const [x, y, w, h, tone] of [[3, 25, 13, 9, 3], [17, 26, 13, 8, 2], [7, 18, 18, 9, 4], [9, 12, 13, 8, 3], [12, 6, 10, 7, 4], [14, 2, 6, 5, 5]] as const) g.over((g) => stone(g, x, y, w, h, 'stone', tone));
  }),
  'structures.letter-box': piece(32, 46, (g) => {
    g.over((g) => g.b(13, 24, 5, 21, 'wood', 3));
    g.over((g) => g.b(5, 10, 22, 17, 'lamp', 2)).over((g) => g.p([[3, 11], [8, 4], [24, 4], [29, 11]], 'lamp', 3));
    g.f(9, 15, 14, 2, 'coal', 0).p([[14, 13], [21, 12], [20, 16], [15, 16]], 'bone', 5, 0).f(12, 21, 8, 3, 'bone', 4).f(13, 22, 5, 1, 'bone', 2).d('coal', 1, [25, 18], [25, 19]);
  }),
  'structures.name-board': piece(70, 46, (g) => {
    g.over((g) => g.b(8, 10, 4, 35, 'wood', 2).b(57, 10, 4, 35, 'wood', 2));
    g.over((g) => g.b(3, 8, 63, 24, 'wood', 4)).f(4, 15, 61, 1, 'wood', 3).f(4, 23, 61, 1, 'wood', 3);
    // Names, one under the other; the last line is free.
    for (const [x, y, w] of [[8, 11, 14], [26, 11, 9], [41, 11, 17], [8, 18, 10], [22, 18, 16], [44, 18, 11], [8, 26, 13], [27, 26, 8]] as const) g.f(x, y, w, 1, 'coal', 1).f(x + 2, y + 1, Math.floor(w / 2), 1, 'coal', 2);
    g.over((g) => g.l(60, 29, 64, 21, 1.6, 'lamp', 4)).l(60, 30, 58, 36, 1, 'bone', 3);
  }),
  'structures.common-oven': piece(74, 76, (g) => {
    g.over((g) => g.b(49, 4, 10, 26, 'rust', 3)).f(49, 9, 10, 1, 'rust', 1).f(49, 16, 10, 1, 'rust', 1).e(54, 4.6, 4, 1.6, 'coal', 0, 1);
    g.over((g) => g.p([[6, 50], [8, 34], [18, 22], [36, 17], [54, 22], [64, 34], [66, 50]], 'straw', 3)).p([[14, 34], [22, 26], [34, 22], [30, 27], [20, 34]], 'straw', 4, 0);
    g.over((g) => g.b(4, 48, 66, 7, 'stone', 4)).over((g) => g.b(7, 55, 60, 19, 'stone', 3));
    for (const [x, y, w] of [[9, 60, 14], [26, 60, 9], [50, 60, 13], [14, 67, 12], [52, 67, 11]] as const) g.f(x, y, w, 1, 'stone', 1);
    g.over((g) => g.p([[24, 48], [24, 37], [30, 30], [42, 30], [48, 37], [48, 48]], 'rust', 3)).p([[27, 48], [27, 38], [32, 33], [40, 33], [45, 38], [45, 48]], 'coal', 0, 0).e(36, 46, 7, 2.4, 'rust', 2, 4);
    g.p([[29, 74], [29, 63], [33, 59], [41, 59], [45, 63], [45, 74]], 'coal', 1, 0).over((g) => g.l(31, 71, 43, 71, 2.6, 'wood', 4)).over((g) => g.l(32, 68, 42, 67, 2.6, 'wood', 3));
    g.over((g) => g.e(58, 46, 5, 2.8, 'rust', 3, 5)).d('rust', 1, [56, 45], [58, 44], [60, 45]);
  }),
  'structures.bell-post': piece(40, 66, (g) => {
    g.over((g) => g.b(8, 6, 5, 59, 'wood', 3)).f(10, 20, 1, 34, 'wood', 1).over((g) => g.b(5, 8, 29, 5, 'wood', 4)).over((g) => g.l(12, 25, 23, 13, 3, 'wood', 3));
    g.over((g) => g.p([[22, 30], [23, 20], [26, 16], [30, 16], [33, 20], [34, 30], [36, 33], [20, 33]], 'lamp', 3)).f(24, 20, 2, 9, 'lamp', 5).f(22, 29, 12, 1, 'lamp', 1).over((g) => g.e(28, 34, 2, 2, 'coal', 2, 4));
    g.c([[28, 36], [26, 44], [27, 52]], 1, 'bone', 3);
    scrap(g, 3, 38, 14);
  }),
  'structures.silence-stone': piece(36, 48, (g) => {
    g.over((g) => g.p([[6, 46], [5, 22], [9, 9], [16, 4], [23, 6], [29, 16], [30, 46]], 'stone', 3));
    g.p([[9, 30], [9, 17], [15, 8], [19, 8], [14, 18], [13, 32]], 'stone', 4, 0).l(24, 20, 21, 30, 1, 'stone', 1).l(21, 30, 24, 37, 1, 'stone', 1);
    g.e(9, 44, 4, 1.6, 'leaf', 2, 4).e(25, 45, 5, 1.6, 'leaf', 2, 4).e(18, 45.6, 3, 1, 'leaf', 1, 3).f(26, 11, 2, 2, 'leaf', 3);
  }),
  'structures.wind-sock': piece(56, 72, (g) => {
    g.over((g) => g.b(8, 6, 3.4, 65, 'wood', 4)).over((g) => g.o(13, 13, 3, 6, 1.4, 'steel', 4));
    g.over((g) => g.p([[14, 7], [30, 10], [48, 19], [46, 26], [28, 21], [14, 19]], 'bone', 4)).p([[22, 8.6], [29, 10], [27, 20.6], [21, 20]], 'rust', 4, 0).p([[37, 13.6], [43, 16.4], [41, 24.6], [35, 23]], 'rust', 3, 0);
  }, [10, 69, 8, 2.4]),
  'structures.cut-mast': piece(104, 34, (g) => {
    g.over((g) => g.p([[5, 32], [7, 20], [12, 20], [14, 32]], 'steel', 3)).e(9.5, 20, 3, 1.2, 'steel', 4, 5);
    // The rest lies where it fell, its lattice open to the sky.
    g.over((g) => g.l(20, 19, 98, 12, 2.4, 'steel', 4)).over((g) => g.l(20, 29, 99, 20, 2.4, 'steel', 3));
    for (let i = 0; i < 8; i++) g.l(22 + i * 9.6, 20 - i * 0.9, 29 + i * 9.6, 27 - i * 1.05, 1.2, 'steel', 2).l(29 + i * 9.6, 20 - i * 0.9, 23 + i * 9.6, 28 - i * 1.05, 1.2, 'steel', 3);
    g.over((g) => g.l(74, 10, 80, 26, 1.8, 'steel', 5)).over((g) => g.l(84, 8, 90, 25, 1.8, 'steel', 5)).c([[40, 27], [48, 32], [60, 30], [68, 32]], 1, 'coal', 2);
  }, false),
  'structures.road-bench': piece(70, 44, (g) => {
    g.over((g) => g.b(58, 2, 3, 41, 'steel', 3)).over((g) => g.b(51, 3, 16, 12, 'woad', 3)).f(54, 6, 10, 1, 'bone', 5).f(54, 9, 7, 1, 'bone', 4);
    g.over((g) => g.b(7, 27, 4, 15, 'coal', 3).b(43, 27, 4, 15, 'coal', 3));
    g.over((g) => g.b(3, 15, 48, 4, 'wood', 4)).over((g) => g.b(3, 21, 48, 4, 'wood', 3)).over((g) => g.b(2, 28, 50, 5, 'wood', 4));
  }),
  'structures.scarecrow': piece(48, 62, (g) => {
    g.over((g) => g.b(22, 10, 4, 51, 'wood', 3)).over((g) => g.l(3, 25, 45, 23, 3, 'wood', 4));
    g.over((g) => g.p([[10, 21], [38, 20], [36, 28], [32, 28], [34, 48], [29, 46], [25, 50], [20, 46], [14, 49], [16, 29], [11, 29]], 'plum', 2)).f(23, 23, 1, 22, 'plum', 0).f(17, 38, 5, 4, 'plum', 4).d('bone', 4, [25, 27], [25, 33], [25, 39]);
    g.c([[6, 25], [3, 29], [5, 32]], 1.2, 'straw', 4).c([[42, 24], [45, 28], [43, 31]], 1.2, 'straw', 4).c([[8, 26], [8, 31]], 1, 'straw', 5);
    g.over((g) => g.e(24, 13, 6, 6, 'straw', 3, 5)).d('coal', 0, [21, 12], [26, 12]).f(22, 16, 5, 1, 'coal', 1).over((g) => g.p([[15, 9], [20, 8], [21, 2], [28, 3], [28, 8], [34, 10], [24, 11]], 'wood', 2));
  }),
  'structures.music-stand': piece(36, 52, (g) => {
    g.over((g) => g.l(17, 48, 17, 20, 2, 'coal', 4)).over((g) => g.l(17, 44, 8, 50, 2, 'coal', 3)).over((g) => g.l(17, 44, 26, 50, 2, 'coal', 3)).over((g) => g.l(17, 44, 18, 51, 2, 'coal', 4));
    g.over((g) => g.p([[3, 23], [5, 7], [30, 7], [32, 23]], 'coal', 3)).over((g) => g.p([[6, 20], [7, 4], [17, 5], [17, 21]], 'bone', 4)).over((g) => g.p([[18, 21], [18, 5], [28, 2], [30, 19]], 'bone', 5));
    for (const y of [9, 13, 17]) g.f(8, y, 7, 1, 'bone', 2).f(20, y - 1, 7, 1, 'bone', 3).d('coal', 0, [9 + (y % 3), y - 1], [13, y], [21 + (y % 4), y - 2], [25, y - 1]);
  }),

  'objects.scene-table': piece(44, 36, (g) => {
    g.over((g) => g.b(1, 9, 5, 16, 'wood', 2)).over((g) => g.b(38, 11, 5, 14, 'wood', 2));
    g.over((g) => g.b(7, 24, 3, 11, 'wood', 2).b(33, 24, 3, 11, 'wood', 2)).over((g) => g.b(4, 12, 36, 11, 'wood', 4).b(4, 23, 36, 3, 'wood', 2));
    for (const [x, y] of [[10, 15], [18, 14], [27, 14], [34, 16], [22, 20]] as const) g.over((g) => g.e(x, y, 3.4, 1.9, 'bone', 3, 5)).f(x - 1, y, 2, 1, 'bone', 2);
    g.f(9, 20, 8, 1, 'wood', 3).f(29, 20, 6, 1, 'wood', 3);
  }),
  'objects.scene-pram': piece(40, 38, (g) => {
    g.over((g) => g.l(31, 20, 38, 9, 1.8, 'steel', 4)).over((g) => g.l(11, 30, 27, 23, 1.6, 'steel', 3)).over((g) => g.l(28, 30, 12, 23, 1.6, 'steel', 3));
    for (const [x, y, deg] of [[17, 13, 20], [22, 11, -14], [26, 13, 30], [20, 14, -35]] as const) g.at(x, y, deg, 1, (g) => void g.over((g) => g.l(0, 4, 0, -7, 3, 'wood', 4)).e(0, -7.4, 1.5, 1, 'straw', 4, 5));
    g.over((g) => g.p([[4, 14], [33, 14], [31, 23], [26, 27], [12, 27], [6, 23]], 'woad', 3)).over((g) => g.p([[4, 15], [4, 6], [9, 2], [15, 3], [17, 15]], 'woad', 2)).l(8, 4, 12, 14, 1, 'woad', 1);
    for (const x of [11, 28]) g.over((g) => g.o(x, 32, 4, 4, 1.5, 'coal', 3)).d('steel', 5, [x, 32]);
  }),
  'objects.scene-phone': piece(36, 64, (g) => {
    g.over((g) => g.b(4, 5, 27, 57, 'rust', 2)).over((g) => g.b(3, 3, 29, 7, 'rust', 3)).f(8, 5, 19, 3, 'bone', 4).b(7, 12, 21, 47, 'coal', 1, 0);
    g.p([[8, 13], [14, 13], [8, 30]], 'woad', 3, 0).p([[27, 34], [27, 50], [20, 57]], 'woad', 2, 0);
    g.over((g) => g.b(11, 20, 12, 13, 'steel', 3)).f(13, 22, 8, 2, 'verdi', 3);
    for (const y of [26, 28, 30]) g.d('bone', 4, [14, y], [17, y], [20, y]);
    g.c([[12, 31], [10, 40], [16, 46], [19, 44]], 1, 'steel', 4).over((g) => g.l(18, 44, 20, 53, 2.6, 'coal', 4)).f(7, 58, 21, 2, 'leaf', 2);
  }),
  'objects.scene-notches': piece(36, 34, (g) => {
    g.over((g) => stone(g, 2, 3, 31, 30, 'stone', 3));
    for (const [x, y] of [[8, 10], [19, 9], [8, 19]] as const) {
      for (let i = 0; i < 4; i++) g.f(x + i * 2, y, 1, 6, 'bone', 5);
      g.l(x - 1, y + 5, x + 7, y + 1, 1, 'bone', 5);
    }
    g.l(19, 22, 27, 22, 1, 'bone', 5).l(24, 19, 27, 22, 1, 'bone', 5).l(24, 25, 27, 22, 1, 'bone', 5);
  }),
  'objects.scene-candles': piece(36, 26, (g) => {
    g.e(18, 20, 16, 5, 'bone', 2, 3);
    for (const [x, h] of [[5, 5], [9, 9], [13, 4], [17, 12], [21, 7], [25, 10], [29, 4], [11, 3], [23, 3]] as const) g.over((g) => g.b(x, 21 - h, 3, h, 'bone', 4)).e(x + 1.5, 21, 2.6, 1.2, 'bone', 3, 4).f(x + 1, 19 - h, 1, 2, 'coal', 0);
    g.l(13, 24, 20, 23, 1, 'straw', 5).f(20, 23, 1, 1, 'coal', 0);
    flame(g, 18, 5);
  }),
  'objects.scene-chess': piece(36, 30, (g) => {
    g.over((g) => g.b(4, 12, 28, 15, 'wood', 2));
    for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) g.f(6 + x * 4, 13 + y * 3, 4, 3, (x + y) % 2 ? 'wood' : 'straw', (x + y) % 2 ? 1 : 4);
    const man = (x: number, y: number, pale: boolean, tall = 5): Pic => g.over((g) => g.b(x, y - tall, 3, tall, pale ? 'bone' : 'coal', pale ? 5 : 3)).f(x + 1, y - tall - 1, 1, 1, pale ? 'bone' : 'coal', pale ? 5 : 4);
    man(8, 17, false, 8); man(13, 16, false); man(23, 17, true, 8); man(18, 20, true); man(27, 22, true); g.over((g) => g.l(10, 24, 15, 23, 2.6, 'coal', 3));
  }),
  'objects.scene-boots': piece(50, 28, (g) => {
    const boot = (x: number, y: number, s: number, tone: number): void => void g.at(x, y, 0, s, (g) => void g.over((g) => g.p([[0, 0], [0, -16], [7, -16], [7, -6], [12, -4], [12, 0]], 'rust', tone)).f(0, -16, 7, 2, 'bone', 3).f(0, -1, 12, 1, 'coal', 1));
    boot(1, 24, 1.05, 2); boot(13, 26, 1.05, 3); boot(29, 24, 0.66, 2); boot(38, 26, 0.66, 3);
    g.c([[18, 15], [24, 22], [30, 17], [35, 22], [39, 18]], 1, 'bone', 5);
  }),
  'objects.scene-line': piece(68, 46, (g) => {
    g.over((g) => g.b(3, 6, 3.4, 39, 'wood', 3)).over((g) => g.b(61, 6, 3.4, 39, 'wood', 3)).c([[5, 9], [34, 13], [62, 9]], 1, 'bone', 3);
    for (const [x, ramp, tone] of [[10, 'bone', 4], [22, 'woad', 4], [35, 'bone', 5], [48, 'straw', 3]] as const) g.at(x, 11, 0, 1, (g) => void g.over((g) => g.p([[0, 1], [11, 1], [15, 8], [12, 10], [14, 23], [4, 22], [1, 10], [-1, 9]], ramp, tone)).f(5, 2, 1, 17, ramp, tone - 2).d('wood', 2, [1, 0], [10, 0]));
  }),
  'objects.scene-board': piece(40, 44, (g) => {
    g.over((g) => g.b(6, 30, 3, 13, 'wood', 3).b(30, 30, 3, 13, 'wood', 3)).over((g) => g.b(3, 4, 33, 27, 'wood', 3)).b(6, 7, 27, 21, 'coal', 1, 0);
    for (const y of [9, 13, 17, 21]) g.f(9, y, 7, 1, 'bone', 3).f(18, y, 11 - (y % 4), 1, 'bone', 3).l(8, y + 1, 29, y - 1, 1, 'bone', 5);
    g.f(9, 25, 8, 1, 'lamp', 4).f(19, 25, 2, 1, 'lamp', 5);
  }),
  'objects.scene-bunk': piece(40, 34, (g) => {
    g.over((g) => g.b(2, 6, 3, 27, 'steel', 3).b(34, 12, 3, 21, 'steel', 3)).over((g) => g.b(3, 20, 33, 7, 'steel', 2));
    g.over((g) => g.p([[4, 14], [35, 14], [35, 23], [4, 23]], 'leaf', 2)).f(14, 14, 21, 2, 'bone', 4).f(14, 19, 20, 1, 'leaf', 1).over((g) => g.b(5, 11, 9, 5, 'bone', 4));
  }),
  'objects.scene-hoard': piece(42, 30, (g) => {
    for (const [x, y, x1, y1] of [[2, 26, 20, 28], [12, 24, 38, 27], [22, 28, 40, 23], [4, 23, 16, 21], [26, 22, 37, 20]] as const) g.over((g) => g.l(x, y, x1, y1, 2, 'wood', 3));
    g.over((g) => g.b(20, 9, 17, 10, 'leaf', 3)).p([[23, 14], [26, 11], [26, 13], [31, 13], [31, 15], [26, 15], [26, 17]], 'bone', 5, 0);
    g.over((g) => g.p([[3, 22], [3, 15], [8, 15], [9, 19], [15, 20], [15, 23]], 'rust', 4)).f(4, 15, 4, 1, 'bone', 4);
    g.over((g) => g.p([[14, 23], [17, 15], [22, 15], [25, 23]], 'plum', 4)).over((g) => g.e(19.5, 12, 3.6, 3.4, 'skin', 3, 5)).d('coal', 0, [18, 12], [21, 12]).e(19.5, 9.4, 3.6, 1.6, 'straw', 2, 4);
  }),
  'objects.scene-height': piece(30, 48, (g) => {
    g.over((g) => g.b(8, 2, 13, 45, 'wood', 4)).f(10, 4, 1, 40, 'wood', 3).f(18, 8, 1, 30, 'wood', 3);
    for (const [y, w] of [[40, 5], [36, 7], [32, 5], [28, 8], [24, 5]] as const) g.f(8, y, w, 1, 'coal', 0).f(8 + w + 1, y, 2, 1, 'coal', 2);
    g.f(8, 23, 7, 1, 'woad', 2);
  }),
};
