import { STRATA } from '@bml/content/p-mines/rocks';
import type { Ramp } from '@bml/shared/rules/f-art/index';
import type { Sprites } from '../f-art/book.ts';
import { turned } from '../f-art/creatures.ts';
import { type Draw, type Pic, type Point, dice } from '../f-art/draw.ts';
import { coal, stone } from '../f-art/items.ts';
import { type Piece, piece } from '../f-art/scenery.ts';

// ---- Rocks: what one reads on the wall before striking it ------------------------------------------------------------------------------
type Beds = { ramp: Ramp; tone: number; /** How the rock breaks */ grain: 'crumbs' | 'leaves' | 'beds' | 'blocks' | 'crystals' | 'columns'; spark: readonly [Ramp, number] };
const BEDS: readonly Beds[] = [
  { ramp: 'stone', tone: 3, grain: 'crumbs', spark: ['wood', 3] },
  { ramp: 'steel', tone: 2, grain: 'leaves', spark: ['steel', 4] },
  { ramp: 'straw', tone: 2, grain: 'beds', spark: ['straw', 4] },
  { ramp: 'bone', tone: 2, grain: 'blocks', spark: ['bone', 4] },
  { ramp: 'plum', tone: 2, grain: 'crystals', spark: ['flesh', 4] },
  { ramp: 'coal', tone: 3, grain: 'columns', spark: ['steel', 3] },
];
const GRAINS: Record<Beds['grain'], (g: Pic, roll: (n: number) => number, ramp: Ramp, tone: number) => void> = {
  crumbs: (g, roll, ramp, tone) => { for (let i = 0; i < 4; i++) { const [x, y] = [3 + i * 4 + roll(2), 4 + roll(7)]; g.e(x, y + 0.7, 2.2, 1.5, ramp, tone - 2, tone - 2).e(x, y, 2, 1.4, ramp, tone - 1, tone + 1); } },
  leaves: (g, roll, ramp, tone) => { for (let i = 0; i < 4; i++) { const x = roll(5); g.l(x, 3 + i * 3, x + 9 + roll(5), 1 + i * 3, 1, ramp, tone + (i % 2) * 2 - 1); } },
  beds: (g, roll, ramp, tone) => { for (let i = 0; i < 3; i++) { const x = roll(4); g.c([[x, 3 + i * 4], [x + 6, 2 + i * 4 + roll(2)], [x + 14, 3 + i * 4]], 1, ramp, tone + (i === 1 ? -1 : 0)); } },
  blocks: (g, roll, ramp, tone) => { const x = 5 + roll(6); g.f(1, 7, 18, 1, ramp, tone - 1).f(x, 1, 1, 6, ramp, tone - 1).f(x + 4 - roll(8), 8, 1, 5, ramp, tone - 1).f(2, 8, 6 + roll(7), 1, ramp, tone + 1); },
  crystals: (g, roll, ramp, tone) => { for (let i = 0; i < 7; i++) { const [x, y] = [2 + roll(15), 2 + roll(9)]; const w = 1 + roll(3); g.f(x, y, w, 1, i % 3 ? ramp : 'flesh', tone + (i % 2)).f(x + 1, y + 1, 1 + roll(2), 1, i % 3 ? ramp : 'flesh', tone - (i % 2)); } },
  columns: (g, roll, ramp, tone) => { for (let i = 0; i < 3; i++) { const [x, y] = [1 + i * 6, 2 + roll(4)]; g.c([[x, y + 3], [x + 2, y], [x + 5, y], [x + 7, y + 3], [x + 5, y + 6], [x + 2, y + 6], [x, y + 3]], 1, ramp, tone + (i % 2)); } },
};
const marks = (key: string, paint: (g: Pic, roll: (n: number) => number, i: number) => void): Sprites =>
  Object.fromEntries([0, 1, 2, 3].map((i) => [`grounds.${key}${i ? `~${i}` : ''}`, piece(20, 14, (g) => paint(g, dice(key.length * 31 + i * 97 + key.charCodeAt(0)), i), false)]));
const ROCKS: Sprites = Object.assign(
  {},
  ...STRATA.flatMap((s, n) => {
    const { ramp, tone, grain, spark } = BEDS[n]!;
    return [
      marks(s.rock, (g, roll, i) => {
        GRAINS[grain](g, roll, ramp, tone);
        if (i > 1) g.d(...spark, [4 + roll(12), 3 + roll(8)], [4 + roll(12), 3 + roll(8)]);
      }),
      // What the picks left on the floor: chips of the same rock, a boot mark, a wet place.
      marks(s.floor, (g, roll, i) => {
        if (i === 3) return void g.e(10, 8, 6 - roll(2), 2.6, 'coal', 1, 1).e(9.4, 7.3, 3.6, 1.2, ramp, tone, tone);
        for (let k = 0; k < 3 + i; k++) { const [x, y] = [2 + roll(15), 3 + roll(8)]; g.p([[x, y + 1.6], [x + 1.4, y], [x + 3, y + 1], [x + 2, y + 2.4]], ramp, Math.max(tone - 1 + (k % 2), 1), 0); }
      }),
    ];
  }),
  marks('fallen-rock', (g, roll) => { for (let i = 0; i < 4; i++) { const [x, y, r] = [3 + i * 4 + roll(2), 4 + roll(6), 2 + roll(2)]; g.p([[x - r, y + 1], [x - 1, y - r], [x + r, y - 1], [x + r - 1, y + r - 1], [x - 1, y + r]], 'stone', 3 + (i % 2)); } }),
);

