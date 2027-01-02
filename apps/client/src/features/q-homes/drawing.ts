import { content } from '@bml/content';
import { PLAN_TILES_MAX, type Blueprint, turned } from '@bml/shared/rules/q-homes/blueprint';
import { type Site, layerOf, stands } from '@bml/shared/rules/q-homes/placing';
import { type ServerMessages, type StructureDef, type Vec, footprint, wrapX } from '@bml/shared';
import type { Model } from './model.ts';

/** `there`: it stands already. Otherwise why it has no place, or nothing. */
type Drawn = { def: StructureDef; x: number; y: number; rot: number; there: boolean; no?: string | undefined };
export type Sketch = { pieces: Drawn[]; /** The first thing that stops the walls themselves; a chest without a place stops nothing */ no?: string | undefined; /** What the rest asks for, by item */ cost: Map<string, number> };
const SHELL = new Set<StructureDef['category']>(['wall', 'door', 'window', 'roof', 'stair']);
/** From this many walls in common, a plan means the house that stands there. */
const SAME_HOUSE = 3;
const PULL = 2;
const key = (x: number, y: number): string => `${wrapX(x)},${y}`;

/** A plan as the server drew it, turned as it is held. */
export const unfold = (drawing: ServerMessages['home.plan'], { w, h }: { w: number; h: number }, rot: number): Blueprint =>
  turned({ w, h, pieces: drawing.pieces.map((p) => [p.def, p.x, p.y, p.level, p.rot] as const), floors: drawing.floors.map((f) => [f.x, f.y, f.level, f.item] as const) }, rot, (def) => content.structures.byId(def)?.size);

/** A wall where there is a wall, whatever it is made of: one goes on with the rest of the house. */
const standsAlready = (def: StructureDef, here: readonly StructureDef[]): boolean => here.some((d) => d === def || (!!def.encloses && !!d.encloses) || (!!def.roof && !!d.roof));

/** What a plan would do with its top left tile there: only the level one is on is known here. */
export function sketch(plan: Blueprint, at: Vec, level: number, m: Model): Sketch {
  const real = m.site();
  const all = plan.pieces.flatMap(([id, dx, dy, up, rot]) => {
    const def = content.structures.byId(id);
    return def ? [{ def, x: at.x + dx, y: at.y + dy, up, rot }] : [];
  });
  const planned = new Map<string, { def: StructureDef; n: number }[]>();
  const pieces = all.filter((p) => !p.up);
  const there = pieces.map((p) => standsAlready(p.def, real.structures(p.x, p.y, level)));
  pieces.forEach((p, n) => {
    if (there[n]) return;
    for (const t of footprint(p.x, p.y, p.def.size, p.rot)) planned.set(key(t.x, t.y), [...(planned.get(key(t.x, t.y)) ?? []), { def: p.def, n }]);
  });
  const out: Sketch = { pieces: [], cost: new Map() };
  const pay = (item: string, qty: number): void => void out.cost.set(item, (out.cost.get(item) ?? 0) + qty);
  pieces.forEach((p, n) => {
    // The others stand already, as they will when its turn comes.
    const site: Site = { ...real, structures: (x, y, l) => [...real.structures(x, y, l), ...(l === level ? (planned.get(key(x, y)) ?? []).flatMap((o) => (o.n === n ? [] : o.def)) : [])] };
    const why = there[n] ? undefined : stands(p.def, p.x, p.y, p.rot, level, site);
    // Whoever stands there will have moved.
    const no = why === 'home.no.somebody' ? undefined : why;
    if (no && SHELL.has(p.def.category)) out.no ??= no;
    out.pieces.push({ def: p.def, x: p.x, y: p.y, rot: p.rot, there: there[n]!, no });
  });
  for (const [n, p] of pieces.entries()) if (!there[n]) for (const c of m.costOf(p.def)) pay(c.item, c.qty);
  for (const p of all) if (p.up) for (const c of m.costOf(p.def)) pay(c.item, c.qty);
  for (const [dx, dy, up, id] of plan.floors) {
    const item = content.items.byId(id)?.key;
    const ground = up ? undefined : m.tile(at.x + dx, at.y + dy)?.ground?.key;
    if (item && ground !== item && ground !== `${item}-in`) pay(item, 1);
  }
  // Far and near, rugs under what stands on them.
  out.pieces.sort((a, b) => a.y - b.y || LAYERS.indexOf(layerOf(a.def)) - LAYERS.indexOf(layerOf(b.def)));
  return out;
}
const LAYERS = ['rug', 'body', 'wall', 'roof'] as const;

/** The place around there where a plan falls on the house it started, if one stands: its walls are those of the plan, and nearly no other. */
export function settled(plan: Blueprint, at: Vec, m: Pick<Model, 'at'>): Vec {
  const walls = new Map(plan.pieces.flatMap(([id, x, y, up]) => (!up && content.structures.byId(id)?.encloses ? [[`${x},${y}`, id] as const] : [])));
  let [best, most] = [at, SAME_HOUSE - 1];
  for (let far = 0; far <= PULL; far++) for (let dy = -far; dy <= far; dy++) for (let dx = -far; dx <= far; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== far) continue;
    let [same, others] = [0, 0];
    const [columns, rows] = [new Set<number>(), new Set<number>()];
    for (let y = 0; y < plan.h; y++) for (let x = 0; x < plan.w; x++) {
      const wall = m.at(at.x + dx + x, at.y + dy + y).find((e) => content.structures.byId(e.def)?.encloses);
      if (!wall) continue;
      if (walls.get(`${x},${y}`) === wall.def) {
        same++;
        columns.add(x);
        rows.add(y);
      } else others++;
    }
    // One side in common is the house of a neighbour, or the next of a row.
    if (same > most && others * 4 <= same && columns.size > 1 && rows.size > 1) [best, most] = [{ x: at.x + dx, y: at.y + dy }, same];
  }
  return best;
}

/** Tiles of a row of walls or of a stretch of roof between two corners. Walls go around, and keep the place of a door in the south when none is there. */
export function stretch(def: StructureDef, a: { x: number; y: number; w: number; h: number }, closed: (x: number, y: number) => boolean, opens: (x: number, y: number) => boolean): { tiles: Vec[]; door?: Vec } {
  const all = Array.from({ length: Math.min(a.w * a.h, PLAN_TILES_MAX ** 2) }, (_, i) => ({ x: wrapX(a.x + (i % a.w)), y: a.y + Math.floor(i / a.w), dx: i % a.w, dy: Math.floor(i / a.w) }));
  if (def.roof) return { tiles: all.map(({ x, y }) => ({ x, y })) };
  const ring = all.filter(({ dx, dy }) => !dx || !dy || dx === a.w - 1 || dy === a.h - 1);
  const around = a.w > 2 && a.h > 2 && !ring.some((t) => opens(t.x, t.y));
  const gap = { x: wrapX(a.x + (a.w >> 1)), y: a.y + a.h - 1 };
  const door = around && !closed(gap.x, gap.y) ? gap : undefined;
  return { tiles: ring.filter((t) => !door || t.x !== door.x || t.y !== door.y).map(({ x, y }) => ({ x, y })), ...(door && { door }) };
}
