import { content } from '@bml/content';
import type { Blueprint } from '@bml/shared/rules/q-homes/blueprint';
import { expect, test } from 'vitest';
import { settled, sketch, stretch } from './drawing.ts';
import type { Model } from './model.ts';

const id = (key: string): number => content.structures.need(key).id;
const wall = content.structures.need('plank-wall');
/** Nothing but a lawn, and what is put on it. */
function field(things: [key: string, x: number, y: number][]): Model {
  const at = (x: number, y: number) => things.filter((t) => t[1] === x && t[2] === y).map(([key]) => ({ def: id(key) }));
  const tile = () => ({ ground: content.grounds.need('meadow'), object: undefined });
  return { at, tile, costOf: (d: typeof wall) => d.cost, site: () => ({ tile, structures: (x: number, y: number) => at(x, y).map((e) => content.structures.byId(e.def)!), occupied: () => false }) } as unknown as Model;
}
const ring = (w: number, h: number): [number, number][] => Array.from({ length: w * h }, (_, i): [number, number] => [i % w, Math.floor(i / w)]).filter(([x, y]) => !x || !y || x === w - 1 || y === h - 1);
const hut: Blueprint = { w: 5, h: 5, pieces: ring(5, 5).map(([x, y]) => [x === 2 && y === 4 ? id('plank-door') : wall.id, x, y, 0, 0] as const), floors: [] };

test('walls go around, and leave the place of a door unless there is one', () => {
  const none = () => false;
  const open = stretch(wall, { x: 10, y: 20, w: 5, h: 5 }, none, none);
  expect([open.tiles.length, open.door]).toEqual([15, { x: 12, y: 24 }]);
  expect(stretch(wall, { x: 10, y: 20, w: 5, h: 5 }, none, (x, y) => x === 10 && y === 22).tiles).toHaveLength(16);
  // A row has no inside; a roof has no hole.
  expect(stretch(wall, { x: 10, y: 20, w: 6, h: 1 }, none, none).tiles).toHaveLength(6);
  expect(stretch(content.structures.need('thatch-roof'), { x: 10, y: 20, w: 5, h: 4 }, none, none).tiles).toHaveLength(20);
});

test('a plan falls on the house it began, and only on that one', () => {
  const begun = field([['plank-wall', 100, 50], ['plank-wall', 101, 50], ['plank-wall', 100, 51]]);
  expect(settled(hut, { x: 102, y: 49 }, begun)).toEqual({ x: 100, y: 50 });
  const whole = field(hut.pieces.map(([def, x, y]) => [content.structures.byId(def)!.key, 100 + x, 50 + y]));
  expect(settled(hut, { x: 98, y: 51 }, whole)).toEqual({ x: 100, y: 50 });
  // Beside it, its walls would cross those that stand: it stays in the hand.
  expect(settled(hut, { x: 103, y: 50 }, whole)).toEqual({ x: 103, y: 50 });
});

test('a plan says what stands already, what has no place, and what is still to pay', () => {
  const some = field([['plank-wall', 100, 50], ['brick-wall', 101, 50], ['plank-chest', 104, 52]]);
  const s = sketch(hut, { x: 100, y: 50 }, 0, some);
  expect(s.pieces.filter((p) => p.there)).toHaveLength(2);
  expect(s.no).toBe('home.no.taken');
  expect(s.pieces.filter((p) => p.no).map((p) => [p.x, p.y])).toEqual([[104, 52]]);
  const plank = wall.cost.find((c) => c.item === 'plank')!.qty;
  const door = content.structures.need('plank-door').cost.find((c) => c.item === 'plank')?.qty ?? 0;
  expect(s.cost.get('plank')).toBe(13 * plank + door);
});