// ---- Seams: the vein runs out of the wall, aslant, as it was laid down ----------------------------------------------------------------
/** A face of rock, cut flat, that fills its tile and joins the next one. */
const face = (base: Ramp, tone: number, mark: (g: Pic) => void): Piece => piece(38, 36, (g) => void g.at(2, 1, 0, 1, (g) => {
  g.p([[1, 9], [6, 3], [15, 5], [24, 2], [32, 7], [33, 30], [25, 33], [9, 33], [1, 29]], base, tone, 1);
  g.p([[1, 9], [6, 3], [15, 5], [24, 2], [32, 7], [25, 11], [13, 9]], base, tone + 1, 0);
  g.c([[13, 9], [12, 18], [15, 33]], 1, base, tone - 1).c([[25, 11], [26, 22], [25, 32]], 1, base, tone - 1);
  mark(g);
}), false);
const BAND: readonly Point[] = [[2, 24], [7, 20], [12, 21], [17, 15], [22, 14], [27, 9], [31, 8]];
const bits = (paint: (g: Pic, x: number, y: number, i: number) => void): Draw => (g) => BAND.forEach(([x, y], i) => g.over((g) => paint(g, x, y, i)));
const SEAMS: Sprites = {
  'objects.seam-coal': face('steel', 2, (g) => void (coal(g, 1, 19, 11, 9), coal(g, 9, 13, 12, 10), coal(g, 19, 7, 13, 10), coal(g, 14, 20, 8, 6))),
  'objects.seam-galena': face('coal', 3, bits((g, x, y, i) => void g.b(x - 2, y - 2, 6 - (i % 2), 6 - (i % 2), 'steel', 3 + (i % 2)).d('steel', 5, [x - 1, y - 1], [x, y - 1]))),
  'objects.seam-copper': face('stone', 2, bits((g, x, y, i) => void g.p([[x - 3, y + 2], [x - 2, y - 2], [x + 2, y - 3], [x + 4, y + 1], [x, y + 3]], i % 3 === 1 ? 'verdi' : 'rust', 4).d(i % 3 === 1 ? 'verdi' : 'rust', 5, [x - 1, y - 1]))),
  'objects.seam-iron': face('rust', 1, (g) => void (g.c(BAND, 7, 'rust', 3), g.c(BAND.map(([x, y]) => [x, y - 1] as const), 2, 'rust', 4), g.c(BAND.map(([x, y]) => [x, y + 2] as const), 1, 'coal', 2), g.d('rust', 5, [8, 19], [18, 13], [27, 7]))),
  'objects.seam-tin': face('stone', 2, bits((g, x, y, i) => void g.p([[x - 3, y + 3], [x - 2, y - 3], [x + 1, y - 4], [x + 3, y + 2]], 'wood', 2 + (i % 2)).d('bone', 5, [x - 1, y - 2], [x, y - 2]))),
  'objects.seam-quartz': face('stone', 2, (g) => { g.c(BAND, 5, 'bone', 4); for (const [x, y, a, h] of [[7, 21, -30, 11], [13, 19, -8, 14], [19, 15, 12, 12], [26, 10, 30, 10]] as const) g.over((g) => g.at(x, y, a, 1, (g) => g.p([[-2.4, 3], [-2.4, 3 - h + 3], [0, 1 - h], [2.4, 6 - h], [2.4, 3]], 'woad', 4, 0).p([[-2.4, 3], [-2.4, 6 - h], [0, 1 - h], [0, 3]], 'bone', 5, 0))); }),
  'objects.seam-silver': face('coal', 2, (g) => void (g.c(BAND, 2, 'steel', 5), g.c([[7, 20], [9, 13], [14, 10]], 1.6, 'steel', 4).c([[17, 15], [20, 21], [26, 23]], 1.6, 'bone', 5).c([[22, 14], [21, 8]], 1.2, 'steel', 5).c([[12, 21], [13, 27], [18, 29]], 1.2, 'steel', 4))),
  'objects.seam-bauxite': face('bone', 2, (g) => void (g.over((g) => g.e(16, 19, 13, 9, 'rust', 2, 4)), [[10, 16], [17, 14], [22, 19], [14, 22], [20, 24]].forEach(([x, y], i) => g.e(x!, y!, 2.4, 2, i % 2 ? 'flesh' : 'rust', 3, 5)))),
  'objects.seam-spodumene': face('plum', 1, (g) => { for (const [x, y, a, w] of [[6, 22, 20, 13], [12, 18, -34, 15], [20, 15, 12, 14], [26, 11, -40, 12], [18, 24, -10, 13]] as const) g.over((g) => g.at(x, y, a, 1, (g) => g.b(-w / 2, -2, w, 4, 'leaf', 4).f(-w / 2 + 1, -1, w - 3, 1, 'leaf', 5))); }),
  'objects.seam-ilmenite': face('steel', 2, bits((g, at, y, i) => { const x = Math.max(6, at); g.p([[x - 4, y], [x, y - 5], [x + 4, y - 1], [x + 1, y + 4]], 'coal', 2 + (i % 2)).p([[x - 4, y], [x, y - 5], [x + 1, y + 1]], 'plum', 4, 0).p([[x, y - 5], [x + 4, y - 1], [x + 1, y + 1]], 'plum', 3, 0).d('plum', 5, [x - 1, y - 3], [x - 2, y - 2]); })),
};

