import { content } from '@bml/content';
import { type AnimalDef, type ItemStack, type ServerMessages, distance } from '@bml/shared';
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
  return {
    ctx, infos, letters, chosen, def,
    mine: (e) => e.kind === 'animal' && e.comps.animal?.keeper !== undefined && (e.comps.animal.keeper === ctx.state.me.value?.id || infos.value.has(e.id)),
    near(e, tiles = 3) {
      // The signal of the player keeps the place of its last change: where he stands is in the list.
      const here = ctx.state.entities.get(ctx.state.me.value?.id ?? 0);
      return !!here && distance(here.shown, e.shown) <= tiles;
    },
    nameOf: (e) => e.comps.animal?.name ?? ctx.name(def(e)),
    carried(fits) {
      const all = own.value.flatMap((c) => c.slots.flatMap((stack, slot) => (stack && fits(stack.item) ? [{ container: c.id, slot, stack, held: c.kind === 'hotbar' && slot === ctx.state.hold.value }] : [])));
      return all.find((s) => s.held) ?? all[0];
    },
    feeds: (animal, item) => !!content.items.byId(item)?.tags?.some((tag) => animal.eats.includes(tag)),
    look(e) {
      chosen.value = e.id;
      ctx.send('animal.info', { entity: e.id });
      ctx.ui.open('r-animals.book');
    },
  };
}
