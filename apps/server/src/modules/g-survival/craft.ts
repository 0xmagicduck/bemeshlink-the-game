import { content, stackSize } from '@bml/content';
import type { ItemStack, RecipeDef } from '@bml/shared';
import { type Job, MAX_TIMES, advanceQueue, restored, schedule } from '@bml/shared/rules/g-survival/index';
import { reaches } from '@bml/shared';
import { type Entity, PHASE, type Player, type Veto } from '../../core/api.ts';
import { REACH } from '../../core/inventory.ts';
import type { Skills } from './skills.ts';
import { type Built, type Survival, toolOf, wearTool } from './state.ts';

/** Slots where a workshop leaves what it has made, and jobs someone keeps in his hands. */
export const OUTPUT_SLOTS = 8;
const HAND_QUEUE = 6;

export type Craft = ReturnType<typeof craft>;
/** Recipes, by hand or at a workshop. What goes in leaves the bag at once; what comes out waits in the workshop. */
export function craft(s: Survival, skills: Skills) {
  const { ctx } = s;
  const stations = new Map<number, Entity>();
  const spec = (e: Entity): { queue: number; speed: number; drawW?: number } | undefined => s.defOf(e)?.workshop;
  const jobsOf = (data: Built): Job[] => (data.jobs ??= []);
  const output = (e: Entity): ReturnType<typeof ctx.inventory.of> => ctx.inventory.of(e, 'station');

  function state(e?: Entity, p?: Player): { station?: number; jobs: { recipe: number; times: number; startedAt: number; endsAt: number }[]; done: ItemStack[] } {
    const jobs = e ? (s.built(e)?.jobs ?? []) : s.mine(p!).jobs;
    const times = schedule(jobs);
    return { ...(e && { station: e.id }), jobs: jobs.slice(0, 16).map((j, i) => ({ recipe: content.recipes.need(j.recipe).id, times: j.times, ...times[i]! })), done: e ? (output(e)?.slots.filter((x) => x !== undefined) ?? []) : [] };
  }
  const tell = (p: Player, e?: Entity): void => void ctx.send(p.id, 'craft.state', state(e, p));
  /** To everybody who stands at it. */
  function show(e: Entity): void {
    const job = s.built(e)?.jobs?.[0];
    const work = job && { recipe: content.recipes.need(job.recipe).id, until: schedule(s.built(e)!.jobs!)[0]!.endsAt };
    if (JSON.stringify(e.comps.work) !== JSON.stringify(work)) ctx.entities.set(e, { work });
    const box = output(e);
    for (const id of box ? ctx.inventory.viewers(box) : []) {
      const p = ctx.players.get(id);
      if (p) tell(p, e);
    }
  }
  const atHand = (p: Player, id: number): Entity | Veto => {
    const e = s.seen(p, id);
    if (!e || !spec(e) || (!e.ghost && !s.built(e))) return 'error.gone';
    if (e.ghost) return 'error.acrossBorder';
    if (!reaches(p.pos, e.pos, REACH)) return 'error.tooFar';
    return ctx.allowed('structure.use', p, e) ?? e;
  };
  /** One more piece, with the care of who made it. */
  function pieces(recipe: RecipeDef, by: Player | undefined): ItemStack[] {
    return recipe.output.map(({ item, qty }) => {
      const def = content.items.need(item);
      const lasts = def.tool?.durability ?? def.weapon?.durability ?? def.armor?.durability;
      const care = by && recipe.skill ? skills.bonus(by, recipe.skill.key, 'durability') : 0;
      return { item: def.id, qty, ...(lasts && care > 0 && { wear: Math.round(lasts * (1 + care)) }) };
    });
  }
  const fits = (slots: readonly (ItemStack | undefined)[], made: readonly ItemStack[]): boolean => {
    const free = slots.filter((x) => !x).length;
    return made.reduce((n, m) => n + Math.ceil(Math.max(m.qty - slots.reduce((room, x) => room + (x?.item === m.item && x.wear === m.wear ? stackSize(m.item) - x.qty : 0), 0), 0) / stackSize(m.item)), 0) <= free;
  };
  function done(job: Job, recipe: RecipeDef): void {
    const by = ctx.players.get(job.by);
    if (!by) return void ctx.effect(job.by, 'xp', { skill: recipe.skill?.key ?? '', amount: recipe.skill?.xp ?? 0 });
    if (recipe.skill) skills.learn(by, recipe.skill.key, recipe.skill.xp);
    for (const o of recipe.output) ctx.events.emit('item.gained', { player: by.id, item: o.item, qty: o.qty, how: 'craft' });
    ctx.events.emit('recipe.crafted', { player: by.id, recipe: recipe.key, times: 1 });
  }
  /** Brings a workshop to now. `late`: it had no current for a while, and its queue has just been put back. */
  function advance(e: Entity, late = false): void {
    const data = s.built(e);
    const box = output(e);
    if (!data?.jobs?.length || !box) return;
    const changed = advanceQueue(data.jobs, s.now(), (job) => {
      const recipe = content.recipes.need(job.recipe);
      const made = pieces(recipe, ctx.players.get(job.by));
      if (!fits(box.slots, made)) return false;
      for (const stack of made) ctx.inventory.add(box, stack);
      done(job, recipe);
      return true;
    });
    if (late || changed) {
      ctx.touch(e);
      show(e);
    }
  }
  function advanceHand(p: Player): void {
    const { jobs } = s.mine(p);
    if (!jobs.length) return;
    const changed = advanceQueue(jobs, s.now(), (job) => {
      const recipe = content.recipes.need(job.recipe);
      s.hand(p, pieces(recipe, p));
      done(job, recipe);
      return true;
    });
    if (!changed) return;
    ctx.touch(p);
    tell(p);
  }

  ctx.intent('craft.queue', (p, { recipe: id, times, station }) => {
    const recipe = content.recipes.byId(id);
    if (!recipe || times < 1 || times > MAX_TIMES) return;
    if (!skills.knows(p, recipe.key)) return s.warn(p, 'craft.unknown');
    const e = station === undefined ? undefined : atHand(p, station);
    if (typeof e === 'string') return s.warn(p, e);
    if (recipe.station ? !e || s.defOf(e)!.key !== recipe.station : e) return s.warn(p, 'craft.where', { place: recipe.station ? { t: 'structure', v: content.structures.need(recipe.station).id } : { t: 'key', v: 'craft.byHand' } });
    const jobs = e ? jobsOf(s.built(e)!) : s.mine(p).jobs;
    if (jobs.length >= (e ? spec(e)!.queue : HAND_QUEUE)) return s.warn(p, 'craft.queueFull');
    const tool = recipe.tool && toolOf(ctx, p, recipe.tool);
    if (recipe.tool && !tool) return s.warn(p, 'gather.needTool', { tool: { t: 'key', v: `tool.${recipe.tool}` }, tier: 1 });
    // A tool does as many pieces as it has strength left: nobody gets ten boards out of its last stroke.
    const uses = tool ? Math.min(times, tool.stack.wear ?? tool.def.tool!.durability) : times;
    const kept = s.pay(p, recipe.input.map(({ item, qty }) => ({ item, qty: qty * uses })));
    if (!kept) return;
    if (tool) {
      const again = toolOf(ctx, p, recipe.tool!);
      if (again) wearTool(s, p, again, uses);
    }
    const speed = (e ? spec(e)!.speed : 1) * (1 + (recipe.skill ? skills.bonus(p, recipe.skill.key, 'speed') : 0));
    jobs.push({ recipe: recipe.key, times: uses, unitMs: Math.round((recipe.seconds * 1000) / speed), startedAt: s.now(), by: p.id, ...(kept.length && { kept }) });
    ctx.touch(e ?? p);
    s.act(p, 'craft');
    if (e) {
      show(e);
      tell(p, e);
    } else tell(p);
  });
  ctx.intent('craft.cancel', (p, { index, station }) => {
    const e = station === undefined ? undefined : atHand(p, station);
    if (typeof e === 'string') return s.warn(p, e);
    const jobs = e ? (s.built(e)!.jobs ?? []) : s.mine(p).jobs;
    const job = jobs[index];
    if (!job) return;
    // What another put in is his: giving it up is taking it.
    const veto = e && job.by !== p.id ? back([job]).map((stack) => ctx.allowed('item.move', p, output(e)!, ctx.inventory.of(p, 'bag'), stack)).find(Boolean) : undefined;
    if (veto) return s.warn(p, veto);
    jobs.splice(index, 1);
    if (index === 0 && jobs[0]) jobs[0].startedAt = s.now();
    s.hand(p, back([job]));
    ctx.touch(e ?? p);
    if (e) {
      show(e);
      tell(p, e);
    } else tell(p);
  });
  /** What had been put in, for the pieces not made, as it was. */
  const back = (jobs: readonly Job[]): ItemStack[] => jobs.flatMap((j) => restored(content.recipes.need(j.recipe).input.map(({ item, qty }) => ({ item: content.items.need(item).id, qty: qty * j.times })), j.kept));
  ctx.intent('craft.collect', (p, { station }) => {
    const e = atHand(p, station);
    if (typeof e === 'string' || !e) return s.warn(p, e ?? 'error.gone');
    const box = output(e)!;
    let left = false;
    for (const [slot, stack] of box.slots.entries()) {
      if (!stack) continue;
      const veto = ctx.allowed('item.move', p, box, ctx.inventory.of(p, 'bag'), stack);
      if (veto) return s.warn(p, veto);
      const taken = ctx.inventory.takeSlot(box, slot, stack.qty)!;
      const rest = ctx.inventory.give(p, taken);
      if (!rest) continue;
      ctx.inventory.add(box, { ...taken, qty: rest });
      left = true;
    }
    if (left) s.warn(p, 'error.bagFull');
    advance(e);
    tell(p, e);
    show(e);
  });
  /** Opening a workshop shows its queue: `container.open` is for the core, which tells nobody. */
  const seen = new Map<number, string>();
  ctx.system(PHASE.survival + 3, () => {
    for (const p of ctx.players.list()) if (!p.frozen) advanceHand(p);
    for (const e of stations.values()) {
      const box = output(e);
      const viewers = box ? ctx.inventory.viewers(box) : [];
      const key = viewers.join();
      if (key === (seen.get(e.id) ?? '')) continue;
      for (const id of viewers) {
        const p = ctx.players.get(id);
        if (p && !(seen.get(e.id) ?? '').split(',').includes(String(id))) tell(p, e);
      }
      seen.set(e.id, key);
    }
  });
  ctx.events.on('player.connected', ({ player }) => {
    const p = ctx.players.get(player);
    if (p) tell(p);
  });
  ctx.onReset(() => {
    stations.clear();
    seen.clear();
  });
  return {
    advance, back, stations,
    busy: (p: Player): boolean => s.mine(p).jobs.length > 0,
    add: (e: Entity): void => void (spec(e) && s.built(e) && stations.set(e.id, e)),
    drop: (id: number): void => void (stations.delete(id), seen.delete(id)),
  };
}
