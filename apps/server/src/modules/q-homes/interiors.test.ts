import { content } from '@bml/content';
import { ZONE_AREA, ZONE_TILES } from '@bml/shared';
import { expect, test } from 'vitest';
import { layFloors } from './interiors.ts';

test('each room of a building gets the floor of what stands in it, and only that room', () => {
  const [bare, wall, door] = [content.grounds.need('floorboards').id, content.objects.need('house-wall').id, content.objects.need('door-closed').id];
  const world = () => ({ ground: new Uint8Array(ZONE_AREA).fill(content.grounds.need('grass').id), objects: new Uint16Array(ZONE_AREA) });
  const t = world();
  const at = (x: number, y: number): number => (40 + y) * ZONE_TILES + 40 + x;
  const rows = ['#########', '#b..#..s#', '#...D...#', '#########'];
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    t.ground[at(x, y)] = bare;
    t.objects[at(x, y)] = { '#': wall, D: door, b: content.objects.need('dry-bathtub').id, s: content.objects.need('gutted-sofa').id }[c] ?? 0;
  }));
  // A bare room stays bare.
  t.ground[at(20, 0)] = bare;
  layFloors(t);
  const key = (x: number, y: number): string => content.grounds.byId(t.ground[at(x, y)]!)!.key;
  expect([key(3, 2), key(5, 2), key(4, 2), key(0, 0), key(20, 0), key(-1, 0)]).toEqual(['checker-tiles-in', 'madder-carpet-in', 'floorboards', 'floorboards', 'floorboards', 'grass']);
});
