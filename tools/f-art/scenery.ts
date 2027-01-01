import type { Ramp } from '@bml/shared/rules/f-art/index';
import { type Draw, type Pic, type Point, dice, ink } from './draw.ts';
import { coal, stone } from './items.ts';

/** What stands on the map. A drawing stands on the bottom of its frame, in the middle; `w` and `h` leave room for its shadow. */
export type Piece = { w: number; h: number; paint: Draw; /** Absent: under its feet. `false`: it is flat, or fills its tile */ shadow?: false | readonly [cx: number, cy: number, rx: number, ry: number]; /** No outline */ soft?: true; /** Mouth of its chimney: it smokes from there when it works */ vent?: Point };
export type Scenery = Record<string, Piece>;
export const piece = (w: number, h: number, paint: Draw, shadow?: Piece['shadow']): Piece => ({ w, h, paint, ...(shadow !== undefined && { shadow }) });
const tile = (paint: Draw): Piece => piece(32, 32, paint, false);

// ---- Plants ------------------------------------------------------------------------------------------------------------
type Season = 'spring' | 'summer' | 'autumn' | 'winter';
/** Leaves in heaps, the nearest and lowest in the dark; then single leaves, so that the edge is not a balloon. */
function crown(g: Pic, cx: number, cy: number, rx: number, ry: number, ramp: Ramp, seed: number, lift = 0): void {
  const roll = dice(seed);
  const heaps: [number, number, number, number][] = [];
  for (let i = 0; i < 9; i++) {
    const [u, v] = [[-0.55, 0.3], [0.55, 0.35], [0, 0.5], [-0.7, -0.1], [0.68, -0.05], [0.1, 0], [-0.35, -0.45], [0.38, -0.5], [-0.02, -0.72]][i]!;
    heaps.push([cx + u! * rx + roll(3) - 1, cy + v! * ry + roll(3) - 1, rx * (0.42 + roll(4) / 40), ry * (0.42 + roll(4) / 40)]);
  }
  heaps.forEach(([x, y, a, b], i) => g.e(x, y, a, b, ramp, (i < 6 ? 1 : 2) + lift, (i < 3 ? 2 : 3) + lift));
  // Leaves in tufts of five, light on the lit side: never a stripe.
  for (let i = 0; i < (rx * ry) / 13; i++) {
    const a = roll(360);
    const r = Math.sqrt(roll(90) / 100);
    const [x, y] = [Math.round(cx + Math.cos((a * Math.PI) / 180) * rx * r), Math.round(cy + Math.sin((a * Math.PI) / 180) * ry * r)];
    const lit = (x - cx) / rx + (y - cy) / ry;
    if (!g.get(x - 1, y) || !g.get(x + 2, y + 1) || (lit > -0.15 && lit < 0.35)) continue;
    g.tone(x, y, 2, 1, lit < 0 ? 1 : -1).tone(x - 1, y + 1, 3, 1, lit < 0 ? 1 : -1);
  }
  // A ragged edge: teeth of two pixels.
  for (let a = 0; a < 360; a += 24) {
    const [x, y] = [cx + Math.cos((a * Math.PI) / 180) * rx * 0.97, cy + Math.sin((a * Math.PI) / 180) * ry * 0.95];
    if (roll(3)) g.f(Math.round(x), Math.round(y), 2, 2, ramp, (a > 130 && a < 300 ? 3 : 1) + lift);
  }
}
/** On every branch, a little everywhere. */
const snow = (g: Pic): void => {
  const before = g.px.slice();
  const roll = dice(3);
  for (let y = 2; y < g.h * 0.75; y++) for (let x = 1; x < g.w - 1; x++) if (before[y * g.w + x] && !before[(y - 1) * g.w + x] && roll(5)) g.set(x, y - 1, ink('bone', 5));
};
/** Leaves or not, a tree keeps its trunk and its boughs. Its foot is in the middle of the frame, 3 over the bottom. */
type Tree = { w: number; h: number; trunk: readonly Point[]; boughs: readonly (readonly [x0: number, y0: number, x1: number, y1: number, w: number])[]; crowns: readonly (readonly [cx: number, cy: number, rx: number, ry: number])[] };
const grow = ({ w, h, trunk, boughs, crowns }: Tree, bark: [Ramp, number], leaves: [Ramp, number] | undefined, seed: number): Piece =>
  // Room for the outline of the leaves on both sides.
  piece(w + 8, h, (whole) => void whole.at(4, 0, 0, 1, (g) => {
    const roll = dice(seed);
    g.p(trunk, ...bark);
    for (const [x0, y0, x1, y1, w] of boughs) g.l(x0, y0, x1, y1, w, ...bark, w * 0.6);
    // The bark of a birch, before its leaves.
    if (bark[0] === 'bone') for (let y = h - 7; y > 12; y -= 5) for (let x = 1; x < w; x++) if (whole.get(x + 4, y) && !whole.get(x + 3, y)) g.f(x + roll(2), y, 2, 1, 'coal', 2);
    if (leaves) return void crowns.forEach(([cx, cy, rx, ry], i) => crown(g, cx, cy, rx, ry, leaves[0], seed + i, leaves[1]));
    for (const [cx, cy, rx, ry] of crowns) {
      for (const deg of [-176, -132, -88, -46, -4]) {
        const a = ((deg + roll(16) - 8) * Math.PI) / 180;
        const far = 0.85 + roll(4) / 14;
        const at = (k: number, by = 0): Point => [cx + Math.cos(a + by) * rx * far * k, cy + ry * 0.3 + Math.sin(a + by) * ry * 1.2 * far * k];
        g.c([at(0), at(0.5, 0.14), at(1)], 1.2, bark[0], bark[1]).c([at(0.55, 0.12), at(0.95, roll(2) ? 0.42 : -0.3)], 1, bark[0], bark[1] - 1);
      }
    }
    snow(g);
  }), [w / 2 + 6, h - 3.5, w * 0.34, 3.8]);
/** Wide with its fork in view; tall and narrow; leaning, with a hole in its leaves. */
const OAKS: readonly Tree[] = [
  { w: 56, h: 54, trunk: [[25, 35], [31, 35], [32, 45], [37, 51], [19, 51], [24, 45]], boughs: [[27, 38, 14, 22, 4], [29, 38, 42, 21, 4], [28, 36, 28, 14, 3]], crowns: [[14, 22, 12.5, 10], [42, 21, 12, 10.5], [28, 13, 16, 11.5]] },
  { w: 42, h: 68, trunk: [[18, 46], [24, 46], [25, 59], [29, 65], [13, 65], [18, 59]], boughs: [[21, 49, 12, 37, 3], [21, 49, 30, 35, 3], [21, 46, 21, 14, 3]], crowns: [[20, 39, 14, 10], [22, 26, 15, 12], [20, 13, 11, 10.5]] },
  { w: 58, h: 62, trunk: [[22, 59], [35, 59], [31, 50], [36, 37], [30, 36], [26, 50]], boughs: [[33, 38, 38, 18, 4.4], [30, 43, 13, 27, 3], [35, 36, 47, 31, 2.6]], crowns: [[46, 31, 9, 6.5], [13, 25, 10.5, 8], [37, 17, 16, 13]] },
];
const AUTUMN: readonly [Ramp, number][] = [['rust', 0], ['lamp', -0.4], ['straw', 0]];
const oak = (season: Season, seed: number, n: number): Piece => grow(OAKS[n]!, ['wood', 2], { spring: ['leaf', 1] as [Ramp, number], summer: ['pine', 1] as [Ramp, number], autumn: AUTUMN[n], winter: undefined }[season], seed);
const BIRCHES: readonly Tree[] = [
  { w: 36, h: 64, trunk: [[16, 28], [20, 28], [21, 61], [15, 61]], boughs: [[18, 40, 10, 29, 2], [18, 36, 27, 24, 2], [18, 30, 18, 10, 2]], crowns: [[17, 31, 10, 8.5], [19, 19, 11.5, 11], [17, 9, 7.5, 8]] },
  { w: 48, h: 56, trunk: [[20, 30], [24, 30], [26, 53], [20, 53]], boughs: [[24, 52, 35, 22, 4], [22, 32, 15, 14, 3], [22, 34, 24, 10, 2.4]], crowns: [[36, 22, 10.5, 11], [14, 17, 10.5, 12], [25, 10, 8.5, 8]] },
  { w: 38, h: 52, trunk: [[16, 49], [21, 49], [25, 26], [21, 26]], boughs: [[22, 30, 25, 12, 2.4], [20, 34, 10, 26, 2]], crowns: [[10, 25, 7, 6], [25, 16, 11.5, 12]] },
];
const birch = (season: Season, seed: number, n: number): Piece => grow(BIRCHES[n]!, ['bone', 4], season === 'winter' ? undefined : season === 'autumn' ? [n === 1 ? 'straw' : 'lamp', 1] : ['leaf', season === 'spring' ? 2 : 1], seed);
/** Top, half width and height of each tier, from the lowest. The third is an old Scots pine: a bare trunk, and what the wind left at the top. */
const PINES: readonly { h: number; tiers: readonly (readonly [top: number, half: number, deep: number])[] }[] = [
  { h: 62, tiers: [[34, 15, 20], [24, 13, 17], [14, 10.5, 15], [5, 7.5, 13]] },
  { h: 72, tiers: [[46, 14.5, 18], [37, 13, 16], [27, 11, 16], [17, 8.5, 15], [6, 6, 14]] },
  { h: 54, tiers: [[18, 12, 9], [10, 13.5, 11], [3, 9, 10]] },
];
const pine = (season: Season, seed: number, n: number): Piece => {
  const { h, tiers } = PINES[n]!;
  return piece(36, h, (g) => {
    g.b(16, tiers.at(-1)![0] + 4, 5, h - 7 - tiers.at(-1)![0], 'wood', 2);
    if (n === 2) g.p([[15, 50], [16, 26], [20, 26], [22, 50]], 'rust', 2).p([[15, 50], [16, 26], [17.6, 26], [17.4, 50]], 'rust', 3, 0).l(18, 38, 26, 33, 1.8, 'wood', 3, 1).l(17, 34, 10, 31, 1.6, 'wood', 3, 1);
    const roll = dice(seed);
    for (const [top, half, deep] of tiers) {
      g.over((g) => {
        for (let i = 0; i < deep; i++) {
          const w = (half * (i + 1)) / deep + (i % 4 === 3 ? 1.4 : 0);
          for (let x = Math.round(18 - w); x < Math.round(18 + w); x++) {
            const u = (x - 18) / w;
            g.f(x, top + i, 1, 1, 'pine', u < -0.35 ? 4 : u < 0.25 ? 3 : 2);
          }
        }
        // Boughs hang in points.
        for (let x = -half + 1; x < half - 1; x += 3) g.p([[18 + x - 1.6, top + deep - 1], [18 + x + 1.8, top + deep - 1], [18 + x + roll(2), top + deep + 2.4]], 'pine', x < -half * 0.3 ? 4 : x < half * 0.3 ? 3 : 2, 0);
        for (let i = 0; i < half; i++) g.tone(18 - Math.floor(half * 0.7) + roll(Math.floor(half * 1.4)), top + 5 + roll(deep - 6), 2, 1, roll(2) ? 1 : -1);
      });
      // Snow lies on the lit side of each bough, in lumps.
      if (season === 'winter') {
        for (const at of [0.3, 0.58, 0.86]) {
          const y = top + deep * at;
          const r = half * at;
          g.e(18 - r * 0.45, y, r * 0.5, 1.9, 'bone', 4, 5).e(18 + r * 0.3, y + 1.4, r * 0.3, 1.3, 'bone', 3, 4);
        }
      }
    }
    if (season === 'winter') g.e(18, tiers.at(-1)![0] + 1.5, 1.6, 2, 'bone', 5, 5);
  }, [20, h - 4, 13, 3.4]);
};
const willow = (season: Season): Piece =>
  piece(50, 54, (g) => {
    g.p([[21, 26], [29, 26], [30, 46], [34, 51], [16, 51], [20, 46]], 'wood', 2);
    const ramp: Ramp = season === 'winter' ? 'wood' : season === 'autumn' ? 'straw' : 'leaf';
    if (season !== 'winter') crown(g, 25, 16, 19, 12, ramp, 5, 1);
    else g.l(25, 28, 25, 12, 5, 'wood', 3);
    for (let i = 0; i < 13; i++) {
      const x = 5 + i * 3.3;
      const top = 14 - Math.sqrt(Math.max(0, 1 - ((x - 25) / 21) ** 2)) * (season === 'winter' ? 8 : 2);
      const end = 42 - Math.abs(i - 6) * 1.2 - (i % 3) * 4;
      if (season === 'winter') g.c([[25, 14], [x, top], [x, end - 6]], 1, 'straw', 3);
      else if (i !== 6) g.over((g) => g.c([[x, top], [x - 0.5, end]], 2.6, ramp, i < 5 ? 4 : i < 9 ? 3 : 2), false);
    }
  }, [27, 50, 17, 4]);
