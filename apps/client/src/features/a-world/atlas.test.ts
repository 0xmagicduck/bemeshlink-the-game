import { WORLD_TILES } from '@bml/shared';
import { expect, test } from 'vitest';
import { type PlaceName, lettering, tilesAround } from './atlas.ts';

test('the sheet is covered without a hole, round the world and not beyond the poles', () => {
  const brussels = tilesAround({ x: 4_295_000, y: 2_814_000 }, 11);
  for (const [x, y] of [[-360, -460], [360, 460], [0, 0], [359, -459]] as const) expect(brussels.filter((p) => x >= p.x && x < p.x + 256 && y >= p.y && y < p.y + 256)).toHaveLength(1);
  const dateline = tilesAround({ x: 0, y: WORLD_TILES / 2 }, 5).map((p) => p.src);
  expect(dateline).toContain('/api/a-world/map/5/31/16.png');
  expect(dateline).toContain('/api/a-world/map/5/0/16.png');
  for (const y of [0, WORLD_TILES - 1]) for (const { src } of tilesAround({ x: 0, y }, 4)) expect(Number(src.split('/').at(-1)!.replace('.png', ''))).toSatisfy((n: number) => n >= 0 && n < 16);
});

test('names: the important ones first, none over another, on both sides of a picture', () => {
  const place = (fr: string, kind: PlaceName['kind'], rank: number, x: number, y: number): PlaceName => ({ fr, en: fr, kind, rank, x, y });
  const names: Record<string, PlaceName[]> = { a: [place('Ans', 'town', 7, 0.98, 0.5), place('Huy', 'town', 7, 0.1, 0.1), place('Tongres', 'town', 7, 0.1, 0.15)], b: [place('Liège', 'city', 11, 0.02, 0.5), place('Seraing', 'city', 8, 0.5, 0.5)] };
  const tiles = [{ key: 'a', x: 0, y: 0 }, { key: 'b', x: 256, y: 0 }, { key: 'not yet', x: 512, y: 0 }];
  const labels = lettering(tiles, (key) => names[key] ?? [], (n) => n.fr);
  expect(labels.map((l) => l.text)).toEqual(['Liège', 'Seraing', 'Huy']);
  expect(labels[0]).toMatchObject({ x: 261, y: 128 });
});
