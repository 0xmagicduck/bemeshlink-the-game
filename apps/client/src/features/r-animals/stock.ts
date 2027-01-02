import { content } from '@bml/content';
import { type AnimalDef, type ItemStack, type ServerMessages, distance } from '@bml/shared';
import { ration } from '@bml/shared/rules/r-animals/index';
import { type ReadonlySignal, type Signal, computed, signal } from '@preact/signals';
import type { ClientContext, ClientEntity } from '../../core/api.ts';

export type Info = ServerMessages['animal.info'];
export type Letters = ServerMessages['letter.list'];
type Slot = { container: number; slot: number; stack: ItemStack };

/** What the client knows of the animals around: only what the server told the one who looks after them. */
export type Stock = {
  readonly ctx: ClientContext;
  readonly infos: ReadonlySignal<ReadonlyMap<number, Info>>;
  readonly letters: ReadonlySignal<Letters | undefined>;
  /** The animal of the open sheet. */
  readonly chosen: Signal<number | undefined>;
  def(e: ClientEntity): AnimalDef | undefined;
  /** His, or of his clan: the server described it to him. */
  mine(e: ClientEntity): boolean;
  near(e: ClientEntity, tiles?: number): boolean;
  nameOf(e: ClientEntity): string;
  /** First thing carried that will do, the one in hand before the others. */
  carried(fits: (item: number) => boolean): Slot | undefined;
  feeds(def: AnimalDef, item: number): boolean;
  look(e: ClientEntity): void;
  feed(e: ClientEntity): void;
  /** Against the will of its keeper, once he has confirmed it. */
  steal(e: ClientEntity): Promise<void>;
};

export function createStock(ctx: ClientContext): Stock {
  const infos = signal<ReadonlyMap<number, Info>>(new Map());
  const letters = signal<Letters | undefined>(undefined);
  const chosen = signal<number | undefined>(undefined);
  ctx.on('animal.info', (info) => void (infos.value = new Map([...infos.value, [info.entity, info] as const].slice(-60))));
  let before: number | undefined;
  ctx.on('letter.list', (list) => {
    const older = before !== undefined && list.letters.every((l) => l.id < before!);
    letters.value = { more: list.more, letters: [...(older ? (letters.value?.letters ?? []) : []), ...list.letters] };
    before = list.letters.at(-1)?.id;
  });
  const own = computed(() => [...ctx.state.containers.value.values()].filter((c) => c.entity === undefined));
  const def = (e: ClientEntity): AnimalDef | undefined => content.animals.byId(e.def);
  const nameOf = (e: ClientEntity): string => e.comps.animal?.name ?? ctx.name(def(e));
  const feeds = (animal: AnimalDef, item: number): boolean => !!content.items.byId(item)?.tags?.some((tag) => animal.eats.includes(tag));
  const carried: Stock['carried'] = (fits) => {
    const all = own.value.flatMap((c) => c.slots.flatMap((stack, slot) => (stack && fits(stack.item) ? [{ container: c.id, slot, stack, held: c.kind === 'hotbar' && slot === ctx.state.hold.value }] : [])));
    return all.find((s) => s.held) ?? all[0];
  };
  return {
    ctx, infos, letters, chosen, def,
    mine: (e) => e.kind === 'animal' && e.comps.animal?.keeper !== undefined && (e.comps.animal.keeper === ctx.state.me.value?.id || infos.value.has(e.id)),
    near(e, tiles = 3) {
      // The signal of the player keeps the place of its last change: where he stands is in the list.
      const here = ctx.state.entities.get(ctx.state.me.value?.id ?? 0);
      return !!here && distance(here.shown, e.shown) <= tiles;
    },
    nameOf, feeds, carried,
    look(e) {
      chosen.value = e.id;
      ctx.send('animal.info', { entity: e.id });
      ctx.ui.open('r-animals.book');
    },
    feed(e) {
      ctx.send('animal.feed', { entity: e.id });
      const [info, animal] = [infos.peek().get(e.id), def(e)];
      // The belly answers the hand; the server says what it really took.
      if (!info || !animal || info.needs.food > 95 || !carried((i) => feeds(animal, i))) return;
      const food = Math.min(100, info.needs.food + Math.round(ration(animal.foodPerDay) || 100));
      infos.value = new Map(infos.peek()).set(e.id, { ...info, needs: { ...info.needs, food } });
    },
    async steal(e) {
      if (await ctx.ui.confirm({ title: ctx.t('animals.steal.title'), text: ctx.t('animals.steal.text'), confirm: ctx.t('animals.steal'), danger: true })) ctx.send('animal.lead', { entity: e.id, on: true, steal: true });
    },
  };
}