const hazel = (season: Season): Piece =>
  piece(44, 40, (whole) => void whole.at(3, 0, 0, 1, (g) => {
    for (const [x, y] of [[9, 8], [15, 4], [22, 5], [29, 10]] as const) g.l(19, 37, x, y, 2, 'wood', 3, 1);
    if (season === 'winter') return void (g.d('straw', 4, [9, 11], [9, 12], [15, 8], [15, 9], [22, 9], [22, 10], [29, 13]), snow(g));
    crown(g, 19, 18, 15.5, 14, season === 'autumn' ? 'lamp' : 'leaf', 9, season === 'autumn' ? 0 : 1);
    if (season !== 'spring') for (const [x, y] of [[11, 16], [18, 11], [26, 18], [16, 23], [23, 25]] as const) g.e(x, y, 2.2, 2.2, 'wood', 3, 5);
  }));
const APPLE: Tree = { w: 46, h: 50, trunk: [[21, 30], [26, 30], [27, 42], [31, 47], [17, 47], [20, 42]], boughs: [[23, 34, 12, 22, 3], [24, 34, 35, 21, 3], [23, 31, 24, 13, 2.4]], crowns: [[13, 22, 10.5, 9], [34, 21, 10.5, 9.5], [23, 13, 12, 10]] };
const appleTree = (season: Season): Piece => {
  const tree = grow(APPLE, ['wood', 3], season === 'winter' ? undefined : [season === 'autumn' ? 'straw' : 'leaf', season === 'spring' ? 1 : 0], 12);
  return { ...tree, paint: (g) => {
    tree.paint(g);
    g.at(4, 0, 0, 1, (g) => {
      if (season === 'spring') for (const [x, y] of [[8, 18], [15, 9], [22, 13], [30, 8], [37, 18], [13, 26], [26, 21], [34, 26], [20, 19]] as const) g.e(x, y, 2, 1.8, 'bone', 4, 5).d('flesh', 4, [x - 0.5, y - 0.5]);
      else if (season !== 'winter') for (const [x, y] of [[9, 21], [17, 11], [27, 14], [37, 22], [15, 27], [30, 25], [22, 19]] as const) g.e(x, y, 2.4, 2.4, season === 'summer' ? 'leaf' : 'rust', 3, 5);
    });
  } };
};
const grass = (g: Pic, ramp: Ramp, list: readonly (readonly [x: number, h: number, lean: number])[], foot: number, tone = 3): void => list.forEach(([x, h, lean], i) => void g.p([[x - 1.2, foot], [x + 1.2, foot], [x + lean * 0.5 + 0.6, foot - h * 0.6], [x + lean, foot - h]], ramp, tone + (i % 3 === 0 ? 1 : i % 3 === 1 ? 0 : -1), 0));

const seasons = (key: string, make: (season: Season) => Piece): Scenery => ({ [key]: make('summer'), ...Object.fromEntries((['spring', 'autumn', 'winter'] as const).map((s) => [`${key}@${s}`, make(s)])) });
/** `~1`, `~2`: other drawings of the same thing. The map takes one or the other by the place. */
const kinds = (key: string, make: (season: Season, seed: number, n: number) => Piece): Scenery => ({ ...seasons(key, (s) => make(s, 3, 0)), ...seasonsOf(key, 1, (s) => make(s, 11, 1)), ...seasonsOf(key, 2, (s) => make(s, 23, 2)) });
const seasonsOf = (key: string, n: number, make: (season: Season) => Piece): Scenery => Object.fromEntries(Object.entries(seasons(key, make)).map(([k, v]) => [k.includes('@') ? k.replace('@', `~${n}@`) : `${k}~${n}`, v]));

