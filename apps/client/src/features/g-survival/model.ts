import { content } from '@bml/content';
import { type Count, type ItemDef, type ItemStack, type ServerMessages, type Vec, deltaX } from '@bml/shared';
import { effect, signal } from '@preact/signals';
import type { ClientContainer, ClientContext, ClientEntity } from '../../core/api.ts';

export type Carried = { container: number; slot: number; stack: ItemStack; def: ItemDef };
export type Model = ReturnType<typeof model>;
/** What the screens of this lot read: what the server said, and what one carries. */
export function model(ctx: ClientContext) {
  const { t } = ctx;
  const vitals = signal<ServerMessages['vitals'] | undefined>(undefined);
  const buffs = signal<ServerMessages['buffs']['list']>([]);
  const skills = signal<ServerMessages['skills']['list']>([]);
  const known = signal<ReadonlySet<number>>(new Set());
  /** By workshop, 0 for one's own hands. */
  const craft = signal<ReadonlyMap<number, ServerMessages['craft.state']>>(new Map());
  const work = signal<ServerMessages['gather.state'] | undefined>(undefined);
  const claim = signal<ServerMessages['claim.info'] | undefined>(undefined);
  const power = signal<ServerMessages['power.info'] | undefined>(undefined);
  const home = signal<ServerMessages['home.state'] | undefined>(undefined);
  const travel = signal<ServerMessages['travel.list'] | undefined>(undefined);
  const leaving = signal<number | undefined>(undefined);
  const death = signal<ServerMessages['death'] | undefined>(undefined);
  /** The tab of the bag, and what the other sheet is about. */
  const tab = signal('bag');
  const thing = signal<number | undefined>(undefined);
  /** Changes four times a second: what counts down reads it. */
  const beat = signal(0);
  setInterval(() => ctx.state.playing.peek() && beat.value++, 250);
  ctx.on('vitals', (v) => void (vitals.value = v));
  ctx.on('buffs', ({ list }) => void (buffs.value = list));
  ctx.on('skills', ({ list }) => void (skills.value = list));
  ctx.on('recipes', (r) => void (known.value = new Set(r.known)));
  ctx.on('craft.state', (s) => void (craft.value = new Map(craft.peek()).set(s.station ?? 0, s)));
  ctx.on('gather.state', (s) => void (work.value = s.active ? s : undefined));
  ctx.on('claim.info', (i) => void (claim.value = i));
  ctx.on('power.info', (i) => void (power.value = i));
  ctx.on('home.state', (i) => void (home.value = i));
  ctx.on('travel.list', (i) => void (travel.value = i));
  ctx.on('travel.state', ({ to, arrivesAt }) => void (leaving.value = to === undefined ? undefined : arrivesAt));
  ctx.on('death', (d) => void (death.value = d));

  const own = (kind: string): ClientContainer | undefined => [...ctx.state.containers.value.values()].find((c) => c.entity === undefined && c.kind === kind);
  const of = (entity: number, kind: string): ClientContainer | undefined => [...ctx.state.containers.value.values()].find((c) => c.entity === entity && c.kind === kind);
  const carried = (fits: (def: ItemDef, stack: ItemStack) => unknown = () => true): Carried[] =>
    ['hotbar', 'bag'].flatMap((kind) => {
      const box = own(kind);
      return box ? box.slots.flatMap((stack, slot) => {
        const def = stack && content.items.byId(stack.item);
        return def && fits(def, stack) ? [{ container: box.id, slot, stack, def }] : [];
      }) : [];
    });
  const count = (key: string): number => carried((d) => d.key === key).reduce((n, c) => n + c.stack.qty, 0);
  const times = (cost: readonly Count[]): number => Math.min(99, ...cost.map((c) => Math.floor(count(c.item) / c.qty)));

  const picture = (stack: { item: number; tint?: number | undefined }): string => {
    const def = content.items.byId(stack.item);
    return def?.sprite ?? `items.${def?.key}${stack.tint ? `.${stack.tint}` : ''}`;
  };
  const span = (ms: number): string => {
    const s = Math.max(Math.ceil(ms / 1000), 0);
    return s < 90 ? t('time.seconds', { n: s }) : s < 5400 ? t('time.minutes', { n: Math.round(s / 60) }) : s < 48 * 3600 ? t('time.hours', { n: Math.round(s / 3600) }) : t('time.days', { n: Math.round(s / 86_400) });
  };
  /** Times of the game pass as fast as real ones, except in test mode. */
  const until = (at: number): number => at - ctx.state.now();

  // ---- Where to find what is missing -------------------------------------------------------------------------------
  let sources: Map<string, { objects: number[]; mobs: number[]; grown: boolean }> | undefined;
  const recipeOf = (item: string) => content.recipes.list.find((r) => r.output[0]?.item === item && known.value.has(r.id));
  function where(item: string): string | undefined {
    if (!sources) {
      sources = new Map();
      const at = (key: string) => sources!.get(key) ?? sources!.set(key, { objects: [], mobs: [], grown: false }).get(key)!;
      const inside = (loot: string | undefined): string[] => (content.loot.get(loot ?? '')?.entries ?? []).flatMap((e) => e.item ?? []);
      for (const o of content.objects.list) for (const key of inside(o.gather?.loot)) at(key).objects.push(o.id);
      for (const m of [...content.mobs.list, ...content.animals.list]) for (const key of inside((m as { loot?: string }).loot)) at(key).mobs.push(m.id);
      for (const s of content.structures.list) for (const key of inside(s.crop?.loot)) at(key).grown = true;
    }
    const recipe = recipeOf(item);
    if (recipe) return t('where.craft', { place: recipe.station ? ctx.name(content.structures.get(recipe.station)) : t('craft.byHand') });
    const from = sources.get(item);
    const few = (names: (string | undefined)[]): string => [...new Set(names)].slice(0, 3).join(', ').toLocaleLowerCase(ctx.lang.value);
    if (from?.objects.length) return t('where.gather', { names: few(from.objects.map((id) => ctx.name(content.objects.byId(id)))) });
    if (from?.mobs.length) return t('where.hunt', { names: few(from.mobs.map((id) => ctx.name(content.mobs.byId(id) ?? content.animals.byId(id)))) });
    return from?.grown ? t('where.grow') : undefined;
  }

  /** Where one is now: `me.shown` is where one was when the last news came. */
  const here = () => ctx.state.entities.get(ctx.state.me.peek()?.id ?? 0)?.shown;
  const near = (e: ClientEntity): number => {
    const me = here();
    return me ? Math.hypot(deltaX(me.x, e.shown.x), e.shown.y - me.y) : Infinity;
  };
  const way = (from: Vec, to: Vec): string => t(`way.${Math.round(Math.atan2(to.y - from.y, deltaX(from.x, to.x)) / (Math.PI / 4)) & 7}`);
  /** A sheet about something closes with it. */
  const open = (e: ClientEntity, part = ''): void => {
    thing.value = e.id;
    part ||= '';
    partOf.value = part;
    ctx.ui.open('thing');
  };
  const partOf = signal('');
  effect(() => {
    if (ctx.ui.opened.value !== 'thing') {
      for (const c of ctx.state.containers.peek().values()) if (c.entity !== undefined) ctx.send('container.close', { container: c.id });
      thing.value = undefined;
    }
    if (ctx.ui.opened.value !== 'bag') tab.value = 'bag';
  });
  ctx.scene.onFrame(() => {
    const id = thing.peek();
    if (id === undefined) return;
    const e = ctx.state.entities.get(id);
    if (!e || near(e) > 4.5) ctx.ui.close();
  });
  return { vitals, buffs, skills, known, craft, work, claim, power, home, travel, leaving, death, tab, thing, partOf, beat, own, of, carried, count, times, picture, span, until, where, recipeOf, here, near, way, open };
}
