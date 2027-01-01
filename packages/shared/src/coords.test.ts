import { expect, test } from 'vitest';
import * as c from './coords.ts';
import { tileKey, tileOf } from './world.ts';

const brussels = { lon: 4.3517, lat: 50.8466 };

test('longitude and latitude survive a round trip', () => {
  const back = c.tileToLonLat(c.lonLatToTile(brussels));
  expect(back.lon).toBeCloseTo(brussels.lon, 6);
  expect(back.lat).toBeCloseTo(brussels.lat, 6);
});

test('a tile is about 3 m in Belgium and 4.8 m at the equator', () => {
  expect(c.metresPerTile(c.lonLatToTile(brussels).y)).toBeCloseTo(3.02, 1);
  expect(c.metresPerTile(c.WORLD_TILES / 2)).toBeCloseTo(4.78, 2);
});

test('X wraps at the antimeridian', () => {
  expect(c.deltaX(c.WORLD_TILES - 1, 1)).toBe(2);
  expect(c.deltaX(1, c.WORLD_TILES - 1)).toBe(-2);
  expect(c.zoneIdAt(-1, 0)).toBe(c.WORLD_ZONES - 1);
});

test('ids convert back to their origin, up to the last chunk', () => {
  const last = c.WORLD_TILES - 1;
  for (const level of [c.MIN_LEVEL, 0, c.MAX_LEVEL]) expect(c.chunkOrigin(c.chunkIdAt(last, last, level))).toEqual({ x: c.WORLD_TILES - 32, y: c.WORLD_TILES - 32, level });
  for (const level of [c.MIN_LEVEL, 0, c.MAX_LEVEL]) expect(tileOf(tileKey(last, last, level))).toEqual({ x: last, y: last, level });
  expect(Number.isSafeInteger(tileKey(last, last, c.MAX_LEVEL))).toBe(true);
  expect(c.zoneOrigin(c.zoneIdAt(1000, 600))).toEqual({ x: 512, y: 512 });
  expect(Number.isSafeInteger(c.chunkIdAt(last, last, c.MAX_LEVEL))).toBe(true);
});

test('the blurred position depends only on the cell and the draw', () => {
  const a = c.lonLatToTile(brussels);
  const origin = c.zoneOrigin(c.zoneIdAt(a.x, a.y));
  const elsewhere = c.tileToLonLat({ x: origin.x + 3, y: origin.y + 500 });
  for (const draw of [0, 0.37, 0.999999]) {
    const blurred = c.blurPosition(brussels, () => draw);
    expect(blurred).toEqual(c.blurPosition(elsewhere, () => draw));
    expect(c.zoneIdAt(blurred.x, blurred.y)).toBe(c.zoneIdAt(a.x, a.y));
  }
});
