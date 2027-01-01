import type { Ramp } from '@bml/shared/rules/f-art/index';
import { type Draw, type Pic, type Point, dice } from './draw.ts';

/**
 * Small things lying on a ground, set down here and there by the client: the ground itself is a colour and its relief. Four for
 * each ground, never with an outline: they belong to the map. A whole tile that follows its neighbours ends in `.h` or `.v`.
 */
const W = 20;
const H = 14;
type Mark = Draw;
const grass = (ramp: Ramp, tone: number, ...at: (readonly [x: number, y: number, h: number])[]): Mark => (g) => at.forEach(([x, y, h], i) => void g.p([[x - 1, y], [x + 1, y], [x + (i % 2 ? 2 : -2), y - h]], ramp, tone + (i % 2), 0).p([[x, y], [x + 1.6, y], [x + (i % 2 ? 0 : 2), y - h * 0.8]], ramp, tone, 0));
const specks = (ramp: Ramp, tone: number, ...at: Point[]): Mark => (g) => g.d(ramp, tone, ...at);
const pebble = (g: Pic, x: number, y: number, r: number, ramp: Ramp, tone: number): Pic => g.e(x, y + 0.7, r, r * 0.7, ramp, tone - 2, tone - 2).e(x, y, r, r * 0.7, ramp, tone - 1, tone);
const pebbles = (ramp: Ramp, tone: number, ...at: (readonly [x: number, y: number, r: number])[]): Mark => (g) => at.forEach(([x, y, r]) => pebble(g, x, y, r, ramp, tone));
const crack = (ramp: Ramp, tone: number, ...points: Point[]): Mark => (g) => g.c(points, 1, ramp, tone);
const flower = (ramp: Ramp, tone: number, ...at: Point[]): Mark => (g) => at.forEach(([x, y]) => void g.l(x, y, x, y + 3, 1, 'leaf', 2).d(ramp, tone, [x - 1, y], [x, y - 1], [x + 1, y], [x, y + 1]).d('lamp', 5, [x, y]));
const wave = (ramp: Ramp, tone: number, ...at: (readonly [x: number, y: number, w: number])[]): Mark => (g) => at.forEach(([x, y, w]) => void g.f(x, y, w, 1, ramp, tone).f(x + w, y - 1, 2, 1, ramp, tone).f(x - 2, y + 1, 2, 1, ramp, tone - 1));
const mix = (...marks: Mark[]): Mark => (g) => marks.forEach((m) => m(g));
const leaf = (g: Pic, x: number, y: number, ramp: Ramp, tone: number): Pic => g.p([[x - 2, y], [x, y - 1.6], [x + 2.4, y], [x, y + 1.6]], ramp, tone, 0);

