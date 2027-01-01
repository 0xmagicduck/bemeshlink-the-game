import type { Ramp } from '@bml/shared/rules/f-art/index';
import { type Draw, type Pic, type Point, dice, ink } from './draw.ts';
import { stone } from './items.ts';

/** What stands on the map. A drawing stands on the bottom of its frame, in the middle; `w` and `h` leave room for its shadow. */
export type Piece = { w: number; h: number; paint: Draw; /** Absent: under its feet. `false`: it is flat, or fills its tile */ shadow?: false | readonly [cx: number, cy: number, rx: number, ry: number]; /** No outline */ soft?: true };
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
  heaps.forEach(([x, y, a, b], i) => g.e(x, y, a, b, ramp, (i < 3 ? 1 : i < 6 ? 1 : 2) + lift, (i < 3 ? 2 : i < 6 ? 3 : 4) + lift));
  for (let i = 0; i < (rx * ry) / 5; i++) {
    const a = roll(360);
    const r = Math.sqrt(roll(100) / 100);
    const [x, y] = [Math.round(cx + Math.cos((a * Math.PI) / 180) * rx * r), Math.round(cy + Math.sin((a * Math.PI) / 180) * ry * r)];
    if (!g.get(x, y) || !g.get(x + 1, y + 1)) continue;
    g.tone(x, y, 2, 1, (x - cx) / rx + (y - cy) / ry < -0.1 ? 1 : -1);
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
  for (let y = 1; y < g.h * 0.75; y++) for (let x = 1; x < g.w - 1; x++) if (before[y * g.w + x] && !before[(y - 1) * g.w + x] && roll(5)) g.set(x, y - 1, ink('bone', 5));
};
/** Branches without leaves, from a fork. */
const bare = (g: Pic, x: number, top: number, foot: number, spread: number, ramp: Ramp = 'wood', seed = 1): void => {
  const roll = dice(seed);
  g.l(x, foot, x, top + 12, 5, ramp, 3, 3);
  for (const [s, y, l] of [[-1, 20, 0.9], [1, 17, 1], [-1, 12, 0.7], [1, 9, 0.6], [-1, 5, 0.35]] as const) {
    const [ex, ey] = [x + s * spread * l, top + y - 9 + roll(4)];
    g.c([[x, top + y + 4], [x + s * spread * l * 0.5, top + y - 2], [ex, ey]], 1.8, ramp, 3).c([[x + s * spread * l * 0.5, top + y - 2], [x + s * spread * l * 0.55, top + y - 9]], 1.1, ramp, 3).c([[x + s * spread * l * 0.75, top + y - 5], [ex + s * 2, ey + 5]], 1, ramp, 2);
  }
  g.l(x, top + 14, x, top, 2, ramp, 3, 1);
};
const TREE: Record<Season, [Ramp, number]> = { spring: ['leaf', 1], summer: ['pine', 1], autumn: ['rust', 0], winter: ['wood', 0] };
const oak = (season: Season, seed: number): Piece =>
  piece(48, 58, (g) => {
    if (season === 'winter') return bare(g, 24, 4, 55, 19, 'wood', seed), snow(g);
    g.p([[21, 32], [27, 32], [28, 50], [32, 55], [17, 55], [20, 50]], 'wood', 2).l(22, 34, 15, 27, 2.6, 'wood', 2).l(26, 34, 33, 28, 2.6, 'wood', 2);
    crown(g, 24, 22, 20, 18, TREE[season][0], seed, TREE[season][1]);
  }, [26, 54, 17, 4]);
const pine = (season: Season, seed: number): Piece =>
  piece(36, 60, (g) => {
    g.b(16, 48, 5, 9, 'wood', 2);
    const roll = dice(seed);
    for (const [top, half, deep] of [[32, 15, 20], [22, 13, 17], [12, 10.5, 15], [3, 7.5, 13]] as const) {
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
        for (const [at, w] of [[0.3, 1], [0.58, 1], [0.86, 1]] as const) {
          const y = top + deep * at;
          const r = half * at;
          g.e(18 - r * 0.45, y, r * 0.5 * w, 1.9, 'bone', 4, 5).e(18 + r * 0.3, y + 1.4, r * 0.3, 1.3, 'bone', 3, 4);
        }
        if (top === 3) g.e(18, 4.5, 1.6, 2, 'bone', 5, 5);
      }
    }
  }, [20, 56, 13, 3.4]);
