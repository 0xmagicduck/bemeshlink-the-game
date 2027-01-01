import { type Surface, generate } from '../../apps/server/src/modules/a-world/generate.ts';
import { MAP_FILES, WorldMap } from '../../apps/server/src/modules/a-world/map.ts';
import { scatter } from '../../apps/server/src/modules/e-content/scatter.ts';
import { content, tileSolid } from '../../packages/content/src/index.ts';
import { type Vec, ZONE_TILES, indexInZone, lonLatToTile, zoneIdAt, zoneOrigin } from '../../packages/shared/src/index.ts';
import type { Player } from '../game.ts';

export const BRUSSELS = lonLatToTile({ lon: 4.3517, lat: 50.8466 });

const map = WorldMap.open(MAP_FILES(process.env));
const drawn = new Map<number, Promise<Surface>>();
/** The ground the server has around a place: same map, same seed as `npm run dev -- --test`, and what the lots lay on it (`terrain.refine`). */
export function groundAt(x: number, y: number): Promise<Surface> {
  const zone = zoneIdAt(x, y);
  const seed = Number(process.env.BML_SEED ?? 1);
  if (!drawn.has(zone)) {
    drawn.set(zone, map.then((m) => generate(m, zone, seed)).then((surface) => {
      // What another lot lays on it: a place is not open with a boulder in the middle.
      scatter(zone, 0, surface, seed);
      return surface;
    }));
  }
  return drawn.get(zone)!;
}

/** A shut door on the south of a house, nearest to a place: free ground in front of it, two free tiles behind. */
export async function doorNear(at: Vec): Promise<Vec> {
  const surface = await groundAt(at.x, at.y);
  const origin = zoneOrigin(zoneIdAt(at.x, at.y));
  const taken = new Set(surface.furniture.filter((f) => f.level === 0).map((f) => `${f.x},${f.y}`));
  const shut = content.objects.need('door-closed').id;
  const tile = (x: number, y: number) => ({ ground: surface.ground[indexInZone(x, y)]!, object: surface.objects[indexInZone(x, y)]! });
  const free = (x: number, y: number): boolean => !tileSolid(tile(x, y).ground, tile(x, y).object) && !tile(x, y).object && !taken.has(`${x},${y}`);
  const indoors = (x: number, y: number): boolean => content.grounds.byId(tile(x, y).ground)?.cover === true;
  let best: Vec | undefined;
  const far = (d: Vec): number => Math.hypot(d.x + origin.x - at.x, d.y + origin.y - at.y);
  for (let y = 8; y < 504; y++) {
    for (let x = 8; x < 504; x++) {
      if (tile(x, y).object !== shut || (best && far({ x, y }) >= far(best))) continue;
      if ([1, 2, 3].every((d) => free(x, y + d) && !indoors(x, y + d)) && [1, 2].every((d) => free(x, y - d) && indoors(x, y - d))) best = { x, y };
    }
  }
  if (!best) throw new Error('no door on the south of a house');
  return { x: origin.x + best.x, y: origin.y + best.y };
}

/** Middle of the nearest square of open air, 2 `reach` + 1 tiles wide, with nothing on it: two players there see each other. */
export async function openNear(at: Vec, reach = 5): Promise<Vec> {
  const surface = await groundAt(at.x, at.y);
  const origin = zoneOrigin(zoneIdAt(at.x, at.y));
  const clear = (x: number, y: number): boolean => {
    const i = indexInZone(x, y);
    const ground = content.grounds.byId(surface.ground[i]!)!;
    return !surface.objects[i] && !ground.solid && !ground.water && !ground.cover;
  };
  const side = Array.from({ length: 2 * reach + 1 }, (_, i) => i - reach);
  const open: Vec[] = [];
  for (let y = reach; y < ZONE_TILES - reach; y++) for (let x = reach; x < ZONE_TILES - reach; x++) if (side.every((dy) => side.every((dx) => clear(x + dx, y + dy)))) open.push({ x: origin.x + x + 0.5, y: origin.y + y + 0.5 });
  const far = (p: Vec): number => Math.hypot(p.x - at.x, p.y - at.y);
  if (!open.length) throw new Error('no open ground');
  return open.reduce((a, b) => (far(b) < far(a) ? b : a));
}

/** Nearest hidden place of a kind, from the server: it is drawn by chance, no test can compute it. */
export const find = (p: Player, kind: string, level: number, from: Vec): Promise<Vec> =>
  p.page.evaluate(
    (args) => {
      const { bml } = globalThis as unknown as { bml: { net: { on(name: string, then: (r: { ok: boolean; lines: string[] }) => void): void }; send(name: string, data: unknown): void } };
      return new Promise<{ x: number; y: number }>((resolve, reject) => {
        bml.net.on('admin.result', ({ ok, lines }) => (ok && lines.length === 2 ? resolve({ x: Number(lines[0]), y: Number(lines[1]) }) : ok || reject(new Error(lines[0]))));
        bml.send('admin.command', { name: 'find', args });
      });
    },
    [kind, level, from.x, from.y].map(String),
  );
