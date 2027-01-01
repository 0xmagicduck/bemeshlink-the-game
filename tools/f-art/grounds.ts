import type { Ramp } from '@bml/shared/rules/f-art/index';
import { type Draw, type Pic, type Point, dice } from './draw.ts';

/**
 * Small things lying on a ground, set down here and there by the client: the ground itself is a colour and its relief. Four for
 * each ground or up to eight, the quiet ones twice; never with an outline: they belong to the map. A whole tile that follows its
 * neighbours ends in `.h` or `.v`, a find is `.rare`, and `@winter` takes the place of the plain one in that season.
 */
const W = 20;
const H = 14;
type Mark = Draw;
/** Longer than a tuft: a joint, a seam. */
type Long = { w: number; h: number; paint: Draw };
const long = (w: number, h: number, paint: Draw): Long => ({ w, h, paint });
const grass = (ramp: Ramp, tone: number, ...at: (readonly [x: number, y: number, h: number])[]): Mark => (g) => at.forEach(([x, y, h], i) => void g.p([[x - 1, y], [x + 1, y], [x + (i % 2 ? 2 : -2), y - h]], ramp, tone + (i % 2), 0).p([[x, y], [x + 1.6, y], [x + (i % 2 ? 0 : 2), y - h * 0.8]], ramp, tone, 0));
const specks = (ramp: Ramp, tone: number, ...at: Point[]): Mark => (g) => g.d(ramp, tone, ...at);
const pebble = (g: Pic, x: number, y: number, r: number, ramp: Ramp, tone: number): Pic => g.e(x, y + 0.7, r, r * 0.7, ramp, tone - 2, tone - 2).e(x, y, r, r * 0.7, ramp, tone - 1, tone);
const pebbles = (ramp: Ramp, tone: number, ...at: (readonly [x: number, y: number, r: number])[]): Mark => (g) => at.forEach(([x, y, r]) => pebble(g, x, y, r, ramp, tone));
const crack = (ramp: Ramp, tone: number, ...points: Point[]): Mark => (g) => g.c(points, 1, ramp, tone);
const flower = (ramp: Ramp, tone: number, ...at: Point[]): Mark => (g) => at.forEach(([x, y]) => void g.l(x, y, x, y + 3, 1, 'leaf', 2).d(ramp, tone, [x - 1, y], [x, y - 1], [x + 1, y], [x, y + 1]).d(ramp, tone + 1, [x, y]));
const wave = (ramp: Ramp, tone: number, ...at: (readonly [x: number, y: number, w: number])[]): Mark => (g) => at.forEach(([x, y, w]) => void g.f(x, y, w, 1, ramp, tone).f(x + w, y - 1, 2, 1, ramp, tone).f(x - 2, y + 1, 2, 1, ramp, tone - 1));
const mix = (...marks: Mark[]): Mark => (g) => marks.forEach((m) => m(g));
const leaf = (g: Pic, x: number, y: number, ramp: Ramp, tone: number): Pic => g.p([[x - 2, y], [x, y - 1.6], [x + 2.4, y], [x, y + 1.6]], ramp, tone, 0);

// ---- Made by people: joints, slabs, seams ------------------------------------------------------------------------------------------------------
const kerb = long(64, 3, (g) => void g.f(0, 1, 64, 1, 'stone', 2).f(0, 2, 40, 1, 'stone', 4).f(25, 1, 2, 1, 'stone', 3).f(50, 1, 3, 1, 'stone', 3));
const across = long(3, 50, (g) => void g.f(1, 0, 1, 50, 'stone', 2).f(2, 6, 1, 30, 'stone', 4).f(1, 19, 1, 3, 'stone', 3));
/** A few slabs of which the joints opened. */
const slabs = long(60, 34, (g) => {
  g.f(6, 0, 47, 1, 'stone', 3).f(0, 16, 54, 1, 'stone', 2).f(14, 32, 46, 1, 'stone', 3);
  g.f(19, 0, 1, 16, 'stone', 2).f(39, 1, 1, 15, 'stone', 3).f(29, 17, 1, 15, 'stone', 2).f(9, 17, 1, 11, 'stone', 3).f(49, 17, 1, 15, 'stone', 3).p([[30, 16], [32, 16], [29, 12]], 'leaf', 3, 0);
});
const weeds = long(40, 8, (g) => void g.f(0, 5, 40, 1, 'stone', 2).p([[6, 6], [8, 6], [5, 1]], 'leaf', 3, 0).p([[8, 6], [10, 6], [11, 2]], 'leaf', 2, 0).p([[24, 6], [26, 6], [24, 2]], 'leaf', 3, 0).p([[27, 6], [28, 6], [30, 3]], 'leaf', 2, 0).d('leaf', 3, [14, 4], [33, 4], [34, 4]));
const worn: Mark = specks('steel', 4, [4, 5], [9, 9], [14, 4], [16, 10]);
const grit: Mark = specks('steel', 2, [3, 9], [8, 4], [12, 8], [17, 6]);
/** A plate in its rim, hatched so that no foot slips. */
const manhole: Mark = (g) => {
  g.e(10, 7.5, 9.5, 6.5, 'steel', 0, 0).e(10, 7, 9, 6, 'steel', 3, 4).e(10, 7, 7.4, 4.8, 'steel', 0, 0).over((g) => g.e(10, 7, 6.6, 4.1, 'steel', 2, 2).clip((x, y) => (Math.floor(x) + Math.floor(y)) % 3 > 0), false);
  g.d('steel', 1, [5, 7], [14, 6]);
};

