import type { Effects } from '@bml/shared';

const MAX_HELD = 200;
/** A little more than one attempt to enter. Later, a blow or a cure would come from nowhere. */
const HELD_MS = 30_000;

export type Effect = [name: keyof Effects, payload: unknown];
/** Effects for a player nobody simulates for the moment, in order, until somebody does. */
export class Held {
  #list: { at: number; effect: Effect }[] = [];
  #returned = 0;
  get size(): number {
    return this.#list.length;
  }
  /**
   * False when there is no room left. `returned`: it first went to where he was not any more, or not yet, so before whatever comes
   * straight here, from a sender who already knows.
   */
  add(effect: Effect, returned: boolean, at = performance.now()): boolean {
    if (this.#list.length >= MAX_HELD) return false;
    this.#list.splice(returned ? this.#returned++ : this.#list.length, 0, { at, effect });
    return true;
  }
  /** Each once. */
  take(now = performance.now()): Effect[] {
    this.#returned = 0;
    return this.#list.splice(0).flatMap(({ at, effect }) => (now - at < HELD_MS ? [effect] : []));
  }
}
