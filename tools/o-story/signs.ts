import type { Sprites } from '../f-art/book.ts';
import type { Pic } from '../f-art/draw.ts';
import { stone } from '../f-art/items.ts';
import { piece } from '../f-art/scenery.ts';

/** What one looks for at the end of a walk: each has an outline of its own, to be known from ten tiles away, at night. */
const tuft = (g: Pic, x: number, y: number): Pic => g.l(x, y, x - 2, y - 5, 1, 'leaf', 3).l(x + 1, y, x + 1, y - 7, 1, 'leaf', 4).l(x + 2, y, x + 5, y - 4, 1, 'leaf', 2);
const dog = (g: Pic, x: number, y: number, tone: number, up: boolean): void => {
  g.over((g) => g.b(x - 2, y + 7, 25, 5, 'straw', 2, 0)).f(x, y + 9, 21, 1, 'straw', 3);
  g.over((g) => g.e(x + 9, y + 4, 9, 5, 'stone', tone - 1, tone + 1)).c([[x + 1, y + 6], [x - 3, y + 8], [x + 2, y + 9]], 2, 'stone', tone);
  if (up) g.over((g) => g.p([[x + 14, y + 2], [x + 14, y - 7], [x + 16, y - 10], [x + 18, y - 7], [x + 24, y - 4], [x + 24, y - 1], [x + 19, y + 1]], 'stone', tone)).d('coal', 0, [x + 19, y - 5], [x + 24, y - 3]).f(x + 15, y, 5, 1, 'rust', 4);
  else g.over((g) => g.p([[x + 13, y + 7], [x + 14, y + 2], [x + 18, y], [x + 25, y + 5], [x + 24, y + 8]], 'stone', tone)).d('coal', 0, [x + 19, y + 4], [x + 24, y + 5]).f(x + 13, y + 1, 3, 4, 'stone', tone - 2);
};
export const SIGNS: Sprites = {
  'structures.sign-stake': piece(34, 60, (g) => {
    g.over((g) => g.p([[13, 58], [12, 8], [14, 4], [17, 8], [18, 58]], 'wood', 3)).f(15, 12, 1, 40, 'wood', 1);
    g.over((g) => g.p([[17, 10], [24, 12], [31, 9], [30, 17], [25, 20], [18, 17]], 'lamp', 3)).p([[19, 11], [24, 13], [29, 11], [25, 15]], 'lamp', 5, 0).over((g) => g.p([[17, 16], [22, 20], [21, 30], [18, 25]], 'lamp', 2)).over((g) => g.b(11, 10, 8, 4, 'lamp', 4));
    tuft(g, 7, 58); tuft(g, 22, 59);
  }, [15, 57, 9, 2.6]),
  'structures.sign-crates': piece(62, 56, (g) => {
    const crate = (x: number, y: number, w: number, h: number, tone: number): void => {
      g.over((g) => g.b(x, y, w, h, 'verdi', tone)).f(x + 1, y + Math.floor(h / 2), w - 2, 1, 'verdi', tone - 2).f(x + 5, y + 3, 9, 5, 'bone', 4).f(x + 6, y + 4, 6, 1, 'bone', 2).f(x + 6, y + 6, 4, 1, 'bone', 2).d('steel', 5, [x + 2, y + 2], [x + w - 3, y + 2], [x + 2, y + h - 3], [x + w - 3, y + h - 3]);
    };
    crate(4, 34, 27, 19, 2); crate(33, 35, 25, 18, 3); crate(10, 15, 26, 19, 3);
    g.over((g) => g.p([[38, 34], [38, 27], [55, 26], [56, 34]], 'stone', 4)).f(39, 30, 16, 1, 'stone', 2).over((g) => g.p([[39, 27], [40, 21], [53, 20], [54, 26]], 'straw', 3)).f(41, 24, 12, 1, 'straw', 1);
  }),
  'structures.sign-tin': piece(40, 34, (g) => {
    g.over((g) => stone(g, 2, 22, 34, 10, 'stone', 2)).over((g) => g.b(7, 11, 25, 14, 'woad', 3)).f(8, 17, 23, 3, 'lamp', 3).f(9, 18, 21, 1, 'lamp', 5);
    // A castle on the lid.
    g.over((g) => g.p([[5, 12], [9, 5], [30, 5], [34, 12]], 'woad', 4)).f(14, 7, 12, 3, 'bone', 4).f(14, 6, 2, 1, 'bone', 5).f(18, 5, 4, 2, 'bone', 5).f(24, 6, 2, 1, 'bone', 5).f(19, 8, 2, 2, 'coal', 1);
  }),
  'structures.sign-camp': piece(60, 36, (g) => {
    g.e(24, 23, 17, 8, 'coal', 1, 3).e(25, 23, 10, 4, 'stone', 3, 5).l(17, 24, 33, 20, 2, 'coal', 0).l(19, 19, 30, 26, 2, 'coal', 1);
    for (const [x, y, w, h, tone] of [[3, 21, 9, 7, 3], [7, 13, 9, 7, 4], [18, 10, 10, 7, 3], [31, 12, 9, 7, 2], [8, 27, 10, 7, 2], [21, 29, 10, 6, 3]] as const) g.over((g) => stone(g, x, y, w, h, 'stone', tone));
    // Upside down: the blue is what one sees from afar.
    g.over((g) => g.p([[38, 31], [40, 23], [44, 20], [52, 20], [56, 23], [58, 31]], 'woad', 4)).p([[41, 28], [43, 23], [47, 22], [44, 29]], 'woad', 5, 0).f(44, 18, 8, 2, 'woad', 3).f(38, 31, 20, 1, 'bone', 4);
  }, false),
  'structures.sign-goat': piece(56, 50, (g) => {
    for (const [x, tone] of [[14, 2], [33, 2], [18, 3], [37, 3]] as const) g.over((g) => g.p([[x, 30], [x + 4, 30], [x + 3, 46], [x, 46]], 'bone', tone)).f(x, 45, 3, 2, 'coal', 1);
    g.over((g) => g.p([[10, 20], [15, 16], [34, 17], [41, 20], [42, 30], [36, 34], [16, 34], [9, 29]], 'bone', 4)).p([[17, 18], [31, 18], [26, 23], [15, 23]], 'bone', 5, 0).p([[24, 17], [33, 17], [35, 27], [27, 30]], 'rust', 2, 0);
    g.over((g) => g.l(10, 21, 6, 16, 2.4, 'bone', 4)).over((g) => g.p([[36, 22], [38, 10], [43, 7], [49, 11], [53, 16], [51, 20], [45, 19], [43, 26]], 'bone', 4));
    g.over((g) => g.c([[43, 8], [40, 2], [34, 2]], 2.4, 'stone', 4)).over((g) => g.p([[38, 11], [32, 11], [34, 15], [39, 14]], 'bone', 3)).d('coal', 0, [46, 12], [47, 12], [52, 17]);
    // Its beard, and the label it is eating.
    g.p([[46, 20], [50, 20], [48, 27]], 'bone', 3, 0).p([[50, 18], [55, 19], [54, 24], [50, 22]], 'straw', 5, 0).d('rust', 3, [52, 20], [53, 22]);
  }, [25, 46, 18, 3]),
  'structures.sign-brazier': piece(38, 68, (g) => {
    g.over((g) => g.l(19, 64, 19, 28, 3, 'coal', 3)).over((g) => g.l(19, 56, 9, 66, 2.4, 'coal', 2)).over((g) => g.l(19, 56, 29, 66, 2.4, 'coal', 2)).over((g) => g.l(19, 54, 20, 67, 2.4, 'coal', 3));
    g.over((g) => g.p([[4, 10], [34, 10], [28, 30], [10, 30]], 'coal', 2)).p([[7, 12], [31, 12], [26, 28], [12, 28]], 'coal', 0, 0);
    for (const [x0, x1] of [[9, 13], [15, 16], [23, 22], [29, 25]] as const) g.l(x0, 10, x1, 30, 1.4, 'steel', 3);
    g.l(6, 19, 32, 19, 1.4, 'steel', 4).over((g) => g.l(11, 11, 25, 5, 3.4, 'wood', 1)).over((g) => g.l(27, 11, 15, 4, 3, 'coal', 3)).over((g) => g.e(19, 10.6, 15.4, 2.4, 'steel', 2, 4)).e(19, 10.4, 11, 1.2, 'coal', 0, 1);
  }, [19, 65, 11, 2.6]),
  'structures.sign-lamp': piece(40, 78, (g) => {
    g.over((g) => g.b(8, 66, 10, 10, 'steel', 2)).over((g) => g.b(11, 12, 4, 56, 'steel', 3)).f(12, 30, 1, 30, 'steel', 1).over((g) => g.c([[13, 13], [16, 5], [27, 6]], 3, 'steel', 3));
    g.over((g) => g.p([[22, 8], [25, 4], [33, 4], [36, 8]], 'steel', 4)).over((g) => g.e(29, 13, 6, 6, 'bone', 2, 4)).e(27, 11, 2, 2, 'bone', 5, 5).f(25, 8, 9, 1, 'coal', 0);
    // The wire, cut clean.
    g.c([[15, 24], [20, 30], [19, 39]], 1.2, 'coal', 3).d('lamp', 5, [19, 40], [20, 40]).c([[15, 62], [21, 57], [22, 50]], 1.2, 'coal', 3).d('lamp', 5, [22, 49]);
  }, [13, 75, 9, 2.4]),
  'structures.sign-mast': piece(66, 88, (g) => {
    g.over((g) => g.b(4, 78, 20, 7, 'stone', 3)).over((g) => g.l(8, 78, 44, 6, 2.4, 'steel', 4)).over((g) => g.l(19, 79, 51, 9, 2.4, 'steel', 3));
    for (let i = 0; i < 8; i++) g.l(9 + i * 4.5, 76 - i * 9, 22 + i * 4.1, 72 - i * 8.8, 1.2, 'steel', i % 2 ? 2 : 3).l(20 + i * 4.1, 77 - i * 8.8, 13 + i * 4.4, 68 - i * 9, 1.2, 'steel', 2);
    g.over((g) => g.l(37, 15, 59, 22, 2, 'steel', 5)).l(41, 9, 39, 21, 1.2, 'steel', 5).l(56, 15, 54, 27, 1.2, 'steel', 5).over((g) => g.l(47, 7, 50, 2, 1.6, 'steel', 5));
    g.l(40, 28, 62, 80, 1, 'coal', 3).over((g) => g.b(59, 79, 6, 4, 'wood', 3)).c([[24, 48], [16, 62], [2, 72]], 1, 'coal', 2);
  }, [14, 84, 13, 2.6]),
  'structures.sign-route': piece(32, 62, (g) => {
    g.over((g) => g.b(13, 20, 4, 39, 'steel', 3)).f(14, 26, 1, 28, 'steel', 1).over((g) => g.p([[4, 4], [25, 2], [27, 20], [6, 22]], 'woad', 3)).p([[6, 6], [24, 4], [25, 9], [7, 11]], 'woad', 4, 0);
    g.rows(9, 9, { b: ['bone', 5] }, ['b..b..bb.', 'b..b.b..b', 'bbbb...b.', '...b..b..', '...b.bbbb'].map((r) => r.replaceAll('.', ' ')));
    g.d('rust', 3, [5, 20], [6, 20], [25, 18]); tuft(g, 8, 59); tuft(g, 20, 60);
  }, [15, 58, 8, 2.4]),
  'structures.sign-drawers': piece(46, 50, (g) => {
    g.over((g) => g.b(5, 6, 34, 39, 'wood', 3)).over((g) => g.b(3, 3, 38, 5, 'wood', 4)).over((g) => g.b(7, 44, 4, 5, 'wood', 2).b(33, 44, 4, 5, 'wood', 2));
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) g.b(8 + x * 10, 11 + y * 11, 8, 9, 'wood', 4).f(10 + x * 10, 13 + y * 11, 4, 2, 'bone', 4).f(11 + x * 10, 17 + y * 11, 2, 1, 'lamp', 4);
    g.over((g) => g.b(26, 23, 13, 11, 'wood', 5)).f(29, 20, 8, 3, 'bone', 5).f(30, 21, 6, 1, 'bone', 2).f(31, 26, 4, 2, 'bone', 4).f(32, 30, 2, 1, 'lamp', 4);
  }),
  'structures.sign-rows': piece(66, 44, (g) => {
    for (const y of [12, 24, 36]) {
      g.over((g) => g.e(33, y + 2, 30, 4, 'wood', 1, 2), false);
      for (let x = 0; x < 6; x++) g.over((g) => g.e(9 + x * 9.6, y - 1, 4, 3.4, 'leaf', 2, 5)).l(9 + x * 9.6, y, 9 + x * 9.6, y - 6, 1, 'leaf', 5).d('leaf', 1, [7 + x * 9.6, y], [11 + x * 9.6, y + 1]);
    }
    g.over((g) => g.b(1, 2, 3, 13, 'wood', 4)).over((g) => g.b(61, 2, 3, 13, 'wood', 4)).l(3, 5, 62, 5, 1, 'bone', 5).over((g) => scrap(g));
  }, false),
  'structures.sign-tide': piece(30, 58, (g) => {
    g.e(14, 53, 12, 3.4, 'woad', 3, 5).e(14, 53, 7, 1.8, 'woad', 2, 3).over((g) => g.p([[12, 54], [10, 7], [13, 3], [17, 6], [18, 54]], 'wood', 4)).p([[12, 54], [11.6, 38], [17.6, 38], [18, 54]], 'wood', 2, 0);
    for (let y = 11; y < 40; y += 4) g.f(11, y, 4 + (y % 3), 1, 'coal', 0);
    g.c([[17, 9], [23, 13], [24, 20]], 1, 'straw', 4).f(23, 20, 2, 3, 'bone', 5);
  }, false),
  'structures.sign-chair': piece(36, 46, (g) => {
    g.over((g) => g.l(17, 40, 7, 43, 2, 'coal', 3)).over((g) => g.l(17, 40, 27, 43, 2, 'coal', 3)).over((g) => g.l(17, 40, 18, 44, 2, 'coal', 4)).over((g) => g.b(16, 28, 3, 13, 'steel', 3));
    for (const x of [6, 18, 28]) g.e(x, 44, 1.8, 1.4, 'coal', 0, 2);
    g.over((g) => g.p([[6, 6], [9, 2], [26, 2], [29, 6], [27, 20], [8, 20]], 'pine', 3)).p([[10, 5], [20, 5], [14, 16], [10, 16]], 'pine', 4, 0).over((g) => g.p([[3, 27], [6, 21], [29, 21], [32, 27], [29, 30], [6, 30]], 'pine', 2)).f(7, 23, 20, 1, 'pine', 4).d('bone', 5, [22, 25], [23, 26]);
  }),
  'structures.sign-suitcase': piece(38, 42, (g) => {
    g.over((g) => g.o(18, 9, 6, 6, 2, 'coal', 4, 180, 360)).over((g) => g.b(3, 10, 31, 27, 'stone', 3)).f(3, 22, 31, 2, 'stone', 1).f(4, 12, 29, 1, 'stone', 5);
    g.over((g) => g.b(8, 20, 4, 5, 'lamp', 3)).over((g) => g.b(25, 20, 4, 5, 'lamp', 3)).over((g) => g.b(5, 37, 4, 2, 'coal', 2).b(28, 37, 4, 2, 'coal', 2));
    // The label says who it is for. String keeps it shut.
    g.c([[24, 9], [29, 13], [29, 17]], 1, 'straw', 4).over((g) => g.p([[26, 16], [33, 17], [32, 24], [26, 23]], 'bone', 5)).f(28, 19, 3, 1, 'bone', 2).f(16, 10, 1, 27, 'straw', 4);
  }),
  'structures.sign-shutters': piece(56, 54, (g) => {
    g.over((g) => g.b(4, 4, 46, 46, 'stone', 3)).f(6, 9, 10, 1, 'stone', 1).f(36, 46, 11, 1, 'stone', 1).over((g) => g.b(2, 1, 50, 5, 'stone', 4));
    for (const x of [10, 28]) {
      g.over((g) => g.b(x, 11, 16, 31, 'woad', 3));
      for (let y = 15; y < 40; y += 4) g.f(x + 3, y, 10, 1, 'woad', 1).f(x + 3, y + 1, 10, 1, 'woad', 5);
    }
    g.over((g) => g.b(24, 25, 7, 3, 'coal', 3)).over((g) => g.b(8, 42, 38, 4, 'stone', 5)).over((g) => g.b(33, 37, 8, 5, 'rust', 3)).l(36, 37, 34, 32, 1, 'wood', 3).l(38, 37, 40, 33, 1, 'wood', 3);
  }),
  'structures.sign-door': piece(44, 66, (g) => {
    g.over((g) => g.b(4, 3, 35, 5, 'wood', 2)).over((g) => g.b(4, 6, 5, 57, 'wood', 2)).over((g) => g.b(34, 6, 5, 57, 'wood', 2)).over((g) => g.b(9, 8, 25, 54, 'rust', 3));
    for (const [x, y, h] of [[12, 12, 20], [23, 12, 20], [12, 37, 20], [23, 37, 20]] as const) g.b(x, y, 8, h, 'rust', 2).f(x + 1, y + 1, 6, 1, 'rust', 1);
    g.over((g) => g.e(30, 36, 2, 2, 'lamp', 3, 5)).f(29, 40, 2, 3, 'coal', 0).f(11, 60, 21, 2, 'steel', 3);
    // A few bricks still hold on to the frame.
    for (const [x, y] of [[1, 57], [2, 52], [36, 58], [37, 53], [36, 47]] as const) g.over((g) => g.b(x, y, 6, 4, 'straw', 2));
  }),
  'structures.sign-slab': piece(58, 34, (g) => {
    g.over((g) => stone(g, 8, 17, 14, 15, 'stone', 2)).over((g) => stone(g, 35, 18, 14, 14, 'stone', 2)).over((g) => g.p([[3, 15], [9, 7], [47, 5], [55, 12], [53, 18], [6, 20]], 'stone', 4)).p([[10, 9], [46, 7], [50, 11], [9, 14]], 'stone', 5, 0);
    g.e(14, 17, 4, 1.6, 'leaf', 2, 4).e(45, 15, 5, 1.6, 'leaf', 2, 3).d('leaf', 4, [13, 16], [44, 14]);
  }),
  'structures.sign-dogs': piece(92, 46, (g) => {
    dog(g, 35, 12, 3, true); dog(g, 7, 29, 4, false); dog(g, 63, 29, 2, false);
  }, false),
  'structures.sign-traps': piece(44, 30, (g) => {
    g.over((g) => g.e(20, 17, 16, 8, 'steel', 2, 4)).e(20, 17, 11, 5, 'coal', 0, 1).over((g) => g.e(20, 17, 4, 2, 'rust', 3, 4));
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + (i * Math.PI) / 8;
      g.p([[20 + Math.cos(a) * 15 - 1.6, 17 + Math.sin(a) * 7], [20 + Math.cos(a) * 15 + 1.6, 17 + Math.sin(a) * 7], [20 + Math.cos(a) * 15, 11 + Math.sin(a) * 7]], 'steel', 5, 0);
      g.p([[20 + Math.cos(a) * 15 - 1.6, 18 - Math.sin(a) * 7], [20 + Math.cos(a) * 15 + 1.6, 18 - Math.sin(a) * 7], [20 + Math.cos(a) * 14, 13 - Math.sin(a) * 7]], 'steel', 5, 0);
    }
    for (const [x, y, deg] of [[9, 22, 20], [27, 10, -30], [30, 23, 70]] as const) g.at(x, y, deg, 1, (g) => void g.over((g) => g.e(0, 0, 6, 3, 'leaf', 2, 5)).l(-5, 0, 5, 0, 1, 'leaf', 1));
    g.c([[35, 18], [39, 21], [42, 20]], 1.6, 'steel', 3);
  }, false),
  'structures.sign-winch': piece(60, 58, (g) => {
    g.over((g) => g.e(28, 48, 23, 8, 'stone', 2, 4)).e(28, 48, 17, 5, 'coal', 0, 0);
    g.over((g) => g.l(7, 50, 15, 9, 3.4, 'wood', 3)).over((g) => g.l(49, 50, 41, 9, 3.4, 'wood', 3)).over((g) => g.b(11, 14, 35, 8, 'wood', 4)).f(13, 17, 31, 1, 'wood', 2);
    // A few turns are left, and one end that hangs.
    for (const x of [22, 25, 28, 31]) g.f(x, 13, 2, 10, 'straw', 3).f(x, 13, 2, 2, 'straw', 5);
    g.c([[32, 22], [34, 28], [33, 32]], 1.4, 'straw', 4).over((g) => g.l(46, 18, 54, 18, 2, 'steel', 4)).over((g) => g.l(54, 18, 54, 29, 2, 'steel', 4)).over((g) => g.b(53, 28, 5, 4, 'wood', 3));
  }, false),
};
function scrap(g: Pic): void {
  g.p([[55, 9], [62, 9], [61, 15], [56, 15]], 'bone', 5, 0).f(57, 11, 4, 1, 'bone', 2).f(57, 13, 3, 1, 'bone', 2);
}
