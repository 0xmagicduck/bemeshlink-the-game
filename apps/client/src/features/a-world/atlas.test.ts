import { WORLD_TILES } from '@bml/shared';
import { expect, test } from 'vitest';
import { tilesAround } from './atlas.ts';

test('the sheet is covered without a hole, round the world and not beyond the poles', () => {
  const brussels = tilesAround({ x: 4_295_000, y: 2_814_000 }, 11);
  for (const [x, y] of [[-360, -460], [360, 460], [0, 0], [359, -459]] as const) expect(brussels.filter((p) => x >= p.x && x < p.x + 256 && y >= p.y && y < p.y + 256)).toHaveLength(1);
  const dateline = tilesAround({ x: 0, y: WORLD_TILES / 2 }, 5).map((p) => p.src);
  expect(dateline).toContain('/api/a-world/map/5/31/16.png');
  expect(dateline).toContain('/api/a-world/map/5/0/16.png');
  for (const y of [0, WORLD_TILES - 1]) for (const { src } of tilesAround({ x: 0, y }, 4)) expect(Number(src.split('/').at(-1)!.replace('.png', ''))).toSatisfy((n: number) => n >= 0 && n < 16);
});
