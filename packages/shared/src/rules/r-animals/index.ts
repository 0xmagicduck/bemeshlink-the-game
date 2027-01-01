/**
 * Owned by lot R. An animal is an entity of kind `animal`: where it is, what it carries and the state below travel and
 * are saved with it. Hunger, age and production are computed from dates, never replayed tick by tick.
 */
export type AnimalTraits = { /** 0..100 each, inherited with a ceiling */ hardiness: number; yield: number; temper: number; coat: number };
/** Private state (`ctx.data`), only read by lot R. The register of births is the `animals` table. */
export type AnimalState = {
  keeper?: number;
  /** 0..100 at the date `at`, with everything else that varies. */
  trust: number;
  food: number;
  water: number;
  health: number;
  at: number;
  bornAt: number;
  harvestedAt: number;
  /** Carrying young until then. */
  dueAt?: number;
  /** Loft where a pigeon was raised: the only place it flies to. */
  loft?: number;
  traits: AnimalTraits;
};
