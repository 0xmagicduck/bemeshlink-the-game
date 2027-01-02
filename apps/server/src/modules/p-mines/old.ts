import { content, tileSolid } from '@bml/content';
import { stratumAt } from '@bml/content/p-mines/rocks';
import { ZONE_TILES, type ZoneTerrain, hash, indexInZone, valueNoise, zoneOrigin } from '@bml/shared';

/**
 * Shape of the underground, as everybody finds it: the rock of each depth, and the workings somebody left. The same bytes in every
 * process. Everything hidden (ores, gas, springs) is drawn elsewhere and never written here.
 */
const ground = (key: string): number => content.grounds.need(key).id;
const object = (key: string): number => content.objects.need(key).id;
const [BEDROCK, RAILS] = ['bedrock', 'rails'].map(ground) as [number, number];
const [MOUTH, EXIT, PROP, FUNGUS] = ['mine-mouth', 'mine-exit', 'rotten-prop', 'glow-fungus'].map(object) as [number, number, number, number];

/** One zone out of so many, 620 metres wide in Belgium, has an old mine. */
const RARITY = 7;
export const OLD_LEVELS = 3;
/** Half length of a gallery. Its two ends are the two inclines. */
const HALF = 30;
const MARGIN = 72;
const TRIES = 60;
export const ARENA = 8;
type Spot = { x: number; y: number };

/** Ground an incline can start from: dry, natural, with room around it. */
const fits = (surface: ZoneTerrain, x: number, y: number): boolean => {
  for (let j = y - 1; j <= y + 1; j++) for (let i = x - 1; i <= x + 1; i++) {
    const at = indexInZone(i, j);
    const g = content.grounds.byId(surface.ground[at]!);
    if (!g || g.water || g.cover || g.unbuildable || ['asphalt', 'pavement', 'deck', 'concrete', 'track'].includes(g.key) || tileSolid(surface.ground[at]!, surface.objects[at]!) || (i === x && j === y && surface.objects[at])) return false;
  }
  return true;
};
/** Where the old mine of a zone begins, in tiles from its corner. `surface` may already carry it. */
export function oldMine(zone: number, seed: number, surface: ZoneTerrain): Spot | undefined {
  if (hash(seed, zone, 0x6d696e65) % RARITY) return undefined;
  const places = Array.from({ length: TRIES }, (_, n) => ({ x: MARGIN + (hash(seed, zone, n, 1) % (ZONE_TILES - 2 * MARGIN)), y: MARGIN + (hash(seed, zone, n, 2) % (ZONE_TILES - 2 * MARGIN)) }));
  return places.find((p) => surface.objects[indexInZone(p.x, p.y)] === MOUTH) ?? places.find((p) => fits(surface, p.x, p.y));
}

/** Galleries of one level: a main one with its rails, cross-cuts, and at the bottom the chamber where the shearer still works. */
function dig(out: ZoneTerrain, zone: number, seed: number, level: number, at: Spot): void {
  const floor = ground(stratumAt(level).floor);
  const open = (x: number, y: number, object = 0, tile = floor): void => {
    const i = indexInZone(x, y);
    [out.ground[i], out.objects[i]] = [tile, object];
  };
  const draw = (...of: number[]): number => hash(seed, zone, level, ...of);
  // Each level starts where the one above ends.
  const down = level % 2 ? 1 : -1;
  const [first, last] = level % 2 ? [at.x, at.x + HALF] : [at.x + HALF, at.x];
  for (let x = Math.min(first, last) - 1; x <= Math.max(first, last) + 1; x++) for (let y = at.y - 1; y <= at.y + 1; y++) open(x, y, y !== at.y && x % 4 === 0 && draw(x, y) % 5 ? PROP : 0, y === at.y && draw(x, 9) % 9 ? RAILS : floor);
  for (let x = Math.min(first, last) + 5; x < Math.max(first, last) - 3; x += 6) {
    const side = draw(x) % 2 ? 1 : -1;
    const length = 5 + (draw(x, 1) % 14);
    for (let n = 2; n < 2 + length; n++) for (let w = 0; w < 2; w++) open(x + w, at.y + side * n, w === 0 && n % 5 === 2 && draw(x, n) % 3 ? PROP : 0);
  }
  open(level % 2 ? at.x : at.x + HALF, at.y, EXIT);
  const origin = zoneOrigin(zone);
  const poi = (kind: 'dungeon' | 'boss', x: number, y: number, radius: number, name?: string): void => void out.pois.push({ kind, x: origin.x + x + 0.5, y: origin.y + y + 0.5, level, radius, ...(name && { name }) });
  poi('dungeon', at.x + HALF / 2, at.y, HALF / 2 + 4);
  if (level > -OLD_LEVELS) return open(level % 2 ? at.x + HALF : at.x, at.y, MOUTH);
  // Pillars left in the ore carry the chamber.
  const middle = { x: last + down * (ARENA + 1), y: at.y };
  for (let y = -ARENA; y <= ARENA; y++) for (let x = -ARENA; x <= ARENA; x++) {
    if (x * x + y * y > ARENA * ARENA || ((x + 2) % 4 === 0 && (y + 2) % 4 === 0)) continue;
    open(middle.x + x, middle.y + y, 0, y === 0 ? RAILS : floor);
  }
  poi('boss', middle.x, middle.y, ARENA, 'the-hewer');
}

/** Everything of this lot that the generator shows. `surface`: level 0 of the zone. */
export async function shape(zone: number, level: number, out: ZoneTerrain, seed: number, surface: () => Promise<ZoneTerrain>): Promise<void> {
  if (level > 0) return;
  if (level === 0) {
    const at = oldMine(zone, seed, out);
    if (at) out.objects[indexInZone(at.x, at.y)] = MOUTH;
    return;
  }
  const rock = ground(stratumAt(level).rock);
  const origin = zoneOrigin(zone);
  for (let i = 0; i < out.ground.length; i++) {
    if (out.ground[i] === BEDROCK) out.ground[i] = rock;
    // Light of the deep caves: in patches, where nothing stands.
    else if (level <= -2 && !out.objects[i] && !content.grounds.byId(out.ground[i]!)?.solid) {
      const [x, y] = [origin.x + (i % ZONE_TILES), origin.y + Math.floor(i / ZONE_TILES)];
      if (hash(seed, x, y, level) % 7 === 0 && valueNoise(x, y, 8, seed + level) > 0.62) out.objects[i] = FUNGUS;
    }
  }
  if (level < -OLD_LEVELS) return;
  const at = oldMine(zone, seed, await surface());
  if (at) dig(out, zone, seed, level, at);
}
