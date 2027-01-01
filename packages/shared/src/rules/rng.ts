/** Integer hash: same result on every engine. Good enough to draw terrain and loot, not for secrets. */
export function hash(...values: number[]): number {
  let h = 0x9e3779b9;
  for (const v of values) {
    // Ids exceed 32 bits: both halves count.
    for (const part of [v | 0, Math.floor(v / 2 ** 32) | 0]) {
      h = Math.imul(h ^ part, 0x85ebca6b);
      h ^= h >>> 13;
      h = Math.imul(h, 0xc2b2ae35);
      h ^= h >>> 16;
    }
  }
  return h >>> 0;
}

export type Rng = {
  /** [0, 1) */
  next(): number;
  /** Integer in min..max, both included. */
  int(min: number, max: number): number;
  chance(p: number): boolean;
  pick<T>(list: readonly T[]): T;
  /** Key drawn by weight; undefined when the table is empty. */
  weighted(table: Record<string, number>): string | undefined;
};

/** Seeded generator (splitmix32). */
export function rng(...seed: number[]): Rng {
  let state = hash(...seed);
  const next = (): number => {
    state = (state + 0x9e3779b9) | 0;
    let z = state ^ (state >>> 16);
    z = Math.imul(z, 0x21f0aaad);
    z ^= z >>> 15;
    z = Math.imul(z, 0x735a2d97);
    return ((z ^ (z >>> 15)) >>> 0) / 2 ** 32;
  };
  return rngFrom(next);
}

/** The same draws over any source of numbers in [0, 1). */
export function rngFrom(next: () => number): Rng {
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    chance: (p) => next() < p,
    pick: (list) => list[Math.floor(next() * list.length)]!,
    weighted(table) {
      const entries = Object.entries(table);
      let left = next() * entries.reduce((sum, [, w]) => sum + w, 0);
      for (const [key, w] of entries) if ((left -= w) < 0) return key;
      return undefined;
    },
  };
}