const PLANTS: Scenery = {
  ...kinds('tree', oak),
  ...kinds('pine', pine),
  ...kinds('birch', birch),
  ...seasons('willow', willow),
  ...seasons('hazel', hazel),
  ...seasons('apple-tree', appleTree),
  'dead-tree': piece(44, 54, (g) => {
    g.p([[19, 24], [25, 24], [26, 42], [31, 51], [14, 51], [19, 42]], 'bone', 2).p([[19, 24], [20, 18], [22, 22], [24, 15], [25, 24]], 'bone', 2, 0);
    for (const [x0, y0, x1, y1, w] of [[21, 30, 9, 20, 3.4], [9, 21, 6, 8, 2], [12, 22, 3, 21, 1.4], [23, 27, 34, 15, 3.2], [34, 16, 33, 5, 1.8], [33, 16, 41, 11, 1.6], [24, 36, 33, 31, 2]] as const) g.l(x0, y0, x1, y1, w, 'bone', 2, w * 0.6);
    g.e(22, 35, 1.8, 2.8, 'coal', 1, 1).f(20, 43, 1, 5, 'bone', 1).f(24, 40, 1, 7, 'bone', 1);
  }),
  stump: piece(32, 24, (g) => void (g.p([[8, 9], [24, 9], [26, 18], [29, 21], [3, 21], [6, 18]], 'wood', 2), g.e(16, 9, 8.5, 4.5, 'wood', 4, 5), g.o(16, 9, 5, 2.4, 1, 'wood', 3), g.o(16, 9, 2, 1, 1, 'wood', 3), g.p([[6, 15], [9, 11], [10, 19]], 'pine', 4, 0), g.d('pine', 5, [7, 14], [8, 12]))),
  'fallen-branch': piece(34, 20, (g) => void g.l(3, 15, 27, 9, 4, 'wood', 3, 2).l(27, 9, 32, 5, 1.8, 'wood', 3, 1).l(17, 11, 20, 4, 1.8, 'wood', 3, 1).l(12, 13, 17, 17, 1.6, 'wood', 3, 1).e(4, 15, 1.4, 2, 'wood', 5, 5).p([[20, 5], [25, 2], [24, 6]], 'leaf', 4)),
  ...seasons('bush', (s) => piece(34, 28, (g) => { if (s === 'winter') for (let i = 0; i < 7; i++) g.l(17, 25, 5 + i * 4, 6 + Math.abs(i - 3) * 2, 1.4, 'wood', 3, 1); else { crown(g, 17, 14, 14, 10.5, 'pine', 21, 1); if (s === 'autumn') for (const [x, y] of [[8, 8], [12, 5], [19, 6], [14, 13], [25, 11], [6, 16], [10, 19], [18, 18], [22, 15], [28, 17]] as const) g.f(x, y, 3, 1, 'rust', 4).f(x + 1, y + 1, 2, 1, 'rust', 3); } })),
  // Once cut square, and planted in rows: it goes over both edges of its tile, so that two are one.
  ...seasons('hedge', (s) => piece(44, 34, (g) => {
    const roll = dice(31);
    g.f(3, 9, 38, 21, 'pine', 1);
    for (const [y, lo, hi] of [[25, 0, 2], [18, 1, 3], [11, 2, 4]] as const) for (let x = (y % 2 ? 2 : 6) + 2; x <= 42; x += 8) g.e(x, y + ((x * 7) % 3), 6, 5.4, 'pine', lo, hi);
    for (let i = 0; i < 26; i++) { const [x, y] = [4 + roll(35), 7 + roll(20)]; g.f(x, y, 2, 1, s === 'autumn' && i % 2 === 0 ? 'rust' : 'pine', y < 15 ? 5 : 3); }
    if (s === 'winter') for (const [x, w] of [[3, 12], [17, 13], [31, 10]] as const) g.e(x + w / 2, 7.5, w / 2 + 1, 2.4, 'bone', 4, 5);
  })),
  ...seasons('berry-bush', (s) => piece(36, 28, (g) => {
    for (const p of [[[16, 25], [10, 12], [3, 14]], [[17, 25], [16, 8], [9, 4]], [[18, 25], [23, 8], [30, 7]], [[19, 25], [27, 15], [33, 19]], [[17, 25], [20, 12], [18, 3]]] as Point[][]) g.c(p, 1.3, 'plum', 3);
    if (s !== 'winter') crown(g, 18, 15, 14, 9.5, 'leaf', 33, s === 'autumn' ? 1 : 0);
    if (s === 'spring') for (const [x, y] of [[9, 12], [17, 8], [26, 13], [21, 18]] as const) g.e(x, y, 2, 1.8, 'bone', 4, 5);
    if (s === 'summer' || s === 'autumn') for (const [x, y] of [[8, 14], [13, 9], [20, 12], [27, 11], [15, 18], [24, 19]] as const) g.e(x, y, 2.4, 2.4, 'plum', 2, 5);
  })),
  mushroom: piece(28, 18, (g) => void [[9, 10, 6], [20, 12, 4], [3, 14, 2.4]].forEach(([x, y, r]) => (g.b(x! - r! * 0.3, y!, r! * 0.7, 16 - y!, 'bone', 4), g.over((g) => g.p([[x! - r!, y! + 1], [x! - r! * 0.6, y! - r! * 0.7], [x! + r! * 0.5, y! - r! * 0.8], [x! + r!, y! + 1]], 'rust', 4)), g.d('bone', 5, [x! - 1, y! - 2])))),
  herbs: piece(30, 24, (g) => (grass(g, 'leaf', [[7, 12, -3], [12, 17, -1], [17, 15, 2], [22, 11, 4]], 22, 4), void [[4, 9], [11, 4], [19, 6], [26, 10]].forEach(([x, y]) => g.e(x!, y!, 2.6, 2.2, 'bone', 4, 5).d('lamp', 4, [x! - 0.5, y! - 0.5])))),
  ...seasons('nettle', (s) => piece(38, 34, (g) => {
    // In winter the stalks stay, dry, with a few leaves that hang and frost on top.
    if (s === 'winter') {
      for (const [x, top, lean] of [[8, 16, -3], [13, 9, -1], [19, 5, 1], [25, 10, 2], [30, 17, 4]] as const) {
        g.c([[x - lean * 0.4, 31], [x, (top + 31) / 2], [x + lean, top]], 1.3, 'straw', 2);
        for (let y = top + 3, m = 1; y < 27; y += 5, m = -m) g.over((g) => g.p([[x + lean * 0.5, y], [x + lean * 0.5 + m * 4, y + 1], [x + lean * 0.5 + m * 4.4, y + 5], [x + lean * 0.5 + m * 1.6, y + 2.6]], 'wood', m > 0 ? 3 : 4));
        g.d('bone', 5, [x + lean, top - 1], [x + lean - 1, top]);
      }
      return void g.e(11, 30.5, 6, 1.8, 'bone', 4, 5).e(25, 31, 7, 1.6, 'bone', 4, 5);
    }
    // Stems in a clump, the nearest last: pairs of toothed leaves that hang, smaller towards the top, and the pale strings of its flowers.
    const ramp: Ramp = s === 'autumn' ? 'straw' : 'leaf';
    for (const [x, h, tone] of (s === 'spring' ? [[14, 15, 2], [25, 16, 2], [8, 11, 3], [30, 11, 3], [19, 13, 3]] : [[13, 26, 1.6], [26, 25, 1.6], [7, 19, 2.4], [32, 18, 2.4], [19, 23, 3]]) as [number, number, number][]) {
      g.l(x, 31, x, 31 - h, 1.6, ramp, tone - 1);
      for (let y = 27 - (x % 3) * 1.6, n = 0; y > 34 - h; y -= 5.4, n++) {
        const k = (x < 9 || x > 29 ? 0.72 : 1) - (n * 5) / (h * 1.7);
        if (n && s === 'summer') g.c([[x - 1, y + 1], [x - 3, y + 4]], 1, 'straw', 4).c([[x + 1, y + 1], [x + 3, y + 4]], 1, 'straw', 4);
        for (const m of [1, -1]) g.over((g) => g.p([[x, y], [x + m * 3 * k, y - 2.6 * k], [x + m * 7 * k, y - 1 * k], [x + m * 8.4 * k, y + 2.4 * k], [x + m * 6 * k, y + 1.6 * k], [x + m * 5 * k, y + 3.2 * k], [x + m * 3 * k, y + 1.4 * k]], ramp, tone + (m < 0 ? 1 : 0)));
      }
      g.over((g) => g.p([[x, 33 - h], [x - 3, 31 - h], [x - 1.6, 28 - h], [x, 30 - h], [x + 1.6, 28 - h], [x + 3, 31 - h]], ramp, tone + 1.4));
    }
  })),
  'wild-wheat': piece(36, 32, (g) => void g.at(1, 2, 0, 1, (g) => (grass(g, 'straw', [[5, 12, -3], [10, 10, 3], [20, 13, -2], [25, 11, 3]], 28, 2), void [[3, 9, 5], [9, 5, 10], [16, 7, 15], [20, 4, 20], [27, 8, 24], [31, 12, 28]].forEach(([x, y, foot]) => g.c([[foot!, 28], [x! + (foot! - x!) * 0.3, 18], [x!, y!]], 1, 'straw', 3).e(x!, y!, 1.9, 3.8, 'straw', 3, 5))))),
  heather: piece(34, 22, (g) => (crown(g, 17, 13, 14, 7, 'pine', 41, 0), void [[6, 11], [10, 7], [14, 10], [18, 5], [22, 9], [27, 8], [29, 13], [12, 14], [24, 14]].forEach(([x, y]) => g.e(x!, y!, 2, 2.6, 'plum', 3, 5)))),
  ...seasons('reeds', (s) => piece(34, 38, (g) => { const r: Ramp = s === 'winter' || s === 'autumn' ? 'straw' : 'leaf'; grass(g, r, [[6, 24, -3], [11, 30, -2], [15, 26, 1], [20, 32, 1], [25, 28, 3], [29, 20, 4]], 36, 3); for (const [x, y] of [[9, 7], [21, 4], [27, 9]] as const) g.l(x, y + 8, x, 36, 1, r, 3).over((g) => g.l(x, y, x, y + 7, 3, 'wood', 3)); })),
  ...seasons('tall-grass', (s) => piece(32, 24, (g) => grass(g, s === 'autumn' || s === 'winter' ? 'straw' : 'leaf', [[4, 10, -3], [8, 15, -2], [12, 12, 1], [15, 18, -1], [19, 14, 2], [23, 17, 1], [27, 11, 3]], 22, s === 'spring' ? 4 : 3))),
  ...seasons('flax-patch', (s) => piece(36, 26, (g) => void g.at(1, 0, 0, 1, (g) => { const stem: Ramp = s === 'winter' ? 'straw' : 'leaf'; grass(g, stem, [[7, 10, -2], [14, 12, 2], [22, 11, -2], [27, 9, 3]], 24, 2); for (const [x, y] of [[5, 9], [9, 6], [16, 8], [20, 5], [26, 8], [30, 11]] as const) g.c([[x + (17 - x) * 0.15, 24], [x, 16], [x, y]], 1, stem, 3); if (s !== 'winter') for (const [x, y] of [[5, 9], [9, 6], [16, 8], [20, 5], [26, 8], [30, 11]] as const) g.e(x, y, 2.4, 2, s === 'autumn' ? 'wood' : 'woad', 3, 5); }))),
  'feral-crops': piece(34, 26, (g) => (g.p([[2, 18], [32, 16], [33, 20], [3, 23]], 'wood', 2, 0), void [[7, 15, 5], [17, 13, 6], [27, 14, 5]].forEach(([x, y, r]) => (g.e(x!, y!, r!, r! * 0.8, 'leaf', 1, 4), g.p([[x! - r! - 2, y! + 1], [x! - r! * 0.4, y! - 1], [x! - 1, y! + 4]], 'leaf', 4).p([[x! + r! + 2, y!], [x! + r! * 0.4, y! - 1], [x! + 1, y! + 4]], 'leaf', 3))), g.l(23, 20, 24, 5, 1.4, 'leaf', 3).e(24, 4, 2, 2, 'lamp', 4, 5))),
  cactus: piece(36, 36, (g) => void ([[17, 23, 7, 9], [9, 15, 5.4, 7], [25, 13, 6, 7.5], [17, 9, 5, 6.5], [31, 22, 4, 5]].forEach(([x, y, a, b]) => g.over((g) => g.e(x!, y!, a!, b!, 'leaf', 2, 4))), g.d('bone', 5, [15, 20], [19, 24], [14, 26], [8, 13], [10, 17], [24, 10], [27, 15], [16, 7], [18, 11], [31, 20]), g.e(17, 3, 1.8, 2, 'rust', 3, 5), g.e(25, 5.4, 1.8, 2, 'rust', 3, 5), g.e(7, 8.4, 1.6, 1.8, 'rust', 3, 5))),
  'dry-scrub': piece(34, 26, (g) => void ([[5, 9], [10, 4], [17, 7], [24, 3], [30, 9]].forEach(([x, y]) => g.l(17, 24, x!, y!, 1.8, 'straw', 2, 1)), g.l(10, 15, 4, 15, 1, 'straw', 3).l(23, 12, 30, 15, 1, 'straw', 3), [[5, 8], [10, 3], [3, 14], [24, 3], [30, 8], [31, 15], [17, 6]].forEach(([x, y]) => g.e(x!, y!, 2.6, 1.6, 'straw', 3, 4)))),
  'wild-hive': piece(32, 34, (g) => void (g.l(2, 5, 30, 8, 3.4, 'wood', 2), g.over((g) => g.e(16, 18, 9, 11, 'lamp', 1, 4)), [13, 17, 21].forEach((y) => g.f(8, y, 16, 1, 'lamp', 1)), g.e(18, 24, 2.4, 2, 'coal', 0, 1), g.d('lamp', 5, [26, 15], [4, 22], [28, 25], [25, 29]).d('coal', 1, [27, 15], [5, 22], [29, 25], [26, 29])), [17, 31, 9, 2.4]),
};

