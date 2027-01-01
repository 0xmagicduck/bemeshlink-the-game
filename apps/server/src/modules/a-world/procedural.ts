import { content } from '@bml/content';
import { CHUNK_TILES, ZONE_CHUNKS, ZONE_TILES, type ZoneTerrain, emptyTerrain, hash, heightAt, valueNoise, zoneOrigin } from '@bml/shared';

const ground = (key: string): number => content.grounds.need(key).id;
const object = (key: string): number => content.objects.need(key).id;

/** Provisional generator, without map data. Lot A replaces it; the rule that stays is: same zone, same bytes. */
export async function proceduralTerrain(zone: number, seed: number): Promise<ZoneTerrain> {
  const out = emptyTerrain();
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
  return out;
}
