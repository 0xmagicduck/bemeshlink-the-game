import { content } from '../../packages/content/src/index.ts';
import type { Vec } from '../../packages/shared/src/index.ts';
import type { Player } from '../game.ts';
import { openNear } from '../a-world/ground.ts';

/**
 * Takes a player to a square of bare ground, `reach` tiles on each side of him. `openNear` knows the map; what lot E hides
 * there (bushes, wrecks) is known only once one sees it.
 */
export async function clearing(p: Player, near: Vec, reach = 4): Promise<Vec> {
  for (let go = 0; go < 8; go++) {
    const spot = await look(p, { x: near.x + go * 60, y: near.y + (go % 3) * 45 }, reach);
    if (spot) return spot;
  }
  throw new Error('no bare ground around here');
}

async function look(p: Player, near: Vec, reach: number): Promise<Vec | undefined> {
  await p.teleport(await openNear(near, 6));
  // The map of the new place arrives after the player does.
  await p.page.waitForFunction(() => {
    const { world } = (globalThis as unknown as { bml: { world: { predicted: Vec; tile(x: number, y: number): unknown } } }).bml;
    return [-20, 20].every((far) => world.tile(Math.floor(world.predicted.x), Math.floor(world.predicted.y) + far) && world.tile(Math.floor(world.predicted.x) + far, Math.floor(world.predicted.y)));
  });
  const spot = await p.page.evaluate(([r, open]) => {
    const { world } = (globalThis as unknown as { bml: { world: { predicted: Vec; tile(x: number, y: number): { ground: number; object: number } | undefined; blocked(x: number, y: number): boolean; entities: Map<number, { kind: string; shown: Vec }> } } }).bml;
    const [cx, cy] = [Math.floor(world.predicted.x), Math.floor(world.predicted.y)];
    const things = [...world.entities.values()].filter((e) => e.kind !== 'player').map((e) => e.shown);
    const bare = (x: number, y: number): boolean => open.includes(world.tile(x, y)?.ground ?? -1) && !world.tile(x, y)!.object && !world.blocked(x, y) && !things.some((e) => Math.floor(e.x) === x && Math.floor(e.y) === y);
    for (let far = 0; far < 28; far++) for (let y = -far; y <= far; y++) for (let x = -far; x <= far; x++) {
      if (Math.max(Math.abs(x), Math.abs(y)) !== far) continue;
      let clear = true;
      for (let dy = -r; clear && dy <= r; dy++) for (let dx = -r; clear && dx <= r; dx++) clear = bare(cx + x + dx, cy + y + dy);
      if (clear) return { x: cx + x + 0.5, y: cy + y + 0.5 };
    }
    return undefined;
  }, [reach, content.grounds.list.filter((g) => !g.solid && !g.water && !g.cover).map((g) => g.id)] as const);
  if (spot) await p.teleport(spot);
  return spot;
}