// ---- Ways down -------------------------------------------------------------------------------------------------------------------------
const PLACES: Sprites = {
  // The hole is framed with logs: one sees where not to step, even with a dying torch.
  'objects.shaft': piece(34, 34, (g) => {
    g.b(5, 5, 24, 24, 'coal', 1, 0).f(8, 9, 18, 20, 'coal', 0);
    g.l(13, 8, 13, 29, 2, 'wood', 2).l(21, 8, 21, 29, 2, 'wood', 2);
    for (let y = 11; y < 29; y += 4) g.l(12, y, 22, y, 1.6, 'wood', y < 16 ? 3 : 1);
    g.over((g) => g.l(2, 5, 32, 5, 4, 'wood', 3)).over((g) => g.l(5, 2, 5, 32, 4, 'wood', 3)).over((g) => g.l(29, 2, 29, 32, 4, 'wood', 2)).over((g) => g.l(2, 30, 32, 30, 4, 'wood', 3));
    g.d('wood', 5, [4, 4], [28, 4], [4, 29], [28, 29]);
  }, false),
  'objects.footholds': piece(30, 34, (g) => {
    g.p([[4, 33], [6, 4], [13, 1], [23, 2], [27, 33]], 'stone', 3).p([[20, 3], [23, 2], [27, 33], [22, 33]], 'stone', 2, 0);
    for (const [x, y] of [[9, 7], [16, 11], [9, 16], [17, 20], [9, 25], [18, 29]] as const) g.b(x, y, 6, 3, 'coal', 0, 0).f(x, y + 3, 6, 1, 'stone', 5);
    g.c([[22, 1], [20, 12], [22, 22], [19, 32]], 1.4, 'straw', 4).d('straw', 2, [20, 12], [21, 22]);
  }),
  // What the roof was: slabs on edge, and the dust they fell in.
  ...Object.fromEntries([[3, 0], [11, 6], [23, 3]].map(([seed, lean], i) => [`objects.fallen-roof${i ? `~${i}` : ''}`, piece(38, 38, (g) => {
    const roll = dice(seed!);
    g.e(19, 30, 17, 6, 'stone', 1, 2);
    for (const [x, y, w, h] of [[12 + lean!, 5, 15, 13], [3, 11, 14, 13], [20, 13, 14, 13], [9, 20, 13, 12], [22, 24, 11, 9], [3, 25, 9, 8]] as const) g.over((g) => stone(g, x + roll(3), y + roll(3), w - roll(3), h - roll(3), roll(3) ? 'stone' : 'bone', 2 + roll(2)));
    for (let n = 0; n < 7; n++) g.d('stone', 4, [3 + roll(31), 32 + roll(4)]);
  }, [19, 34, 16, 2.6])])),
  // A way in from before: squared timber, a low lintel, and the dark.
  'objects.mine-mouth': piece(60, 50, (g) => {
    g.p([[2, 49], [5, 22], [14, 9], [30, 4], [47, 9], [56, 23], [58, 49]], 'stone', 2).p([[5, 22], [14, 9], [30, 4], [34, 12], [14, 20]], 'pine', 3, 0).p([[30, 4], [47, 9], [52, 17], [38, 13]], 'pine', 2, 0);
    g.p([[15, 49], [17, 20], [43, 20], [45, 49]], 'coal', 0, 0).p([[19, 49], [21, 27], [39, 27], [41, 49]], 'coal', 1, 0).p([[23, 49], [25, 33], [35, 33], [37, 49]], 'coal', 0, 0);
    g.over((g) => g.l(15, 20, 13, 49, 5, 'wood', 3)).over((g) => g.l(45, 20, 47, 49, 5, 'wood', 2)).over((g) => g.b(9, 15, 42, 6, 'wood', 3)).f(11, 17, 20, 1, 'wood', 5).f(33, 18, 14, 1, 'wood', 1);
    g.over((g) => g.b(23, 9, 14, 7, 'bone', 3)).f(25, 11, 9, 1, 'coal', 1).f(25, 13, 6, 1, 'coal', 1);
    g.l(25, 49, 28, 30, 1, 'steel', 3).l(35, 49, 32, 30, 1, 'steel', 3);
  }, [31, 47, 27, 3]),
  'objects.mine-exit': piece(48, 46, (g) => {
    g.p([[5, 45], [8, 12], [40, 12], [43, 45]], 'bone', 2, 0).p([[10, 45], [14, 12], [34, 12], [38, 45]], 'bone', 4, 0).p([[16, 45], [19, 12], [29, 12], [32, 45]], 'bone', 5, 0);
    for (let y = 18; y < 45; y += 7) g.f(9, y, 31, 1, 'wood', 2).f(9, y + 1, 31, 1, 'wood', 4);
    g.over((g) => g.l(8, 10, 5, 45, 5, 'wood', 3)).over((g) => g.l(40, 10, 43, 45, 5, 'wood', 2)).over((g) => g.b(3, 6, 42, 6, 'wood', 3)).f(5, 8, 22, 1, 'wood', 5);
  }, [25, 44, 21, 2.4]),
  'objects.rotten-prop': piece(34, 44, (g) => {
    g.over((g) => g.b(3, 4, 28, 5, 'wood', 1)).f(5, 5, 10, 1, 'pine', 4).f(20, 5, 7, 1, 'pine', 3);
    g.over((g) => g.p([[13, 43], [12, 25], [16, 21], [14, 9], [21, 9], [20, 20], [17, 27], [20, 43]], 'wood', 2)).p([[16, 21], [20, 20], [17, 27], [13, 25]], 'wood', 4, 0).c([[15, 30], [17, 36], [16, 42]], 1, 'wood', 0);
    g.e(13, 39, 3.6, 2, 'bone', 3, 4).e(21, 34, 3, 1.8, 'bone', 3, 5).e(12, 15, 2.6, 1.6, 'bone', 3, 4);
  }),
  'objects.glow-fungus': piece(32, 26, (g) => {
    g.p([[3, 24], [7, 17], [15, 14], [25, 17], [29, 24]], 'wood', 1);
    for (const [x, y, r] of [[8, 11, 4], [15, 6, 5], [22, 10, 4.4], [12, 16, 3], [26, 17, 3], [19, 18, 2.6]] as const) g.l(x, y, x + (16 - x) * 0.15, y + 9, 2, 'verdi', 3).over((g) => g.p([[x - r, y + 1], [x - r * 0.6, y - r * 0.6], [x, y - r * 0.9], [x + r * 0.6, y - r * 0.6], [x + r, y + 1]], 'verdi', 4)).f(x - r + 1, y + 1, r * 2 - 2, 1, 'verdi', 5).d('bone', 5, [x - 1, y - 2]);
  }),
};

