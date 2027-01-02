import { content, tileSolid } from '@bml/content';
import { STRATA } from '@bml/content/p-mines/rocks';
import { type Pos, type ToolKind, type Vec, distance, reaches, warBetween, buildingProtection } from '@bml/shared';
import type { Container, Entity, Player, ServerContext } from '../../core/api.ts';

export const REACH = 3;
/** Floors of what was dug, by players or in the old mines. The rest is nature: it has found its balance, for its roof and for its air. */
export const FLOORS: ReadonlySet<number> = new Set(STRATA.map((s) => content.grounds.need(s.floor).id));
export type Tile = { x: number; y: number; level: number };
export const centre = ({ x, y, level }: Tile): Pos => ({ x: x + 0.5, y: y + 0.5, level });
export const tileAt = ({ x, y, level }: Pos): Tile => ({ x: Math.floor(x), y: Math.floor(y), level });
export const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
export const RING = [...AROUND, [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
export const defOf = (e: Entity) => (e.kind === 'structure' ? content.structures.byId(e.def) : undefined);
export const groundAt = (ctx: ServerContext, { x, y, level }: Tile) => content.grounds.byId(ctx.tiles.get(x, y, level)?.ground ?? 255);
export const objectAt = (ctx: ServerContext, { x, y, level }: Tile) => content.objects.byId(ctx.tiles.get(x, y, level)?.object ?? 0);
/** Dug or natural, somebody could stand there. Structures aside. */
export const isOpen = (ctx: ServerContext, t: Tile): boolean => {
  const tile = ctx.tiles.get(t.x, t.y, t.level);
  return !!tile && !tileSolid(tile.ground, tile.object);
};

export type Carried = { container: Container; slot: number; stack: { item: number; qty: number; wear?: number | undefined; load?: number | undefined }; def: NonNullable<ReturnType<typeof content.items.byId>> };
/** What he has at hand: the thing held first, then his belt, then his bag. */
export function* carried(ctx: ServerContext, p: Player): Generator<Carried> {
  const held = ctx.inventory.held(p);
  const def = held && content.items.byId(held.stack.item);
  if (held && def) yield { ...held, def };
  for (const kind of ['hotbar', 'bag'] as const) {
    const container = ctx.inventory.of(p, kind);
    for (const [slot, stack] of (container?.slots ?? []).entries()) {
      const d = stack && content.items.byId(stack.item);
      if (d && !(container === held?.container && slot === held?.slot)) yield { container: container!, slot, stack, def: d };
    }
  }
}
/** The tool held if it is of that kind, otherwise the best of his bags. */
export function toolOf(ctx: ServerContext, p: Player, kind: ToolKind): Carried | undefined {
  let best: Carried | undefined;
  for (const c of carried(ctx, p)) {
    if (c.def.tool?.kind !== kind) continue;
    if (c.stack === ctx.inventory.held(p)?.stack) return c;
    if ((c.def.tier ?? 1) > (best?.def.tier ?? 0)) best = c;
  }
  return best;
}
/** One more blow. The tool breaks at the last one. */
export function wear(ctx: ServerContext, p: Player, { container, slot, stack, def }: Carried, blows = 1): void {
  const worn = (stack.wear ?? 0) + blows;
  if (worn < def.tool!.durability) return ctx.inventory.patch(container, slot, { wear: worn });
  ctx.inventory.takeSlot(container, slot, 1);
  ctx.toast(p.id, 'warning', 'mines.toolBroken', { item: { t: 'item', v: def.id } });
}

/** As far as a client is told about things, at the least. */
const SEEN = 64;
/** What his screen may show. For the rest, he gets the answer given for an id that does not exist. */
export function seen(ctx: ServerContext, p: Player, id: number): Entity | undefined {
  const e = ctx.entities.get(id);
  return e && distance(e.pos, p.pos) <= SEEN && ctx.canPerceive(p, e) ? e : undefined;
}
/** An object of the mine he can put his hands on. */
export function within(ctx: ServerContext, p: Player, e: Entity | undefined): e is Entity {
  const size = e && defOf(e)?.size;
  return !!e && !e.ghost && !e.frozen && reaches(p.pos, e.pos, REACH + (size ? Math.max(size.w, size.h) - 1 : 0)) && ctx.canPerceive(p, e);
}
/** Same, with the right to touch it. Tells him when not. */
export function mayUse(ctx: ServerContext, p: Player, e: Entity | undefined): e is Entity {
  const veto = within(ctx, p, e) ? ctx.allowed('structure.use', p, e) : 'error.tooFar';
  if (veto) ctx.toast(p.id, 'warning', veto);
  return !veto;
}

/**
 * May he dig there? A claim goes all the way down, and so does a war: during the raid slot of an active one, the tunnel of an enemy
 * goes through. The ground of nobody is free, under the feet of a neighbour too.
 */
export function mayDig(ctx: ServerContext, p: Player, at: Tile): string | undefined {
  const veto = ctx.allowed('tile.change', p, centre(at));
  const claim = veto && ctx.ask('claim', { x: at.x + 0.5, y: at.y + 0.5 });
  if (!claim) return veto;
  const sides = [ctx.replica('member').get(p.id)?.clan, ...(ctx.replica('warSide').get(p.id) ?? []).map((s) => s.clan)];
  const wars = [...ctx.replica('war').values()];
  const now = ctx.clock.now();
  return sides.some((clan) => buildingProtection(warBetween(wars, clan, claim.clan, now), now) === undefined) ? undefined : veto;
}

/** Bare floor nobody stands on and nothing covers. */
export const occupied = (ctx: ServerContext, t: Tile): boolean => !!ctx.tiles.get(t.x, t.y, t.level)?.object || ctx.entities.structuresAt(t.x, t.y, t.level).length > 0;
export const offset = (v: Vec, [dx, dy]: readonly [number, number]): Vec => ({ x: v.x + dx, y: v.y + dy });
