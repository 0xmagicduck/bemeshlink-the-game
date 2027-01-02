import { expect } from '@playwright/test';
import { content } from '../../packages/content/src/index.ts';
import { type Vec, ZONE_TILES, indexInZone, zoneIdAt, zoneOrigin } from '../../packages/shared/src/index.ts';
import { groundAt } from '../a-world/ground.ts';
import type { Player } from '../game.ts';

declare const bml: {
  world: { containers: { value: Map<number, { slots: ({ item: number; qty: number } | undefined)[] }> }; entities: Map<number, { kind: string; def: number; shown: Vec & { level: number } }>; predicted: Vec & { level: number } };
  scene: { toPage(at: Vec): Vec; view: { scale: number } };
};
export const structure = (key: string): number => content.structures.need(key).id;
export const costOf = (key: string): readonly { item: string; qty: number }[] => {
  const piece = content.items.list.find((i) => i.places === key);
  return piece ? [{ item: piece.key, qty: 1 }] : content.structures.need(key).cost;
};
/** Middle of the nearest field, so many tiles each way, where one may build: streets and squares are open too, and refuse it. */
export async function lawnNear(at: Vec, reach: number, high = reach): Promise<Vec> {
  const surface = await groundAt(at.x, at.y);
  const origin = zoneOrigin(zoneIdAt(at.x, at.y));
  const taken = new Set(surface.furniture.map((f) => indexInZone(f.x, f.y)));
  const clear = (i: number): boolean => {
    const ground = content.grounds.byId(surface.ground[i]!)!;
    return !surface.objects[i] && !taken.has(i) && !ground.solid && !ground.water && !ground.cover && !ground.unbuildable;
  };
  const side = (n: number): number[] => Array.from({ length: 2 * n + 1 }, (_, i) => i - n);
  const [columns, rows] = [side(reach), side(high)];
  let best: Vec | undefined;
  const far = (p: Vec): number => Math.hypot(p.x - at.x, p.y - at.y);
  for (let y = high; y < ZONE_TILES - high; y++) for (let x = reach; x < ZONE_TILES - reach; x++) {
    const p = { x: origin.x + x + 0.5, y: origin.y + y + 0.5 };
    if ((!best || far(p) < far(best)) && rows.every((dy) => columns.every((dx) => clear(indexInZone(x + dx, y + dy))))) best = p;
  }
  if (!best) throw new Error('no lawn');
  return best;
}
/** In the bag, for sure: the order goes through another process. */
export async function give(p: Player, key: string, qty = 1): Promise<void> {
  const id = content.items.need(key).id;
  const count = (): Promise<number> => p.page.evaluate((i) => [...bml.world.containers.value.values()].reduce((n, c) => n + c.slots.reduce((m, s) => m + (s?.item === i ? s.qty : 0), 0), 0), id);
  const before = await count();
  await p.command('give', id, qty);
  for (let i = 0; i < 100 && (await count()) < before + qty; i++) await p.page.waitForTimeout(20);
}

/** One who builds by the same intents as the crate, standing wherever his arm needs. */
export class Builder {
  readonly p: Player;
  constructor(p: Player) {
    this.p = p;
  }
  there = (key: string, x: number, y: number): Promise<number | undefined> =>
    this.p.page.evaluate(([def, x, y]) => [...bml.world.entities].find(([, e]) => e.kind === 'structure' && e.def === def && Math.floor(e.shown.x) === x && Math.floor(e.shown.y) === y)?.[0], [structure(key), x, y] as const);
  async stand(x: number, y: number, level = 0): Promise<void> {
    await this.p.command('tp', x + 0.5, y + 0.5, level);
    await this.p.page.waitForFunction(([x, y, level]) => Math.hypot(bml.world.predicted.x - x - 0.5, bml.world.predicted.y - y - 0.5) < 0.7 && bml.world.predicted.level === level, [x, y, level] as const);
  }
  /** Gives what it costs, puts it down, and waits to see it. */
  async put(key: string, x: number, y: number, rot = 0): Promise<number> {
    for (const { item, qty } of costOf(key)) await give(this.p, item, qty);
    await this.p.send('build.place', { structure: structure(key), x, y, rot });
    for (let i = 0; i < 60; i++) {
      const id = await this.there(key, x, y);
      if (id) return id;
      await this.p.page.waitForTimeout(50);
    }
    throw new Error(`${key} is not at ${x}, ${y}: ${await this.p.page.locator('.toasts').innerText()}`);
  }
  /** Several at once: one waits for the last to be there, not for each. */
  async row(list: readonly (readonly [string, number, number])[]): Promise<void> {
    const cost = new Map<string, number>();
    for (const [key] of list) for (const { item, qty } of costOf(key)) cost.set(item, (cost.get(item) ?? 0) + qty);
    for (const [item, qty] of cost) await give(this.p, item, qty);
    for (const [key, x, y] of list) {
      await this.p.send('build.place', { structure: structure(key), x, y, rot: 0 });
      // A hand puts one thing down at a time: the server ignores what comes faster.
      await this.p.page.waitForTimeout(100);
    }
    for (const [key, x, y] of list) await expect.poll(() => this.there(key, x, y), { message: `${key} at ${x}, ${y}` }).toBeTruthy();
  }
  /** Walls of `w` by `h` tiles, a door in the south, windows, and a roof. Built by parts, from inside. */
  async house(x: number, y: number, w: number, h: number, o: { wall?: string; roof?: string; door?: number; windows?: readonly number[] } = {}): Promise<void> {
    const { wall = 'plank-wall', roof = 'plank-roof', door = 1, windows = [] } = o;
    const { level } = await this.p.position();
    const parts = Array.from({ length: Math.ceil(w / 4) }, (_, i) => Array.from({ length: Math.min(4, w - i * 4) }, (_, k) => i * 4 + k).flatMap((dx) => Array.from({ length: h }, (_, dy) => [dx, dy] as const)));
    for (const roofs of [false, true]) for (const [i, part] of parts.entries()) {
      await this.stand(Math.min(x + i * 4 + 2, x + w - 2), y + Math.floor(h / 2), level);
      await this.row(part.filter(([dx, dy]) => roofs || !dx || !dy || dx === w - 1 || dy === h - 1)
        .map(([dx, dy]) => [roofs ? roof : dy < h - 1 ? wall : dx === door ? 'plank-door' : windows.includes(dx) ? 'shutter-window' : wall, x + dx, y + dy]));
    }
  }
  page = (at: Vec): Promise<Vec> => this.p.page.evaluate((a) => bml.scene.toPage(a), at);
  /** A finger on a tile. */
  async touch(x: number, y: number): Promise<void> {
    const at = await this.page({ x: x + 0.5, y: y + 0.5 });
    await this.p.page.touchscreen.tap(at.x, at.y);
  }
}