// ---- Stones, ores, shores --------------------------------------------------------------------------------------------------
const rock = (ramp: Ramp = 'stone', tone = 3): Draw => (g) => void (stone(g, 15, 6, 19, 20, ramp, tone - 0.01), stone(g, 3, 10, 21, 18, ramp, tone), stone(g, 20, 17, 13, 11, ramp, tone));
/** Ore in its rock: `mark` on the lit side, `deep` in the shade. */
const ore = (ramp: Ramp, mark: (g: Pic, x: number, y: number, k: number) => void, base: Ramp = 'stone', tone = 2): Piece => piece(36, 32, (g) => (rock(base, tone)(g), ([[7, 15], [14, 20], [22, 11], [25, 20], [11, 24], [18, 14]] as const).forEach(([x, y], i) => mark(g, x, y, i))));
const nugget = (ramp: Ramp) => (g: Pic, x: number, y: number, i: number): void => void g.over((g) => g.p([[x - 2.5, y + 1], [x - 1, y - 2], [x + 2, y - 2.4], [x + 3, y + 1], [x, y + 2.6]], ramp, 4 - (i % 2)), false).d(ramp, 5, [x - 1, y - 2]);
const STONES: Scenery = {
  boulder: piece(36, 32, rock('stone', 3)),
  'boulder~1': piece(38, 30, (g) => void (stone(g, 4, 5, 29, 22, 'stone', 3), g.p([[9, 11], [15, 7], [20, 8], [14, 13]], 'pine', 4, 0), g.d('pine', 5, [12, 9], [16, 8]))),
  'boulder~2': piece(34, 30, (g) => void (stone(g, 13, 4, 17, 23, 'stone', 3), stone(g, 3, 15, 15, 12, 'stone', 3))),
  pebbles: piece(30, 16, (g) => void (stone(g, 3, 5, 9, 7, 'stone', 4), stone(g, 14, 3, 7, 5, 'stone', 3), stone(g, 19, 8, 8, 6, 'bone', 3))),
  'ore-clay': piece(36, 26, (g) => void (g.e(17, 16, 15, 8.5, 'rust', 1, 3), g.e(12, 11, 8, 5.5, 'rust', 2, 4), g.p([[16, 13], [25, 9], [31, 15], [28, 21], [18, 20]], 'rust', 4, 0), g.f(18, 15, 9, 1, 'rust', 2).f(19, 18, 8, 1, 'rust', 2), g.d('bone', 5, [20, 13], [21, 12]))),
  'ore-flint': ore('coal', (g, x, y, i) => void g.over((g) => g.e(x, y, 3.2 - (i % 2), 2.2, 'coal', 2, 4)).d('steel', 5, [x - 1, y - 1]), 'bone', 3),
  'ore-coal': piece(36, 32, (g) => void (rock('stone', 3)(g), coal(g, 11, 4, 14, 9), coal(g, 3, 13, 14, 11), coal(g, 19, 15, 13, 11))),
  'ore-copper': ore('rust', (g, x, y, i) => nugget(i % 3 === 1 ? 'verdi' : 'rust')(g, x, y, i)),
  'ore-galena': ore('steel', (g, x, y, i) => void g.over((g) => g.b(x - 2, y - 2, 5 - (i % 2), 5 - (i % 2), 'steel', 4)).d('steel', 5, [x - 2, y - 2], [x - 1, y - 2]), 'coal', 3),
  'ore-iron': ore('rust', (g, x, y, i) => void g.p([[x - 4, y + 1], [x - 1, y - 1.6], [x + 4, y - 1], [x + 3, y + 1.4], [x - 2, y + 2]], 'rust', 3 + (i % 2), 0), 'rust', 1.6),
  'ore-tin': ore('wood', (g, x, y) => void g.over((g) => g.p([[x - 2, y + 2], [x - 1, y - 3], [x + 2, y - 2], [x + 2, y + 2]], 'wood', 3)).d('steel', 5, [x - 1, y - 2], [x, y - 1])),
  'ore-quartz': piece(36, 34, (g) => {
    rock('stone', 2)(g);
    for (const [x, y, w, h] of [[8, 8, 5, 13], [13, 3, 6, 18], [20, 6, 5, 15], [25, 12, 4, 10], [5, 15, 4, 8]] as const) g.over((g) => g.p([[x, y + 4], [x + w / 2, y], [x + w, y + 4], [x + w, y + h], [x, y + h]], 'woad', 4, 0).p([[x, y + 4], [x + w / 2, y], [x + w / 2, y + h], [x, y + h]], 'bone', 5, 0));
  }),
  'ore-silver': ore('steel', (g, x, y, i) => void g.c([[x - 3, y + 2], [x, y], [x + 1, y - 3]], 1.6, 'steel', 5).c([[x, y], [x + 3, y + 1 - (i % 2)]], 1.4, 'bone', 5), 'coal', 2),
  'limestone-face': piece(38, 34, (g) => void (g.p([[2, 12], [10, 4], [30, 4], [36, 13], [35, 31], [3, 31]], 'bone', 3, 0), g.p([[2, 12], [10, 4], [30, 4], [34, 10], [20, 13]], 'bone', 5, 0), g.p([[25, 12], [36, 12], [35, 31], [24, 31]], 'bone', 2, 0), [17, 22, 26].forEach((y) => g.f(3, y, 32, 1, 'bone', 1)), g.f(11, 13, 1, 4, 'bone', 1).f(19, 18, 1, 4, 'bone', 1).f(28, 18, 1, 4, 'bone', 1).f(9, 23, 1, 3, 'bone', 1))),
  'pyrite-vein': ore('straw', (g, x, y, i) => void g.over((g) => g.b(x - 2, y - 2, 4.9 - (i % 2), 4.9 - (i % 2), 'straw', 4)).d('straw', 5, [x - 2, y - 2], [x - 1, y - 2], [x - 2, y - 1]), 'stone', 2),
  'sand-bank': piece(38, 20, (g) => void (g.p([[2, 17], [8, 9], [18, 5], [27, 8], [36, 16]], 'straw', 4, 0), g.p([[18, 5], [27, 8], [36, 16], [22, 17]], 'straw', 3, 0), g.c([[7, 13], [13, 11], [19, 13]], 1, 'straw', 2).c([[15, 9], [21, 8], [25, 10]], 1, 'straw', 2).d('straw', 5, [12, 9], [17, 7]))),
  'salt-pan': piece(36, 20, (g) => void (g.p([[3, 12], [10, 5], [25, 4], [33, 10], [28, 17], [9, 17]], 'bone', 4), g.c([[9, 6], [14, 11], [12, 16]], 1, 'bone', 2).c([[14, 11], [22, 10], [26, 5]], 1, 'bone', 2).c([[22, 10], [25, 16]], 1, 'bone', 2), g.d('bone', 5, [11, 8], [18, 7], [19, 14], [28, 11]), g.over((g) => g.p([[17, 7], [20, 2], [23, 7]], 'bone', 5))), false),
  'cellar-wall': piece(32, 30, (g) => void ([[16, 24, 13, 3], [8, 18, 6, 4], [21, 15, 8, 5], [13, 10, 5, 4], [25, 22, 5, 3]].forEach(([x, y, a, b]) => g.e(x!, y!, a!, b!, 'bone', 3, 4)), g.p([[6, 21], [8, 12], [10, 20]], 'bone', 5).p([[11, 17], [14, 4], [16, 17]], 'bone', 5).p([[18, 19], [21, 8], [24, 18]], 'bone', 5).p([[24, 24], [27, 15], [29, 23]], 'bone', 5), g.f(9, 22, 5, 1, 'bone', 2).f(19, 21, 6, 1, 'bone', 2)), false),
  driftwood: piece(40, 20, (g) => void (g.over((g) => g.l(3, 15, 34, 10, 5, 'bone', 3, 3)), g.l(8, 13, 22, 11, 1, 'bone', 1), g.over((g) => g.l(26, 11, 36, 3, 2.6, 'bone', 3, 1.4)), g.over((g) => g.l(14, 13, 10, 6, 2.4, 'bone', 4, 1.4)))),
  shells: piece(28, 14, (g) => void (g.over((g) => g.p([[4, 10], [2, 6], [5, 3], [9, 3], [12, 6], [10, 10]], 'bone', 5).l(7, 4, 7, 9, 1, 'bone', 3)), g.over((g) => g.p([[15, 8], [20, 3], [25, 6], [23, 9]], 'flesh', 4).l(18, 8, 21, 4, 1, 'flesh', 3)), g.d('bone', 5, [13, 12], [14, 12])), false),
  'fishing-spot': piece(36, 24, (g) => void (g.o(18, 13, 14, 7, 1.2, 'woad', 5, 200, 330).o(18, 13, 14, 7, 1.2, 'woad', 4, 20, 150).o(18, 13, 8, 4, 1, 'woad', 5, 10, 170).o(18, 13, 8, 4, 1, 'woad', 5, 190, 330), g.p([[16, 13], [18, 8], [20, 10], [20, 13]], 'steel', 4, 0)), false),
  stalagmite: piece(34, 38, (g) => void [[14, 3, 11, 33], [5, 15, 8, 21], [24, 18, 7, 18]].forEach(([x, y, w, h]) => g.over((g) => g.p([[x!, y! + h!], [x! + w! * 0.4, y!], [x! + w! * 0.6, y!], [x! + w!, y! + h!]], 'stone', 3).p([[x! + w! * 0.55, y! + 3], [x! + w! * 0.62, y! + 3], [x! + w!, y! + h!], [x! + w! * 0.6, y! + h!]], 'stone', 2, 0).f(x! + w! * 0.25, y! + h! * 0.5, w! * 0.4, 1, 'stone', 4).f(x! + w! * 0.15, y! + h! * 0.72, w! * 0.5, 1, 'stone', 4)))),
};

