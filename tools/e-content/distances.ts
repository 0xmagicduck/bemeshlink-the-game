import { content } from '@bml/content';
import { VIEW } from '@bml/content/e-content/sources';
import { type BiomeKey, CHUNK_TILES, ZONE_CHUNKS, ZONE_TILES, rng } from '@bml/shared';
import { drawHidden, levelOf } from '../../apps/server/src/modules/a-world/hidden.ts';
import { MAP_FILES } from '../../apps/server/src/modules/a-world/map.ts';
import { Generator } from '../../apps/server/src/modules/a-world/pool.ts';
import { scatter } from '../../apps/server/src/modules/e-content/scatter.ts';

const SEED = 1;
/** Zones that hold every landscape between them: mapped ground first, then invented. */
export const SAMPLE = [
  90038470, 90300670, 90480861, // Brussels, Liège, Namur
  90972420, 90972421, 95510876, 95527260, // Village of the Ardennes, Matterhorn
  89579653, 89596037, 78094824, // Ostend, Oslo
  94606167, 100913879, 161086178, 161731999, // Marshes and works: Québec, New York, Sydney, Buenos Aires
  87810334, 99831670, 93299825, 160310157, 115761606, 62202765, 82091849, 96560423, // One landscape each
];
/** Ground one can stand on, in tiles, and the objects on it. `shore`: the part of it in chunks with water to wade in. */
export type Survey = Map<BiomeKey, { area: number; shore: number; count: Map<string, number> }>;

/** The thread of the server: under the test runner, the same code takes three times as long. */
const generator = new Generator({ files: [MAP_FILES({}).at(-1)!], seed: SEED }, (message, fields) => console.warn(message, fields));
/** Surface and first level below as the server gives them, with what lot A hides and what this lot adds. Same draw each time, unlike the game. */
export async function groundOf(zone: number, spent = { hidden: 0, scatter: 0 }): Promise<ReturnType<typeof levelOf>[]> {
  const surface = await generator.zone(zone);
  const start = performance.now();
  const hidden = drawHidden(rng(SEED, zone), zone, surface);
  spent.hidden += performance.now() - start;
  return [0, -1].map((level) => {
    const terrain = levelOf(zone, level, surface, hidden);
    const before = performance.now();
    scatter(zone, level, terrain, SEED);
    if (level === 0) spent.scatter += performance.now() - before;
    return terrain;
  });
}

export async function survey(zones: readonly number[], spent?: { hidden: number; scatter: number }): Promise<Survey> {
  const grounds = new Map(content.grounds.list.map((g) => [g.id, g]));
  const out: Survey = new Map();
  for (const zone of zones) {
    for (const { ground, objects, biomes } of await groundOf(zone, spent)) {
      for (let chunk = 0; chunk < biomes.length; chunk++) {
        const biome = content.biomes.byId(biomes[chunk]!)!.key as BiomeKey;
        let here = out.get(biome);
        if (!here) out.set(biome, (here = { area: 0, shore: 0, count: new Map() }));
        let [area, wet] = [0, false];
        for (let t = 0; t < CHUNK_TILES ** 2; t++) {
          const i = (Math.floor(chunk / ZONE_CHUNKS) * CHUNK_TILES + Math.floor(t / CHUNK_TILES)) * ZONE_TILES + (chunk % ZONE_CHUNKS) * CHUNK_TILES + (t % CHUNK_TILES);
          const g = grounds.get(ground[i]!)!;
          if (!g.solid) area++;
          if (!g.solid && g.water) wet = true;
          const key = objects[i] ? content.objects.byId(objects[i]!)!.key : '';
          if (key) here.count.set(key, (here.count.get(key) ?? 0) + 1);
        }
        here.area += area;
        if (wet) here.shore += area;
      }
    }
  }
  return out;
}

/** Where the outcrops of an ore are, in tiles from the corner of the zone, for some draws: the game keeps one that nobody can foresee. */
export async function outcropsOf(zone: number, ore: string, draws: number): Promise<{ x: number; y: number }[][]> {
  const surface = await generator.zone(zone);
  return Array.from({ length: draws }, (_, n) => drawHidden(rng(zone, n), zone, surface).objects.flatMap(([level, x, y, key]) => (level === 0 && key === ore ? [{ x, y }] : [])));
}

/** Ground where one looks for it, in tiles: along the water for what is in it. */
export const groundFor = (found: Survey, biome: BiomeKey, key: string): number => found.get(biome)?.[key === 'fishing-spot' ? 'shore' : 'area'] ?? 0;
/** Tiles walked between two of them, reckoned as `every`. */
export const walkBetween = (found: Survey, biome: BiomeKey, key: string): number => groundFor(found, biome, key) / ((found.get(biome)?.count.get(key) ?? 0) * VIEW);
