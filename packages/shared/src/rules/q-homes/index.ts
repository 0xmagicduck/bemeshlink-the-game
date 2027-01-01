import { hash } from '../rng.ts';

/**
 * Owned by lot Q, who replaces the body. The signature is the contract: lot A calls it for each footprint of the map,
 * so it is pure, integer only, and gives the same bytes for the same input.
 */
export type PlanInput = { /** Row by row, 1 = covered by the building */ footprint: Uint8Array; width: number; seed: number; /** `house`, `school`, `station`... */ use?: string };
export const PLAN_TILES = ['floor', 'wall', 'window', 'door', 'stairUp', 'stairDown'] as const;
export type PlanTile = { x: number; y: number; /** From -1, a cellar, to the top floor */ level: number; tile: (typeof PLAN_TILES)[number] };
export type BuildingPlan = {
  use: string;
  tiles: PlanTile[];
  /**
   * Structure or object keys, with a quarter turn. Whoever calls `planBuilding` places them: objects in the terrain it
   * returns, structures from `ctx.zones.onLevel`, once per level (`ctx.zones.data` remembers it).
   */
  furniture: { key: string; x: number; y: number; level: number; rot: number; /** Loot table that fills it */ loot?: string }[];
};

// shortcut: one room, one door, no floor above; lot Q replaces it.
export function planBuilding({ footprint, width, seed, use = 'house' }: PlanInput): BuildingPlan {
  const height = footprint.length / width;
  const has = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < width && y < height && footprint[y * width + x] === 1;
  const inner = (x: number, y: number): boolean => has(x, y) && [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => has(x + dx, y + dy)));
  const tiles: PlanTile[] = [];
  const fronts: PlanTile[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!has(x, y)) continue;
      const tile: PlanTile = { x, y, level: 0, tile: inner(x, y) ? 'floor' : 'wall' };
      tiles.push(tile);
      // A door joins the inside and the outside in a straight line.
      if (tile.tile === 'wall' && ((inner(x, y - 1) && !has(x, y + 1)) || (inner(x, y + 1) && !has(x, y - 1)))) fronts.push(tile);
    }
  }
  const door = fronts[hash(seed, width, height) % Math.max(fronts.length, 1)];
  if (door) door.tile = 'door';
  return { use, tiles, furniture: [] };
}

/** What a room gives to who rests there. 0..100, except the temperature added. */
export type RoomComfort = { comfort: number; shelter: number; celsius: number };