// ---- Houses ------------------------------------------------------------------------------------------------------------------
/** Brick, in courses that go on in the next tile. */
export const bricks = (g: Pic, x: number, y: number, w: number, h: number, ramp: Ramp, tone: number, seed = 1): void => {
  g.f(x, y, w, h, ramp, tone - 1);
  const roll = dice(seed);
  for (let j = 0; j * 4 < h; j++) {
    for (let i = -1; i * 8 < w; i++) {
      const [bx, by] = [x + i * 8 + (j % 2 ? 4 : 0), y + j * 4];
      const [from, to] = [Math.max(bx, x), Math.min(bx + 7, x + w)];
      if (to <= from) continue;
      const t = tone + [0, 0, 0, 1, 0, -0.6][roll(6)]!;
      g.f(from, by, to - from, Math.min(3, y + h - by), ramp, t);
      if (to - from > 3 && roll(3) === 0) g.f(from, by, to - from, 1, ramp, t + 1);
    }
  }
};
const WALL = (seed: number): Draw => (g) => {
  bricks(g, 0, 2, 32, 24, 'rust', 2, seed);
  // The shadow of the eave, and a foot of stone.
  g.f(0, 0, 32, 2, 'wood', 1).tone(0, 2, 32, 4, -1);
  g.f(0, 26, 32, 6, 'stone', 2).f(0, 26, 32, 1, 'stone', 4).f(0, 31, 32, 1, 'stone', 0).f(7 + (seed % 3) * 4, 27, 1, 4, 'stone', 1).f(21 + (seed % 2) * 3, 27, 1, 4, 'stone', 1);
};
const pane = (g: Pic, broken = false): void => {
  g.over((g) => g.b(7, 6, 18, 16, 'bone', 3));
  g.f(9, 8, 14, 12, 'woad', 1).p([[9, 8], [17, 8], [9, 18]], 'woad', 3, 0).p([[18, 20], [23, 13], [23, 20]], 'woad', 2, 0);
  if (broken) g.p([[10, 20], [13, 11], [15, 15], [18, 9], [21, 20]], 'coal', 0, 0);
  g.f(15.5, 8, 1, 12, 'bone', 3).f(9, 13, 14, 1, 'bone', 3);
  g.over((g) => g.b(5, 22, 22, 3, 'stone', 4));
};
const porch = (open: boolean, side = false): Draw => (g) => {
  const at = (x: number, y: number, w: number, h: number): [number, number, number, number] => (side ? [y, x, h, w] : [x, y, w, h]);
  for (let y = 15; y < 19; y++) for (let x = 4; x < 29; x++) g.set(...(side ? ([y, x] as const) : ([x, y] as const)), 1);
  g.over((g) => {
    g.b(...at(3, 0, 26, 15), 'verdi', 3);
    for (const x of [9, 15, 21]) g.f(...at(x, 4, 1, 10), 'verdi', 2).f(...at(x + 1, 4, 1, 10), 'verdi', 4);
  });
  g.f(...at(3, 0, 26, 3), 'stone', 4).f(...at(3, 3, 26, 1), 'stone', 1);
  if (open) g.f(...at(8, 0, 16, 3), 'lamp', 4).f(...at(8, 3, 16, 1), 'coal', 0);
};
const HOUSES: Scenery = {
  'house-wall': tile(WALL(1)),
  'house-wall~1': tile((g) => (WALL(4)(g), g.p([[3, 26], [5, 15], [8, 19], [10, 12], [13, 20], [15, 26]], 'pine', 3, 0), void g.d('pine', 5, [6, 17], [10, 14], [12, 21], [5, 22], [9, 20]))),
  'house-wall~2': tile(WALL(9)),
  ...Object.fromEntries([3, 4, 5, 6].map((n) => [`house-wall~${n}`, tile(WALL(n % 2 ? 1 : 9))])),
  // A coping of stone, the same on both sides: two walls in a row are one.
  'house-wall.top': tile((g) => void (g.f(0, 0, 32, 32, 'stone', 3), [0, 16].forEach((y) => g.f(0, y, 32, 1, 'stone', 4).f(0, y + 15, 32, 1, 'stone', 2)), g.f(5, 5, 7, 1, 'stone', 2).f(19, 9, 6, 1, 'stone', 4).f(9, 24, 8, 1, 'stone', 2).f(22, 21, 5, 1, 'stone', 4))),
  window: tile((g) => (WALL(2)(g), pane(g))),
  'window~1': tile((g) => (WALL(6)(g), pane(g, true))),
  'window~2': tile((g) => (WALL(7)(g), pane(g, true), g.over((g) => g.at(16, 12, -12, 1, (g) => g.b(-12, -2.4, 24, 5, 'wood', 3))), void g.over((g) => g.at(16, 18, 6, 1, (g) => g.b(-12, -2, 24, 4, 'wood', 4))))),
  'window.top': tile((g) => void (g.f(0, 0, 32, 32, 'stone', 3), g.f(0, 0, 32, 1, 'stone', 4).f(0, 31, 32, 1, 'stone', 2), g.f(9, 3, 14, 26, 'bone', 2).f(10, 4, 12, 24, 'bone', 4).f(14, 4, 4, 24, 'woad', 2).f(14, 4, 1, 24, 'woad', 5))),
  'door-closed': tile((g) => void (WALL(3)(g), g.over((g) => g.b(5, 3, 22, 29, 'stone', 3)), g.b(7, 5, 18, 27, 'verdi', 2), g.b(9, 7, 6, 9, 'verdi', 1).b(17, 7, 6, 9, 'verdi', 1).b(9, 19, 6, 11, 'verdi', 1).b(17, 19, 6, 11, 'verdi', 1), g.over((g) => g.e(22, 18, 1.6, 1.6, 'lamp', 3, 5)), g.f(7, 31, 18, 1, 'coal', 0))),
  'door-open': tile((g) => void (g.b(0, 2, 5, 30, 'stone', 3).b(27, 2, 5, 30, 'stone', 3), g.p([[5, 4], [10, 7], [10, 32], [5, 32]], 'verdi', 3).f(7, 9, 1, 8, 'verdi', 1).f(7, 20, 1, 9, 'verdi', 1), g.f(0, 0, 32, 2, 'wood', 1).f(5, 30, 22, 2, 'stone', 2))),
  // Under the roof, from another street: the porch over it, and its step. The side one looks left.
  'door-closed.back': tile(porch(false)), 'door-open.back': tile(porch(true)), 'door-closed.side': tile(porch(false, true)), 'door-open.side': tile(porch(true, true)),
  'stair-down': tile((g) => void (g.b(1, 1, 30, 30, 'stone', 2), [0, 1, 2, 3, 4].forEach((i) => g.f(4, 3 + i * 5.4, 24, 5, 'stone', 4 - i).f(4, 3 + i * 5.4, 24, 1, 'stone', 5 - i)))),
  'stair-up': tile((g) => void (g.b(1, 1, 30, 30, 'stone', 2), [0, 1, 2, 3, 4].forEach((i) => g.f(4, 3 + i * 5.4, 24, 5, 'stone', i * 0.8 + 1.4).f(4, 3 + i * 5.4, 24, 1, 'stone', i * 0.8 + 2.4)))),
  'steps-down': tile((g) => void (g.b(3, 1, 26, 30, 'wood', 1), [0, 1, 2, 3, 4, 5].forEach((i) => g.f(5, 3 + i * 4.6, 22, 3.4, 'wood', 4 - i * 0.8).f(5, 3 + i * 4.6, 22, 1, 'wood', 5 - i * 0.8)))),
  'steps-up': piece(32, 40, (g) => void (g.b(3, 4, 26, 35, 'wood', 1), [0, 1, 2, 3, 4, 5].forEach((i) => g.f(5, 6 + i * 5.4, 22, 4, 'wood', 2.4 + i * 0.4).f(5, 6 + i * 5.4, 22, 1, 'wood', 3.6 + i * 0.4)), g.over((g) => g.l(4, 2, 4, 39, 3, 'wood', 4)).over((g) => g.l(28, 2, 28, 39, 3, 'wood', 3))), false),
};

// ---- Left behind --------------------------------------------------------------------------------------------------------------
/** A cupboard, seen from the front with its top. */
export const cabinet = (g: Pic, x: number, y: number, w: number, h: number, ramp: Ramp, tone: number, front: Draw, deep = 5): Pic =>
  g.over((g) => (g.b(x, y, w, deep, ramp, tone + 1).b(x, y + deep, w, h - deep, ramp, tone).f(x + w - 3, y + deep + 1, 2, h - deep - 2, ramp, tone - 1), front(g)));