const MARKS: Record<string, readonly (Mark | Long)[]> = {
  grass: [grass('pine', 3, [5, 10, 5], [8, 11, 6], [11, 10, 5]), grass('leaf', 2, [4, 9, 4], [13, 12, 5], [16, 11, 4]), mix(grass('pine', 3, [6, 11, 4]), flower('bone', 5, [12, 6])), (g) => void [[6, 6], [9, 8], [12, 5]].forEach(([x, y]) => g.d('pine', 4, [x!, y!], [x! + 1, y!], [x!, y! + 1], [x! - 1, y!]))],
  meadow: [mix(grass('leaf', 2, [4, 11, 6], [8, 12, 5]), flower('lamp', 3, [13, 6])), mix(grass('leaf', 2, [5, 11, 5], [15, 12, 6]), flower('plum', 3, [9, 5])), flower('bone', 3, [6, 5], [13, 8]), grass('leaf', 2, [4, 12, 7], [7, 11, 5], [12, 12, 7], [15, 11, 5])],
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
  asphalt: [worn, grit, long(26, 24, crack('steel', 2, [2, 3], [7, 8], [11, 9], [15, 15], [23, 21])), worn, long(26, 24, mix(crack('steel', 2, [3, 22], [8, 16], [13, 14], [18, 6], [24, 2]), crack('steel', 2, [13, 14], [18, 17]))), grit, long(34, 20, (g) => void g.p([[2, 2], [30, 1], [32, 16], [18, 18], [4, 17]], 'steel', 2, 0).p([[3, 3], [29, 2], [31, 15], [18, 17], [5, 16]], 'stone', 2, 0).d('stone', 3, [9, 7], [16, 11], [24, 6])), long(20, 30, mix(crack('steel', 2, [9, 1], [7, 9], [11, 16], [9, 28]), grass('leaf', 2, [8, 11, 4], [12, 18, 4])))],
  pavement: [kerb, slabs, worn, kerb, across, weeds, long(22, 24, crack('stone', 2, [3, 2], [9, 7], [10, 14], [18, 21])), worn],
  track: [pebbles('bone', 3, [5, 6, 1.8], [13, 8, 2]), grass('leaf', 3, [6, 10, 4], [10, 9, 5], [14, 10, 4]), (g) => void g.c([[1, 7], [9, 6], [18, 7]], 1.6, 'wood', 3), specks('straw', 4, [4, 5], [9, 8], [15, 6])],
  ballast: [pebbles('stone', 4, [4, 5, 1.8], [8, 9, 1.8], [12, 5, 1.8], [16, 9, 1.8]), pebbles('stone', 3, [5, 8, 2], [10, 5, 1.6], [14, 8, 2]), pebbles('rust', 2, [7, 7, 1.6], [13, 6, 1.6]), pebbles('stone', 4, [6, 5, 1.6], [11, 9, 2])],
  deck: [(g) => void g.f(0, 6, 20, 1, 'steel', 3).d('steel', 5, [3, 5], [16, 5]), (g) => void g.p([[5, 5], [12, 4], [14, 8], [7, 9]], 'rust', 3, 0), crack('steel', 2, [3, 8], [9, 6], [16, 7]), specks('steel', 5, [6, 6], [13, 8])],
  concrete: [(g) => void g.e(9, 7, 7, 3.6, 'stone', 2, 3), across, kerb, long(28, 20, crack('stone', 2, [2, 4], [9, 7], [14, 13], [25, 16])), across, long(28, 20, mix(crack('stone', 2, [25, 2], [18, 8], [9, 10], [3, 18]), grass('leaf', 2, [13, 10, 4])))],
  gravel: [pebbles('stone', 4, [4, 6, 1.6], [8, 9, 1.4], [12, 5, 1.6], [16, 8, 1.4]), pebbles('bone', 3, [6, 7, 1.5], [13, 9, 1.5]), pebbles('stone', 3, [5, 5, 1.5], [10, 8, 1.8], [15, 5, 1.4]), grass('leaf', 2, [9, 10, 4])],
  'rubble-floor': [(g) => void g.b(4, 5, 7, 3, 'rust', 3).b(11, 8, 5, 3, 'rust', 2), pebbles('stone', 4, [6, 6, 2.4], [12, 9, 2]), (g) => void g.at(9, 7, 20, 1, (g) => g.b(-4, -2, 8, 4, 'rust', 3)), (g) => void g.l(4, 9, 15, 5, 1.6, 'wood', 3)],
  'bunker-floor': [(g) => void g.b(5, 3, 10, 7, 'coal', 2).f(7, 4, 1, 5, 'coal', 4).f(9, 4, 1, 5, 'coal', 4).f(11, 4, 1, 5, 'coal', 4), (g) => void g.e(9, 7, 6, 3, 'pine', 1, 1), crack('coal', 1, [3, 5], [9, 7], [15, 6]), (g) => void g.f(0, 7, 20, 1, 'coal', 2)],
  gallery: [pebbles('stone', 2, [5, 7, 2], [11, 5, 1.6], [14, 9, 2]), crack('coal', 1, [3, 5], [8, 7], [13, 6], [17, 9]), specks('stone', 3, [5, 6], [9, 9], [14, 5]), (g) => void g.e(9, 8, 5, 2.4, 'coal', 1, 1).e(8.6, 7.4, 3, 1.2, 'steel', 2, 2)],
  floorboards: [(g) => void g.e(8, 7, 1.6, 1, 'wood', 1, 1), (g) => void g.d('steel', 3, [4, 4], [15, 4]), specks('wood', 4, [5, 6], [6, 6], [7, 6], [13, 9], [14, 9]), (g) => void g.e(10, 7, 5, 3, 'wood', 1, 1)],
  'asphalt.rare': [manhole],
  'pavement.rare': [manhole],
  bedrock: [crack('stone', 2, [3, 4], [8, 7], [13, 6]), specks('steel', 4, [7, 6], [12, 8]), crack('stone', 1, [4, 9], [10, 6], [16, 8]), specks('verdi', 2, [8, 7], [9, 7])],
};
const frost = (...at: (readonly [x: number, y: number, h: number])[]): Mark => mix(grass('steel', 4, ...at), (g) => at.forEach(([x, y, h], i) => void g.d('bone', 5, [x + (i % 2 ? 2 : -2), y - h], [x, y - 1])));
const rime = (x: number, y: number, r: number): Mark => (g) => g.e(x, y, r, r * 0.45, 'steel', 4, 5).f(x - r + 2, y + 1, r * 1.4, 1, 'steel', 4);
const fallen = (...at: (readonly [x: number, y: number, ramp: Ramp, tone: number])[]): Mark => (g) => at.forEach(([x, y, ramp, tone]) => leaf(g, x, y, ramp, tone));
/** What a season changes. The numbers go on after those of the whole year only when they need to. */
const SEASONS: Record<string, Record<string, readonly Mark[]>> = {
  spring: {
    grass: [grass('leaf', 3, [5, 10, 5], [8, 11, 6], [11, 10, 5]), mix(grass('leaf', 3, [6, 11, 4]), flower('bone', 4, [12, 6], [15, 9])), mix(grass('leaf', 3, [13, 12, 4]), flower('lamp', 4, [6, 6])), grass('leaf', 3, [4, 9, 4], [13, 12, 5])],
    meadow: [flower('bone', 4, [4, 5], [9, 8], [15, 5]), mix(grass('leaf', 3, [5, 11, 5], [15, 12, 5]), flower('plum', 4, [9, 5])), flower('lamp', 4, [6, 5], [13, 8]), grass('leaf', 3, [4, 12, 7], [7, 11, 5], [12, 12, 7], [15, 11, 5])],
  },
  autumn: {
    grass: [grass('straw', 2, [5, 10, 5], [8, 11, 6], [11, 10, 5]), fallen([5, 6, 'rust', 3], [13, 9, 'lamp', 2]), mix(grass('straw', 2, [6, 11, 4]), fallen([13, 7, 'rust', 3])), grass('leaf', 2, [4, 9, 4], [13, 12, 5])],
    meadow: [grass('straw', 3, [4, 11, 7], [8, 12, 6]), mix(grass('straw', 2, [5, 11, 6], [15, 12, 7]), specks('straw', 4, [3, 5], [13, 5])), grass('straw', 2, [6, 12, 5], [13, 11, 6]), grass('straw', 3, [4, 12, 7], [7, 11, 5], [12, 12, 7], [15, 11, 5])],
    litter: [fallen([5, 6, 'rust', 4], [11, 9, 'lamp', 2], [14, 5, 'rust', 3], [8, 11, 'straw', 3]), fallen([4, 8, 'lamp', 2], [9, 5, 'rust', 3], [15, 9, 'rust', 4]), fallen([6, 9, 'straw', 3], [12, 5, 'rust', 4], [16, 10, 'lamp', 2]), mix((g) => void g.l(3, 9, 15, 6, 1.4, 'wood', 3), fallen([8, 11, 'rust', 4], [13, 4, 'lamp', 2]))],
  },
  winter: {
    grass: [frost([5, 10, 4], [8, 11, 5]), rime(9, 8, 6), frost([12, 11, 4]), rime(8, 7, 4)],
    meadow: [frost([4, 11, 6], [8, 12, 5]), rime(9, 8, 7), frost([5, 11, 5], [15, 12, 6]), mix(rime(7, 9, 5), frost([14, 9, 5]))],
    litter: [rime(8, 8, 6), mix((g) => void g.l(3, 9, 15, 6, 1.4, 'wood', 3).l(4, 7.6, 12, 5.6, 1, 'bone', 5)), fallen([6, 9, 'wood', 3], [12, 5, 'rust', 2]), rime(10, 7, 5)],
    heath: [(g) => void [[5, 8], [9, 6], [13, 9]].forEach(([x, y]) => g.e(x!, y! + 1, 2.6, 1.6, 'pine', 1, 2).d('bone', 5, [x!, y! - 1], [x! - 1, y!])), frost([6, 11, 5], [13, 10, 4]), rime(9, 8, 5), rime(7, 7, 4)],
  },
};
/** One tile after the other, both ways. */
const rails = (g: Pic, across: boolean): void => {
  for (let i = 1; i < 32; i += 8) void (across ? g.f(i, 4, 5, 24, 'wood', 2).f(i, 4, 1, 24, 'wood', 3).f(i + 4, 4, 1, 24, 'wood', 1) : g.f(2, i, 28, 5, 'wood', 2).f(2, i, 28, 1, 'wood', 3).f(2, i + 4, 28, 1, 'wood', 1));
  for (const at of [8, 21]) void (across ? g.f(0, at, 32, 3, 'steel', 3).f(0, at, 32, 1, 'steel', 5).f(0, at + 3, 32, 1, 'coal', 1) : g.f(at, 0, 3, 32, 'steel', 3).f(at, 0, 1, 32, 'steel', 5).f(at + 3, 0, 1, 32, 'coal', 1));
};
/** Two ridges to a tile: a crest in the light, broken by clods, and the shade at its foot. Wider than the tile: they run into the next ones. */
const furrows = (seed: number) => (g: Pic): void => {
  const roll = dice(seed);
  for (let y = 0; y < 32; y += 16) {
    for (let x = roll(5); x < 46; ) {
      const w = 7 + roll(12);
      const up = roll(3) ? 0 : 1;
      g.f(x, y + 6 - up, Math.min(w, 52 - x), 1, 'straw', 1).f(x + 1, y + 7 - up, Math.min(w, 51 - x), 1, 'straw', 1);
      if (roll(3)) g.f(x + 2, y + 6 - up, 2 + roll(4), 1, 'straw', 2);
      g.f(x + 2, y + 9, Math.min(w - 1, 50 - x), 1, 'wood', 1);
      x += w + 1 + roll(4);
    }
    for (let k = 0; k < 3; k++) g.f(4 + roll(42), y + 12 + roll(3), 2 + roll(2), 1, 'wood', roll(2) ? 1 : 2);
  }
};
const numbered = (all: Record<string, readonly (Mark | Long)[]>, season = ''): [string, Long][] =>
  Object.entries(all).flatMap(([key, marks]) => marks.map((m, i) => [`${key}${i ? `~${i}` : ''}${season}`, typeof m === 'function' ? long(W, H, m) : m] as [string, Long]));
export const GROUNDS: Record<string, Long> = {
  ...Object.fromEntries([...numbered(MARKS), ...Object.entries(SEASONS).flatMap(([season, marks]) => numbered(marks, `@${season}`))]),
  'rails.h': { w: 32, h: 32, paint: (g) => rails(g, true) }, 'rails.v': { w: 32, h: 32, paint: (g) => rails(g, false) },
  ...Object.fromEntries([4, 9, 15].map((seed, i) => [`furrows.h${i ? `~${i}` : ''}`, { w: 52, h: 32, paint: furrows(seed) }])),
};
