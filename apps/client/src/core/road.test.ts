import { expect, test } from 'vitest';
import { roadOver, smoothRoads } from './road.ts';

const SIDE = 24;
/** How far inside of the road the middle of a tile is: above 0, one is on it. */
const inside = (isRoad: (x: number, y: number) => boolean): ((x: number, y: number) => number) => {
  const all = smoothRoads(0, SIDE, isRoad);
  return (x, y) => all[(y * SIDE + x) * 2]! - all[(y * SIDE + x) * 2 + 1]!;
};

test('a straight road keeps its width, and a narrow path does not vanish', () => {
  for (const wide of [1, 2, 4]) {
    const at = inside((_x, y) => y >= 10 && y < 10 + wide);
    for (let y = 0; y < SIDE; y++) expect(at(12, y) > 0).toBe(y >= 10 && y < 10 + wide);
  }
});

test('a path reaches the street without a gap, and a slanted street has even edges', () => {
  const path = inside((x, y) => x >= 12 || y === 10);
  for (let x = 2; x < SIDE; x++) expect(path(x, 10)).toBeGreaterThan(0);
  // Four tiles along, one down: on each step the middle of the road is as far from the edge.
  const slanted = inside((x, y) => y - Math.floor(x / 4) >= 8 && y - Math.floor(x / 4) < 12);
  for (let x = 4; x < 20; x++) expect(slanted(x, 9 + Math.floor(x / 4))).toBeGreaterThan(0.2);
});

test('furrows know where the road runs over their tile, and only there', () => {
  const over = (isRoad: (x: number, y: number) => boolean): ((x: number, y: number) => boolean) => {
    const all = smoothRoads(0, SIDE, isRoad);
    return (x, y) => roadOver(all, SIDE, x, y);
  };
  // A ploughed tile that a fork goes around, as at the crossing of two tracks.
  const notch = over((x, y) => y >= 10 && y < 14 && !(x === 12 && y === 12));
  expect(notch(12, 12)).toBe(true);
  // The steps of a slanted street are cut. Two tiles away, the field begins.
  const slanted = over((x, y) => x - y >= 0 && x - y < 3);
  for (let y = 5; y < 17; y++) expect([slanted(y - 1, y), slanted(y + 1, y), slanted(y - 2, y), slanted(y + 4, y)]).toEqual([true, true, false, false]);
});