export const tyre = (g: Pic, x: number, r: number, turn = 0, hub: Ramp = 'steel'): Pic => g.over((g) => g.e(x, -r, r, r, 'coal', 1, 3)).over((g) => g.e(x, -r, r * 0.5, r * 0.5, hub, 2, 5)).at(x, -r, turn * 30, 1, (g) => g.l(-r * 0.4, 0, r * 0.4, 0, 1, hub, 1));
/** A car from the side, at the scale of the pickup that still runs. 0,0 is the ground under its middle. */
const car = (g: Pic, ramp: Ramp, tone: number, glass: [Ramp, number, number]): void => {
  g.over((g) => g.p([[-43, -11], [-43, -25], [-37, -28], [-25, -30], [-14, -43], [11, -43], [23, -30], [38, -27], [43, -21], [43, -11]], ramp, tone));
  const [pane, dark, light] = glass;
  g.p([[-20, -30], [-12, -40], [-3, -40], [-3, -30]], pane, dark, 0).p([[0, -30], [0, -40], [10, -40], [19, -30]], pane, dark, 0);
  g.p([[-18, -30], [-11, -40], [-7, -40], [-12, -30]], pane, light, 0).p([[1, -30], [1, -36], [5, -40], [8, -40]], pane, light, 0);
  g.f(-1, -29, 1, 16, ramp, tone - 2).f(21, -28, 1, 14, ramp, tone - 2).f(-22, -28, 1, 10, ramp, tone - 2).f(2, -26, 5, 1, ramp, tone - 2).f(-19, -26, 5, 1, ramp, tone - 2).f(-43, -15, 86, 4, 'coal', 2);
};
const LEFT: Scenery = {
  rubble: piece(38, 30, (g) => void (g.p([[2, 27], [7, 15], [17, 7], [27, 11], [36, 26]], 'stone', 2, 0), stone(g, 5, 15, 12, 10, 'stone', 4), stone(g, 20, 13, 13, 12, 'stone', 3), g.over((g) => g.at(17, 10, -24, 1, (g) => g.b(-6, -3, 12, 6, 'rust', 3).f(-6, 0, 12, 1, 'rust', 1))), g.over((g) => g.at(27, 23, 14, 1, (g) => g.b(-5, -2.5, 9, 5, 'rust', 4))), g.over((g) => g.l(10, 20, 21, 1, 2, 'rust', 3)))),
  'rubble~1': piece(36, 26, (g) => void (stone(g, 3, 10, 15, 13, 'stone', 3), stone(g, 17, 6, 16, 17, 'stone', 4), g.over((g) => g.at(12, 20, 10, 1, (g) => g.b(-6, -2.5, 11, 5, 'rust', 3).f(-6, 0, 11, 1, 'rust', 1))), g.p([[20, 12], [26, 9], [28, 13]], 'pine', 4, 0))),
  'scrap-heap': piece(40, 32, (g) => void (g.p([[2, 29], [8, 17], [20, 11], [32, 16], [38, 29]], 'coal', 2, 0), g.over((g) => g.at(13, 19, -18, 1, (g) => g.b(-9, -4, 18, 9, 'rust', 3))), g.over((g) => g.at(27, 17, 22, 1, (g) => g.b(-8, -5, 16, 10, 'steel', 3).f(-6, -3, 6, 1, 'steel', 5))), g.over((g) => g.o(20, 24, 5, 5, 3, 'coal', 4)), g.over((g) => g.l(31, 28, 35, 3, 2.6, 'steel', 4)), g.over((g) => g.p([[6, 29], [8, 23], [14, 24], [13, 29]], 'lamp', 2)))),
  'car-end': piece(4, 4, () => {}, false),
  'car-wreck': piece(94, 56, (g) => void g.at(47, 52, 0, 1, (g) => {
    car(g, 'rust', 3, ['coal', 0, 1]);
    // Its bonnet open, one wheel gone, the others flat; the grass has found the seats.
    g.over((g) => g.at(24, -29, -34, 1, (g) => g.b(0, -3, 20, 3, 'rust', 3))).p([[23, -28], [38, -27], [40, -23], [24, -22]], 'coal', 0, 0);
    g.p([[-40, -25], [-28, -28], [-24, -21], [-38, -19]], 'wood', 2, 0).p([[4, -24], [15, -25], [17, -18], [7, -17]], 'wood', 2, 0).p([[-9, -43], [2, -43], [0, -41], [-7, -41]], 'wood', 2, 0);
    g.p([[-43, -19], [-40, -20], [-39, -15], [-43, -15]], 'flesh', 2, 0);
    g.over((g) => g.e(-27, -7, 10, 7, 'coal', 1, 3)).over((g) => g.e(-27, -8, 4.4, 4.4, 'steel', 1, 3));
    g.p([[17, -12], [18, -18], [22, -21], [32, -21], [36, -18], [37, -12]], 'coal', 0, 0).over((g) => g.b(21, -9, 11, 5, 'stone', 3).b(19, -4, 15, 4, 'stone', 4));
    g.p([[-14, -30], [-11, -38], [-9, -31], [-6, -37], [-5, -30]], 'leaf', 4, 0).p([[-3, 0], [0, -13], [3, -4], [7, -16], [9, -3], [13, -9], [14, 0]], 'leaf', 3, 0).p([[-41, 0], [-39, -8], [-37, 0]], 'leaf', 4, 0);
  })),
  'electric-car': piece(94, 52, (g) => void g.at(47, 48, 0, 1, (g) => {
    car(g, 'steel', 4, ['woad', 1, 4]);
    g.f(-43, -19, 86, 1, 'woad', 4).over((g) => g.b(37, -25, 6, 4, 'lamp', 5)).over((g) => g.b(-45, -25, 4, 5, 'flesh', 3));
    tyre(g, -27, 9).over((g) => tyre(g, 27, 9));
    // Still plugged in.
    g.over((g) => g.b(-36, -26, 7, 6, 'coal', 2)).d('lamp', 5, [-33, -24]).over((g) => g.c([[-33, -22], [-36, -12], [-44, -4], [-36, -1], [-20, -1]], 2, 'lamp', 3));
  })),
  'lamp-post': piece(34, 74, (g) => void (g.over((g) => g.l(12, 71, 12, 9, 3, 'steel', 3)), g.over((g) => g.c([[12, 11], [13, 5], [20, 4], [26, 6]], 2.4, 'steel', 3)), g.over((g) => g.p([[21, 6], [30, 6], [32, 10], [20, 10]], 'steel', 4)).f(22, 10, 8, 1, 'coal', 1), g.over((g) => g.p([[8, 71], [9, 62], [15, 62], [16, 71]], 'steel', 3)), g.f(10, 34, 4, 6, 'bone', 3)), [14, 71, 7, 2.4]),
  barrel: piece(30, 36, (g) => void (g.over((g) => g.l(15, 7, 15, 32, 20, 'woad', 3).e(15, 32, 10, 3, 'woad', 2, 3)), g.f(5, 14, 20, 2, 'woad', 4).f(5, 16, 20, 1, 'woad', 1).f(5, 24, 20, 2, 'woad', 4).f(5, 26, 20, 1, 'woad', 1), g.e(15, 7, 10, 3.4, 'woad', 4, 5).e(15, 7, 7.6, 2.2, 'woad', 2, 3), g.p([[6, 18], [10, 17], [9, 23], [6, 22]], 'rust', 3, 0).p([[19, 28], [24, 27], [23, 32], [18, 33]], 'rust', 2, 0))),
  'old-mast': piece(36, 78, (g) => void (mast(g, 18, 5, 74, 15, 'rust', 3), g.over((g) => g.l(5, 12, 31, 7, 2, 'rust', 4)), g.c([[18, 20], [26, 30], [24, 42]], 1, 'coal', 4)), [20, 74, 13, 3]),
  'fallen-pole': piece(62, 26, (g) => void (g.over((g) => g.l(3, 20, 58, 12, 6, 'wood', 3, 4)), g.over((g) => g.l(44, 3, 51, 24, 3, 'wood', 4)), g.over((g) => g.e(44, 3.6, 2, 2.4, 'bone', 3, 5)).over((g) => g.e(51, 22, 2, 2.4, 'bone', 3, 5)), g.c([[45, 4], [36, 7], [30, 19], [14, 23], [4, 24]], 1.2, 'coal', 4))),
  'kitchen-cupboard': piece(34, 40, (g) => void cabinet(g, 3, 4, 28, 32, 'bone', 3, (g) => g.b(5, 11, 11, 11, 'bone', 3).b(18, 11, 11, 11, 'bone', 3).b(5, 24, 24, 10, 'bone', 3).f(14, 16, 1, 3, 'rust', 3).f(19, 16, 1, 3, 'rust', 3).f(14, 28, 6, 1, 'rust', 3))),
  'office-desk': piece(40, 34, (g) => void (g.over((g) => g.b(3, 9, 34, 9, 'wood', 4)), g.over((g) => g.b(4, 18, 12, 13, 'wood', 3).b(6, 20, 8, 4, 'wood', 3).b(6, 25, 8, 4, 'wood', 3)), g.over((g) => g.b(33, 18, 3, 13, 'wood', 3)), g.over((g) => g.b(18, 2, 13, 10, 'coal', 3).f(20, 4, 9, 6, 'coal', 1).f(20, 4, 4, 1, 'coal', 4)), g.b(7, 10, 8, 5, 'bone', 4))),
  'medicine-cabinet': piece(30, 36, (g) => void cabinet(g, 4, 5, 22, 26, 'bone', 4, (g) => g.b(6, 12, 18, 17, 'bone', 4).f(13.5, 15, 3, 9, 'leaf', 3).f(10.5, 18, 9, 3, 'leaf', 3).f(21, 19, 1, 4, 'steel', 2), 4)),
  'attic-trunk': piece(36, 28, (g) => void (g.over((g) => g.p([[4, 13], [7, 5], [29, 5], [32, 13]], 'wood', 4)), g.over((g) => g.b(4, 13, 28, 12, 'wood', 3)), g.f(9, 6, 2, 19, 'rust', 4).f(25, 6, 2, 19, 'rust', 4), g.over((g) => g.b(16, 11, 5, 6, 'lamp', 4)).d('coal', 0, [18, 14]), g.d('lamp', 5, [5, 23], [30, 23], [5, 14], [30, 14]))),
  'uniform-locker': piece(30, 44, (g) => void cabinet(g, 4, 3, 22, 38, 'leaf', 3, (g) => (g.b(6, 9, 18, 30, 'leaf', 3), [13, 15, 17].forEach((y) => g.f(10, y, 10, 1, 'leaf', 1)), void g.over((g) => g.o(20, 24, 2, 2, 1.2, 'steel', 5, 180, 360).b(18, 24, 5, 4, 'lamp', 4))))),
  'street-cabinet': piece(34, 36, (g) => void cabinet(g, 3, 4, 28, 28, 'steel', 3, (g) => (g.f(16.5, 10, 1, 20, 'steel', 1), [13, 15, 17].forEach((y) => g.f(6, y, 8, 1, 'steel', 1).f(20, y, 8, 1, 'steel', 1)), g.f(14, 21, 1, 4, 'coal', 1), g.p([[22, 20], [25, 25], [19, 25]], 'lamp', 4, 0), void g.p([[4, 24], [8, 22], [9, 29], [4, 30]], 'plum', 4, 0)))),
  'meter-cupboard': piece(28, 36, (g) => void cabinet(g, 4, 4, 20, 27, 'wood', 3, (g) => (g.b(6, 11, 16, 18, 'bone', 4), g.e(14, 17, 5, 4.5, 'coal', 2, 3).e(14, 17, 3.6, 3.2, 'bone', 4, 5).l(14, 17, 16, 15, 1, 'coal', 0), void [[8, 24], [12, 24], [16, 24]].forEach(([x, y]) => g.b(x!, y!, 3, 4, 'coal', 3))), 4)),
  'engine-block': piece(36, 28, (g) => void (g.over((g) => g.p([[4, 11], [9, 6], [30, 6], [33, 11], [32, 25], [5, 25]], 'coal', 3)), [9, 16, 23].forEach((x) => g.e(x + 2.5, 9.4, 2.8, 1.7, 'coal', 0, 1).o(x + 2.5, 9.4, 2.8, 1.7, 1, 'steel', 4)), [15, 18, 21].forEach((y) => g.f(7, y, 15, 1, 'coal', 1)), g.over((g) => g.e(28, 18, 4, 4, 'steel', 2, 4)), g.p([[7, 20], [13, 19], [12, 24], [7, 24]], 'rust', 3, 0))),
  'server-rack': piece(32, 48, (g) => void cabinet(g, 4, 3, 24, 42, 'coal', 2, (g) => [10, 16, 22, 28, 34].forEach((y, i) => g.b(6, y, 20, 5, 'coal', i === 2 ? 1 : 3).f(8, y + 2, 9, 1, 'coal', 1).d(i === 3 ? 'lamp' : 'coal', i === 3 ? 4 : 5, [22, y + 2], [24, y + 2])))),
  'factory-machine': piece(46, 46, (g) => void (g.over((g) => g.b(4, 24, 38, 18, 'leaf', 2)), g.over((g) => g.b(7, 8, 13, 17, 'leaf', 3)), g.over((g) => g.l(20, 14, 38, 14, 7, 'steel', 3)), g.over((g) => g.p([[29, 17], [35, 17], [33, 26], [31, 26]], 'steel', 4)), g.over((g) => g.b(24, 26, 16, 4, 'steel', 4)), g.over((g) => g.o(13, 33, 5, 5, 2.4, 'rust', 4)), g.b(24, 33, 12, 6, 'lamp', 3).f(26, 33, 3, 6, 'coal', 1).f(32, 33, 3, 6, 'coal', 1), g.d('rust', 4, [10, 12], [16, 11], [10, 20], [16, 20]))),
  'heat-exchanger': piece(46, 42, (g) => void (g.over((g) => g.l(7, 17, 37, 17, 18, 'steel', 3)), [12, 17, 22, 27, 32].forEach((x) => g.f(x, 8, 2, 18, 'steel', 4).f(x + 2, 8, 1, 18, 'steel', 1)), g.over((g) => g.b(3, 6, 5, 22, 'rust', 3)).over((g) => g.b(37, 6, 5, 22, 'rust', 3)), g.over((g) => g.l(13, 26, 13, 39, 4, 'steel', 3)).over((g) => g.l(31, 26, 31, 39, 4, 'steel', 3)), g.over((g) => g.c([[22, 8], [22, 3.4], [34, 3.4]], 4, 'rust', 3)))),
  pylon: piece(76, 124, (g) => void (mast(g, 38, 6, 119, 34, 'steel', 4), [[22, 32], [40, 28], [58, 20]].forEach(([y, w]) => (g.over((g) => g.p([[38 - w!, y!], [38, y! - 5], [38 + w!, y!], [38, y! + 3]], 'steel', 3)), [-1, 1].forEach((s) => [0, 4].forEach((k) => g.over((g) => g.e(38 + s * (w! - 3), y! + 4 + k, 1.8, 1.8, 'rust', 3, 5))))))), [41, 119, 26, 4]),
  'solar-field': piece(46, 38, (g) => void (g.over((g) => g.l(11, 20, 11, 35, 2.6, 'steel', 3).l(35, 20, 35, 35, 2.6, 'steel', 3)), g.over((g) => g.p([[6, 4], [40, 4], [44, 25], [2, 25]], 'woad', 2)), g.l(5, 11, 42, 11, 1, 'steel', 4).l(4, 18, 43, 18, 1, 'steel', 4).l(17, 4, 15, 25, 1, 'steel', 4).l(29, 4, 31, 25, 1, 'steel', 4), g.p([[8, 6], [14, 6], [9, 14], [7, 14]], 'woad', 4, 0), g.c([[40, 7], [33, 13], [35, 19], [28, 24]], 1, 'bone', 5).c([[33, 13], [25, 14]], 1, 'bone', 5))),
  'boat-wreck': piece(58, 42, (g) => void (g.over((g) => g.l(33, 24, 38, 3, 2.6, 'wood', 3)), g.over((g) => g.p([[2, 18], [14, 23], [44, 23], [56, 15], [50, 34], [42, 39], [13, 39], [6, 31]], 'wood', 3)), g.p([[5, 21], [14, 25], [44, 25], [53, 20], [52, 23], [44, 28], [14, 28], [6, 24]], 'woad', 3, 0), g.l(8, 31, 50, 31, 1, 'wood', 1).l(10, 35, 46, 35, 1, 'wood', 1), g.p([[24, 30], [30, 28], [34, 33], [31, 39], [23, 38]], 'coal', 0, 0), g.p([[38, 5], [44, 9], [37, 13]], 'bone', 3, 0))),
  'wind-turbine': piece(84, 120, (g) => void (g.over((g) => g.p([[39, 40], [45, 40], [47, 116], [37, 116]], 'bone', 4)), [-96, 24, 144].forEach((a) => g.over((g) => g.at(42, 38, a, 1, (g) => g.p([[0, -2], [8, -4], [37, -1], [37, 0.5], [0, 2.4]], 'bone', 5)))), g.over((g) => g.e(42, 38, 4.4, 4.4, 'steel', 3, 5)), g.p([[41, 66], [45, 70], [43, 84], [40, 78]], 'rust', 3, 0)), [45, 116, 15, 3.6]),
  'transmitter-hall': piece(46, 52, (g) => void cabinet(g, 3, 3, 40, 45, 'pine', 3, (g) => {
    g.f(22.5, 9, 1, 37, 'pine', 1);
    for (const [x, y] of [[6, 11], [14, 11], [26, 11], [34, 11]] as const) g.b(x, y, 6, 6, 'bone', 4).l(x + 3, y + 5, x + 4.6, y + 2, 1, 'coal', 0);
    g.b(6, 20, 14, 11, 'coal', 1).f(9, 22, 2, 7, 'verdi', 3).f(14, 22, 2, 7, 'verdi', 3);
    g.over((g) => g.o(33, 26, 5, 5, 2.2, 'coal', 4)).e(33, 26, 1.6, 1.6, 'lamp', 4, 5);
    for (let y = 35; y < 45; y += 2) g.f(6, y, 14, 1, 'pine', 1).f(26, y, 14, 1, 'pine', 1);
  })),
};
/** A lattice tower: two legs that come together, and what holds them. */
export function mast(g: Pic, x: number, top: number, foot: number, w: number, ramp: Ramp, tone: number): void {
  const half = (y: number): number => 1.6 + ((y - top) / (foot - top)) * (w / 2 - 1.6);
  const step = Math.max(w * 0.42, 6);
  for (let y = top + 4, s = 1; y < foot - 2; s = -s) {
    const next = Math.min(y + step, foot - 1);
    g.l(x - s * half(y), y, x + s * half(next), next, 1, ramp, tone - 1).l(x - half(next), next, x + half(next), next, 1, ramp, tone - 1);
    y = next;
  }
  g.l(x - half(top), top, x - half(foot), foot, 2, ramp, tone + 1).l(x + half(top), top, x + half(foot), foot, 2, ramp, tone);
}

