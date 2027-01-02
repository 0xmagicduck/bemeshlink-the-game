/** Buckets that empty at each try and fill again with time, by address, by name or by player. */
// shortcut: each process counts alone, so two processes allow twice as much; count in Valkey when there are more than a few.
export class Limit {
  #burst: number;
  #perMs: number;
  #now: () => number;
  #left = new Map<string | number, { tokens: number; at: number }>();
  constructor(burst: number, everyMs: number, now: () => number = () => performance.now()) {
    this.#burst = burst;
    this.#perMs = 1 / everyMs;
    this.#now = now;
  }
  take(key: string | number): boolean {
    const now = this.#now();
    if (this.#left.size > 10_000) this.#forget(now);
    const tokens = this.#tokens(key, now);
    if (tokens < 1) return false;
    this.#left.set(key, { tokens: tokens - 1, at: now });
    return true;
  }
  /** It was him after all: this try does not count. */
  giveBack(key: string | number): void {
    const now = this.#now();
    this.#left.set(key, { tokens: Math.min(this.#tokens(key, now) + 1, this.#burst), at: now });
  }
  #tokens(key: string | number, now: number): number {
    const b = this.#left.get(key);
    return b ? Math.min(b.tokens + (now - b.at) * this.#perMs, this.#burst) : this.#burst;
  }
  /** A full bucket says nothing more than no bucket. */
  #forget(now: number): void {
    for (const key of this.#left.keys()) if (this.#tokens(key, now) >= this.#burst) this.#left.delete(key);
  }
}

/** Who shares a line shares a limit. In IPv6 one subscriber holds a whole /64: his addresses are one. */
export function lineOf(ip: string): string {
  const plain = ip.replace(/^::ffff:(?=\d+\.)/i, '');
  if (!plain.includes(':')) return plain;
  const [head = '', tail] = plain.toLowerCase().split('::');
  const [front, back] = [head, tail ?? ''].map((s) => (s ? s.split(':') : [])) as [string[], string[]];
  const all = tail === undefined ? front : [...front, ...Array.from({ length: Math.max(8 - front.length - back.length, 0) }, () => '0'), ...back];
  return all.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}
