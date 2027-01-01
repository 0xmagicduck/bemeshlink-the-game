import { type Vec, ZONE_TILES, zoneIdAt, zoneOrigin } from '../../coords.ts';
import { heightAt } from '../relief.ts';

/**
 * What the radio knows of a place: its zoom 14 cell, and whether it is in a hollow, on a slope or on a crest of that cell.
 *
 * Why this tells nobody where a station stands. Everything a listener measures (heard or not, needle, missing words, bearing) is
 * computed from these two facts, so a thousand readings tell no more than they do. The cell was already public at that precision.
 * The class is a rank among the altitudes of the cell, not a height: the crest is its highest quarter and the hollow its lowest,
 * in every cell of the world. Learning it leaves at least about a fifth of the cell, hundreds of thousands of square metres
 * in several pieces, even where a fixed threshold in metres would have left one summit. `site.test.ts` measures it.
 */
export const SITES = ['hollow', 'slope', 'crest'] as const;
export type Site = (typeof SITES)[number];

const GRID = 16;
type Relief = { /** Altitudes that separate the classes */ low: number; high: number; /** Altitude given to each class */ hollow: number; slope: number; crest: number };
const memo = new Map<number, Relief>();
const KEPT = 20_000;

export function reliefOf(zone: number): Relief {
  const known = memo.get(zone);
  if (known) return known;
  const { x, y } = zoneOrigin(zone);
  const step = ZONE_TILES / GRID;
  const h = Array.from({ length: GRID * GRID }, (_, i) => heightAt(x + ((i % GRID) + 0.5) * step, y + (Math.floor(i / GRID) + 0.5) * step)).toSorted((a, b) => a - b);
  const at = (share: number): number => h[Math.floor(share * h.length)]!;
  const relief = { low: at(0.25), high: at(0.75), hollow: at(0.125), slope: at(0.5), crest: at(0.875) };
  if (memo.size >= KEPT) memo.clear();
  memo.set(zone, relief);
  return relief;
}

export function siteAt(x: number, y: number): Site {
  const { low, high } = reliefOf(zoneIdAt(x, y));
  const h = heightAt(x, y);
  return h < low ? 'hollow' : h > high ? 'crest' : 'slope';
}

/** Middle of the zoom 14 cell: all that radio may say of a place. */
export const middleOf = ({ x, y }: Vec): Vec => {
  const cell = zoneOrigin(zoneIdAt(x, y));
  return { x: cell.x + ZONE_TILES / 2, y: cell.y + ZONE_TILES / 2 };
};