// ---- Roofs, smoke, prints, signs of the weather -------------------------------------------------------------------------------
const slates = (g: Pic, seed: number): void => {
  const roll = dice(seed);
  g.f(0, 0, 32, 32, 'stone', 1);
  for (let j = 0; j < 4; j++) {
    for (let i = -1; i < 5; i++) {
      const [x, y] = [i * 8 + (j % 2 ? 4 : 0), j * 8];
      const t = 2 + [0, 0, 1, 0, 0, 1, -0.6][roll(7)]!;
      // Alike on both sides of the tile: the next one goes on.
      const tone = i === -1 || i * 8 + (j % 2 ? 4 : 0) + 8 > 32 ? 2 : t;
      // Hung one over the other, rounded at the foot.
      g.f(x, y, 7, 7, 'stone', tone).f(x + 1, y + 7, 5, 1, 'stone', tone).f(x, y, 7, 2, 'stone', tone - 1).f(x + 1, y + 6, 5, 1, 'stone', tone + 1).f(x, y + 2, 1, 4, 'stone', tone + 1).d('stone', 1, [x, y + 6], [x + 6, y + 6]);
    }
  }
};
const FX: Scenery = {
  roof: tile((g) => slates(g, 1)),
  'roof~1': tile((g) => (slates(g, 5), void g.e(13, 14, 4, 1.8, 'pine', 3, 4).e(17, 22, 3, 1.5, 'pine', 3, 4).d('pine', 5, [11, 13], [16, 21]))),
  'roof~2': tile((g) => (slates(g, 8), void g.f(12, 8, 7, 7, 'coal', 1).f(13, 11, 5, 1, 'wood', 3))),
  // Most of a roof is sound.
  ...Object.fromEntries([3, 4, 5, 6, 7].map((n) => [`roof~${n}`, tile((g) => slates(g, n % 2 ? 1 : 11))])),
  // On the slates of a wide roof, one tile in so many: a skylight, a fan, a chimney that no longer smokes, a tarpaulin over a hole.
  'roof-thing': tile((g) => void g.f(7, 7, 19, 20, 'coal', 0).f(6, 6, 19, 19, 'steel', 2).f(6, 6, 19, 1, 'steel', 4).f(6, 6, 1, 19, 'steel', 4).f(8, 8, 15, 15, 'woad', 2).f(8, 8, 15, 5, 'woad', 3).f(15, 8, 1, 15, 'steel', 2).f(8, 15, 15, 1, 'steel', 2).f(10, 9, 3, 1, 'woad', 5).f(9, 10, 2, 1, 'woad', 4).f(17, 17, 3, 1, 'woad', 3)),
  'roof-thing~1': tile((g) => void g.f(6, 12, 22, 17, 'coal', 0).b(5, 5, 21, 21, 'steel', 3).f(5, 21, 21, 5, 'steel', 1).e(15.5, 13, 8, 7, 'coal', 1, 1).e(15.5, 13, 6.4, 5.4, 'coal', 2, 3).l(10, 10, 21, 16, 1.6, 'steel', 4).l(21, 10, 10, 16, 1.6, 'steel', 4).e(15.5, 13, 1.8, 1.6, 'steel', 5, 5).f(7, 23, 17, 1, 'steel', 0)),
  'roof-thing~2': tile((g) => void g.f(10, 20, 17, 9, 'coal', 0).b(8, 4, 15, 23, 'rust', 2).f(8, 11, 15, 1, 'rust', 1).f(8, 16, 15, 1, 'rust', 1).f(8, 21, 15, 1, 'rust', 1).f(13, 12, 1, 4, 'rust', 1).f(18, 17, 1, 4, 'rust', 1).f(12, 22, 1, 4, 'rust', 1).b(6, 3, 19, 6, 'stone', 4).f(10, 4, 4, 3, 'coal', 0).f(17, 4, 4, 3, 'coal', 0)),
  'roof-thing~3': tile((g) => void g.p([[4, 9], [26, 6], [29, 25], [6, 28]], 'coal', 0, 0).p([[3, 7], [25, 4], [28, 23], [5, 26]], 'rust', 3, 0).p([[3, 7], [14, 5.5], [9, 14], [4, 16]], 'rust', 4, 0).p([[25, 4], [28, 23], [18, 24], [21, 13]], 'rust', 2, 0).l(6, 21, 20, 10, 1, 'rust', 2).l(7, 22, 21, 11, 1, 'rust', 4).f(4, 8, 2, 2, 'bone', 5).f(23, 6, 2, 2, 'bone', 5).f(25, 21, 2, 2, 'bone', 4).f(6, 23, 2, 2, 'bone', 4)),
  'roof-ridge': tile((g) => (slates(g, 3), void g.f(0, 0, 32, 5, 'stone', 4).f(0, 0, 32, 1, 'stone', 5).f(0, 5, 32, 2, 'stone', 0).f(7, 1, 1, 4, 'stone', 2).f(15, 1, 1, 4, 'stone', 2).f(23, 1, 1, 4, 'stone', 2).f(31, 1, 1, 4, 'stone', 2))),
  'roof-eave': tile((g) => { g.f(0, 0, 32, 1, 'steel', 4).f(0, 1, 32, 2, 'steel', 2); for (let y = 3; y < 7; y++) for (let x = 0; x < 32; x++) g.set(x, y, 1); }),
  'roof-edge': tile((g) => void g.f(0, 0, 1, 32, 'stone', 0).f(1, 0, 2, 32, 'stone', 4).f(3, 0, 1, 32, 'stone', 1)),
  // No line around a smoke: it has no edge.
  ...Object.fromEntries([0, 1, 2, 3].map((i) => [`smoke.${i}`, { ...piece(18, 18, (g) => void g.e(9, 10.5, 3.6 + i, 3 + i, 'stone', 3, 4).e(7.4 - i * 0.3, 8.6, 2.6 + i * 0.7, 2.2 + i * 0.7, 'stone', 4, 5).e(12 + i * 0.3, 8.8, 1.8 + i * 0.5, 1.6 + i * 0.5, 'stone', 4, 5), false), soft: true }])),
  // Embers that rise and go out.
  ...Object.fromEntries([0, 1, 2].map((i) => [`spark.${i}`, piece(8, 12, (g) => void g.f(4 - (i % 2), 8 - i * 3, i ? 1 : 2, 2, 'lamp', 5 - i).f(2 + i, 9 - i * 2, 1, 1, 'lamp', 4 - i), false)])),
  ...Object.fromEntries([0, 1, 2].map((i) => [`splash.${i}`, piece(14, 8, (g) => void g.o(7, 5, 2 + i * 2, 1 + i * 0.8, 1, 'woad', 5 - i), false)])),
  // Near ones, and those that fall farther away.
  rain: piece(6, 14, (g) => void g.l(5, 0, 1, 13, 1, 'woad', 5), false), 'rain~1': piece(4, 8, (g) => void g.l(3, 0, 1, 7, 1, 'woad', 4), false),
  snow: piece(5, 5, (g) => void g.d('bone', 5, [2, 1], [1, 2], [2, 2], [3, 2], [2, 3]), false), 'snow~1': piece(2, 2, (g) => void g.d('bone', 5, [0, 0], [1, 0], [0, 1], [1, 1]), false),
  // One foot, in white: it takes the colour of the ground.
  footprint: { ...piece(5, 8, (g) => void g.b(1, 0, 3, 4, 'bone', 5, 0).f(1.5, 5, 2, 2, 'bone', 5), false), soft: true }, 'footprint.side': { ...piece(8, 5, (g) => void g.b(3, 1, 4, 3, 'bone', 5, 0).f(0, 1.5, 2, 2, 'bone', 5), false), soft: true },
  corpse: piece(36, 24, (g) => void (g.over((g) => g.p([[3, 20], [6, 12], [16, 8], [27, 9], [33, 15], [32, 21]], 'straw', 3)), g.over((g) => g.p([[6, 12], [16, 8], [20, 10], [13, 20], [3, 20]], 'straw', 4)), g.l(19, 11, 22, 20, 1, 'straw', 2), g.over((g) => g.b(10, 11, 12, 3, 'wood', 3)), g.over((g) => g.e(29, 18, 3, 3, 'lamp', 3, 5)))),
  missing: tile((g) => { g.b(2, 2, 28, 28, 'plum', 2); for (let i = -28; i < 28; i += 7) g.l(2, 2 + i + 28, 2 + 28, 2 + i, 1, 'plum', 4); g.over((g) => g.rows(11, 8, { x: ['lamp', 5] }, ['..xxxxx..', '.xx...xx.', '......xx.', '.....xx..', '....xx...', '....xx...', '.........', '....xx...', '....xx...'])); }),
  projectile: piece(14, 14, (g) => void g.at(7, 7, 90, 1, (g) => g.l(0, -6, 0, 6, 1.6, 'wood', 4).p([[-2, -3], [2, -3], [0, -7]], 'steel', 5)), false),
};
export const OBJECTS: Scenery = { ...PLANTS, ...STONES, ...HOUSES, ...LEFT };
export const EFFECTS: Scenery = FX;

/** Cleaned, outlined, then its shadow. What fills its tile has no outline: it would draw the grid. */
export function stand(g: Pic, { paint, shadow, soft, vent }: Piece): Pic {
  if (vent) g.vent = vent;
  paint(g);
  g.clean();
  if (soft || (shadow === false && g.w === 32 && g.h === 32)) return g;
  g.rim();
  if (shadow === false) return g;
  if (shadow) return g.shadow(...shadow);
  let [left, right, foot] = [g.w, 0, 0];
  for (let y = g.h - 1; y >= 0 && !foot; y--) for (let x = 0; x < g.w; x++) if (g.get(x, y)) foot = y;
  for (let y = Math.max(foot - 4, 0); y <= foot; y++) for (let x = 0; x < g.w; x++) if (g.get(x, y)) [left, right] = [Math.min(left, x), Math.max(right, x)];
  return g.shadow((left + right) / 2 + 1.5, foot - 0.5, (right - left) / 2 + 2, Math.min(2.5 + (right - left) / 16, 4));
}
