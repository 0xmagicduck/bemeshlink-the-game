import { type Vec, deltaX, distance } from '@bml/shared';
import { type Tell, dirOf, offLane, struck, turnBetween } from '@bml/shared/rules/h-combat/index';

export type Body = { id: number; at: Vec; radius: number; /** Tiles per second */ moving?: Vec | undefined; /** One does not strike these by mistake: only when one looks straight at them */ spared?: boolean };
/** Turn allowed when the player points himself, or towards somebody he might not want to hurt. */
const STRAIGHT = 20;
/**
 * Where the blow goes. The hand helps: it finds the creature within reach, the nearest and the most in front. With a
 * mouse (`pointed`) the player aims himself, and is only corrected by a hair.
 */
export function aim(from: Vec, wanted: number, range: number, bodies: Iterable<Body>, { pointed = false, speed = 0 } = {}): { dir: number; id?: number; at?: Vec } {
  let best: Body | undefined;
  let gap = Infinity;
  for (const b of bodies) {
    const away = distance(from, b.at);
    const turn = turnBetween(dirOf(from, b.at), wanted);
    if (away > range + b.radius || (turn > STRAIGHT && (pointed || b.spared))) continue;
    const weight = away / range + turn / (pointed ? 12 : 90);
    if (weight < gap) [best, gap] = [b, weight];
  }
  if (!best) return { dir: wanted };
  // An arrow takes time: it goes where he will be.
  const late = speed ? distance(from, best.at) / speed : 0;
  const at = { x: best.at.x + (best.moving?.x ?? 0) * late, y: best.at.y + (best.moving?.y ?? 0) * late };
  return { dir: dirOf(from, at), id: best.id, at };
}

export const CELL = 0.5;
export type Cell = { x: number; y: number; /** 0 = reached first, 1 = when it lands */ when: number; /** Sides without a neighbour: 1 up, 2 right, 4 down, 8 left */ edge: number };
/**
 * The ground a blow will take, cell by cell, from the very rule that strikes it: what one sees is what one gets. It
 * fills from where the blow comes, and is full when it lands.
 */
export function ground(tell: Tell, dir: number, range: number): Cell[] {
  const zero = { x: 0, y: 0 };
  const reach = (tell.shape === 'disc' && tell.radius) || range;
  const far = reach + 2;
  const inside = (x: number, y: number): boolean => struck(tell, zero, dir, range, { x, y }, 0);
  const out: Cell[] = [];
  for (let y = -Math.ceil(far / CELL) * CELL + CELL / 2; y < far; y += CELL) for (let x = -Math.ceil(far / CELL) * CELL + CELL / 2; x < far; x += CELL) {
    if (!inside(x, y)) continue;
    const edge = (inside(x, y - CELL) ? 0 : 1) | (inside(x + CELL, y) ? 0 : 2) | (inside(x, y + CELL) ? 0 : 4) | (inside(x - CELL, y) ? 0 : 8);
    // On a round place nothing says where it comes from: it rises from below, like water.
    const when = tell.shape === 'disc' ? (reach - y) / (2 * reach) : Math.hypot(x, y) / reach;
    out.push({ x, y, edge, when: Math.min(Math.max(when, 0), 1) });
  }
  return out;
}
/** A boar that has lowered its head: same mark as the bosses, without a name. */
export const RUN: Tell = { shape: 'lane', wide: 0.6, push: 0 };

/** Where a shot stops being drawn: on the first body it touches. */
export const touched = (at: Vec, dir: number, step: number, bodies: Iterable<Body>, except: number | undefined): Body | undefined => {
  for (const b of bodies) if (b.id !== except && Math.abs(deltaX(at.x, b.at.x)) < 3 && offLane(at, dir, step, b.at) <= b.radius) return b;
  return undefined;
};
