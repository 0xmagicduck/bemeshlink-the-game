import { content } from '@bml/content';
import { type PlanTile, planBuilding } from '@bml/shared/rules/q-homes/index';
import { CHUNK_TILES, ZONE_CHUNKS, ZONE_TILES, type ZoneTerrain, emptyTerrain, hash, heightAt, valueNoise, zoneOrigin } from '@bml/shared';

const ground = (key: string): number => content.grounds.need(key).id;
const object = (key: string): number => content.objects.need(key).id;

/**
 * The world of the tests of the core (`startGame`): every zone alike, with a house, a ramp and a gallery at known places.
 * The game itself uses `generate.ts`, with or without map data.
 */
export async function proceduralTerrain(zone: number, seed: number, level: number): Promise<ZoneTerrain> {
  const out = emptyTerrain();
  // Above: nothing to stand on, ground 0.
  if (level > 0) return out;
  if (level < 0) return underground(out, level);
  const o = zoneOrigin(zone);
  const [grass, meadow, dirt, sand, rock, water, shallows] = ['grass', 'meadow', 'dirt', 'sand', 'rock', 'water', 'shallows'].map(ground) as [number, number, number, number, number, number, number];
  const [tree, boulder, bush] = ['tree', 'boulder', 'bush'].map(object) as [number, number, number];
  for (let y = 0; y < ZONE_TILES; y++) {
    // Leaves room for the 10 Hz tick of the zones already running.
    if (y % 32 === 0) await new Promise((r) => setImmediate(r));
    for (let x = 0; x < ZONE_TILES; x++) {
      const [wx, wy] = [o.x + x, o.y + y];
      const wet = valueNoise(wx, wy, 128, seed) * 0.75 + valueNoise(wx, wy, 32, seed + 1) * 0.25;
      const wood = valueNoise(wx, wy, 64, seed + 2);
      const i = y * ZONE_TILES + x;
      const draw = hash(seed, wx, wy) / 2 ** 32;
      if (wet > 0.8) out.ground[i] = water;
      else if (wet > 0.77) out.ground[i] = shallows;
      else if (wet > 0.74) out.ground[i] = sand;
      else {
        out.ground[i] = wet < 0.16 ? rock : wet < 0.22 ? dirt : wood < 0.45 ? meadow : grass;
        if (wet < 0.22 ? draw < 0.03 : draw < 0.002) out.objects[i] = boulder;
        else if (wood > 0.6 && draw < 0.1) out.objects[i] = tree;
        else if (draw > 0.992) out.objects[i] = bush;
      }
    }
  }
  for (let cy = 0; cy < ZONE_CHUNKS; cy++) {
    for (let cx = 0; cx < ZONE_CHUNKS; cx++) {
      const [wx, wy] = [o.x + cx * CHUNK_TILES + 16, o.y + cy * CHUNK_TILES + 16];
      const biome = heightAt(wx, wy) > 420 ? 'upland' : valueNoise(wx, wy, 64, seed + 2) > 0.6 ? 'forest' : 'plain';
      out.biomes[cy * ZONE_CHUNKS + cx] = content.biomes.need(biome).id;
    }
  }
  hamlet(out, zone, seed);
  return out;
}

const MIDDLE = ZONE_TILES / 2;
const STAIR = { x: MIDDLE + 8, y: MIDDLE };
const set = (out: ZoneTerrain, x: number, y: number, tile: { ground?: string; object?: string }): void => {
  const i = y * ZONE_TILES + x;
  if (tile.ground) out.ground[i] = ground(tile.ground);
  out.objects[i] = tile.object ? object(tile.object) : 0;
};

/** One gallery, from one side of the zone to the other, under the ramp. The rest is rock. */
function underground(out: ZoneTerrain, level: number): ZoneTerrain {
  out.ground.fill(ground('bedrock'));
  if (level < -1) return out;
  for (let y = MIDDLE - 2; y <= MIDDLE + 2; y++) for (let x = 0; x < ZONE_TILES; x++) set(out, x, y, { ground: 'gallery' });
  set(out, STAIR.x, STAIR.y, { object: 'stair-up' });
  return out;
}

const OBJECT: Partial<Record<PlanTile['tile'], string>> = { wall: 'house-wall', window: 'window', door: 'door-closed' };
/** One house that can be entered, and the ramp, in a clearing in the middle of each zone. */
function hamlet(out: ZoneTerrain, zone: number, seed: number): void {
  for (let y = MIDDLE - 8; y < MIDDLE + 8; y++) for (let x = MIDDLE - 8; x < MIDDLE + 12; x++) set(out, x, y, { ground: 'meadow' });
  const width = 8;
  const { tiles } = planBuilding({ footprint: new Uint8Array(width * 6).fill(1), width, seed: hash(seed, zone) });
  for (const t of tiles) set(out, MIDDLE - 4 + t.x, MIDDLE - 3 + t.y, { ground: 'floorboards', ...(OBJECT[t.tile] && { object: OBJECT[t.tile]! }) });
  set(out, STAIR.x, STAIR.y, { object: 'stair-down' });
}