const MARKS: Record<string, readonly Mark[]> = {
  grass: [grass('pine', 3, [5, 10, 5], [8, 11, 6], [11, 10, 5]), grass('leaf', 2, [4, 9, 4], [13, 12, 5], [16, 11, 4]), mix(grass('pine', 3, [6, 11, 4]), flower('bone', 5, [12, 6])), (g) => void [[6, 6], [9, 8], [12, 5]].forEach(([x, y]) => g.d('pine', 4, [x!, y!], [x! + 1, y!], [x!, y! + 1], [x! - 1, y!]))],
  meadow: [mix(grass('leaf', 3, [4, 11, 6], [8, 12, 5]), flower('lamp', 4, [13, 6], [16, 9])), mix(grass('leaf', 2, [5, 11, 5], [15, 12, 6]), flower('plum', 4, [9, 5])), flower('bone', 5, [5, 5], [10, 8], [15, 4]), grass('leaf', 3, [4, 12, 7], [7, 11, 5], [12, 12, 7], [15, 11, 5])],
  dirt: [pebbles('stone', 3, [5, 6, 2], [10, 9, 1.6]), crack('wood', 1, [3, 5], [8, 7], [12, 5], [17, 8]), mix(grass('leaf', 2, [8, 10, 4]), pebbles('bone', 2, [14, 8, 1.6])), specks('wood', 4, [4, 5], [9, 8], [14, 4], [12, 10])],
  sand: [wave('straw', 4, [5, 5, 7], [9, 9, 6]), mix(pebbles('bone', 4, [6, 7, 1.8]), specks('straw', 5, [13, 5], [11, 10])), (g) => void g.c([[4, 9], [8, 6], [13, 7], [17, 4]], 1, 'wood', 3).d('wood', 2, [8, 7]), wave('straw', 3, [4, 7, 9])],
  rock: [crack('stone', 1, [3, 4], [7, 6], [9, 10], [15, 11]), mix((g) => void g.e(8, 7, 4, 2.4, 'pine', 3, 4), specks('pine', 5, [6, 6], [10, 6])), pebbles('stone', 4, [6, 7, 2.4], [12, 9, 1.8], [14, 5, 1.4]), crack('stone', 4, [5, 10], [10, 7], [16, 8])],
  water: [wave('woad', 2, [4, 6, 8]), wave('verdi', 2, [6, 8, 6], [10, 4, 4]), wave('woad', 2, [5, 5, 5], [8, 9, 7]), specks('woad', 4, [8, 6], [9, 6], [13, 9])],
  shallows: [wave('verdi', 4, [4, 6, 7]), mix(pebbles('stone', 2, [7, 8, 2.4], [12, 6, 1.8]), wave('verdi', 4, [5, 4, 5])), mix(grass('leaf', 2, [8, 11, 7], [11, 12, 6]), wave('verdi', 4, [4, 12, 9])), wave('verdi', 5, [7, 7, 5])],
  sea: [wave('woad', 2, [3, 6, 11]), wave('woad', 2, [5, 4, 6], [8, 9, 8]), (g) => void g.f(5, 6, 8, 1, 'steel', 4).f(7, 5, 4, 1, 'bone', 5).f(3, 7, 4, 1, 'woad', 3), wave('verdi', 1, [6, 8, 9])],
  surf: [(g) => void g.c([[2, 8], [6, 6], [11, 8], [17, 6]], 1, 'bone', 5).d('bone', 5, [5, 10], [12, 11]), (g) => void g.c([[3, 5], [9, 7], [15, 5]], 1, 'verdi', 5), specks('bone', 5, [5, 6], [6, 6], [11, 9], [14, 5]), wave('verdi', 4, [5, 7, 8])],
  litter: [(g) => void (leaf(g, 5, 6, 'rust', 3), leaf(g, 11, 9, 'lamp', 2), leaf(g, 14, 5, 'rust', 2)), mix((g) => void g.l(3, 9, 15, 6, 1.4, 'wood', 3).l(10, 7, 12, 4, 1, 'wood', 3), (g) => void leaf(g, 7, 11, 'straw', 3)), (g) => void (leaf(g, 6, 9, 'straw', 2), leaf(g, 12, 5, 'rust', 3)), grass('pine', 3, [6, 10, 5], [12, 11, 6], [9, 10, 4])],
  stubble: [(g) => void [[3, 6], [7, 6], [11, 6], [15, 6], [5, 11], [9, 11], [13, 11]].forEach(([x, y]) => g.l(x!, y!, x!, y! - 3, 1, 'straw', 4).d('straw', 2, [x!, y!])), (g) => void [[4, 7], [8, 7], [12, 7], [16, 7]].forEach(([x, y]) => g.l(x!, y!, x! + 1, y! - 4, 1, 'straw', 3)), (g) => void g.l(4, 9, 14, 6, 1, 'straw', 5).l(6, 5, 13, 9, 1, 'straw', 4), specks('straw', 4, [5, 6], [6, 6], [12, 9], [13, 9])],
  heath: [(g) => void [[5, 8], [9, 6], [13, 9]].forEach(([x, y]) => g.e(x!, y! + 1, 2.6, 1.6, 'pine', 1, 2).d('plum', 4, [x!, y! - 1], [x! - 1, y!], [x! + 1, y!])), mix(grass('straw', 2, [6, 11, 5], [13, 10, 4])), (g) => void g.e(9, 8, 5, 2.4, 'pine', 2, 3).d('plum', 4, [6, 7], [9, 6], [12, 7]).d('plum', 3, [8, 8], [11, 9]), pebbles('stone', 3, [7, 7, 2.2], [12, 8, 1.4])],
  mud: [(g) => void g.e(9, 7, 6, 3, 'pine', 1, 1).e(8.4, 6.4, 4, 1.6, 'steel', 2, 3).f(6, 6, 3, 1, 'steel', 4), (g) => void g.e(6, 6, 2, 1.4, 'wood', 1, 1).e(12, 9, 2, 1.4, 'wood', 1, 1), grass('leaf', 2, [6, 11, 6], [9, 12, 5], [13, 11, 6]), wave('wood', 2, [4, 7, 8])],
  scree: [pebbles('stone', 4, [4, 5, 2.6], [9, 8, 3], [14, 5, 2], [14, 10, 2.2]), pebbles('stone', 3, [5, 8, 3.2], [12, 6, 2.4], [16, 9, 1.6]), pebbles('bone', 3, [7, 6, 2.2], [12, 9, 1.8]), crack('stone', 1, [3, 5], [8, 8], [14, 7])],
  snow: [(g) => void g.c([[3, 9], [8, 7], [14, 8]], 1, 'steel', 4).f(5, 6, 5, 1, 'bone', 5), specks('bone', 5, [5, 5], [11, 8], [15, 4]), (g) => void g.e(9, 8, 5, 2, 'steel', 4, 5).f(6, 6, 5, 1, 'bone', 5), mix(grass('straw', 3, [8, 10, 4]), specks('bone', 5, [13, 6]))],
  ice: [crack('bone', 5, [2, 4], [7, 7], [11, 5], [17, 9]), crack('bone', 5, [5, 11], [8, 7], [14, 4]), (g) => void g.l(5, 9, 10, 4, 1, 'bone', 5).l(8, 10, 13, 5, 1, 'bone', 5), specks('bone', 5, [8, 6], [9, 6], [8, 7])],
  dune: [(g) => void g.c([[1, 9], [6, 6], [12, 6], [18, 9]], 1, 'straw', 5).c([[3, 11], [9, 8], [15, 10]], 1, 'straw', 3), wave('straw', 4, [3, 5, 9], [7, 9, 8]), wave('straw', 5, [4, 7, 10]), specks('straw', 5, [5, 6], [11, 8], [14, 5])],
  asphalt: [crack('steel', 1, [2, 4], [6, 6], [8, 10], [13, 9], [17, 12]), (g) => void g.p([[4, 4], [14, 3], [16, 9], [5, 11]], 'steel', 2, 0), mix(crack('steel', 1, [4, 9], [9, 7], [15, 8]), grass('leaf', 2, [9, 8, 4])), (g) => void g.o(10, 7, 5, 3.6, 1, 'steel', 1).f(7, 6, 6, 1, 'steel', 2).f(7, 8, 6, 1, 'steel', 2)],
  pavement: [(g) => void g.f(0, 6, 20, 1, 'stone', 3).f(9, 0, 1, 14, 'stone', 3), mix((g) => void g.f(0, 7, 20, 1, 'stone', 3), grass('leaf', 3, [7, 7, 4], [13, 7, 3])), crack('stone', 2, [4, 2], [8, 6], [7, 11]), (g) => void g.b(4, 3, 10, 7, 'stone', 4, 0).f(4, 10, 10, 1, 'stone', 2)],
  track: [pebbles('bone', 3, [5, 6, 1.8], [13, 8, 2]), grass('leaf', 3, [6, 10, 4], [10, 9, 5], [14, 10, 4]), (g) => void g.c([[1, 7], [9, 6], [18, 7]], 1.6, 'wood', 3), specks('straw', 4, [4, 5], [9, 8], [15, 6])],
  ballast: [pebbles('stone', 4, [4, 5, 1.8], [8, 9, 1.8], [12, 5, 1.8], [16, 9, 1.8]), pebbles('stone', 3, [5, 8, 2], [10, 5, 1.6], [14, 8, 2]), pebbles('rust', 2, [7, 7, 1.6], [13, 6, 1.6]), pebbles('stone', 4, [6, 5, 1.6], [11, 9, 2])],
  deck: [(g) => void g.f(0, 6, 20, 1, 'steel', 3).d('steel', 5, [3, 5], [16, 5]), (g) => void g.p([[5, 5], [12, 4], [14, 8], [7, 9]], 'rust', 3, 0), crack('steel', 2, [3, 8], [9, 6], [16, 7]), specks('steel', 5, [6, 6], [13, 8])],
  concrete: [crack('stone', 1, [2, 5], [8, 8], [13, 6], [18, 9]), (g) => void g.e(9, 7, 6, 3.4, 'stone', 2, 2), (g) => void g.f(0, 6, 20, 1, 'stone', 2), mix(crack('stone', 2, [5, 4], [9, 8], [12, 12]), grass('leaf', 2, [9, 9, 4]))],
  gravel: [pebbles('stone', 4, [4, 6, 1.6], [8, 9, 1.4], [12, 5, 1.6], [16, 8, 1.4]), pebbles('bone', 3, [6, 7, 1.5], [13, 9, 1.5]), pebbles('stone', 3, [5, 5, 1.5], [10, 8, 1.8], [15, 5, 1.4]), grass('leaf', 2, [9, 10, 4])],
  'rubble-floor': [(g) => void g.b(4, 5, 7, 3, 'rust', 3).b(11, 8, 5, 3, 'rust', 2), pebbles('stone', 4, [6, 6, 2.4], [12, 9, 2]), (g) => void g.at(9, 7, 20, 1, (g) => g.b(-4, -2, 8, 4, 'rust', 3)), (g) => void g.l(4, 9, 15, 5, 1.6, 'wood', 3)],
  'bunker-floor': [(g) => void g.b(5, 3, 10, 7, 'coal', 2).f(7, 4, 1, 5, 'coal', 4).f(9, 4, 1, 5, 'coal', 4).f(11, 4, 1, 5, 'coal', 4), (g) => void g.e(9, 7, 6, 3, 'pine', 1, 1), crack('coal', 1, [3, 5], [9, 7], [15, 6]), (g) => void g.f(0, 7, 20, 1, 'coal', 2)],
  gallery: [pebbles('stone', 2, [5, 7, 2], [11, 5, 1.6], [14, 9, 2]), crack('coal', 1, [3, 5], [8, 7], [13, 6], [17, 9]), specks('stone', 3, [5, 6], [9, 9], [14, 5]), (g) => void g.e(9, 8, 5, 2.4, 'coal', 1, 1).e(8.6, 7.4, 3, 1.2, 'steel', 2, 2)],
  floorboards: [(g) => void g.e(8, 7, 1.6, 1, 'wood', 1, 1), (g) => void g.d('steel', 3, [4, 4], [15, 4]), specks('wood', 4, [5, 6], [6, 6], [7, 6], [13, 9], [14, 9]), (g) => void g.e(10, 7, 5, 3, 'wood', 1, 1)],
  bedrock: [crack('stone', 2, [3, 4], [8, 7], [13, 6]), specks('steel', 4, [7, 6], [12, 8]), crack('stone', 1, [4, 9], [10, 6], [16, 8]), specks('verdi', 2, [8, 7], [9, 7])],
};
/** One tile after the other, both ways. */
const rails = (g: Pic, across: boolean): void => {
  for (let i = 1; i < 32; i += 8) across ? g.f(i, 4, 5, 24, 'wood', 2).f(i, 4, 1, 24, 'wood', 3).f(i + 4, 4, 1, 24, 'wood', 1) : g.f(2, i, 28, 5, 'wood', 2).f(2, i, 28, 1, 'wood', 3).f(2, i + 4, 28, 1, 'wood', 1);
  for (const at of [8, 21]) across ? g.f(0, at, 32, 3, 'steel', 3).f(0, at, 32, 1, 'steel', 5).f(0, at + 3, 32, 1, 'coal', 1) : g.f(at, 0, 3, 32, 'steel', 3).f(at, 0, 1, 32, 'steel', 5).f(at + 3, 0, 1, 32, 'coal', 1);
};
const furrows = (g: Pic, across: boolean): void => {
  const roll = dice(4);
  for (let i = 0; i < 32; i += 8) {
    across ? g.f(0, i + 1, 32, 2, 'wood', 1).f(0, i + 4, 32, 2, 'straw', 2) : g.f(i + 1, 0, 2, 32, 'wood', 1).f(i + 4, 0, 2, 32, 'straw', 2);
    for (let k = 0; k < 4; k++) { const at = roll(28); across ? g.f(at, i + 3, 3, 1, 'straw', 3) : g.f(i + 3, at, 1, 3, 'straw', 3); }
  }
};
export const GROUNDS: Record<string, { w: number; h: number; paint: Draw }> = {
  ...Object.fromEntries(Object.entries(MARKS).flatMap(([key, marks]) => marks.map((paint, i) => [`${key}.${i}`, { w: W, h: H, paint }] as const))),
  'rails.h': { w: 32, h: 32, paint: (g) => rails(g, true) }, 'rails.v': { w: 32, h: 32, paint: (g) => rails(g, false) },
  'furrows.h': { w: 32, h: 32, paint: (g) => furrows(g, true) }, 'furrows.v': { w: 32, h: 32, paint: (g) => furrows(g, false) },
};