// ---- What holds, rolls and turns -------------------------------------------------------------------------------------------------------
const track = (ends: readonly ('e' | 's' | 'w' | 'n')[], more?: (g: Pic) => void): Piece => ({
  ...piece(32, 32, (g) => {
    const [a, b] = ends;
    const flat = (e: string): boolean => e === 'e' || e === 'w';
    const sleeper = (x: number, y: number, deg: number): void => void g.at(x, y, deg, 1, (g) => g.f(-2, -9, 4, 18, 'wood', 1).f(-2, -9, 3, 17, 'wood', 2).f(-1, -9, 1, 17, 'wood', 3));
    if (ends.length === 2 && flat(a!) !== flat(b!)) {
      // Round the corner that both ends share.
      const [cx, cy] = [ends.includes('e') ? 32 : 0, ends.includes('s') ? 32 : 0];
      const from = cx ? (cy ? 180 : 90) : cy ? 270 : 0;
      for (const d of [9, 32, 56, 80]) sleeper(cx + 16 * Math.cos(((from + d) * Math.PI) / 180), cy + 16 * Math.sin(((from + d) * Math.PI) / 180), from + d + 90);
      for (const r of [10.5, 21.5]) g.o(cx, cy, r, r, 2, 'steel', 1, from, from + 90).o(cx, cy, r - 0.5, r - 0.5, 1, 'steel', 4, from, from + 90);
      return more?.(g);
    }
    const way = (across: boolean): void => {
      for (let i = 4; i < 32; i += 8) sleeper(...((across ? [i, 16, 0] : [16, i, 90]) as [number, number, number]));
    };
    const bars = (across: boolean): void => {
      for (const at of [10, 21]) for (const [thick, tone] of [[2, 1], [1, 4]] as const) g.f(...((across ? [0, at, 32, thick] : [at, 0, thick, 32]) as [number, number, number, number]), 'steel', tone);
    };
    const ways = [...new Set(ends.map(flat))];
    ways.forEach(way);
    ways.forEach(bars);
    more?.(g);
  }, false),
  soft: true,
});
const lever = (dir: number): ((g: Pic) => void) => (g) => {
  const [dx, dy] = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const)[dir]!;
  const [x, y] = [16 + dx * 8, 16 + dy * 8];
  g.over((g) => g.e(16, 16, 5.4, 5.4, 'steel', 2, 4)).over((g) => g.l(16, 16, x, y, 2.6, 'lamp', 4)).over((g) => g.at(x + dx * 2, y + dy * 2, dx ? (dx > 0 ? 0 : 180) : dy > 0 ? 90 : 270, 1, (g) => g.p([[-2, -4], [4, 0], [-2, 4]], 'lamp', 4)));
};
const cage = (g: Pic, here: boolean): void => {
  g.b(4, 17, 36, 34, 'coal', 0, 0);
  if (here) {
    g.b(8, 20, 28, 30, 'coal', 2, 0).p([[8, 50], [36, 50], [38, 54], [6, 54]], 'steel', 3);
    for (let x = 10; x < 36; x += 5) g.f(x, 22, 1, 28, 'steel', 4);
    g.f(8, 30, 28, 1, 'steel', 3).f(8, 40, 28, 1, 'steel', 3).over((g) => g.b(7, 18, 30, 4, 'lamp', 3)).f(9, 19, 24, 1, 'lamp', 5).e(22, 26, 2.4, 2.4, 'lamp', 4, 5);
  } else {
    g.f(5, 30, 34, 1, 'coal', 2).f(5, 42, 34, 1, 'coal', 1).over((g) => g.b(5, 45, 34, 3, 'lamp', 3)).f(10, 45, 4, 3, 'coal', 1).f(20, 45, 4, 3, 'coal', 1).f(30, 45, 4, 3, 'coal', 1);
  }
  g.l(22, 9, 22, here ? 18 : 44, 1.4, 'steel', 4);
  g.over((g) => g.l(4, 12, 4, 54, 4, 'steel', 3)).over((g) => g.l(40, 12, 40, 54, 4, 'steel', 2)).over((g) => g.b(1, 9, 42, 5, 'steel', 3)).over((g) => g.o(22, 8, 6, 6, 2.4, 'steel', 4)).e(22, 8, 2, 2, 'lamp', 3, 5);
  g.c([[5, 14], [13, 9]], 1.6, 'steel', 4).c([[39, 14], [31, 9]], 1.6, 'steel', 3);
};
const hoist = (g: Pic, here: boolean): void => {
  g.b(6, 24, 28, 22, 'coal', 0, 0).f(8, 28, 24, 1, 'coal', 2);
  g.over((g) => g.l(7, 10, 3, 46, 4, 'wood', 3)).over((g) => g.l(33, 10, 37, 46, 4, 'wood', 2)).over((g) => g.l(3, 9, 37, 9, 5, 'wood', 3)).over((g) => g.l(13, 9, 27, 9, 8, 'straw', 3));
  for (let x = 14; x < 27; x += 3) g.f(x, 5, 1, 8, 'straw', 1);
  g.over((g) => g.c([[37, 9], [42, 9], [42, 15], [46, 15]], 2, 'steel', 4)).l(20, 13, 20, here ? 26 : 42, 1.4, 'straw', 4);
  if (here) g.over((g) => g.p([[11, 30], [29, 30], [27, 44], [13, 44]], 'wood', 3)).f(12, 34, 16, 1.4, 'steel', 3).f(13, 40, 14, 1.4, 'steel', 3).c([[11, 30], [20, 25], [29, 30]], 1.4, 'straw', 4);
};
const fan = (g: Pic, turn: number | undefined): void => {
  g.over((g) => g.b(3, 36, 34, 5, 'coal', 3)).over((g) => g.b(29, 20, 9, 17, 'woad', 3)).f(30, 24, 7, 1, 'woad', 1).f(30, 28, 7, 1, 'woad', 1);
  g.over((g) => g.e(17, 20, 16, 16, 'verdi', 2, 4)).e(17, 20, 12.5, 12.5, 'coal', 0, 1);
  for (let i = 0; i < 5; i++) g.at(17, 20, i * 72 + (turn ?? 0) * 24 + 10, 1, (g) => g.p([[2, -1], [11, -5], [12, 1], [3, 2]], 'steel', turn === undefined ? 3 : 4));
  g.e(17, 20, 3, 3, 'lamp', 3, 5).o(17, 20, 8, 8, 1, 'steel', 3).f(4, 20, 26, 1, 'steel', 2).f(17, 7, 1, 26, 'steel', 2);
};
const pump = (g: Pic, stroke: number | undefined): void => {
  const up = stroke === undefined ? 3 : [0, 4, 7, 4][stroke]!;
  g.over((g) => g.c([[38, 38], [45, 38], [45, 27], [50, 27]], 5, 'steel', 3)).over((g) => g.b(4, 38, 38, 5, 'coal', 3)).over((g) => g.b(7, 23, 13, 16, 'verdi', 3)).f(8, 26, 11, 1, 'verdi', 5).f(8, 35, 11, 1, 'verdi', 1);
  g.l(13, 24, 13, 10 + up, 2, 'steel', 5).over((g) => g.l(8, 10 + up, 33, 15 - up * 0.5, 4, 'lamp', 3)).over((g) => g.p([[24, 38], [27, 14], [31, 14], [34, 38]], 'steel', 3)).over((g) => g.e(29, 14, 3, 3, 'steel', 3, 5)).over((g) => g.l(35, 31, 41, 31, 11, 'woad', 3)).f(36, 27, 1, 9, 'woad', 1).f(39, 27, 1, 9, 'woad', 1);
  if (stroke !== undefined) g.e(50, 32 + stroke * 2, 2, 2.6, 'woad', 4, 5).e(52, 29 + stroke, 1.4, 2, 'woad', 4, 5);
};
const drill = (g: Pic, turn: number | undefined): void => {
  const d = turn === undefined ? 0 : turn % 2;
  g.over((g) => g.l(8, 40, 3, 54, 4, 'steel', 2)).over((g) => g.l(40, 40, 46, 54, 4, 'steel', 2)).over((g) => g.b(9, 48, 30, 5, 'coal', 2));
  // The bit goes into the ground in front of the viewer.
  g.over((g) => g.l(24, 32, 24, 50, 8, 'steel', 3));
  for (let y = 34; y < 50; y += 4) g.l(20, y + d * 2 + 2, 28, y + d * 2 - 1, 1.6, 'steel', 5);
  g.over((g) => g.p([[18, 49], [30, 49], [24, 56]], 'steel', 4)).over((g) => g.l(12, 4, 12, 40, 4, 'lamp', 3)).over((g) => g.l(36, 4, 36, 40, 4, 'lamp', 2)).over((g) => g.b(9, 2, 30, 5, 'lamp', 3));
  g.over((g) => g.b(10, 15 + d, 28, 17, 'lamp', 3)).f(12, 17 + d, 24, 1, 'lamp', 5).over((g) => g.l(24, 10 + d, 24, 17 + d, 13, 'woad', 3)).f(18, 11 + d, 12, 1, 'woad', 5).f(13, 21 + d, 22, 7, 'coal', 1);
  for (let x = 13; x < 35; x += 6) g.p([[x, 28 + d], [x + 3, 21 + d], [x + 6, 21 + d], [x + 3, 28 + d]], 'lamp', 4, 0);
  g.over((g) => g.b(39, 27, 12, 13, 'rust', 3)).f(40, 30, 10, 1, 'rust', 1);
  if (turn !== undefined) for (const [x, y] of [[14, 52], [33, 53], [17, 55], [36, 50]] as const) g.e(x - d * 2, y - d * 2, 2.4, 1.8, 'bone', 3, 4);
};
const frames = (key: string, w: number, h: number, paint: (g: Pic, turn: number | undefined) => void, n: number): Sprites => ({
  [`structures.${key}`]: piece(w, h, (g) => paint(g, undefined)),
  // `stage` 0: fed, and waiting. It must not look as if it worked.
  [`structures.${key}.0`]: piece(w, h, (g) => paint(g, undefined)),
  ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`structures.${key}.on.${i}`, piece(w, h, (g) => paint(g, i))])),
});
const sorter = (g: Pic, on: boolean, i: number): void => {
  g.over((g) => g.b(3, 30, 42, 6, 'wood', 2)).over((g) => g.l(6, 28, 6, 42, 4, 'wood', 3)).over((g) => g.l(42, 28, 42, 42, 4, 'wood', 2)).over((g) => g.p([[6, 8], [42, 8], [34, 22], [14, 22]], 'leaf', 3)).p([[9, 9], [39, 9], [35, 14], [13, 14]], 'coal', 0, 0);
  g.over((g) => g.b(9, 22, 30, 8, 'steel', 3));
  for (let x = 11; x < 38; x += 4) g.f(x + (on ? i : 0), 23, 1, 6, 'steel', 1);
  g.over((g) => g.e(40, 25, 4, 4, 'woad', 2, 4)).d(on ? 'lamp' : 'coal', on ? 5 : 3, [11, 19], [12, 19], [11, 20], [12, 20]);
};
const STRUCTURES: Sprites = {
  'structures.wooden-prop': piece(34, 46, (g) => void (g.over((g) => g.l(17, 10, 17, 44, 7, 'wood', 3)), g.f(15, 12, 1, 30, 'wood', 5).f(19, 18, 1, 9, 'wood', 1).f(18, 32, 1, 8, 'wood', 1), g.over((g) => g.b(3, 4, 28, 6, 'wood', 3)).f(5, 6, 22, 1, 'wood', 5), g.over((g) => g.p([[9, 10], [15, 10], [15, 17]], 'wood', 2)).over((g) => g.p([[25, 10], [20, 10], [20, 17]], 'wood', 2)), g.over((g) => g.p([[11, 1], [18, 1], [16, 4], [12, 4]], 'wood', 4)))),
  'structures.steel-arch': piece(42, 50, (g) => void (g.over((g) => g.c([[5, 48], [5, 20], [10, 9], [20, 5], [30, 9], [35, 20], [35, 48]], 6, 'steel', 3)), g.c([[5, 47], [5, 20], [10, 9], [20, 5], [30, 9], [35, 20], [35, 47]], 1, 'steel', 5), [[5, 24], [20, 5], [35, 24]].forEach(([x, y]) => g.over((g) => g.b(x! - 4, y! - 3, 8, 6, 'steel', 4)).d('coal', 0, [x! - 2, y!], [x! + 1, y!])), g.over((g) => g.b(1, 46, 9, 3, 'coal', 3)).over((g) => g.b(31, 46, 9, 3, 'coal', 3))), [21, 47, 19, 2.4]),
  'structures.mine-rail': track(['e', 'w']), 'structures.mine-rail.r': track(['n', 's']),
  'structures.mine-rail.se': track(['e', 's']), 'structures.mine-rail.sw': track(['w', 's']), 'structures.mine-rail.ne': track(['e', 'n']), 'structures.mine-rail.nw': track(['w', 'n']), 'structures.mine-rail.cross': track(['e', 'w', 'n', 's']),
  'structures.rail-switch': track(['e', 'w', 'n', 's'], (g) => void g.over((g) => g.e(16, 16, 5.4, 5.4, 'steel', 2, 4))),
  ...Object.fromEntries([0, 1, 2, 3].map((dir) => [`structures.rail-switch.${dir}`, track(['e', 'w', 'n', 's'], lever(dir))])),
  'structures.ore-sorter': piece(48, 44, (g) => sorter(g, false, 0)), 'structures.ore-sorter.on.0': piece(48, 44, (g) => sorter(g, true, 0)), 'structures.ore-sorter.on.1': piece(48, 44, (g) => sorter(g, true, 2)),
  'structures.mine-lift': piece(44, 56, (g) => cage(g, true)), 'structures.mine-lift.0': piece(44, 56, (g) => cage(g, false)),
  'structures.hand-hoist': piece(48, 48, (g) => hoist(g, true)), 'structures.hand-hoist.0': piece(48, 48, (g) => hoist(g, false)),
  ...frames('mine-fan', 40, 43, fan, 3), ...frames('mine-pump', 56, 45, pump, 4), ...frames('mine-drill', 54, 58, drill, 2),
};

