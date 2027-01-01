import { content } from '@bml/content';
import { type ServerMessages, distance } from '@bml/shared';
import { signal } from '@preact/signals';
import type { ClientContext } from '../../core/api.ts';
import { Button, Crease, Empty, List, Tabs } from '../../core/kit.tsx';

const CELL = content.items.need('charged-cell');
const PANEL = 'h-combat.shop';

/** A counter: what there is, what it costs, one button. The server holds the prices. */
export function shop(ctx: ClientContext): void {
  const { t, state } = ctx;
  const sheet = signal<ServerMessages['shop.open'] | undefined>(undefined);
  const tab = signal('buy');
  const chosen = signal(-1);
  const times = signal(1);
  const choose = (i: number): void => {
    chosen.value = i;
    times.value = 1;
    // What one decides on comes up from below: the row must not end under it.
    requestAnimationFrame(() => document.querySelector('.list-row[aria-pressed="true"]')?.scrollIntoView({ block: 'center' }));
  };
  ctx.on('shop.open', (s) => {
    if (sheet.peek()?.npc !== s.npc) [tab.value, chosen.value] = ['buy', -1];
    times.value = 1;
    sheet.value = s;
    ctx.ui.open(PANEL);
  });
  // One does not trade with somebody one has left.
  ctx.scene.onFrame(() => {
    if (ctx.ui.opened.peek() !== PANEL) return;
    const [me, him] = [state.me.peek()?.id, sheet.peek()?.npc].map((id) => state.entities.get(id ?? 0));
    if (me && (!him || distance(me.shown, him.shown) > 5)) ctx.ui.close();
  });
  ctx.actions((e) => (e.kind === 'npc' && content.merchants.byId(e.def) ? [{ label: 'shop.trade', run: () => ctx.send('shop.open', { npc: e.id }) }] : []));

  const has = (item: number): number => {
    let n = 0;
    for (const c of state.containers.value.values()) if (c.entity === undefined && (c.kind === 'bag' || c.kind === 'hotbar')) for (const s of c.slots) if (s?.item === item) n += s.qty;
    return n;
  };
  const Picture = ({ item }: { item: number }) => <canvas key={item} aria-hidden="true" ref={(c) => void (c && ctx.sprites.paint(c, content.items.byId(item)?.sprite ?? `items.${content.items.byId(item)?.key}`))} />;
  const Cells = ({ qty, label }: { qty: number; label?: string }) => (
    <span class="cells" role="img" aria-label={`${label ?? ctx.name(CELL)} : ${qty}`}>
      {qty}
      <Picture item={CELL.id} />
    </span>
  );
  const titled = (item: number, qty: number): string => `${ctx.name(content.items.byId(item))}${qty > 1 ? ` × ${qty}` : ''}`;

  const Deal = ({ item, children }: { item: number; children: preact.ComponentChildren }) => (
    <Crease class="shop-deal">
      <div>
        <h3>{ctx.name(content.items.byId(item))}</h3>
        <p>{content.items.byId(item)?.desc?.[ctx.lang.value]}</p>
      </div>
      {children}
    </Crease>
  );
  const Buy = () => {
    const s = sheet.value!;
    const o = s.offers[chosen.value];
    const price = o ? o.price.qty * times.value : 0;
    const short = price - has(CELL.id);
    return (
      <>
        <List
          label={t('shop.buy')}
          rows={s.offers.map((x, i) => ({ id: x.offer, title: titled(x.give.item, x.give.qty), detail: x.stock ? t('shop.left', { left: x.stock }) : t('shop.none'), picture: <Picture item={x.give.item} />, end: <Cells qty={x.price.qty} />, selected: i === chosen.value, onSelect: () => choose(i) }))}
        />
        {!o ? (
          <Crease class="shop-deal">
            <p>{t('shop.pick')}</p>
          </Crease>
        ) : (
          <Deal item={o.give.item}>
            {o.stock > 0 && (
              <div class="shop-count">
                <Button aria-label={t('shop.fewer')} disabled={times.value <= 1} onClick={() => times.value--}>−</Button>
                <output>{times.value * o.give.qty}</output>
                <Button aria-label={t('shop.more')} disabled={times.value >= Math.min(o.stock, 99)} onClick={() => times.value++}>+</Button>
              </div>
            )}
            <Button tone="primary" disabled={!o.stock || short > 0} onClick={() => ctx.send('shop.buy', { npc: s.npc, offer: o.offer, times: times.value, revision: s.revision })}>
              {!o.stock ? t('shop.none') : short > 0 ? t('shop.short', { missing: short }) : <>{t('shop.pay', { price })} <Picture item={CELL.id} /></>}
            </Button>
          </Deal>
        )}
      </>
    );
  };
  /** The first pile of this, belt before bag like the server that gave the price: it counts the whole. */
  const pile = (item: number): { container: number; slot: number } | undefined => {
    for (const kind of ['hotbar', 'bag']) for (const c of state.containers.peek().values()) if (c.entity === undefined && c.kind === kind) for (const [slot, s] of c.slots.entries()) if (s?.item === item) return { container: c.id, slot };
    return undefined;
  };
  const lot = (item: number): number => ((content.items.byId(item)?.stack ?? 1) > 1 ? has(item) : 1);
  const Sell = () => {
    const s = sheet.value!;
    const b = s.buys[chosen.value];
    return (
      <>
        <List
          label={t('shop.sell')}
          rows={s.buys.map((x, i) => ({ id: x.item, title: titled(x.item, lot(x.item)), picture: <Picture item={x.item} />, end: <Cells qty={x.price.qty} />, selected: i === chosen.value, onSelect: () => choose(i) }))}
          empty={<Empty title={t('shop.nothing')} text={t(`shop.wants.${content.merchants.byId(s.merchant)?.key}`)} />}
        />
        {b && (
          <Deal item={b.item}>
            <Button
              tone="primary"
              disabled={b.price.qty < 1}
              onClick={() => {
                const from = pile(b.item);
                if (from) ctx.send('shop.sell', { npc: s.npc, container: from.container, slot: from.slot, qty: lot(b.item), revision: s.revision });
              }}
            >
              {b.price.qty < 1 ? t('shop.noPrice') : <>{t('shop.soldFor', { price: b.price.qty })} <Picture item={CELL.id} /></>}
            </Button>
          </Deal>
        )}
      </>
    );
  };
  const Counter = () => {
    const s = sheet.value;
    const who = s && content.merchants.byId(s.merchant);
    if (!s || !who) return null;
    return (
      <>
        <div class="shop-who">
          <h2>{ctx.name(who)}</h2>
          <Cells qty={has(CELL.id)} label={t('shop.purse')} />
          <p>{who.desc?.[ctx.lang.value]}</p>
        </div>
        <Tabs
          label={t('shop.what')}
          value={tab}
          tabs={[
            { id: 'buy', title: t('shop.buy'), content: () => <Buy /> },
            { id: 'sell', title: t('shop.sell'), content: () => <Sell /> },
          ]}
        />
      </>
    );
  };
  // Another side, another choice.
  tab.subscribe(() => void (chosen.value = -1));
  ctx.ui.panel({ id: PANEL, title: 'shop.title', component: Counter });
}
