import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { content } from '@bml/content';
import { PLACED, SOURCES, type Source, VIEW } from '@bml/content/e-content/sources';
import { type BiomeKey, CHUNK_TILES, ZONE_CHUNKS, ZONE_TILES, type ZoneTerrain, rng } from '@bml/shared';
import { drawHidden, levelOf } from '../../apps/server/src/modules/a-world/hidden.ts';
import { MAP_FILES } from '../../apps/server/src/modules/a-world/map.ts';
import { Generator } from '../../apps/server/src/modules/a-world/pool.ts';
import { scatter } from '../../apps/server/src/modules/e-content/scatter.ts';

const SEED = 1;
/**
 * Zones that hold every landscape between them, in two groups that must each keep to the figures: a hill built up to the last yard
 * does not hold what a bare one does.
 */
export const SAMPLE = {
  cities: [
    90038470, 90300670, 90480861, // Brussels, Liège, Namur
    100261986, 100245603, 105707731, 105724116, // Hills under houses: Barcelona, Tōkyō
    89268218, 88219870, 101211991, // London, Amsterdam, Madrid
    94606167, 100913879, 161086178, 161731999, // Works and marshes: Québec, New York, Sydney, Buenos Aires
    95740124, 161086177, 96031468, 95265048, // Marshes: Lyon, Sydney, Montréal, Genève
    89596037, 78094825, // Oslo
  ],
  country: [
    90972420, 90972421, 95510876, 95527260, // Village of the Ardennes, Matterhorn
    89579653, 78094824, 78094823, 123165926, // Coast: Ostend, Oslo, Dakar
    87810334, 99831670, 93299825, 160310157, 115761606, 62202765, 82091849, 96560423, // One landscape each
  ],
};
/** What is hidden is drawn by chance: several draws of each zone tell its average. Only some are read tile by tile, caves and scattered objects with them. */
const DRAWS = 30;
const READ = 3;
/** Ground one can stand on, in tiles, and the objects on it. `shore`: the part of it in chunks with water to wade in. */
export type Survey = Map<BiomeKey, { area: number; shore: number; count: Map<string, number> }>;
/** Milliseconds for the surface of the zones read, and how many. */
export type Spent = { zones: number; hidden: number; scatter: number };

/** The thread of the server: under the test runner, the same code takes three times as long. */
export const newGenerator = (): Generator => new Generator({ files: [MAP_FILES({}).at(-1)!], seed: SEED }, (message, fields) => console.warn(message, fields));
const generator = newGenerator();

const SPREAD = new Set(SOURCES.filter((s) => s.together).map((s) => s.key));
/** What the server gives there, with what lot A hides and what this lot adds. The draws of the game are others. */
export async function survey(zones: readonly number[], spent: Spent = { zones: 0, hidden: 0, scatter: 0 }): Promise<Survey> {
  const out: Survey = new Map();
  const of = (chunk: number, { biomes }: Pick<ZoneTerrain, 'biomes'>): { area: number; shore: number; count: Map<string, number> } => {
    const biome = content.biomes.byId(biomes[chunk]!)!.key as BiomeKey;
    let here = out.get(biome);
    if (!here) out.set(biome, (here = { area: 0, shore: 0, count: new Map() }));
    return here;
  };
  const add = (count: Map<string, number>, key: string, n = 1): void => void count.set(key, (count.get(key) ?? 0) + n);
  for (const zone of zones) {
    const surface = await generator.zone(zone);
    for (let n = 0; n < DRAWS; n++) {
      const start = performance.now();
      const hidden = drawHidden(rng(SEED, zone, n), zone, surface);
      spent.hidden += (performance.now() - start) / DRAWS;
      for (const [level, x, y, key] of hidden.objects) if (level === 0 && SPREAD.has(key)) add(of(Math.floor(y / CHUNK_TILES) * ZONE_CHUNKS + Math.floor(x / CHUNK_TILES), surface).count, key, READ / DRAWS);
      for (const level of n < READ ? [0, -1] : []) {
        const terrain = levelOf(zone, level, surface, hidden);
        const before = performance.now();
        scatter(zone, level, terrain, SEED + n);
        if (level === 0) spent.scatter += (performance.now() - before) / READ;
        for (let chunk = 0; chunk < terrain.biomes.length; chunk++) {
          const here = of(chunk, terrain);
          let [area, wet] = [0, false];
          for (let t = 0; t < CHUNK_TILES ** 2; t++) {
            const i = (Math.floor(chunk / ZONE_CHUNKS) * CHUNK_TILES + Math.floor(t / CHUNK_TILES)) * ZONE_TILES + (chunk % ZONE_CHUNKS) * CHUNK_TILES + (t % CHUNK_TILES);
            const g = content.grounds.byId(terrain.ground[i]!)!;
            // A cellar is no place to prospect.
            if (!g.solid && (level === 0 || !g.cover)) area++;
            if (!g.solid && g.water) wet = true;
            const key = terrain.objects[i] ? content.objects.byId(terrain.objects[i]!)!.key : '';
            if (key && (level < 0 || !SPREAD.has(key))) add(here.count, key);
          }
          here.area += area;
          if (wet) here.shore += area;
        }
      }
    }
    spent.zones++;
  }
  return out;
}