const birch = (season: Season, seed: number): Piece =>
  piece(38, 58, (g) => {
    if (season === 'winter') return bare(g, 19, 4, 55, 14, 'bone', seed), g.f(17, 30, 3, 1, 'coal', 2).f(18, 38, 3, 1, 'coal', 2).f(17, 46, 2, 1, 'coal', 2), snow(g);
    g.p([[17, 26], [21, 26], [22, 55], [16, 55]], 'bone', 4).f(16, 33, 3, 1, 'coal', 2).f(19, 38, 3, 1, 'coal', 2).f(16, 44, 2, 1, 'coal', 2).f(19, 49, 3, 1, 'coal', 2);
    const ramp = season === 'autumn' ? 'lamp' : 'leaf';
    crown(g, 19, 19, 13.5, 17, ramp, seed, season === 'spring' ? 2 : 1);
    for (let y = 18; y < 32; y += 6) g.f(18, y, 2, 3, 'bone', 4);
  }, [21, 54, 11, 3.2]);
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
  piece(38, 40, (g) => {
    for (const [x, y] of [[9, 8], [15, 4], [22, 5], [29, 10]] as const) g.l(19, 37, x, y, 2, 'wood', 3, 1);
    if (season === 'winter') return g.d('straw', 4, [9, 11], [9, 12], [15, 8], [15, 9], [22, 9], [22, 10], [29, 13]), snow(g);
    crown(g, 19, 18, 15.5, 14, season === 'autumn' ? 'lamp' : 'leaf', 9, season === 'autumn' ? 0 : 1);
    if (season !== 'spring') for (const [x, y] of [[11, 16], [18, 11], [26, 18], [16, 23], [23, 25]] as const) g.e(x, y, 2.2, 2.2, 'wood', 3, 5);
  });
const appleTree = (season: Season): Piece =>
  piece(44, 48, (g) => {
    if (season === 'winter') return bare(g, 22, 6, 45, 17, 'wood', 7), snow(g);
    g.p([[20, 26], [25, 26], [26, 42], [30, 45], [16, 45], [19, 42]], 'wood', 3);
    crown(g, 22, 18, 18.5, 14, season === 'autumn' ? 'straw' : 'leaf', 12, season === 'spring' ? 1 : 0);
    if (season === 'spring') for (const [x, y] of [[9, 14], [15, 7], [21, 12], [28, 8], [34, 15], [13, 22], [25, 21], [32, 24], [19, 17]] as const) g.e(x, y, 2, 1.8, 'bone', 4, 5).d('flesh', 4, [x - 0.5, y - 0.5]);
    else for (const [x, y] of [[10, 17], [17, 10], [27, 13], [33, 20], [15, 25], [24, 24], [21, 17]] as const) g.e(x, y, 2.4, 2.4, season === 'summer' ? 'leaf' : 'rust', 3, 5);
  });
const grass = (g: Pic, ramp: Ramp, list: readonly (readonly [x: number, h: number, lean: number])[], foot: number, tone = 3): void => list.forEach(([x, h, lean], i) => void g.p([[x - 1.2, foot], [x + 1.2, foot], [x + lean * 0.5 + 0.6, foot - h * 0.6], [x + lean, foot - h]], ramp, tone + (i % 3 === 0 ? 1 : i % 3 === 1 ? 0 : -1), 0));