// ---- In the pocket ----------------------------------------------------------------------------------------------------------------------
const lamp: Draw = (g) => void (g.over((g) => g.o(16, 5, 5, 4, 1.6, 'steel', 4)), g.over((g) => g.p([[10, 11], [12, 7], [20, 7], [22, 11]], 'straw', 3)), g.b(11, 11, 10, 11, 'lamp', 3, 0).p([[16, 11], [19, 16], [16, 21], [13, 16]], 'lamp', 5, 0), g.f(10, 11, 1, 11, 'steel', 4).f(13, 11, 1, 11, 'steel', 3).f(18, 11, 1, 11, 'steel', 3).f(21, 11, 1, 11, 'steel', 2), g.over((g) => g.b(8, 21, 16, 8, 'straw', 3)), g.f(9, 23, 14, 1, 'straw', 5).f(9, 26, 14, 1, 'straw', 1));
const POCKET: Sprites = {
  'items.bauxite': piece(32, 32, (g) => void (stone(g, 4, 7, 24, 20, 'rust', 3), [[10, 12], [17, 10], [22, 16], [13, 19], [20, 22], [9, 21]].forEach(([x, y], i) => g.over((g) => g.e(x!, y!, 2.8, 2.4, i % 3 ? 'flesh' : 'bone', 2, 4)))), false),
  'items.spodumene': piece(32, 32, (g) => void [[9, 18, -24, 20], [15, 15, 6, 25], [22, 18, 30, 19]].forEach(([x, y, a, h]) => g.over((g) => g.at(x!, y!, a!, 1, (g) => g.p([[-3.6, h! / 2], [-3.6, 4 - h! / 2], [0, -h! / 2], [3.6, 3 - h! / 2], [3.6, h! / 2]], 'leaf', 4).f(-1.5, 4 - h! / 2, 1, h! - 6, 'bone', 5).f(1.4, 5 - h! / 2, 1, h! - 8, 'leaf', 3)))), false),
  'items.ilmenite': piece(32, 32, (g) => void (g.over((g) => g.p([[3, 20], [9, 8], [19, 4], [28, 11], [29, 22], [18, 29], [8, 27]], 'coal', 2)), g.p([[9, 8], [19, 4], [17, 14], [6, 18]], 'plum', 3, 0).p([[19, 4], [28, 11], [17, 14]], 'plum', 4, 0).p([[17, 14], [28, 11], [29, 22], [20, 23]], 'coal', 3, 0), g.c([[9, 9], [18, 5], [26, 10]], 1, 'plum', 5).c([[17, 15], [20, 23]], 1, 'plum', 4)), false),
  'items.prospecting-hammer': piece(32, 32, (g) => void g.at(16, 16, 40, 1, (g) => (g.over((g) => g.l(0, -8, 0, 15, 4, 'wood', 3)), g.f(-1.6, 8, 3.2, 6, 'rust', 3), g.over((g) => g.p([[-5, -12], [5, -12], [14, -7], [13, -5.6], [4, -7], [-5, -6]], 'steel', 4)), g.f(-5, -12, 2, 6, 'steel', 5))), false),
  'items.hand-auger': piece(32, 32, (g) => void g.at(16, 16, 38, 1, (g) => { g.over((g) => g.l(-9, -12, 9, -12, 4, 'wood', 3)).over((g) => g.l(0, -11, 0, 11, 2.4, 'steel', 4)); for (let y = -2; y < 11; y += 4) g.over((g) => g.p([[-5, y + 3], [5, y], [5, y + 1.6], [-5, y + 4.6]], 'steel', 4)); g.p([[-2, 11], [2, 11], [0, 16]], 'steel', 5, 0); }), false),
  'items.ore-detector': piece(32, 32, (g) => void (g.over((g) => g.l(25, 3, 12, 21, 2.6, 'coal', 4)), g.over((g) => g.o(9, 24, 7.4, 4.6, 2.6, 'lamp', 3)), g.e(9, 24, 2, 1.2, 'coal', 2, 3), g.over((g) => g.at(21, 10, -36, 1, (g) => g.b(-5, -4, 10, 8, 'verdi', 3).f(-3, -2.4, 6, 3, 'coal', 1).f(-2, -1.6, 3, 1, 'lamp', 5))), g.c([[24, 5], [29, 8], [27, 16], [30, 22]], 1, 'coal', 5)), false),
  'items.safety-lamp': piece(32, 32, lamp, false),
  'items.mine-cart-kit': piece(32, 32, (g) => void (g.over((g) => g.p([[4, 7], [25, 5], [22, 18], [8, 19]], 'rust', 3)), g.f(6, 9, 17, 1, 'rust', 5).f(8, 14, 14, 1, 'rust', 1), [[7, 24], [17, 26], [26, 22]].forEach(([x, y]) => g.over((g) => g.e(x!, y!, 4.6, 4.6, 'steel', 2, 4)).e(x!, y!, 1.5, 1.5, 'coal', 0, 1)), g.over((g) => g.l(21, 15, 30, 13, 2, 'steel', 4))), false),
};

