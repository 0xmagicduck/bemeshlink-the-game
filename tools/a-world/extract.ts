import { PMTiles } from 'pmtiles';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ZONE_TILES, lonLatToTile } from '@bml/shared';
import { CITIES } from '../../apps/client/src/features/l-accounts/cities.ts';
import { WORLD_ZOOM, archive, slim } from './archive.ts';
import { latestBuild } from './build.ts';

/**
 * `node tools/a-world/extract.ts`: rebuilds the small map versioned with the game, by HTTP ranges. The whole world at low zoom,
 * and the ground in detail around the cities where one may start.
 */
const OUT = join(import.meta.dirname, '../../apps/server/src/modules/a-world/map.pmtiles');
/** For the atlas: what is around each place, this many cells on a side. Opened there, it shows no edge at any zoom. */
const AROUND = [[8, 3], [9, 2]] as const;
const LIMIT = 20_000_000;
/** Cities of the country where the game starts, with more ground around them; then a coast, a village among woods, a mountain. */
const WIDE = new Set(['Bruxelles', 'Liège', 'Namur']);
const PLACES: readonly (readonly [lat: number, lon: number])[] = [[51.2303, 2.9126], [50.0519, 5.7438], [45.9766, 7.6585]];

const zones = new Map<string, { x: number; y: number }>();
const add = (x: number, y: number): void => void zones.set(`${x},${y}`, { x, y });
const around = new Map<string, { z: number; x: number; y: number }>();
/** Cells of a zoom around a point: n by n, its own in the middle, or the two by two nearest to it. */
const cells = (x: number, y: number, n: number): { x: number; y: number }[] => {
  const [x0, y0] = n % 2 ? [Math.floor(x) - (n - 1) / 2, Math.floor(y) - (n - 1) / 2] : [Math.round(x) - n / 2, Math.round(y) - n / 2];
  return Array.from({ length: n * n }, (_, i) => ({ x: x0 + (i % n), y: y0 + Math.floor(i / n) }));
};
const place = (lat: number, lon: number, wide: boolean): void => {
  const at = lonLatToTile({ lat, lon });
  const [x, y] = [at.x / ZONE_TILES, at.y / ZONE_TILES];
  for (const c of cells(x, y, wide ? 3 : 2)) add(c.x, c.y);
  for (const [z, n] of AROUND) for (const c of cells(x / 2 ** (14 - z), y / 2 ** (14 - z), n)) around.set(`${z},${c.x},${c.y}`, { z, ...c });
};
for (const [name, lat, lon] of CITIES) place(lat, lon, WIDE.has(name));
for (const [lat, lon] of PLACES) place(lat, lon, false);

const wanted: { z: number; x: number; y: number; extent: number }[] = [];
for (let z = 0; z <= WORLD_ZOOM; z++) for (let y = 0; y < 2 ** z; y++) for (let x = 0; x < 2 ** z; x++) wanted.push({ z, x, y, extent: z === WORLD_ZOOM ? 1024 : 512 });
for (const c of around.values()) wanted.push({ ...c, extent: 512 });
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
if (bytes.length > LIMIT) throw new Error(`${(bytes.length / 1e6).toFixed(1)} MB: the repository takes 20 at most`);
writeFileSync(OUT, bytes);
const share = (z: number): string => `z${z} ${tiles.filter((t) => t.z === z).length}`;
console.log(`${OUT}: ${(bytes.length / 1e6).toFixed(1)} MB, ${zones.size} zones (${[WORLD_ZOOM, ...AROUND.map(([z]) => z), 15].map(share).join(', ')})`);
