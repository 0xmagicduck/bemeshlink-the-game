import { type Vec, WORLD_TILES } from '@bml/shared';

export const ATTRIBUTION = { text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' };
export const MIN_ZOOM = 2;
/** What the server draws: see `modules/a-world/overview.ts`. */
export const MAX_ZOOM = 14;
const TILE = 256;
/** Half of the largest sheet, in pixels. */
const REACH = { x: 360, y: 460 };

/** Pictures that cover the sheet, and where they go from its centre. The map goes round the world, and stops at the poles. */
export function tilesAround(centre: Vec, zoom: number, reach: Vec = REACH): { key: string; src: string; x: number; y: number }[] {
  const side = 2 ** zoom;
  const [cx, cy] = [(centre.x / WORLD_TILES) * side * TILE, (centre.y / WORLD_TILES) * side * TILE];
  const out: ReturnType<typeof tilesAround> = [];
  for (let y = Math.max(Math.floor((cy - reach.y) / TILE), 0); y <= Math.min(Math.floor((cy + reach.y) / TILE), side - 1); y++) {
    for (let x = Math.floor((cx - reach.x) / TILE); x <= Math.floor((cx + reach.x) / TILE); x++) {
      out.push({ key: `${zoom}/${x}/${y}`, src: `/api/a-world/map/${zoom}/${((x % side) + side) % side}/${y}.png`, x: Math.round(x * TILE - cx), y: Math.round(y * TILE - cy) });
    }
  }
  return out;
}

/** What the server answers for the names of a tile: see `namesOf` in the same file. */
export type PlaceName = { fr: string; en: string; kind: 'country' | 'water' | 'city' | 'town' | 'village'; rank: number; x: number; y: number };
export type Label = { key: string; text: string; kind: PlaceName['kind']; x: number; y: number };
const ORDER: PlaceName['kind'][] = ['country', 'water', 'city', 'town', 'village'];
/** Pixels of a letter and of a line, in the largest size. Wide on purpose: a printed map leaves air between its names. */
const LETTER = 10;
const LINE = 26;
/** Names to write on the sheet, the important ones first; one that would touch another is left out. */
export function lettering(tiles: { key: string; x: number; y: number }[], names: (key: string) => readonly PlaceName[], text: (name: PlaceName) => string): Label[] {
  const all = tiles.flatMap((t) => names(t.key).map((n, i) => ({ key: `${t.key}/${i}`, text: text(n), kind: n.kind, rank: n.rank, x: Math.round(t.x + n.x * TILE), y: Math.round(t.y + n.y * TILE) })));
  const out: Label[] = [];
  for (const { rank: _, ...label } of all.toSorted((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.rank - a.rank)) {
    if (out.every((o) => Math.abs(o.x - label.x) > ((o.text.length + label.text.length) * LETTER) / 2 || Math.abs(o.y - label.y) > LINE)) out.push(label);
  }
  return out;
}