// ---- What moves ---------------------------------------------------------------------------------------------------------------------------
const wheel = (g: Pic, x: number, r: number, step: number): void => void g.over((g) => g.e(x, -r, r, r, 'steel', 1, 3)).e(x, -r, r - 2, r - 2, 'coal', 1, 1).at(x, -r, step * 40, 1, (g) => g.l(-r + 1, 0, r - 1, 0, 1.4, 'steel', 4).l(0, -r + 1, 0, r - 1, 1.4, 'steel', 4)).e(x, -r, 1.6, 1.6, 'steel', 4, 5);
const CART = turned('mine-cart', {
  w: 50, h: 44, wide: 19, steps: 2,
  paint: (g, { step }) => {
    g.over((g) => g.p([[-21, -29], [21, -29], [15, -9], [-15, -9]], 'rust', 2)).p([[-21, -29], [21, -29], [19, -24], [-19, -24]], 'rust', 4, 0);
    coal(g, -15, -35, 11, 8); coal(g, -5, -36, 12, 9); stone(g, 6, -34, 9, 7, 'rust', 3);
    g.over((g) => g.b(-22, -30, 44, 3, 'steel', 3)).f(-7, -27, 1, 17, 'rust', 1).f(7, -27, 1, 17, 'rust', 1);
    for (const x of [-12, 0, 12]) g.d('steel', 5, [x, -22], [x, -13]);
    g.over((g) => g.b(-18, -10, 36, 3, 'coal', 3));
    wheel(g, -10, 5, step); wheel(g, 10, 5, step);
    g.over((g) => g.l(20, -12, 24, -12, 3, 'steel', 4));
  },
});
/** A belly of tracks, a red lamp that nobody answers any more, and two drums of picks. */
const HEWER = turned('the-hewer', {
  w: 168, h: 84, wide: 64,
  paint: (g, { step, act, rest, dead }) => {
    const turn = act === undefined ? step * 15 : 12 + act * 40;
    const lift = dead ? 20 : rest ? 4 : act === 0 ? -16 : act === 1 ? 10 : -2;
    const drum = (x: number, y: number, r: number): void => {
      g.over((g) => g.e(x, y, r, r, 'coal', 1, 3));
      for (let i = 0; i < 10; i++) g.at(x, y, i * 36 + turn, 1, (g) => g.p([[r - 5, -2.6], [r + 3.4, 0.6], [r - 5, 2.6]], 'steel', i % 3 ? 4 : 5));
      g.over((g) => g.e(x, y, r - 5, r - 5, 'rust', 1, 3)).c([[x - r + 7, y + 3], [x - 2, y - r + 8], [x + 6, y - 2], [x + 2, y + r - 7]], 2, 'steel', 3).over((g) => g.e(x, y, 4.4, 4.4, 'steel', 2, 5));
    };
    drum(-58, -19, 13);
    g.over((g) => g.l(-40, -24, -58, -19, 9, 'straw', 2));
    // Tracks.
    g.over((g) => g.p([[-46, -3], [-50, -9], [-44, -16], [40, -16], [46, -9], [42, -3]], 'coal', 2));
    for (let x = -46 + (step % 2) * 3; x < 42; x += 6) g.f(x, -4, 3, 3, 'coal', 4).f(x, -17, 3, 2, 'coal', 3);
    for (const x of [-38, -22, -6, 10, 26]) g.over((g) => g.e(x + 3, -9.5, 5, 5, 'steel', 1, 3)).e(x + 3, -9.5, 1.6, 1.6, 'steel', 4, 5);
    // Hull, flat enough for a seam one metre high.
    g.over((g) => g.p([[-48, -17], [-45, -38], [-36, -43], [22, -43], [36, -35], [41, -17]], 'straw', 3)).p([[-45, -38], [-36, -43], [22, -43], [30, -38.5]], 'straw', 5, 0).p([[-47, -22], [40, -22], [41, -17], [-48, -17]], 'straw', 1, 0);
    for (let x = -42; x < -12; x += 9) g.p([[x, -24], [x + 5, -33], [x + 9, -33], [x + 4, -24]], 'coal', 1, 0);
    g.over((g) => g.b(-6, -37, 20, 11, 'steel', 2)).f(-4, -35, 16, 1, 'steel', 4).f(-4, -32, 16, 1, 'steel', 0).f(-4, -29, 16, 1, 'steel', 0);
    g.c([[-34, -43], [-28, -50], [-10, -48], [2, -51], [12, -43]], 3, 'coal', 3).c([[-44, -40], [-66, -48], [-76, -38]], 3, 'coal', 3);
    g.p([[-20, -40], [-14, -43], [-12, -35], [-17, -30]], 'rust', 3, 0).p([[20, -25], [27, -30], [32, -24]], 'rust', 3, 0);
    // The ranging arm and its drum.
    const [ax, ay] = [63, -27 + lift];
    g.over((g) => g.l(28, -30, ax, ay, 13, 'straw', 2, 9)).over((g) => g.e(29, -30, 7, 7, 'steel', 2, 4)).l(34, -35, ax - 6, ay - 5, 1.6, 'steel', 5);
    drum(ax, ay, 17);
    // One lamp, still on.
    g.over((g) => g.b(17, -49, 9, 6, 'coal', 2));
    if (dead) g.e(21.5, -46, 2.6, 2.2, 'coal', 3, 4); else g.e(21.5, -46, 3, 2.4, 'lamp', 4, 5).d('bone', 5, [21, -47]);
  },
});

const under = (collection: string, of: Sprites): Sprites => Object.fromEntries(Object.entries(of).map(([key, p]) => [`${collection}.${key}`, p]));
export const SPRITES: Sprites = {
  ...ROCKS, ...SEAMS, ...PLACES, ...STRUCTURES, ...POCKET,
  // A cart does not fight, rest or die.
  ...under('vehicles', Object.fromEntries(Object.entries(CART).filter(([k]) => !/attack|dead|rest/.test(k)))),
  ...under('bosses', HEWER),
};
