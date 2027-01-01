import { PMTiles } from 'pmtiles';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ZONE_TILES, lonLatToTile } from '@bml/shared';
import { CITIES } from '../../apps/client/src/features/l-accounts/cities.ts';
import { archive, slim } from './archive.ts';
import { latestBuild } from './build.ts';

/**
 * `node tools/a-world/extract.ts`: rebuilds the small map versioned with the game, by HTTP ranges. The whole world at low zoom,
 * and the ground in detail around the cities where one may start.
 */
const OUT = join(import.meta.dirname, '../../apps/server/src/modules/a-world/map.pmtiles');
const WORLD_ZOOM = 5;
const AROUND_ZOOM = 10;
const LIMIT = 20 * 1024 * 1024;
/** Cities of the country where the game starts, with more ground around them; then a coast, a village among woods, a mountain. */
const WIDE = new Set(['Bruxelles', 'Liège', 'Namur']);
const PLACES: readonly (readonly [lat: number, lon: number])[] = [[51.2303, 2.9126], [50.0519, 5.7438], [45.9766, 7.6585]];

const zones = new Map<string, { x: number; y: number }>();
const add = (x: number, y: number): void => void zones.set(`${x},${y}`, { x, y });
const around = new Map<string, { x: number; y: number }>();
const place = (lat: number, lon: number, wide: boolean): void => {
  const at = lonLatToTile({ lat, lon });
  const [x, y] = [at.x / ZONE_TILES, at.y / ZONE_TILES];
  // Three by three around the centre, or the two by two cells nearest to it.
  const [x0, y0, n] = wide ? [Math.floor(x) - 1, Math.floor(y) - 1, 3] : [Math.round(x) - 1, Math.round(y) - 1, 2];
  for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) add(x0 + dx, y0 + dy);
  const shift = 2 ** (14 - AROUND_ZOOM);
  const cell = { x: Math.floor(x / shift), y: Math.floor(y / shift) };
  around.set(`${cell.x},${cell.y}`, cell);
};
for (const [name, lat, lon] of CITIES) place(lat, lon, WIDE.has(name));
for (const [lat, lon] of PLACES) place(lat, lon, false);

const wanted: { z: number; x: number; y: number; extent: number }[] = [];
for (let z = 0; z <= WORLD_ZOOM; z++) for (let y = 0; y < 2 ** z; y++) for (let x = 0; x < 2 ** z; x++) wanted.push({ z, x, y, extent: z === WORLD_ZOOM ? 2048 : 1024 });
for (const { x, y } of around.values()) wanted.push({ z: AROUND_ZOOM, x, y, extent: 512 });
for (const { x, y } of zones.values()) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) wanted.push({ z: 15, x: x * 2 + dx, y: y * 2 + dy, extent: 512 });

const build = await latestBuild();
const source = new PMTiles(build);
console.log(`${wanted.length} tiles of ${build}`);
const tiles: Parameters<typeof archive>[0] = [];
let next = 0;
await Promise.all(
  Array.from({ length: 12 }, async () => {
    for (let i = next++; i < wanted.length; i = next++) {
      const { z, x, y, extent } = wanted[i]!;
      const got = await source.getZxy(z, x, y);
      if (got) tiles.push({ z, x, y, data: slim(new Uint8Array(got.data), z, extent) });
      if (i % 500 === 0) console.log(`${i}/${wanted.length}`);
    }
  }),
);
const bytes = archive(tiles, { name: 'BeMeshLink extract', attribution: '© OpenStreetMap contributors', source: build, license: 'ODbL 1.0' });
if (bytes.length > LIMIT) throw new Error(`${(bytes.length / 2 ** 20).toFixed(1)} MB: the repository takes 20 at most`);
writeFileSync(OUT, bytes);
const share = (z: number): string => `z${z} ${tiles.filter((t) => t.z === z).length}`;
console.log(`${OUT}: ${(bytes.length / 2 ** 20).toFixed(1)} MB, ${zones.size} zones (${[WORLD_ZOOM, AROUND_ZOOM, 15].map(share).join(', ')})`);
