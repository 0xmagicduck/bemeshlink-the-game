import { content, tileSolid } from '@bml/content';
import { type Pos, type Rng, type StoryPlace, type Vec, WORLD_TILES, ZONE_CHUNKS, ZONE_TILES, type ZoneTerrain, clampY, deltaX, distance, heightAt, indexInZone, wrapX, zoneIdAt, zoneOrigin } from '@bml/shared';

/** Zones read for one place, tens of ms each: `shortcut: a village further than these is not found, read a map of the pois when lot A has one`. */
const ZONES = 6;
const TILES = 40;
/** Between two heights: a hill is this much above what surrounds it. */
const HILL = { away: 120, metres: 6 };

type Spot = Pos & { score: number };
type Terrain = { at: Vec; zone: ZoneTerrain };

/**
 * A place as it is written becomes one of the map. The criteria are in the order of their weight: all those that hold one after
 * the other, else the first that holds alone. `distance` is enough, so there is always an answer: at sea, in a desert, without a map.
 */
export async function choosePlace(from: Pos, { distance: [min, max], prefer }: Pick<StoryPlace, 'distance' | 'prefer'>, rng: Rng, read: (zone: number) => Promise<ZoneTerrain>): Promise<Pos> {
  const here: Vec = { x: from.x, y: from.y };
  const ring = (r: number, turn: number): Vec => ({ x: wrapX(here.x + Math.cos(turn) * r), y: clampY(here.y + Math.sin(turn) * r) });
  const first = rng.next() * 2 * Math.PI;
  const aims = Array.from({ length: max < 40 ? 1 : ZONES * 3 }, (_, i) => ring(min + (max - min) * (0.2 + 0.7 * rng.next()), first + (i * 2 * Math.PI) / (ZONES * 1.5)));
  const zones = [...new Set(aims.map((p) => zoneIdAt(p.x, p.y)))].slice(0, ZONES);
  let best: Spot | undefined;
  // The level of who asks only matters for a place at his feet.
  const level = max < 40 ? from.level : 0;
  for (const id of zones) {
    const terrain: Terrain = { at: zoneOrigin(id), zone: await read(id) };
    for (const spot of spots(terrain, here, [min, max], prefer, rng, level)) if (!best || spot.score > best.score) best = spot;
    if (best && best.score >= prefer.length * 10 + 1) break;
  }
  if (!best) return { ...(max < 40 ? here : aims[0]!), level };
  return { x: best.x, y: best.y, level: best.level };
}

function* spots({ at, zone }: Terrain, from: Vec, [min, max]: readonly [number, number], prefer: StoryPlace['prefer'], rng: Rng, level: number): Generator<Spot> {
  const within = (p: Vec): boolean => distance(from, p) >= min && distance(from, p) <= max;
  const tile = (p: Vec): { ground: number; object: number } | undefined => {
    const [x, y] = [p.x - at.x, p.y - at.y];
    if (x < 0 || y < 0 || x >= ZONE_TILES || y >= ZONE_TILES) return undefined;
    const i = indexInZone(x, y);
    return { ground: zone.ground[i]!, object: zone.objects[i]! };
  };
  const dry = (p: Vec): boolean => {
    const t = tile(p);
    return t !== undefined && !tileSolid(t.ground, t.object) && !content.grounds.byId(t.ground)?.water && !content.grounds.byId(t.ground)?.cover;
  };
  /** The nearest tile one can stand on, so that nothing is planted in a wall. */
  const stand = (p: Vec): Vec | undefined => {
    for (let r = 0; r <= 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += r && Math.abs(dy) < r ? 2 * r : 1) if (dry({ x: p.x + dx, y: p.y + dy })) return { x: p.x + dx, y: p.y + dy };
    return undefined;
  };
  const score = (p: Vec, poi?: string): number => {
    const held = prefer.map((c) => {
      if ('poi' in c) return c.poi === poi;
      if ('biome' in c) return content.biomes.get(c.biome)?.id === zone.biomes[Math.floor((p.y - at.y) / 32) * ZONE_CHUNKS + Math.floor((p.x - at.x) / 32)];
      if ('ground' in c) return around(p, 2).some((t) => t.ground === content.grounds.get(c.ground)?.id);
      if ('object' in c) return around(p, 8).some((t) => t.object === content.objects.get(c.object)?.id);
      if ('shore' in c) return around(p, 5).some((t) => content.grounds.byId(t.ground)?.water);
      if ('height' in c) {
        const mean = [[1, 0], [-1, 0], [0, 1], [0, -1]].reduce((s, [dx, dy]) => s + heightAt(p.x + dx! * HILL.away, p.y + dy! * HILL.away), 0) / 4;
        return c.height === 'hill' ? heightAt(p.x, p.y) - mean > HILL.metres : mean - heightAt(p.x, p.y) > HILL.metres;
      }
      return false;
    });
    const row = held.indexOf(false) < 0 ? held.length : held.indexOf(false);
    // Between equals, the most open: a yard between four walls may have no door.
    const open = [...ring2(p, 4)];
    return 1 + (row ? row * 10 : held.includes(true) ? 9 - Math.min(held.indexOf(true), 8) : 0) + (0.9 * open.filter(dry).length) / open.length;
  };
  function* ring2(p: Vec, r: number): Generator<Vec> {
    for (let dy = -r; dy <= r; dy += Math.max(1, r >> 1)) for (let dx = -r; dx <= r; dx += Math.max(1, r >> 1)) yield { x: p.x + dx, y: p.y + dy };
  }
  const around = (p: Vec, r: number): { ground: number; object: number }[] => [...ring2(p, r)].flatMap((q) => tile(q) ?? []);

  const whole = (p: Vec): Vec => ({ x: Math.floor(p.x), y: Math.floor(p.y) });
  for (const poi of zone.pois) {
    if (!within(poi) || !prefer.some((c) => 'poi' in c && c.poi === poi.kind)) continue;
    const p = poi.level === 0 ? stand(whole(poi)) : whole(poi);
    if (p) yield { x: p.x + 0.5, y: p.y + 0.5, level: poi.level, score: score(p, poi.kind) };
  }
  for (const c of prefer) {
    if (!('object' in c)) continue;
    const id = content.objects.get(c.object)?.id;
    for (let i = zone.objects.indexOf(id ?? -1); i >= 0; i = zone.objects.indexOf(id!, i + 1)) {
      const o = { x: at.x + (i % ZONE_TILES), y: at.y + Math.floor(i / ZONE_TILES) };
      const p = within(o) ? stand(o) : undefined;
      if (!p) continue;
      yield { x: p.x + 0.5, y: p.y + 0.5, level: 0, score: 8 };
      break;
    }
  }
  for (let n = 0; n < (max < 40 ? 1 : TILES); n++) {
    // Any place of this zone that is far enough and not too far.
    const turn = rng.next() * 2 * Math.PI;
    const r = min + (max - min) * Math.sqrt(rng.next());
    const any = max < 40 ? from : n % 2 ? { x: at.x + rng.int(4, ZONE_TILES - 5), y: at.y + rng.int(4, ZONE_TILES - 5) } : { x: wrapX(from.x + Math.cos(turn) * r), y: clampY(from.y + Math.sin(turn) * r) };
    const p = whole(any);
    if (!within(p) && max >= 40) continue;
    if (!tile(p)) continue;
    const s = level === 0 ? stand(p) : p;
    if (s && Math.abs(deltaX(s.x, from.x)) < WORLD_TILES / 4) yield { x: s.x + 0.5, y: s.y + 0.5, level, score: score(s) };
  }
}
