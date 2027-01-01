import { readFileSync, writeFileSync } from 'node:fs';
import { content } from '@bml/content';
import type { Away } from '@bml/content/e-content/progression';
import { type BiomeKey, CHUNK_TILES, WORLD_TILES, ZONE_CHUNKS, ZONE_TILES, lonLatToTile, zoneIdAt, zoneOrigin } from '@bml/shared';
import { CITIES } from '../../apps/client/src/features/l-accounts/cities.ts';
import { newGenerator } from './distances.ts';

/**
 * How far each landscape is from the centre of the starting cities. `node tools/e-content/cities.ts` writes `cities.json` in some
 * five minutes: run it again when the map or the generator changes. `distances.test.ts` measures a city again and compares.
 */
/** Ground seen, in tiles. */
export const GROUNDS = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512].map((k) => k * 1000);
/** For each landscape, the distance within which there is so much ground of it. Shorter when there is less. */
export type City = { start: BiomeKey; within: Partial<Record<BiomeKey, number[]>> };

/** Zones on each side: a quarter of an hour of walk. */
const RADIUS = 6;
const FILE = new URL('./cities.json', import.meta.url);
const solid = new Uint8Array(256);
for (const g of content.grounds.list) solid[g.id] = Number(!!g.solid);

export async function measure(name: string, radius: number, generator = newGenerator()): Promise<City> {
  const [, lat, lon] = CITIES.find(([n]) => n === name)!;
  const centre = lonLatToTile({ lat, lon });
  const chunks: { far: number; biome: BiomeKey; ground: number }[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const zone = zoneIdAt((centre.x + dx * ZONE_TILES + WORLD_TILES) % WORLD_TILES, centre.y + dy * ZONE_TILES);
      const { ground, biomes } = await generator.zone(zone);
      const origin = zoneOrigin(zone);
      for (let chunk = 0; chunk < biomes.length; chunk++) {
        const [cx, cy] = [(chunk % ZONE_CHUNKS) * CHUNK_TILES, Math.floor(chunk / ZONE_CHUNKS) * CHUNK_TILES];
        let bare = 0;
        for (let y = cy; y < cy + CHUNK_TILES; y++) for (let x = cx; x < cx + CHUNK_TILES; x++) bare += 1 - solid[ground[y * ZONE_TILES + x]!]!;
        const far = Math.hypot(origin.x + cx + CHUNK_TILES / 2 - centre.x, origin.y + cy + CHUNK_TILES / 2 - centre.y);
        chunks.push({ far, biome: content.biomes.byId(biomes[chunk]!)!.key as BiomeKey, ground: bare });
      }
    }
  }
  chunks.sort((a, b) => a.far - b.far);
  const seen = new Map<BiomeKey, number>();
  const within: City['within'] = {};
  for (const { far, biome, ground } of chunks) {
    const total = (seen.get(biome) ?? 0) + ground;
    seen.set(biome, total);
    const list = (within[biome] ??= []);
    while (list.length < GROUNDS.length && total >= GROUNDS[list.length]!) list.push(Math.round(far));
  }
  return { start: chunks[0]!.biome, within };
}

export const measured = (): Record<string, City> => JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, City>;
/** Distances from a city, for the simulation. Underground, nobody goes alone for what the daylight also gives. */
export const awayFrom = ({ within }: City): Away => (biome, ground) => within[biome]?.[GROUNDS.findIndex((g) => g >= ground)] ?? Infinity;

if (import.meta.main) {
  // Waiting for a thread does not keep Node alive.
  const awake = setInterval(() => {}, 60_000);
  const out: Record<string, City> = {};
  const names = CITIES.map(([name]) => name);
  const left = [...names];
  await Promise.all(Array.from({ length: 4 }, async () => {
    const generator = newGenerator();
    for (let name = left.shift(); name; name = left.shift()) out[name] = await measure(name, RADIUS, generator);
  }));
  writeFileSync(FILE, `{\n${names.map((n) => `${JSON.stringify(n)}: ${JSON.stringify(out[n])}`).join(',\n')}\n}\n`);
  clearInterval(awake);
}