/** Where the outcrops of some ores are, in tiles from the corner of the zone, for some draws: the game keeps one that nobody can foresee. */
export async function outcropsOf(zone: number, ores: readonly string[], draws: number): Promise<{ x: number; y: number; key: string }[][]> {
  const surface = await generator.zone(zone);
  return Array.from({ length: draws }, (_, n) => drawHidden(rng(zone, n), zone, surface).objects.flatMap(([level, x, y, key]) => (level === 0 && ores.includes(key) ? [{ x, y, key }] : [])));
}

/** Ground where one looks for it, in tiles: along the water for what is in it. */
const groundFor = (found: Survey, biome: BiomeKey, key: string): number => found.get(biome)?.[key === 'fishing-spot' ? 'shore' : 'area'] ?? 0;
/** Tiles walked between two of them, reckoned as `every`. */
export const walkBetween = (found: Survey, biome: BiomeKey, key: string): number => groundFor(found, biome, key) / ((found.get(biome)?.count.get(key) ?? 0) * VIEW);
/** How many the sample should have met at such a distance, those of an outcrop counted once: under `ENOUGH`, nothing can be said. */
export const ENOUGH = 8;
export function due(found: Survey, biome: BiomeKey, s: Source, every: number): number {
  // What lot A draws on the surface is the same each time it is read.
  const draws = biome === 'underground' || s.key in PLACED ? READ : s.together ? DRAWS : 1;
  return ((groundFor(found, biome, s.key) / READ) * draws) / (every * VIEW * (s.together ?? 1));
}

/** By how much a figure is wrong. Under four tiles, one second of walk, how close things are no longer matters. */
export const wrongBy = (real: number, declared: number): number => {
  const [a, b] = [Math.max(real, 4), Math.max(declared, 4)];
  return Math.max(a / b, b / a);
};

/** The survey of a group in a process of its own: under the test runner, the same loops take four times as long. */
export async function surveyApart(group: keyof typeof SAMPLE): Promise<Survey> {
  const { stdout } = await promisify(execFile)(process.execPath, [fileURLToPath(import.meta.url), group], { maxBuffer: 2 ** 24 });
  const read = JSON.parse(stdout) as [BiomeKey, { area: number; shore: number; count: [string, number][] }][];
  return new Map(read.map(([biome, here]) => [biome, { ...here, count: new Map(here.count) }]));
}

/** `node tools/e-content/distances.ts`: every declared distance beside those measured, and what this work costs the server for each zone. */
if (import.meta.main) {
  // Waiting for a thread does not keep Node alive.
  const awake = setInterval(() => {}, 60_000);
  const group = process.argv[2] as keyof typeof SAMPLE | undefined;
  if (group) console.log(JSON.stringify([...(await survey(SAMPLE[group]))].map(([biome, here]) => [biome, { ...here, count: [...here.count] }])));
  else await compare();
  clearInterval(awake);
}
async function compare(): Promise<void> {
  const spent: Spent = { zones: 0, hidden: 0, scatter: 0 };
  const groups = [await survey(SAMPLE.cities, spent), await survey(SAMPLE.country, spent)];
  for (const s of SOURCES) {
    for (const [biome, every] of Object.entries(s.every) as [BiomeKey, number][]) {
      const read = groups.map((g) => (due(g, biome, s, every) < 1 ? '-' : walkBetween(g, biome, s.key).toFixed(0) + (due(g, biome, s, every) < ENOUGH ? '?' : '')).padStart(7));
      const off = groups.some((g) => due(g, biome, s, every) >= ENOUGH && wrongBy(walkBetween(g, biome, s.key), every) > 2);
      console.log(`${s.key.padEnd(18)}${biome.padEnd(12)}${String(every).padStart(5)} ${read.join(' ')}${off ? '  <<' : ''}`);
    }
  }
  console.log(`\nEach zone: ${(spent.hidden / spent.zones).toFixed(1)} ms to draw what it hides, ${(spent.scatter / spent.zones).toFixed(1)} ms to scatter objects on its surface (${spent.zones} zones)`);
}
