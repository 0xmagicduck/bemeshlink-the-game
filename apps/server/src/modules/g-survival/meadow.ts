import { content } from '@bml/content';
import { type ServerMessageName, type ServerMessages, type Vec, ZONE_TILES, indexInZone, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import type { Entity, ServerContext } from '../../core/api.ts';
import { createContext } from '../../core/context.ts';
import { type Game, TestClient, plainWorld, startGame } from '../../core/testing.ts';
import type { Built, PlayerData } from './state.ts';

/** Tools of the integration tests of this lot. */
export const item = (key: string): number => content.items.need(key).id;
export const def = (key: string): number => content.structures.need(key).id;
export const recipe = (key: string): number => content.recipes.need(key).id;
export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const costOf = (key: string): Record<string, number> => Object.fromEntries((content.structures.get(key) ?? content.vehicles.need(key)).cost.map((x) => [x.item, x.qty]));
/** Last thing said on a subject, without consuming it. */
export const last = <K extends ServerMessageName>(c: TestClient, name: K): ServerMessages[K] | undefined => c.log.findLast((m) => m.name === name)?.data as ServerMessages[K] | undefined;
export const refusal = async (c: TestClient, key: string): Promise<void> => void (await c.next('toast', (t) => t.text.key === key));
export const at = (c: TestClient, dx: number, dy = 0): { x: number; y: number } => ({ x: Math.floor(c.pos.x) + dx, y: Math.floor(c.pos.y) + dy });
export const slotOf = (c: TestClient, key: string): { container: number; slot: number } => [...c.containers].flatMap(([container, b]) => b.slots.flatMap((s, slot) => (s?.item === item(key) ? [{ container, slot }] : [])))[0]!;
export async function give(c: TestClient, kit: Record<string, number>): Promise<void> {
  for (const [key, qty] of Object.entries(kit)) {
    const before = c.count(item(key));
    await c.command('give', item(key), qty);
    await c.until(key, () => c.count(item(key)) >= before + qty);
  }
}
export async function place(c: TestClient, key: string, dx: number, dy = 0, rot = 0): Promise<number> {
  await wait(260);
  const before = new Set(c.entities.keys());
  const what = content.structures.get(key) ?? content.vehicles.need(key);
  c.send('build.place', { structure: what.id, x: Math.floor(c.pos.x) + dx, y: Math.floor(c.pos.y) + dy, rot });
  return c.until(`${key} built (${JSON.stringify(last(c, 'toast')?.text)})`, () => [...c.entities].find(([id, e]) => !before.has(id) && (e.kind === 'structure' || e.kind === 'vehicle'))?.[0]);
}

/** The only plant of each zone, from its corner. */
export const PLANT: Vec = { x: 300, y: 300 };
/** A meadow without anything: each test takes its own corner of it. */
export async function meadow(name: string, env: Record<string, string> = {}) {
  const grass = content.grounds.need('grass').id;
  const game: Game = await startGame(name, 1, env, async (core) => {
    await plainWorld(core);
    const real = core.terrainSource;
    core.terrainSource = async (zone, level) => {
      const t = await real(zone, level);
      const objects = t.objects.map(() => 0);
      objects[indexInZone(PLANT.x, PLANT.y)] = content.objects.need('pebbles').id;
      return level ? t : { ...t, ground: t.ground.map(() => grass), objects, pois: [] };
    };
  });
  const ctx: ServerContext = createContext(game.cores[0]!, 'l-accounts');
  const ours = createContext(game.cores[0]!, 'g-survival');
  const t = lonLatToTile({ lon: 4.3517, lat: 50.8466 });
  const z = zoneOf(zoneIdAt(t.x, t.y));
  const home: Vec = { x: z.x * ZONE_TILES + 60, y: z.y * ZONE_TILES + 250 };
  const clients: TestClient[] = [];
  return {
    game, ctx, home,
    /** What the lot keeps of a structure. */
    built: (id: number): Built => ours.data<Built>(ctx.entities.get(id) as Entity, () => ({ at: 0 })),
    mind: (id: number): PlayerData => ours.data<PlayerData>(ctx.players.get(id) as Entity, () => ({}) as PlayerData),
    touch: (id: number): void => ours.touch(ctx.entities.get(id)!),
    corner: (n: number): Vec => ({ x: home.x + n * 70 + 0.5, y: home.y + 0.5 }),
    async person(spot: Vec, kit: Record<string, number> = {}): Promise<TestClient> {
      const c = await TestClient.guest(game.ports[0]!, spot);
      clients.push(c);
      await give(c, kit);
      return c;
    },
    object: (spot: Vec, key: string, dx: number, dy = 0): void => void ctx.tiles.set({ x: Math.floor(spot.x) + dx, y: Math.floor(spot.y) + dy, level: 0, object: content.objects.need(key).id }),
    /** Everybody goes home: who stays keeps his zone awake. */
    empty: async (): Promise<void> => void (await Promise.all(clients.splice(0).map((c) => c.close()))),
    async stop(): Promise<void> {
      await Promise.all(clients.map((c) => c.close()));
      await game.stop();
    },
  };
}
