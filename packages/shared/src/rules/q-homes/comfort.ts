import type { StructureDef } from '../../content.ts';
import type { PartialComponents } from '../../protocol/entity.ts';
import type { RoomComfort } from './index.ts';

type Use = NonNullable<NonNullable<StructureDef['furniture']>['use']>;
/**
 * What makes a room good to live in, and how much each counts at most: one good bed is worth ten. They add up to a hundred, so
 * that a small room where nothing is missing is as good as a palace.
 */
export const WANTS = { sleep: 16, heat: 14, light: 12, table: 10, sit: 8, company: 10, play: 6, grow: 6, display: 6, store: 4, desk: 4, harmony: 4 } as const;
export type Want = keyof typeof WANTS;
const WANT_OF: Record<Use, Want> = { sleep: 'sleep', heat: 'heat', light: 'light', sit: 'sit', play: 'play', grow: 'grow', display: 'display', store: 'store', write: 'desk', radio: 'desk' };
/** `furniture.comfort` of a piece that gives its whole part. A rough one gives two thirds: the rest is style. */
const GOOD: Record<Use, number> = { sleep: 12, heat: 11, light: 6, sit: 7, play: 8, grow: 6, display: 6, store: 5, write: 6, radio: 8 };
/** Pieces of one style that make a room look meant. */
const SET = 4;
/** Below, one bumps into the furniture. Above, a stove alone does not fill the room. */
const [SNUG, VAST] = [4, 60];

export type Piece = Pick<StructureDef, 'furniture' | 'light' | 'slots'> & { table?: boolean; /** Lit, burning, playing. What has no switch is */ on: boolean; /** A frame where nothing hangs, a rug */ bare?: boolean };
export type RoomFacts = { tiles: number; pieces: readonly Piece[]; people: number; /** Out of doors, degrees */ outside: number; /** A door stands open */ open: boolean };

/** What a structure is for a room, or nothing: a wall, a roof. The server and the browser count with it. */
export function pieceOf({ roof, encloses, furniture, category, warmth, light, slots }: StructureDef, { power, display }: PartialComponents, table: boolean): Piece | undefined {
  if (roof || encloses) return undefined;
  // The stove and the bed of lot E are as good as a rough one of ours.
  const plain = furniture ?? (category === 'bed' ? { style: '', use: 'sleep' as const, comfort: 6 } : warmth ? { style: '', use: 'heat' as const, comfort: 6, celsius: warmth } : category === 'storage' ? { style: '', use: 'store' as const, comfort: 2 } : undefined);
  return {
    ...(plain && { furniture: plain }), ...(light && { light }), ...(slots && { slots }), table, on: !power || (power.on && power.supplied),
    // A globe or a carved bear is itself what one looks at.
    bare: furniture?.use === 'display' && category !== 'furniture' && !display,
  };
}

/** Parts reached, by want: what the home sheet shows, and what is still missing. */
export function parts({ tiles, pieces, people }: RoomFacts): Record<Want, number> {
  const out = Object.fromEntries(Object.keys(WANTS).map((k) => [k, 0])) as Record<Want, number>;
  const styles = new Map<string, number>();
  const reach = (want: Want, share: number): void => void (out[want] = Math.max(out[want], Math.round(WANTS[want] * Math.min(share, 1))));
  for (const { furniture, light, table, on, bare } of pieces) {
    if (light && on) reach('light', light / 6);
    if (table) reach('table', 1);
    if (!furniture?.use) continue;
    styles.set(furniture.style, (styles.get(furniture.style) ?? 0) + 1);
    const { use, comfort } = furniture;
    if (bare || ((use === 'heat' || use === 'light') && !on)) continue;
    reach(WANT_OF[use], 0.55 + 0.45 * (comfort / GOOD[use]));
  }
  reach('harmony', Math.max(0, ...styles.values()) / SET);
  reach('company', (people - 1) / 2);
  // A cell is not a home, however full.
  if (tiles < SNUG) for (const k of Object.keys(out) as Want[]) out[k] = Math.floor(out[k] / 2);
  return out;
}

/** What the walls, the stoves and the people do for the room. */
export function comfortOf(facts: RoomFacts): RoomComfort {
  const { tiles, pieces, outside, open } = facts;
  // Walls take half of the cold and of the heat away; an open door gives some back.
  const walls = outside + (16 - outside) * (open ? 0.3 : 0.5);
  const heat = pieces.reduce((n, p) => n + (p.on ? (p.furniture?.celsius ?? 0) : 0), 0) * Math.min(1, VAST / tiles);
  // One opens the stove less when it is warm enough: it never makes a room too hot.
  const celsius = Math.round(heat ? Math.max(walls, Math.min(walls + heat, 22)) : walls);
  const comfort = Object.values(parts(facts)).reduce((a, b) => a + b, 0);
  return { comfort, shelter: open ? 80 : 100, celsius: Math.max(-60, Math.min(celsius, 60)) };
}
