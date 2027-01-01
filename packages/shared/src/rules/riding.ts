import type { CarrierDef } from '../content.ts';

/** Seat of the one who leads; the others are carried. */
export const DRIVER = 0;

/** Tiles per second on a ground. The same rule for an engine and for legs: only the figures of the definition differ. */
export const carrierSpeed = (def: CarrierDef, ground: { step?: string; speed?: number } | undefined): number => def.speed * ((ground?.step !== undefined ? def.terrain[ground.step] : undefined) ?? def.elsewhere * (ground?.speed ?? 1));
