import type { Ramp } from '@bml/shared/rules/f-art/index';
import { type Draw, type Pic, dice } from '../f-art/draw.ts';
import { type Scenery, piece } from '../f-art/scenery.ts';

/** A whole tile, 32 pixels, that goes on in its neighbours: what people lay on the floor is square. Quiet: people and furniture stand on it. */
const boards = (g: Pic, x: number, y: number, w: number, h: number, ramp: Ramp, tone: number): Pic => g.f(x, y, w, h, ramp, tone).f(x, y + h - 1, w, 1, ramp, tone - 1);
const carpet = (ramp: Ramp, spot: Ramp): Draw => (g) => {
  g.f(0, 0, 32, 32, ramp, 2); const roll = dice(4); for (let i = 0; i < 46; i++) g.d(ramp, i % 3 ? 1 : 3, [roll(32), roll(32)]);
  for (const [x, y] of [[8, 8], [24, 24]] as const) g.p([[x - 3, y], [x, y - 3], [x + 3, y], [x, y + 3]], spot, 3, 0).p([[x - 1, y], [x, y - 1], [x + 1, y], [x, y + 1]], ramp, 2, 0);
};
const FLOORS: Record<string, Draw> = {
  'plank-floor': (g) => { for (let j = 0; j < 4; j++) { boards(g, 0, j * 8, 32, 8, 'wood', j % 2 ? 2 : 3); const x = [20, 6, 26, 13][j]!; g.f(x, j * 8, 1, 8, 'wood', 1).d('steel', 2, [x - 2, j * 8 + 2], [x + 2, j * 8 + 2], [x - 2, j * 8 + 5], [x + 2, j * 8 + 5]).f((x + 9) % 24, j * 8 + 3, 6, 1, 'wood', j % 2 ? 1 : 2); } },
  // Blocks of two cells, lying and standing by turns.
  parquet: (g) => { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const k = (i - j + 4) % 4; const [x, y] = [i * 8, j * 8]; const t = (i * 3 + j) % 4 === 1 ? 2.6 : 3; if (k < 2) g.f(x, y, 8, 8, 'wood', t).f(x, y + 7, 8, 1, 'wood', 1).f(x + 1, y + 2, 5, 1, 'wood', 4); else g.f(x, y, 8, 8, 'wood', 2).f(x + 7, y, 1, 8, 'wood', 1).f(x + 2, y + 1, 1, 5, 'wood', 3); if (k === 1) g.f(x + 7, y, 1, 8, 'wood', 1); if (k === 2) g.f(x, y + 7, 8, 1, 'wood', 1); } },
  'checker-tiles': (g) => { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const pale = (i + j) % 2 === 0; g.b(i * 16, j * 16, 16, 16, pale ? 'bone' : 'coal', pale ? 3 : 2).f(i * 16 + 3, j * 16 + 3, 4, 1, pale ? 'bone' : 'coal', pale ? 4 : 3); } },
  'terracotta-floor': (g) => { g.f(0, 0, 32, 32, 'rust', 1); for (let j = 0; j < 4; j++) for (let i = -1; i < 4; i++) { const x = i * 10.67 + (j % 2 ? 5.3 : 0); g.p([[x + 1, j * 8 + 2], [x + 3, j * 8 + 0.4], [x + 8, j * 8 + 0.4], [x + 10, j * 8 + 2], [x + 10, j * 8 + 5.6], [x + 8, j * 8 + 7.2], [x + 3, j * 8 + 7.2], [x + 1, j * 8 + 5.6]], 'rust', (i * 2 + j * 3) % 4 === 1 ? 2 : 3, 0); } },
  flagstones: (g) => { g.f(0, 0, 32, 32, 'stone', 1); for (const [x, y, w, h, t] of [[0, 0, 17, 13, 3], [18, 0, 13, 9, 2], [18, 10, 13, 13, 3], [0, 14, 9, 17, 2], [10, 14, 7, 9, 3], [10, 24, 21, 7, 2]] as const) g.b(x, y, w, h, 'stone', t, 0).f(x, y, w, 1, 'stone', t + 1).f(x, y, 1, h, 'stone', t + 1).d('stone', t - 1, [x + w - 3, y + h - 3], [x + 4, y + 4]); },
  linoleum: (g) => { g.f(0, 0, 32, 32, 'verdi', 2); const roll = dice(9); for (let i = 0; i < 40; i++) g.f(roll(30), roll(32), 2, 1, i % 4 ? 'verdi' : 'bone', i % 4 ? (i % 2 ? 1 : 3) : 2); g.f(0, 0, 32, 1, 'verdi', 1).f(0, 0, 1, 32, 'verdi', 1); },
  'cement-floor': (g) => { g.f(0, 0, 32, 32, 'stone', 3); const roll = dice(5); for (let i = 0; i < 30; i++) g.d('stone', i % 3 ? 2 : 4, [roll(32), roll(32)]); g.e(9, 20, 6, 3, 'stone', 3, 3).f(0, 31, 32, 1, 'stone', 2).c([[22, 4], [26, 9], [25, 15]], 1, 'stone', 2); },
  'madder-carpet': carpet('rust', 'lamp'),
  'woad-carpet': carpet('woad', 'bone'),
  'mosaic-floor': (g) => { g.f(0, 0, 32, 32, 'bone', 2); const at = (x: number, y: number): readonly [Ramp, number] => { const [dx, dy] = [Math.abs(x - 7.5), Math.abs(y - 7.5)]; const r = Math.max(dx, dy); return r > 7 ? ['woad', 2] : r > 6 ? ['bone', 4] : dx * dy < 2.6 && r < 5.6 ? (x > 7.5 === y > 7.5 ? ['rust', 3] : ['lamp', 3]) : dx + dy < 5 ? ['verdi', 4] : ['verdi', 2]; }; for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) { const [r, t] = at(i, j); g.f(i * 2, j * 2, 2, 2, r, t); } },
};
/** In the buildings of the map, years went by on it: dust and grit, nothing that the eye would count from tile to tile. */
const worn = (paint: Draw, seed: number): Draw => (g) => { paint(g); const roll = dice(seed); for (let i = 0; i < 14; i++) g.d(i % 3 ? 'coal' : 'bone', i % 3 ? 3 : 2, [roll(32), roll(32)]); };
const still = (paint: Draw) => piece(32, 32, paint, false);
/** `.h` and `.v`: see `#stampGround`, which puts a whole tile there when it finds them. */
export const GROUNDS: Scenery = Object.fromEntries(Object.entries(FLOORS).flatMap(([key, paint], i) => ['h', 'v'].flatMap((way) => [[`${key}.${way}`, still(paint)], [`${key}-in.${way}`, still(worn(paint, i + 30))]])));

