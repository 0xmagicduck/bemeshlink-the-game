import { content } from '@bml/content';
import type { ItemStack } from '@bml/shared';
import { signal } from '@preact/signals';
import type { ClientContainer, ClientFeature } from '../../core/api.ts';
import { Button, Crease } from '../../core/kit.tsx';
import './style.css';

const BAG_ICON = 'M7 8V7a5 5 0 0 1 10 0v1M5 8h14l1 12H4zM9 13h6';

/** Provisional inventory: pick a stack, then its destination. */
export const feature: ClientFeature = {
  i18n: {
    fr: { 'bag.title': 'Sac', 'bag.bag': 'Rangement', 'bag.hotbar': 'À portée de main', 'bag.gear': 'Équipement', 'bag.chest': 'Contenu', 'bag.drop': 'Jeter', 'bag.empty': 'Case vide', 'bag.pickup': 'Ramasser', 'bag.open': 'Ouvrir', 'bag.hint': 'Touchez un objet, puis sa destination.', 'bag.where': 'Touchez la case où le poser.', 'keys.hold': 'Prendre en main' },
    en: { 'bag.title': 'Bag', 'bag.bag': 'Storage', 'bag.hotbar': 'At hand', 'bag.gear': 'Gear', 'bag.chest': 'Contents', 'bag.drop': 'Drop', 'bag.empty': 'Empty slot', 'bag.pickup': 'Pick up', 'bag.open': 'Open', 'bag.hint': 'Tap an item, then where it goes.', 'bag.where': 'Tap the slot where it goes.', 'keys.hold': 'Take in hand' },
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
    /** Drawing, and number when there are several. */
    const Thing = ({ stack }: { stack: ItemStack }) => {
      const def = content.items.byId(stack.item);
      return (
        <>
          <canvas key={`${stack.item}.${stack.tint}`} aria-hidden="true" ref={(c) => void (c && ctx.sprites.paint(c, def?.sprite ?? `items.${def?.key}${stack.tint ? `.${stack.tint}` : ''}`))} />
          {stack.qty > 1 && <b>{stack.qty}</b>}
        </>
      );
    };
    const label = (s: ItemStack): string => `${ctx.name(content.items.byId(s.item))}, ${s.qty}`;
    const Grid = ({ container }: { container: ClientContainer }) => (
      <section>
        <h3>{t(`bag.${['bag', 'hotbar', 'gear'].includes(container.kind) ? container.kind : 'chest'}`)}</h3>
        <div class="slots">
          {container.slots.map((s, i) => (
            <button key={i} type="button" class="slot" aria-pressed={chosen.value?.container === container.id && chosen.value.slot === i} aria-label={s ? label(s) : t('bag.empty')} onClick={() => tap(container, i)}>
              {s && <Thing stack={s} />}
            </button>
          ))}
        </div>
      </section>
    );
    const order = ['chest', 'bag', 'hotbar', 'gear'];
    const rank = (c: ClientContainer): number => (c.entity === undefined ? order.indexOf(c.kind) : 0);
    const Bag = () => {
      const from = chosen.value;
      const stack = from && ctx.state.containers.value.get(from.container)?.slots[from.slot];
      const def = stack && content.items.byId(stack.item);
      return (
        <>
          {[...ctx.state.containers.value.values()].toSorted((a, b) => rank(a) - rank(b)).map((c) => (
            <Grid key={c.id} container={c} />
          ))}
          <Crease class="bag-detail">
            {stack && def ? (
              <>
                <div class="bag-picture">
                  <Thing stack={{ ...stack, qty: 1 }} />
                </div>
                <div>
                  <h2>{ctx.name(def)}</h2>
                  <p>{def.desc?.[ctx.lang.value] ?? t('bag.where')}</p>
                </div>
                <Button
                  onClick={() => {
                    ctx.send('inv.drop', { ...from!, qty: stack.qty });
                    chosen.value = undefined;
                  }}
                >
                  {t('bag.drop')}
                </Button>
              </>
            ) : (
              <p>{t('bag.hint')}</p>
            )}
          </Crease>
          {/* Lot F: what one looks like, beside what one wears. */}
          <div>
            <Button onClick={() => ctx.ui.open('looks')}>{t('look.title')}</Button>
          </div>
        </>
      );
    };
    /** What is at hand, and in hand. */
    const Belt = () => {
      const belt = [...ctx.state.containers.value.values()].find((c) => c.kind === 'hotbar' && c.entity === undefined);
      return (
        <div class="belt" role="group" aria-label={t('bag.hotbar')}>
          {belt?.slots.map((s, i) => s && (
            <button key={i} type="button" class="slot" aria-pressed={ctx.state.hold.value === i} aria-label={label(s)} onClick={() => ctx.send('hold', { slot: i })}>
              <Thing stack={s} />
            </button>
          ))}
        </div>
      );
    };
    ctx.ui.hud('bottomLeft', { order: 10, component: Belt });
    for (let i = 0; i < 8; i++) ctx.keys.bind(`Digit${i + 1}`, 'keys.hold', () => ctx.send('hold', { slot: i }));
    ctx.ui.panel({ id: 'bag', title: 'bag.title', component: Bag, icon: BAG_ICON, order: 10, key: 'KeyI' });
    ctx.actions((e) => {
      if (e.kind === 'item') return [{ label: 'bag.pickup', run: () => ctx.send('inv.pickup', { entity: e.id }) }];
      if (e.kind === 'structure' && content.structures.byId(e.def)?.slots && !content.structures.byId(e.def)?.stall) return [{ label: 'bag.open', run: () => (ctx.send('container.open', { entity: e.id }), ctx.ui.open('bag')) }];
      return [];
    });
  },
};
