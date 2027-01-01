import { content } from '@bml/content';
import { type GroundDef, type ObjectDef, type Pos, ROOM_TILES, type StructureDef, footprint, roomAround, wrapX } from '@bml/shared';
import { type Piece, type Want, parts } from '@bml/shared/rules/q-homes/comfort';
import { type Site, layerOf } from '@bml/shared/rules/q-homes/placing';
import { TABLES } from '@bml/content/q-homes/index';
import { signal } from '@preact/signals';
import type { ClientContext, ClientEntity } from '../../core/api.ts';

const BREATHES = new Set(['player', 'mob', 'npc', 'animal', 'vehicle']);
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
export const defOf = (e: ClientEntity | undefined): StructureDef | undefined => (e?.kind === 'structure' ? content.structures.byId(e.def) : undefined);
export const corner = (e: ClientEntity): { x: number; y: number } => ({ x: Math.floor(e.comps.pos?.x ?? e.shown.x), y: Math.floor(e.comps.pos?.y ?? e.shown.y) });
/** Key of a tile in the view: one level at a time. */
export const spot = (x: number, y: number): string => `${wrapX(x)},${y}`;

export type Model = ReturnType<typeof model>;
/** What is built around, by tile, and the room one stands in, as this browser knows them. */
export function model(ctx: ClientContext) {
  const { state } = ctx;
  /** `me` itself only says where one was when something about him changed. */
  const here = (): Pos | undefined => state.entities.get(state.me.peek()?.id ?? -1)?.shown;
  /** The part of the crate that is open, while one arranges. */
  const arranging = signal<string | undefined>(undefined);
  /** Where a roof hides what is under it. */
  const shut = { tiles: new Set<string>() };
  let covers = { revision: -1, by: new Map<string, ClientEntity[]>() };
  function at(x: number, y: number): readonly ClientEntity[] {
    const revision = state.revision.peek();
    if (covers.revision !== revision) {
      covers = { revision, by: new Map() };
      for (const e of state.entities.values()) {
        const def = defOf(e);
        if (!def) continue;
        const c = corner(e);
        for (const t of footprint(c.x, c.y, def.size, e.comps.build?.rot ?? 0)) {
          const list = covers.by.get(spot(t.x, t.y));
          if (list) list.push(e);
          else covers.by.set(spot(t.x, t.y), [e]);
        }
      }
    }
    return covers.by.get(spot(x, y)) ?? [];
  }
  const tile = (x: number, y: number): { ground: GroundDef | undefined; object: ObjectDef | undefined } | undefined => {
    const t = state.tile(wrapX(x), y);
    return t && { ground: content.grounds.byId(t.ground), object: content.objects.byId(t.object) };
  };
  const probe = {
    covered: (x: number, y: number): boolean => (here()?.level ?? 0) < 0 || !!tile(x, y)?.ground?.cover || at(x, y).some((e) => defOf(e)?.roof),
    encloses: (x: number, y: number): boolean => {
      const t = tile(x, y);
      return !t || !!t.ground?.opaque || !!t.object?.encloses || at(x, y).some((e) => defOf(e)?.encloses);
    },
  };
  const site = (without?: number): Site => ({
    tile: (x, y, level) => (level === here()?.level ? tile(x, y) : undefined),
    structures: (x, y, level) => (level === here()?.level ? at(x, y).flatMap((e) => (e.id === without ? [] : (defOf(e) ?? []))) : []),
    occupied: (x, y) => [...state.entities.values()].some((e) => BREATHES.has(e.kind) && Math.abs(e.shown.x - x - 0.5) < 0.8 && Math.abs(e.shown.y - y - 0.5) < 0.8),
  });
  /** Parts of the comfort of the room one is in, as the server counts them. */
  function wants(me: Pos): Record<Want, number> | undefined {
    const tiles = roomAround(Math.floor(me.x), Math.floor(me.y), probe);
    if (!tiles || tiles.length > ROOM_TILES) return undefined;
    const inside = new Set(tiles.map((t) => spot(t.x, t.y)));
    const met = new Set<ClientEntity>();
    for (const t of tiles) {
      for (const e of at(t.x, t.y)) met.add(e);
      for (const e of at(t.x, t.y - 1)) if (!inside.has(spot(t.x, t.y - 1)) && defOf(e)?.furniture) met.add(e);
    }
    const pieces = [...met].flatMap((e): Piece[] => {
      const def = defOf(e)!;
      if (def.roof || def.encloses) return [];
      const { power } = e.comps;
      const { furniture, light, slots, warmth, category } = def;
      const plain = furniture ?? (category === 'bed' ? { style: '', use: 'sleep' as const, comfort: 6 } : warmth ? { style: '', use: 'heat' as const, comfort: 6, celsius: warmth } : category === 'storage' ? { style: '', use: 'store' as const, comfort: 2 } : undefined);
      return [{ ...(plain && { furniture: plain }), ...(light && { light }), ...(slots && { slots }), table: TABLES.has(def.key), on: !power || (power.on && power.supplied) }];
    });
    const people = [...state.entities.values()].filter((e) => e.kind === 'player' && inside.has(spot(Math.floor(e.shown.x), Math.floor(e.shown.y)))).length;
    return parts({ tiles: tiles.length, pieces, people, outside: 0, open: false });
  }
  const doorOpen = (me: Pos): boolean => (roomAround(Math.floor(me.x), Math.floor(me.y), probe) ?? []).some((t) => SIDES.some(([dx, dy]) => at(t.x + dx, t.y + dy).some((e) => defOf(e)?.opens && e.comps.open)));
  /** Body first, then what hangs, then the rug, then the roof: what a finger means. */
  const ORDER = ['body', 'wall', 'rug', 'roof'] as const;
  const touched = (x: number, y: number): ClientEntity | undefined => {
    const all = at(x, y).toSorted((a, b) => rank(a) - rank(b));
    const roof = all.find((e) => defOf(e)!.roof);
    // A roof that is lifted is not under the finger, except for who works on the walls.
    if (arranging.peek() === 'walls') return all[0];
    return roof && shut.tiles.has(spot(x, y)) && !all.some((e) => defOf(e)!.encloses) ? roof : all.find((e) => e !== roof);
  };
  const rank = (e: ClientEntity): number => ORDER.indexOf(layerOf(defOf(e)!)) + (defOf(e)!.encloses ? 1.5 : 0);
  const count = (item: string): number => {
    const id = content.items.get(item)?.id;
    let n = 0;
    for (const c of state.containers.value.values()) if (c.entity === undefined && c.kind !== 'gear') for (const s of c.slots) if (s?.item === id) n += s!.qty;
    return n;
  };
  const costOf = (def: StructureDef): readonly { item: string; qty: number }[] => {
    const piece = PIECE.get(def.key);
    return piece ? [{ item: piece, qty: 1 }] : def.cost;
  };
  const times = (def: StructureDef): number => {
    const cost = costOf(def);
    return cost.length ? Math.min(...cost.map((c) => Math.floor(count(c.item) / c.qty))) : 0;
  };
  return { here, arranging, shut, times, at, tile, probe, site, wants, doorOpen, touched, count, costOf };
}
const PIECE = new Map(content.items.list.flatMap((i) => (i.places ? [[i.places, i.key] as const] : [])));
