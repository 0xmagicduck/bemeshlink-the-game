import { expect, test } from 'vitest';
import { footprint } from '../../world.ts';
import { type Blueprint, turned } from './blueprint.ts';

const TABLE = 7;
const sizeOf = (def: number) => (def === TABLE ? { w: 2, h: 1 } : { w: 1, h: 1 });
const plan: Blueprint = { w: 4, h: 3, pieces: [[1, 0, 0, 0, 0], [TABLE, 1, 1, 0, 0, 3, 2], [TABLE, 3, 0, 1, 1]], floors: [[2, 2, 0, 9]] };

test('a plan turned keeps every piece whole, inside its frame, and comes back after four turns', () => {
  const once = turned(plan, 1, sizeOf);
  expect(once).toEqual({ w: 3, h: 4, pieces: [[1, 2, 0, 0, 1], [TABLE, 1, 1, 0, 1, 3, 2], [TABLE, 1, 3, 1, 2]], floors: [[0, 2, 0, 9]] });
  for (const [def, x, y, , rot] of once.pieces) for (const t of footprint(x, y, sizeOf(def), rot)) expect(t.x < once.w && t.y < once.h).toBe(true);
  expect(turned(once, 3, sizeOf)).toEqual(plan);
});
