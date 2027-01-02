import type { Rng } from '@bml/shared';
import { ways } from '@bml/shared/rules/j-director/index';

/** Entries a reader gets at once. */
export const PAGE = 20;
type Where = { region?: number; wide?: boolean };
/** Sheets told everywhere the network goes. */
const EVERYWHERE = 0;

/**
 * Words used lately on each board. Every sentence rests on something one smiles at once: whoever reads a page must not find it
 * twice. `readers`: the towns whose board tells the news of a region.
 */
export function createBoards(readers: ReadonlyMap<number, readonly number[]>, rng: Rng) {
  const pages = new Map<number, string[]>();
  const shownOn = ({ region, wide }: Where): number[] => [...(wide ? [EVERYWHERE] : []), ...(readers.get(region ?? -1) ?? [])];
  return {
    pin(key: string, where: Where): void {
      for (const board of shownOn(where)) pages.set(board, [...(pages.get(board) ?? []), key].slice(-PAGE));
    },
    /** The version nobody has read for the longest. Undefined when each is still on a page. `must`: one of them all the same. */
    choose(key: string, where: Where, must = false): string | undefined {
      const boards = shownOn(where);
      const n = ways(key);
      const from = rng.int(0, n - 1);
      let best: { text: string; seen: number } | undefined;
      for (let i = 0; i < n; i++) {
        const text = `${key}.${((from + i) % n) + 1}`;
        const seen = Math.max(-1, ...boards.map((b) => pages.get(b)?.lastIndexOf(text) ?? -1));
        if (!best || seen < best.seen) best = { text, seen };
      }
      return must || best!.seen < 0 ? best!.text : undefined;
    },
  };
}
