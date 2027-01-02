import { content } from '@bml/content';
import { ROOM_TILES, type Pos, indexInZone, tileKey, tileOf, wrapX, zoneIdAt } from '@bml/shared';
import type { Entity } from '../../core/api.ts';
import { type Home, defOf, tilesOf } from './home.ts';

const ground = (key: string): number => content.grounds.need(key).id;
const object = (key: string): number => content.objects.need(key).id;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const SLOW_MS = 3000;

/**
 * Floors above and the cellar. A stair under a roof turns the whole roof into a floor; a roof laid beside that floor makes it
 * larger. The way down stays as long as its floor: nobody wakes up locked in upstairs.
 */
export function levels({ ctx, ground: groundOf, touch }: Home): void {
  const [PLANKS, CEMENT, NOTHING] = [ground('plank-floor'), ground('cement-floor'), 0];
  const [DOWN, UP] = [object('steps-down'), object('steps-up')];
  const key = (at: Pos): string => String(tileKey(at.x, at.y, at.level));
  const roofed = (x: number, y: number, level: number): boolean => ctx.entities.structuresAt(x, y, level).some((e) => defOf(e)?.roof);
  /** Under a roof of the map: a ruin of one storey. */
  const covered = (x: number, y: number, level: number): boolean => !!content.grounds.byId(ctx.tiles.get(x, y, level)?.ground ?? 0)?.cover;
  const stairUnder = (x: number, y: number, level: number): boolean => ctx.entities.structuresAt(x, y, level - 1).some((e) => defOf(e)?.leads === 'up');
  /** What bears a floor: the roof under it, or the stair that comes out there, without which nobody would come down. */
  const borne = (at: Pos): boolean => roofed(at.x, at.y, at.level - 1) || stairUnder(at.x, at.y, at.level) || covered(at.x, at.y, at.level - 1);
  /** Whether one walks from there to a way down. Doors open. */
  function wayDown(from: Pos): boolean {
    const todo = [from];
    const seen = new Set([key(from)]);
    for (const t of todo) {
      if (content.objects.byId(ctx.tiles.get(t.x, t.y, t.level)?.object ?? 0)?.leads || todo.length > ROOM_TILES) return true;
      for (const [dx, dy] of SIDES) {
        const n = { x: wrapX(t.x + dx), y: t.y + dy, level: t.level };
        if (seen.has(key(n)) || (ctx.tiles.blocked(n.x, n.y, n.level) && !ctx.entities.structuresAt(n.x, n.y, n.level).some((e) => defOf(e)?.opens))) continue;
        seen.add(key(n));
        todo.push(n);
      }
    }
    return false;
  }
  const floorAt = (at: Pos): boolean => !!groundOf(at)?.upper[key(at)];
  function raise(x: number, y: number, level: number): void {
    const at = { x, y, level: level + 1 };
    if (floorAt(at) || ctx.tiles.get(x, y, level + 1)?.ground) return;
    if (!ctx.tiles.set({ ...at, ground: PLANKS, object: NOTHING })) return;
    groundOf(at)!.upper[key(at)] = 1;
    touch(at);
  }
  /** Floors whose roof has gone, kept in the air by what stands on them. */
  const loose = new Set<number>();
  function settle(at: Pos): void {
    if (!floorAt(at) || borne(at)) return void loose.delete(tileKey(at.x, at.y, at.level));
    // The level below sleeps: nobody knows what it bears.
    if (!ctx.tiles.get(at.x, at.y, at.level - 1)) return void loose.add(tileKey(at.x, at.y, at.level));
    const centre = { x: at.x + 0.5, y: at.y + 0.5, level: at.level };
    const there = ctx.entities.near(centre, 1).filter((e) => Math.floor(e.pos.x) === at.x && Math.floor(e.pos.y) === at.y);
    const people = there.filter((e) => e.kind !== 'item' && e.kind !== 'structure');
    if (ctx.entities.structuresAt(at.x, at.y, at.level).length || people.length) {
      loose.add(tileKey(at.x, at.y, at.level));
      // Left on an island in the air, he comes down with what was around him.
      if (people.length && !wayDown(at)) for (const e of people) void ctx.entities.changeLevel(e, at.level - 1).catch((err: Error) => ctx.log('warn', 'left in the air', { error: err.message }));
      return;
    }
    loose.delete(tileKey(at.x, at.y, at.level));
    const g = groundOf(at)!;
    const laid = g.laid[key(at)];
    delete g.laid[key(at)];
    delete g.upper[key(at)];
    touch(at);
    const below = { ...centre, level: at.level - 1 };
    // What lay on it falls with it.
    for (const e of there) void ctx.entities.changeLevel(e, at.level - 1).catch((err: Error) => ctx.log('warn', 'left in the air', { error: err.message }));
    if (laid) ctx.inventory.drop(below, [{ item: laid.item, qty: 1 }]);
    ctx.tiles.set({ ...at, ground: NOTHING, object: NOTHING });
  }

  async function openStair(e: Entity): Promise<void> {
    const [x, y, level] = [Math.floor(e.pos.x), Math.floor(e.pos.y), e.pos.level];
    const seen = new Set([`${x},${y}`]);
    const todo = [{ x, y }];
    /** Under the roof of the map, there may be a floor above, asleep. */
    const asleep: { x: number; y: number }[] = [];
    for (const t of todo) {
      if (covered(t.x, t.y, level) && !ctx.tiles.get(t.x, t.y, level + 1)) asleep.push(t);
      else raise(t.x, t.y, level);
      for (const [dx, dy] of SIDES) {
        const n = { x: wrapX(t.x + dx), y: t.y + dy };
        if (seen.has(`${n.x},${n.y}`) || seen.size >= ROOM_TILES || !(roofed(n.x, n.y, level) || covered(n.x, n.y, level))) continue;
        seen.add(`${n.x},${n.y}`);
        todo.push(n);
      }
    }
    if (asleep.length) {
      const zones = new Map(await Promise.all([...new Set(asleep.map((t) => zoneIdAt(t.x, t.y)))].map(async (zone) => [zone, await ctx.terrain.read(zone, level + 1)] as const)));
      // It may have been taken down, or the zone let go, during the wait.
      if (ctx.entities.get(e.id) !== e) return;
      for (const t of asleep) if (!zones.get(zoneIdAt(t.x, t.y))!.ground[indexInZone(t.x, t.y)]) raise(t.x, t.y, level);
    }
    ctx.tiles.set({ x, y, level: level + 1, object: DOWN });
  }
  async function dig(e: Entity): Promise<void> {
    const at = { x: Math.floor(e.pos.x), y: Math.floor(e.pos.y), level: e.pos.level - 1 };
    const first = await ctx.terrain.read(zoneIdAt(at.x, at.y), at.level);
    // It may have been taken down, or the zone let go, during the wait.
    if (ctx.entities.get(e.id) !== e) return;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const t = { x: wrapX(at.x + dx), y: at.y + dy, level: at.level };
        const now = zoneIdAt(t.x, t.y) === zoneIdAt(at.x, at.y) ? (ctx.tiles.get(t.x, t.y, t.level)?.ground ?? first.ground[indexInZone(t.x, t.y)]!) : undefined;
        if (now !== undefined && content.grounds.byId(now)?.opaque) ctx.tiles.set({ ...t, ground: CEMENT });
      }
    }
    ctx.tiles.set({ ...at, object: UP });
  }

  ctx.events.on('structure.built', ({ entity }) => {
    const e = ctx.entities.get(entity);
    const def = e && defOf(e);
    if (!e || !def) return;
    if (def.category === 'stair' && def.leads === 'up') void openStair(e).catch((err: Error) => ctx.log('warn', 'no floor above', { error: err.message }));
    else if (def.category === 'stair' && def.leads === 'down') void dig(e).catch((err: Error) => ctx.log('warn', 'cellar not dug', { error: err.message }));
    else if (def.roof) for (const t of tilesOf(e)) if (SIDES.some(([dx, dy]) => floorAt({ x: wrapX(t.x + dx), y: t.y + dy, level: e.pos.level + 1 }))) raise(t.x, t.y, e.pos.level);
  });
  ctx.guard('structure.remove', (_p, e) => {
    if (!defOf(e)?.roof) return undefined;
    const level = e.pos.level + 1;
    if (tilesOf(e).some((t) => stairUnder(t.x, t.y, level))) return 'home.no.stairUnder';
    return tilesOf(e).some((t) => floorAt({ ...t, level }) && (ctx.entities.structuresAt(t.x, t.y, level).length || ctx.entities.near({ x: t.x + 0.5, y: t.y + 0.5, level }, 0.8).length)) ? 'home.no.above' : undefined;
  });
  ctx.events.on('structure.removed', ({ structure, at }) => {
    const t = { x: Math.floor(at.x), y: Math.floor(at.y), level: at.level };
    const def = content.structures.get(structure);
    if (def?.roof || def?.leads === 'up') settle({ ...t, level: t.level + 1 });
    // All it covered: a long piece may hold two tiles.
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) settle({ x: wrapX(t.x + dx), y: t.y + dy, level: t.level });
  });
  let next = 0;
  ctx.system(960, () => {
    const t = performance.now();
    if (t < next) return;
    next = t + SLOW_MS;
    for (const k of loose) settle(tileOf(k));
  });
  ctx.onReset(() => loose.clear());
  ctx.zones.onLoad((zone) => {
    for (const k of Object.keys(ctx.zones.data(zone, () => ({ upper: {}, laid: {} })).upper)) {
      const at = tileOf(Number(k));
      if (!borne(at)) loose.add(Number(k));
    }
  });
  // Somebody asleep upstairs when the house fell: he wakes up on the ground.
  ctx.events.on('player.entered', ({ player }) => {
    const p = ctx.players.get(player);
    if (!p || p.pos.level <= 0) return;
    const t = ctx.tiles.get(Math.floor(p.pos.x), Math.floor(p.pos.y), p.pos.level);
    if (t && !t.ground) void ctx.players.teleport(p, { ...p.pos, level: 0 }).catch((e: Error) => ctx.log('warn', 'left upstairs', { error: e.message }));
  });
}