const stack = (key: string, wood: boolean): Draw => (g) => { for (const [dx, dy] of wood ? [[2, 15], [1, 9], [3, 3]] : [[3, 14], [2, 9], [4, 4]]) g.over((g) => g.at(dx!, dy!, 0, [0.82, 0.34], (g) => g.over(FLOORS[key]!, false)).clip((x) => x >= dx! && x < dx! + 26).b(dx!, dy! + 10.6, 26, 3.4, key === 'flagstones' || key === 'cement-floor' ? 'stone' : key === 'terracotta-floor' ? 'rust' : key === 'checker-tiles' ? 'coal' : key === 'mosaic-floor' ? 'verdi' : 'wood', 2)); };
const roll = (key: string, ramp: Ramp): Draw => (g) => { g.over((g) => g.at(3, 20, 0, [0.82, 0.3], FLOORS[key]!)).over((g) => g.l(4, 15, 28, 15, 12, ramp, 3)).over((g) => g.e(27, 15, 3.2, 6, ramp, 1, 2)).o(27, 15, 1.4, 3, 1, ramp, 4); for (const x of [9, 19]) g.over((g) => g.b(x, 9, 2, 12, 'straw', 4)); };
const sack: Draw = (g) => void g.over((g) => g.p([[7, 7], [24, 6], [27, 12], [26, 27], [6, 28], [5, 13]], 'bone', 3)).p([[9, 15], [23, 14], [23, 22], [9, 23]], 'stone', 3, 0).f(11, 17, 10, 1, 'bone', 5).f(11, 19, 7, 1, 'bone', 5).over((g) => g.p([[6, 8], [10, 4], [22, 3], [25, 7]], 'bone', 4)).d('stone', 4, [6, 29], [8, 30], [11, 29], [26, 29]);
/** What one carries of it: a pile, a roll, a sack. */
export const PACKS: Scenery = Object.fromEntries(Object.keys(FLOORS).map((key) => [key, piece(32, 32, key === 'cement-floor' ? sack : key === 'linoleum' ? roll(key, 'verdi') : key === 'madder-carpet' ? roll(key, 'rust') : key === 'woad-carpet' ? roll(key, 'woad') : stack(key, key === 'plank-floor' || key === 'parquet'), false)]));