const seasons = (key: string, make: (season: Season) => Piece): Scenery => ({ [key]: make('summer'), ...Object.fromEntries((['spring', 'autumn', 'winter'] as const).map((s) => [`${key}@${s}`, make(s)])) });
/** `~1`, `~2`: other drawings of the same thing. The map takes one or the other by the place. */
const kinds = (key: string, make: (season: Season, seed: number) => Piece): Scenery => ({ ...seasons(key, (s) => make(s, 3)), ...seasonsOf(key, 1, (s) => make(s, 11)), ...seasonsOf(key, 2, (s) => make(s, 23)) });
const seasonsOf = (key: string, n: number, make: (season: Season) => Piece): Scenery => Object.fromEntries(Object.entries(seasons(key, make)).map(([k, v]) => [k.includes('@') ? k.replace('@', `~${n}@`) : `${k}~${n}`, v]));

const PLANTS: Scenery = {
  ...kinds('tree', oak),
  ...kinds('pine', pine),
  ...kinds('birch', birch),
  ...seasons('willow', willow),
  ...seasons('hazel', hazel),
  ...seasons('apple-tree', appleTree),
  'dead-tree': piece(40, 52, (g) => (bare(g, 20, 5, 48, 16, 'bone', 8), g.p([[17, 44], [23, 44], [26, 49], [14, 49]], 'bone', 2, 0), g.e(20, 33, 1.6, 2.4, 'coal', 1, 1))),
  stump: piece(32, 24, (g) => void (g.p([[8, 9], [24, 9], [26, 18], [29, 21], [3, 21], [6, 18]], 'wood', 2), g.e(16, 9, 8.5, 4.5, 'wood', 4, 5), g.o(16, 9, 5, 2.4, 1, 'wood', 3), g.o(16, 9, 2, 1, 1, 'wood', 3), g.p([[6, 15], [9, 11], [10, 19]], 'pine', 4, 0), g.d('pine', 5, [7, 14], [8, 12]))),
  'fallen-branch': piece(34, 20, (g) => void g.l(3, 15, 27, 9, 4, 'wood', 3, 2).l(27, 9, 32, 5, 1.8, 'wood', 3, 1).l(17, 11, 20, 4, 1.8, 'wood', 3, 1).l(12, 13, 17, 17, 1.6, 'wood', 3, 1).e(4, 15, 1.4, 2, 'wood', 5, 5).p([[20, 5], [25, 2], [24, 6]], 'leaf', 4)),
  ...seasons('bush', (s) => piece(34, 28, (g) => { if (s === 'winter') for (let i = 0; i < 7; i++) g.l(17, 25, 5 + i * 4, 6 + Math.abs(i - 3) * 2, 1.4, 'wood', 3, 1); else { crown(g, 17, 14, 14, 10.5, 'pine', 21, 1); if (s === 'autumn') for (const [x, y] of [[8, 8], [12, 5], [19, 6], [14, 13], [25, 11], [6, 16], [10, 19], [18, 18], [22, 15], [28, 17]] as const) g.f(x, y, 3, 1, 'rust', 4).f(x + 1, y + 1, 2, 1, 'rust', 3); } })),
  // Once cut square; it has grown round since.
  ...seasons('hedge', (s) => piece(42, 34, (g) => {
    g.f(0, 0, 42, 34, 'pine', 1);
    const roll = dice(31);
    for (const [y, lo, hi] of [[26, 0, 2], [19, 1, 3], [11, 2, 4]] as const) for (let x = y % 3 ? 2 : 6; x <= 40; x += 8) g.e(x, y + ((x * 7) % 3), 5.6, 5.4, 'pine', lo, hi);
    for (let i = 0; i < 30; i++) { const [x, y] = [3 + roll(35), 7 + roll(21)]; g.f(x, y, 2, 1, s === 'autumn' && i % 2 === 0 ? 'rust' : 'pine', y < 15 ? 5 : 3); }
    if (s === 'winter') for (const [x, w] of [[5, 9], [17, 12], [31, 7]] as const) g.e(x + w / 2, 7.5, w / 2 + 1, 2.4, 'bone', 4, 5);
    g.clip((x, y) => ((x - 21) / 18.5) ** 4 + ((y - 18) / 12.5) ** 4 < 1);
  })),
  ...seasons('berry-bush', (s) => piece(36, 28, (g) => {
    for (const p of [[[16, 25], [10, 12], [3, 14]], [[17, 25], [16, 8], [9, 4]], [[18, 25], [23, 8], [30, 7]], [[19, 25], [27, 15], [33, 19]], [[17, 25], [20, 12], [18, 3]]] as Point[][]) g.c(p, 1.3, 'plum', 3);
    if (s !== 'winter') crown(g, 18, 15, 14, 9.5, 'leaf', 33, s === 'autumn' ? 1 : 0);
    if (s === 'spring') for (const [x, y] of [[9, 12], [17, 8], [26, 13], [21, 18]] as const) g.e(x, y, 2, 1.8, 'bone', 4, 5);
    if (s === 'summer' || s === 'autumn') for (const [x, y] of [[8, 14], [13, 9], [20, 12], [27, 11], [15, 18], [24, 19]] as const) g.e(x, y, 2.4, 2.4, 'plum', 2, 5);
  })),
  mushroom: piece(28, 18, (g) => void [[9, 10, 6], [20, 12, 4], [3, 14, 2.4]].forEach(([x, y, r]) => (g.b(x! - r! * 0.3, y!, r! * 0.7, 16 - y!, 'bone', 4), g.over((g) => g.p([[x! - r!, y! + 1], [x! - r! * 0.6, y! - r! * 0.7], [x! + r! * 0.5, y! - r! * 0.8], [x! + r!, y! + 1]], 'rust', 4)), g.d('bone', 5, [x! - 1, y! - 2])))),
  herbs: piece(30, 24, (g) => (grass(g, 'leaf', [[7, 12, -3], [12, 17, -1], [17, 15, 2], [22, 11, 4]], 22, 4), void [[4, 9], [11, 4], [19, 6], [26, 10]].forEach(([x, y]) => g.e(x!, y!, 2.6, 2.2, 'bone', 4, 5).d('lamp', 4, [x! - 0.5, y! - 0.5])))),
  nettle: piece(30, 28, (g) => void [[8, 9], [15, 4], [22, 8]].forEach(([x, top]) => { g.l(x!, 26, x!, top!, 1.4, 'pine', 2); for (let y = top!; y < 23; y += 4) { const s = 2.6 + (y - top!) * 0.14; g.p([[x!, y + 1], [x! - s - 1, y + 2.4], [x! - s, y - 0.6]], 'pine', 5, 0).p([[x!, y + 1], [x! + s + 1, y + 2.4], [x! + s, y - 0.6]], 'pine', 4, 0); } })),
  'wild-wheat': piece(32, 30, (g) => (grass(g, 'straw', [[5, 17, -2], [10, 21, -1], [15, 19, 1], [20, 22, 0], [25, 18, 2], [29, 15, 3]], 28, 3), void [[3, 9], [9, 5], [16, 7], [20, 4], [27, 8], [31, 12]].forEach(([x, y]) => g.e(x!, y!, 1.9, 3.8, 'straw', 3, 5)))),
  heather: piece(34, 22, (g) => (crown(g, 17, 13, 14, 7, 'pine', 41, 0), void [[6, 11], [10, 7], [14, 10], [18, 5], [22, 9], [27, 8], [29, 13], [12, 14], [24, 14]].forEach(([x, y]) => g.e(x!, y!, 2, 2.6, 'plum', 3, 5)))),
  ...seasons('reeds', (s) => piece(34, 38, (g) => { const r: Ramp = s === 'winter' || s === 'autumn' ? 'straw' : 'leaf'; grass(g, r, [[6, 24, -3], [11, 30, -2], [15, 26, 1], [20, 32, 1], [25, 28, 3], [29, 20, 4]], 36, 3); for (const [x, y] of [[9, 7], [21, 4], [27, 9]] as const) g.l(x, y + 8, x, 36, 1, r, 3).over((g) => g.l(x, y, x, y + 7, 3, 'wood', 3)); })),
  ...seasons('tall-grass', (s) => piece(32, 24, (g) => grass(g, s === 'autumn' || s === 'winter' ? 'straw' : 'leaf', [[4, 10, -3], [8, 15, -2], [12, 12, 1], [15, 18, -1], [19, 14, 2], [23, 17, 1], [27, 11, 3]], 22, s === 'spring' ? 4 : 3))),
  ...seasons('flax-patch', (s) => piece(32, 26, (g) => { grass(g, s === 'winter' ? 'straw' : 'leaf', [[5, 14, 0], [10, 17, -1], [15, 15, 1], [20, 18, 0], [25, 15, 1], [29, 12, 1]], 24, 3); if (s !== 'winter') for (const [x, y] of [[5, 9], [9, 6], [16, 8], [20, 5], [26, 8], [30, 11]] as const) g.e(x, y, 2.4, 2, s === 'autumn' ? 'wood' : 'woad', 3, 5); })),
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
  'ore-coal': piece(36, 32, (g) => (rock('coal', 2)(g), void [[6, 17], [12, 14], [22, 9], [26, 14], [10, 22], [24, 21]].forEach(([x, y]) => g.f(x!, y!, 4, 1, 'coal', 5).d('steel', 5, [x!, y!])))),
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
const HOUSES: Scenery = {
  'house-wall': tile(WALL(1)),
  'house-wall~1': tile((g) => (WALL(4)(g), g.p([[3, 26], [5, 15], [8, 19], [10, 12], [13, 20], [15, 26]], 'pine', 3, 0), void g.d('pine', 5, [6, 17], [10, 14], [12, 21], [5, 22], [9, 20]))),
  'house-wall~2': tile(WALL(9)),
  ...Object.fromEntries([3, 4, 5, 6].map((n) => [`house-wall~${n}`, tile(WALL(n % 2 ? 1 : 9))])),
  'house-wall.top': tile((g) => void (g.f(0, 0, 32, 32, 'rust', 1), bricks(g, 2, 0, 28, 32, 'rust', 3, 6), g.f(2, 0, 1, 32, 'rust', 4).f(29, 0, 1, 32, 'rust', 1))),
  window: tile((g) => (WALL(2)(g), pane(g))),
  'window~1': tile((g) => (WALL(6)(g), pane(g, true))),
  'window~2': tile((g) => (WALL(7)(g), pane(g, true), g.over((g) => g.at(16, 12, -12, 1, (g) => g.b(-12, -2.4, 24, 5, 'wood', 3))), void g.over((g) => g.at(16, 18, 6, 1, (g) => g.b(-12, -2, 24, 4, 'wood', 4))))),
  'window.top': tile((g) => void (g.f(0, 0, 32, 32, 'rust', 1), g.b(3, 0, 26, 32, 'bone', 3, 0).f(12, 0, 8, 32, 'woad', 3).f(14, 0, 2, 32, 'woad', 5))),
  'door-closed': tile((g) => void (WALL(3)(g), g.over((g) => g.b(5, 3, 22, 29, 'stone', 3)), g.b(7, 5, 18, 27, 'verdi', 2), g.b(9, 7, 6, 9, 'verdi', 1).b(17, 7, 6, 9, 'verdi', 1).b(9, 19, 6, 11, 'verdi', 1).b(17, 19, 6, 11, 'verdi', 1), g.over((g) => g.e(22, 18, 1.6, 1.6, 'lamp', 3, 5)), g.f(7, 31, 18, 1, 'coal', 0))),
  'door-open': tile((g) => void (g.b(0, 2, 5, 30, 'stone', 3).b(27, 2, 5, 30, 'stone', 3), g.p([[5, 4], [10, 7], [10, 32], [5, 32]], 'verdi', 3).f(7, 9, 1, 8, 'verdi', 1).f(7, 20, 1, 9, 'verdi', 1), g.f(0, 0, 32, 2, 'wood', 1).f(5, 30, 22, 2, 'stone', 2))),
  'stair-down': tile((g) => void (g.b(1, 1, 30, 30, 'stone', 2), [0, 1, 2, 3, 4].forEach((i) => g.f(4, 3 + i * 5.4, 24, 5, 'stone', 4 - i).f(4, 3 + i * 5.4, 24, 1, 'stone', 5 - i)))),
  'stair-up': tile((g) => void (g.b(1, 1, 30, 30, 'stone', 2), [0, 1, 2, 3, 4].forEach((i) => g.f(4, 3 + i * 5.4, 24, 5, 'stone', i * 0.8 + 1.4).f(4, 3 + i * 5.4, 24, 1, 'stone', i * 0.8 + 2.4)))),
  'steps-down': tile((g) => void (g.b(3, 1, 26, 30, 'wood', 1), [0, 1, 2, 3, 4, 5].forEach((i) => g.f(5, 3 + i * 4.6, 22, 3.4, 'wood', 4 - i * 0.8).f(5, 3 + i * 4.6, 22, 1, 'wood', 5 - i * 0.8)))),
  'steps-up': piece(32, 40, (g) => void (g.b(3, 4, 26, 35, 'wood', 1), [0, 1, 2, 3, 4, 5].forEach((i) => g.f(5, 6 + i * 5.4, 22, 4, 'wood', 2.4 + i * 0.4).f(5, 6 + i * 5.4, 22, 1, 'wood', 3.6 + i * 0.4)), g.over((g) => g.l(4, 2, 4, 39, 3, 'wood', 4)).over((g) => g.l(28, 2, 28, 39, 3, 'wood', 3))), false),
};

// ---- Left behind --------------------------------------------------------------------------------------------------------------
/** A cupboard, seen from the front with its top. */
export const cabinet = (g: Pic, x: number, y: number, w: number, h: number, ramp: Ramp, tone: number, front: Draw, deep = 5): Pic =>
  g.over((g) => (g.b(x, y, w, deep, ramp, tone + 1).b(x, y + deep, w, h - deep, ramp, tone).f(x + w - 3, y + deep + 1, 2, h - deep - 2, ramp, tone - 1), front(g)));
/** A car from the side, `x` to `x + 40`. */
export const car = (g: Pic, ramp: Ramp, tone: number, { wreck = false, wheels = 'coal' as Ramp } = {}): void => {
  g.over((g) => g.p([[2, 20], [4, 15], [12, 13], [17, 5], [32, 5], [38, 13], [46, 15], [47, 23], [45, 26], [3, 26]], ramp, tone).p([[3, 21], [46, 21], [45, 26], [3, 26]], ramp, tone - 1, 0));
  g.p([[14.5, 13], [18.4, 7], [24, 7], [24, 13]], wreck ? 'coal' : 'woad', wreck ? 0 : 1, 0).p([[26, 7], [31, 7], [35, 13], [26, 13]], wreck ? 'coal' : 'woad', wreck ? 0 : 1, 0);
  if (!wreck) g.p([[15, 13], [18.4, 7], [20, 7], [17, 13]], 'woad', 4, 0).p([[27, 13], [30, 7], [31, 7], [28.5, 13]], 'woad', 4, 0);
  g.f(25, 14, 1, 10, ramp, tone - 2).f(21, 16, 3, 1, ramp, tone - 2).f(2, 18, 2, 2, wreck ? 'coal' : 'lamp', wreck ? 1 : 5).f(45, 17, 2, 3, wreck ? 'coal' : 'rust', wreck ? 1 : 4);
  for (const x of [11, 37]) g.over((g) => g.e(x, 26, 5, 5, wheels, 1, 3)).e(x, 26, 2.2, 2.2, 'steel', wreck ? 1 : 3, wreck ? 2 : 5);
};
const LEFT: Scenery = {
  rubble: piece(38, 30, (g) => void (g.p([[2, 27], [7, 15], [17, 7], [27, 11], [36, 26]], 'stone', 2, 0), stone(g, 5, 15, 12, 10, 'stone', 4), stone(g, 20, 13, 13, 12, 'stone', 3), g.over((g) => g.at(17, 10, -24, 1, (g) => g.b(-6, -3, 12, 6, 'rust', 3).f(-6, 0, 12, 1, 'rust', 1))), g.over((g) => g.at(27, 23, 14, 1, (g) => g.b(-5, -2.5, 9, 5, 'rust', 4))), g.over((g) => g.l(10, 20, 21, 1, 2, 'rust', 3)))),
  'rubble~1': piece(36, 26, (g) => void (stone(g, 3, 10, 15, 13, 'stone', 3), stone(g, 17, 6, 16, 17, 'stone', 4), g.over((g) => g.at(12, 20, 10, 1, (g) => g.b(-6, -2.5, 11, 5, 'rust', 3).f(-6, 0, 11, 1, 'rust', 1))), g.p([[20, 12], [26, 9], [28, 13]], 'pine', 4, 0))),
  'scrap-heap': piece(40, 32, (g) => void (g.p([[2, 29], [8, 17], [20, 11], [32, 16], [38, 29]], 'coal', 2, 0), g.over((g) => g.at(13, 19, -18, 1, (g) => g.b(-9, -4, 18, 9, 'rust', 3))), g.over((g) => g.at(27, 17, 22, 1, (g) => g.b(-8, -5, 16, 10, 'steel', 3).f(-6, -3, 6, 1, 'steel', 5))), g.over((g) => g.o(20, 24, 5, 5, 3, 'coal', 4)), g.over((g) => g.l(31, 28, 35, 3, 2.6, 'steel', 4)), g.over((g) => g.p([[6, 29], [8, 23], [14, 24], [13, 29]], 'lamp', 2)))),
  'car-wreck': piece(50, 34, (g) => (car(g, 'rust', 3, { wreck: true }), g.p([[5, 16], [11, 14], [13, 17], [7, 20]], 'wood', 2, 0).p([[32, 16], [42, 16], [40, 19], [34, 20]], 'wood', 2, 0), void g.p([[16, 30], [18, 20], [20, 25], [22, 17], [25, 30]], 'leaf', 4, 0))),
  'electric-car': piece(50, 34, (g) => (car(g, 'steel', 4), g.over((g) => g.b(40, 14, 5, 4, 'coal', 2)), void g.c([[45, 16], [49, 20], [48, 29]], 1.6, 'coal', 4))),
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
  'heat-exchanger': piece(46, 42, (g) => void (g.over((g) => g.l(7, 17, 37, 17, 18, 'steel', 3)), [12, 17, 22, 27, 32].forEach((x) => g.f(x, 8, 2, 18, 'steel', 4).f(x + 2, 8, 1, 18, 'steel', 1)), g.over((g) => g.b(3, 6, 5, 22, 'rust', 3)).over((g) => g.b(37, 6, 5, 22, 'rust', 3)), g.over((g) => g.l(13, 26, 13, 39, 4, 'steel', 3)).over((g) => g.l(31, 26, 31, 39, 4, 'steel', 3)), g.over((g) => g.c([[22, 8], [22, 2], [34, 2]], 4, 'rust', 3)))),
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
  'roof-ridge': tile((g) => (slates(g, 3), void g.f(0, 0, 32, 5, 'stone', 4).f(0, 0, 32, 1, 'stone', 5).f(0, 5, 32, 2, 'stone', 0).f(7, 1, 1, 4, 'stone', 2).f(15, 1, 1, 4, 'stone', 2).f(23, 1, 1, 4, 'stone', 2).f(31, 1, 1, 4, 'stone', 2))),
  'roof-eave': tile((g) => { g.f(0, 0, 32, 1, 'steel', 4).f(0, 1, 32, 2, 'steel', 2); for (let y = 3; y < 7; y++) for (let x = 0; x < 32; x++) g.set(x, y, 1); }),
  'roof-edge': tile((g) => void g.f(0, 0, 1, 32, 'stone', 0).f(1, 0, 2, 32, 'stone', 4).f(3, 0, 1, 32, 'stone', 1)),
  // No line around a smoke: it has no edge.
  ...Object.fromEntries([0, 1, 2, 3].map((i) => [`smoke.${i}`, { ...piece(18, 18, (g) => void g.e(9, 10.5, 3.6 + i, 3 + i, 'stone', 3, 4).e(7.4 - i * 0.3, 8.6, 2.6 + i * 0.7, 2.2 + i * 0.7, 'stone', 4, 5).e(12 + i * 0.3, 8.8, 1.8 + i * 0.5, 1.6 + i * 0.5, 'stone', 4, 5), false), soft: true }])),
  ...Object.fromEntries([0, 1, 2].map((i) => [`spark.${i}`, piece(12, 12, (g) => void (i < 2 ? g.d('lamp', 5, [6, 6]).l(6, 6 - 4 + i, 6, 10 - i, 1, 'lamp', 4).l(2 + i, 6, 10 - i, 6, 1, 'lamp', 4) : g.d('lamp', 3, [4, 4], [8, 7], [6, 9])), false)])),
  ...Object.fromEntries([0, 1, 2].map((i) => [`flame.${i}`, piece(16, 20, (g) => void (g.p([[8 + [0, 1, -1][i]!, 1 + i], [12, 8], [13, 14], [11, 18], [5, 18], [3, 14], [4, 9], [6, 11]], 'lamp', 3, 0), g.p([[8 - [0, 1, -1][i]!, 7 + i], [11, 13], [9, 17], [6, 17], [5, 13]], 'lamp', 5, 0)), false)])),
  ...Object.fromEntries([0, 1, 2].map((i) => [`splash.${i}`, piece(14, 8, (g) => void g.o(7, 5, 2 + i * 2, 1 + i * 0.8, 1, 'woad', 5 - i), false)])),
  rain: piece(6, 14, (g) => void g.l(5, 0, 1, 13, 1, 'woad', 5), false),
  snow: piece(5, 5, (g) => void g.d('bone', 5, [2, 1], [1, 2], [2, 2], [3, 2], [2, 3]), false),
  footprint: piece(10, 12, (g) => void g.e(3, 3.5, 1.6, 2.4, 'coal', 1, 1).e(7, 8, 1.6, 2.4, 'coal', 1, 1), false),
  hoofprint: piece(10, 12, (g) => void g.o(3, 3.4, 1.8, 2, 1, 'coal', 1, 120, 420).o(7, 8.4, 1.8, 2, 1, 'coal', 1, 120, 420), false),
  corpse: piece(36, 24, (g) => void (g.over((g) => g.p([[3, 20], [6, 12], [16, 8], [27, 9], [33, 15], [32, 21]], 'straw', 3)), g.over((g) => g.p([[6, 12], [16, 8], [20, 10], [13, 20], [3, 20]], 'straw', 4)), g.l(19, 11, 22, 20, 1, 'straw', 2), g.over((g) => g.b(10, 11, 12, 3, 'wood', 3)), g.over((g) => g.e(29, 18, 3, 3, 'lamp', 3, 5)))),
  missing: tile((g) => { g.b(2, 2, 28, 28, 'plum', 2); for (let i = -28; i < 28; i += 7) g.l(2, 2 + i + 28, 2 + 28, 2 + i, 1, 'plum', 4); g.over((g) => g.rows(11, 8, { x: ['lamp', 5] }, ['..xxxxx..', '.xx...xx.', '......xx.', '.....xx..', '....xx...', '....xx...', '.........', '....xx...', '....xx...'])); }),
  projectile: piece(14, 14, (g) => void g.at(7, 7, 90, 1, (g) => g.l(0, -6, 0, 6, 1.6, 'wood', 4).p([[-2, -3], [2, -3], [0, -7]], 'steel', 5)), false),
};
export const OBJECTS: Scenery = { ...PLANTS, ...STONES, ...HOUSES, ...LEFT };
export const EFFECTS: Scenery = FX;

/** Cleaned, outlined, then its shadow. What fills its tile has no outline: it would draw the grid. */
export function stand(g: Pic, { paint, shadow, soft }: Piece): Pic {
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
