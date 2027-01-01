/** Pure rules of this lot needed by both the client and the server. Import it as '@bml/shared/rules/j-director/index'. */
import { type Vec, WORLD_TILES, ZONE_TILES, distance, zoneOrigin } from '../../coords.ts';
import type { Replicas } from '../../registry.ts';
import { REGION_ZONES } from '../../world.ts';

/** Side of a region, in tiles. */
export const REGION_TILES = REGION_ZONES * ZONE_TILES;
export const REGIONS = WORLD_TILES / REGION_TILES;
/** Radius of an event of a region: it overflows a little on its neighbours, for the weather knows no border. */
export const EVENT_TILES = 6000;
type Spell = Pick<Replicas['worldEvent'], 'startsAt' | 'endsAt' | 'zone' | 'radius'>;
/** Under way at this place. From zone to zone, like the radio of lot D: nobody is half in the cold. */
export function covers(e: Spell, at: Vec, now: number): boolean {
  if (now < e.startsAt || now >= e.endsAt) return false;
  if (e.zone === undefined) return true;
  const corner = { x: Math.floor(at.x / ZONE_TILES) * ZONE_TILES, y: Math.floor(at.y / ZONE_TILES) * ZONE_TILES };
  return distance(corner, zoneOrigin(e.zone)) <= e.radius;
}
