import { content } from '@bml/content';
import { signal } from '@preact/signals';
import type { ClientContainer, ClientFeature } from '../../core/api.ts';
import { Button } from '../../core/kit.tsx';
import './style.css';

const BAG_ICON = 'M7 8V7a5 5 0 0 1 10 0v1M5 8h14l1 12H4zM9 13h6';

/** Provisional inventory: pick a stack, then its destination. */
export const feature: ClientFeature = {
  i18n: {
    fr: { 'bag.title': 'Sac', 'bag.bag': 'Rangement', 'bag.hotbar': 'À portée de main', 'bag.gear': 'Équipement', 'bag.chest': 'Contenu', 'bag.drop': 'Jeter', 'bag.empty': 'Case vide', 'bag.pickup': 'Ramasser', 'bag.open': 'Ouvrir', 'bag.hint': 'Touchez un objet, puis sa destination.' },
    en: { 'bag.title': 'Bag', 'bag.bag': 'Storage', 'bag.hotbar': 'At hand', 'bag.gear': 'Gear', 'bag.chest': 'Contents', 'bag.drop': 'Drop', 'bag.empty': 'Empty slot', 'bag.pickup': 'Pick up', 'bag.open': 'Open', 'bag.hint': 'Tap an item, then where it goes.' },
  },
  setup(ctx) {
    const { t } = ctx;
    const chosen = signal<{ container: number; slot: number } | undefined>(undefined);
    const tap = (c: ClientContainer, slot: number): void => {
      const from = chosen.value;
      const stack = from && ctx.state.containers.value.get(from.container)?.slots[from.slot];
      if (!from || !stack) chosen.value = c.slots[slot] ? { container: c.id, slot } : undefined;
      else {
        chosen.value = undefined;
        if (from.container !== c.id || from.slot !== slot) ctx.send('inv.move', { from, to: { container: c.id, slot }, qty: stack.qty });
      }
    };
    const Grid = ({ container }: { container: ClientContainer }) => (
      <section>
        <h3>{t(`bag.${['bag', 'hotbar', 'gear'].includes(container.kind) ? container.kind : 'chest'}`)}</h3>
        <div class="slots">
          {container.slots.map((s, i) => {
            const def = s && content.items.byId(s.item);
            const active = chosen.value?.container === container.id && chosen.value.slot === i;
            return (
              <button key={i} type="button" class="slot" aria-pressed={active} aria-label={def ? `${ctx.name(def)}, ${s!.qty}` : t('bag.empty')} onClick={() => tap(container, i)}>
                {def && <span>{ctx.name(def)}</span>}
                {s && s.qty > 1 && <b>{s.qty}</b>}
              </button>
            );
          })}
        </div>
      </section>
    );
    const Bag = () => {
      const from = chosen.value;
      const stack = from && ctx.state.containers.value.get(from.container)?.slots[from.slot];
      return (
        <>
          <div class="bag-tools">
            <p>{stack ? ctx.name(content.items.byId(stack.item)) : t('bag.hint')}</p>
            <Button
              disabled={!stack}
              onClick={() => {
                ctx.send('inv.drop', { ...from!, qty: stack!.qty });
                chosen.value = undefined;
              }}
            >
              {t('bag.drop')}
            </Button>
          </div>
          {[...ctx.state.containers.value.values()].map((c) => (
            <Grid key={c.id} container={c} />
          ))}
        </>
      );
    };
    ctx.ui.panel({ id: 'bag', title: 'bag.title', component: Bag, icon: BAG_ICON, order: 10, key: 'KeyI' });
    ctx.actions((e) => {
      if (e.kind === 'item') return [{ label: 'bag.pickup', run: () => ctx.send('inv.pickup', { entity: e.id }) }];
      if (e.kind === 'structure' && content.structures.byId(e.def)?.slots) return [{ label: 'bag.open', run: () => (ctx.send('container.open', { entity: e.id }), ctx.ui.open('bag')) }];
      return [];
    });
  },
};
