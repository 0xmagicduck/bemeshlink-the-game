import { content } from '@bml/content';
import { type Count, type ItemDef, type ItemStack, type RecipeDef, type ServerMessages, type Vec, deltaX, distance } from '@bml/shared';
import { effect, signal } from '@preact/signals';
import type { ClientContainer, ClientContext, ClientEntity } from '../../core/api.ts';
import { wayTo } from './where.ts';

export type Carried = { container: number; slot: number; stack: ItemStack; def: ItemDef };
/** Real time between two questions about the same land. */
const ASK_MS = 10_000;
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
  /** By post. */
  const claims = signal<ReadonlyMap<number, ServerMessages['claim.info']>>(new Map());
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
  ctx.on('claim.info', (i) => void (claims.value = new Map(claims.peek()).set(i.entity, i)));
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
  const knows = (r: RecipeDef): boolean => known.value.has(r.id);
  const recipeOf = (item: string) => content.recipes.list.find((r) => r.output[0]?.item === item && knows(r));
  function where(item: string): string | undefined {
    const way = wayTo(item, knows, (tool, tier) => carried((d) => d.tool?.kind === tool && (d.tier ?? 1) >= tier).length > 0);
    const few = (names: string[]): string => [...new Set(names)].slice(0, 3).join(', ').toLocaleLowerCase(ctx.lang.value);
    if (way?.by === 'craft') return way.recipe.station ? t('where.craft', { place: ctx.name(content.structures.get(way.recipe.station)) }) : t('where.hand');
    if (way?.by === 'gather') return t('where.gather', { names: few(way.from.map(({ def, tool }) => ctx.name(def) + (tool ? ` (${t(`tool.${tool}`)})` : ''))) });
    if (way?.by === 'hunt' || way?.by === 'keep') return t(`where.${way.by}`, { names: few(way.beasts.map(({ id }) => ctx.name(content.mobs.byId(id) ?? content.animals.byId(id)))) });
    if (way?.by === 'learn') return t('where.learn', { skill: ctx.name(way.skill), n: way.level });
    return way && t(`where.${way.by}`);
  }

  /** Where one is now: `me.shown` is where one was when the last news came. */
  const here = () => ctx.state.entities.get(ctx.state.me.peek()?.id ?? 0)?.shown;
  const near = (e: ClientEntity): number => {
    const me = here();
    return me ? Math.hypot(deltaX(me.x, e.shown.x), e.shown.y - me.y) : Infinity;
  };
  /** Whose land it is, as far as one sees its post. What one is told of it is asked again after a while. */
  const asked = new Map<number, number>();
  const claimOver = (at: Vec): { post: ClientEntity; info: ServerMessages['claim.info'] | undefined } | undefined => {
    let post: ClientEntity | undefined;
    for (const e of ctx.state.entities.values()) {
      const radius = e.kind === 'structure' && content.structures.byId(e.def)?.claim?.radius;
      if (radius && distance(e.shown, at) <= radius && (!post || distance(e.shown, at) < distance(post.shown, at))) post = e;
    }
    if (!post) return undefined;
    if (performance.now() - (asked.get(post.id) ?? -Infinity) > ASK_MS) {
      asked.set(post.id, performance.now());
      ctx.send('claim.info', { entity: post.id });
    }
    return { post, info: claims.value.get(post.id) };
  };
  /** May he change what stands there? The server has the last word: here, one only keeps from offering what is not his. */
  const mayTend = (e: ClientEntity): boolean => {
    const owner = e.comps.build?.owner;
    if (owner === undefined) return false;
    if (owner === ctx.state.me.peek()?.id) return true;
    const land = claimOver(e.shown);
    return !!land?.info?.builds && land.post.comps.build?.owner === owner;
  };
  const way = (from: Vec, to: Vec): string => t(`way.${Math.round(Math.atan2(to.y - from.y, deltaX(from.x, to.x)) / (Math.PI / 4)) & 7}`);
  /** A sheet about something closes with it. */
  const open = (e: ClientEntity, part = ''): void => {
    thing.value = e.id;
    part ||= '';
    partOf.value = part;
    ctx.ui.open('thing');
  };
  /** What he may look into: the sheet waits for the server, which says no by itself. */
  let waited: { e: ClientEntity; part: string } | undefined;
  const openBox = (e: ClientEntity, part: string): void => {
    waited = { e, part };
    ctx.send('container.open', { entity: e.id });
  };
  ctx.on('inv.container', ({ entity }) => {
    if (!waited || entity !== waited.e.id) return;
    const { e, part } = waited;
    waited = undefined;
    open(e, part);
  });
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
  return { vitals, buffs, skills, known, craft, work, claims, claimOver, power, home, travel, leaving, death, tab, thing, partOf, beat, own, of, carried, count, times, picture, span, until, where, recipeOf, here, near, mayTend, way, open, openBox };
}
