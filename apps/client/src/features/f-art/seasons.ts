import { type Season, WORLD_TILES, seasonAt } from '@bml/shared';

/** What the time of the year does to a ground: towards which colour, and how far of 1. */
const TURN: Record<Exclude<Season, 'summer'>, Record<string, readonly [towards: number, share: number]>> = {
  spring: { grass: [0x3c7a4c, 0.3], meadow: [0x4f8a52, 0.3], litter: [0x2c5a40, 0.25], stubble: [0x4f7a4a, 0.35] },
  autumn: { grass: [0x5a5a34, 0.4], meadow: [0x7c6e42, 0.45], litter: [0x5c3e26, 0.5], heath: [0x5c4438, 0.3], stubble: [0x6a5a3c, 0.3] },
  winter: { grass: [0x9fb6b6, 0.5], meadow: [0xa9c0be, 0.52], litter: [0x8ba3a3, 0.38], heath: [0x9fb6b6, 0.4], stubble: [0xb4bfae, 0.4], furrows: [0x8d9893, 0.3], dirt: [0x8d9a98, 0.28], mud: [0x6e8488, 0.3], scree: [0xa9c3c6, 0.25], rock: [0x8ba3a3, 0.2] },
};
export function groundIn(season: string, key: string, color: number): number {
  const [to, share] = TURN[season as 'spring']?.[key] ?? [0, 0];
  return [16, 8, 0].reduce((sum, s) => sum | (Math.round(((color >> s) & 255) * (1 - share) + ((to >> s) & 255) * share) << s), 0);
}
/** Between the tropics, always the plain drawings: no frost under a palm. */
export const lookOfYear = (now: number, y: number): Season => (Math.abs(y / WORLD_TILES - 0.5) < 0.067 ? 'summer' : seasonAt(now, y));
