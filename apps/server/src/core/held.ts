import type { Effects } from '@bml/shared';

const MAX_HELD = 200;
/** A little more than one attempt to enter. Later, a blow or a cure would come from nowhere. */
const HELD_MS = 30_000;

/** `hops`: processes it has gone through. */
export type Effect = [name: keyof Effects, payload: unknown, hops: number];
/** Effects for a player nobody simulates for the moment, in order, until somebody does. */
export class Held {
  #list: { at: number; effect: Effect }[] = [];
  get size(): number {
    return this.#list.length;
  }
  /**
   * False when there is no room left. What has gone the longest way first went to where he was not any more, or not yet: it goes
   * before what the same sender, who knows better since, sends by a shorter one.
   */
  add(effect: Effect, at = performance.now()): boolean {
    if (this.#list.length >= MAX_HELD) return false;
    const next = this.#list.findIndex((h) => h.effect[2] < effect[2]);
    this.#list.splice(next < 0 ? this.#list.length : next, 0, { at, effect });
    return true;
  }
  /** Each once. */
  take(now = performance.now()): Effect[] {
    return this.#list.splice(0).flatMap(({ at, effect }) => (now - at < HELD_MS ? [effect] : []));
  }
}
