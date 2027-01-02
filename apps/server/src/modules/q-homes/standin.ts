import { content } from '@bml/content';
import { type Count, HOME_RIGHT, distance, footprint, reaches } from '@bml/shared';
import type { Entity, Player } from '../../core/api.ts';
import { type Home, centreOf, defOf } from './home.ts';

/**
 * Lot G in one page, for the tests and to play this lot alone: pays, builds, takes down, opens, lights, and keeps a claim. It only
 * exists in test mode, and steps aside as soon as somebody else handles `build.place`. To remove once lot G is merged.
 */
export function standIn(h: Home): boolean {
  const { ctx } = h;
  if (!ctx.config.testMode) return false;
  try {
    ctx.intent('build.place', (p, { structure, x, y, rot }) => {
      const def = content.structures.byId(structure);
      const at = { x, y, level: p.pos.level };
      if (!def) return;
      const why = reaches(p.pos, centreOf(def, at, rot), 6) ? h.refusal(p, def, at, rot % 4) : 'error.tooFar';
      const made = why ? { why } : place(p, def.id, at, rot % 4);
      if ('why' in made) h.warn(p, made.why!);
    });
  } catch {
    return false;
  }
  const costOf = (key: string): readonly Count[] => {
    const piece = content.items.list.find((i) => i.places === key);
    return piece ? [{ item: piece.key, qty: 1 }] : content.structures.need(key).cost;
  };
  const stacks = (cost: readonly Count[]) => cost.map(({ item, qty }) => ({ item: content.items.need(item).id, qty }));
  function place(p: Player, id: number, at: { x: number; y: number; level: number }, rot: number): { why: string } | { entity: number } {
    const def = content.structures.byId(id)!;
    if (!ctx.inventory.take(p, stacks(costOf(def.key)))) return { why: 'home.no.planShort' };
    for (const t of footprint(at.x, at.y, def.size, rot)) if (ctx.tiles.get(t.x, t.y, at.level)?.object) ctx.tiles.set({ ...t, level: at.level, object: 0 });
    const e = ctx.entities.spawn({
      kind: 'structure', def: id, pos: { x: at.x + 0.5, y: at.y + 0.5, level: at.level }, ...(def.slots && { containers: [{ kind: 'chest' as const, slots: def.slots }] }),
      comps: { hp: { now: def.hp, max: def.hp }, build: { rot, tier: def.tier ?? 1, decay: 0, owner: p.id, access: 'clan' }, ...(def.opens && { open: false }), ...((def.power || def.warmth) && { power: { on: false, supplied: true } }) },
    })!;
    ctx.events.emit('structure.built', { entity: e.id, structure: def.key, by: p.id });
    return { entity: e.id };
  }
  function fall(e: Entity, by: number | undefined, destroyed: boolean): void {
    const def = defOf(e)!;
    const inside = e.containers.flatMap((c) => c.slots.flatMap((s, i) => (s ? [ctx.inventory.takeSlot(c, i, s.qty)!] : [])));
    const at = e.pos;
    ctx.entities.remove(e);
    if (inside.length) ctx.inventory.drop(at, inside);
    ctx.events.emit('structure.removed', { entity: e.id, structure: def.key, destroyed, at, ...(by !== undefined && { by }) });
  }
  const take = (p: Player, e: Entity): void => {
    const back = stacks(costOf(defOf(e)!.key));
    fall(e, p.id, false);
    for (const s of back) h.hand(p, s.item, s.qty);
  };
  ctx.intent('build.remove', (p, { entity }) => {
    const e = h.mine(p, entity, 6);
    if (!e) return;
    const why = e.containers.some((c) => c.slots.some(Boolean)) ? 'home.no.full' : ctx.allowed('structure.remove', p, e);
    if (why) return h.warn(p, why);
    take(p, e);
  });
  ctx.answer('structure.place', ({ player, structure, at, rot }) => place(ctx.players.get(player)!, structure, at, rot));
  ctx.answer('structure.take', ({ player, entity }) => void take(ctx.players.get(player)!, ctx.entities.get(entity)!));
  ctx.events.on('structure.destroyed', ({ entity, by }) => {
    const e = ctx.entities.get(entity);
    if (e && !e.ghost) fall(e, by, true);
  });
  ctx.answer('claim', (at) => {
    const claim = ctx.entities.near({ x: at.x, y: at.y, level: 0 }, 26, 'structure').find((e) => defOf(e)?.claim && e.comps.build?.owner !== undefined && distance(e.pos, at) <= defOf(e)!.claim!.radius);
    return claim && { entity: claim.id, owner: claim.comps.build!.owner! };
  });
  const may = (p: Player, e: Entity, right: number): string | undefined => (e.comps.build?.owner === undefined || e.comps.build.owner === p.id || ((ctx.ask('homeRights', { player: p.id, at: e.pos }) ?? 0) & right) !== 0 ? undefined : 'home.no.right');
  ctx.guard('tile.change', (p, at) => {
    const claim = h.claimAt(at);
    return !claim || claim.owner === p.id || h.decorates(p, at) ? undefined : 'home.no.right';
  });
  ctx.guard('structure.use', (p, e) => may(p, e, defOf(e)?.opens ? HOME_RIGHT.enter : HOME_RIGHT.use));
  ctx.guard('container.open', (p, e) => (e.kind === 'structure' ? may(p, e, HOME_RIGHT.store) : undefined));
  ctx.use('build.toggle', 50, (p, { entity, on }) => {
    const e = ctx.entities.get(entity);
    const def = e && defOf(e);
    if (!e || !def || e.ghost || !(def.opens || def.power || def.warmth) || !h.inView(p, e)) return false;
    const why = reaches(p.pos, e.pos, 4) ? ctx.allowed('structure.use', p, e) : 'error.tooFar';
    if (why) h.warn(p, why);
    else ctx.entities.set(e, def.opens ? { open: on } : { power: { on, supplied: true } });
    return true;
  });
  return true;
}
