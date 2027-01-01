import type { Goods } from '@bml/shared';
import { holds } from '@bml/shared/rules/n-economy/index';
import { STALL_ACCESS } from '@bml/shared/protocol/common';
import { content } from '@bml/content';
import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { clockText } from '../../core/time.ts';
import type { ClientContainer } from '../../core/api.ts';
import { Button, Crease, Empty, Field, List, Tabs, createSlots } from '../../core/kit.tsx';
import { Contracts } from './contracts.tsx';
import { GoodsLines, Price, Stepper, Thing, nameOf, paintStack, stackName, useForm, words } from './parts.tsx';
import { CELL, type Market, type Stall } from './state.ts';

type Offer = Stall['offers'][number];
const box = (m: Market, s: Stall, kind: ClientContainer['kind']): ClientContainer | undefined => [...m.ctx.state.containers.value.values()].find((c) => c.entity === s.entity && c.kind === kind);

/** Prices in chalk on a slate: what one sees of a stall before anything else. */
function Slate({ m, s, chosen, choose }: { m: Market; s: Stall; chosen: number | undefined; choose(id: number): void }) {
  const { ctx } = m;
  const stock = s.mine ? box(m, s, 'stall') : undefined;
  /** To its owner alone: the thing is there, and nobody can buy it. */
  const worn = (o: Offer): boolean => !!stock && holds([stock], o.give.item) >= o.give.qty;
  return (
    <ul class="slate" aria-label={ctx.t('stall.tab.prices')}>
      {s.offers.map((o) => (
        <li key={o.id}>
          <button type="button" class="slate-row" aria-pressed={chosen === o.id} data-out={o.left === 0 || undefined} onClick={() => choose(o.id)}>
            <span class="slate-picture"><Thing ctx={ctx} item={o.give.item} />{o.give.qty > 1 && <b>{o.give.qty}</b>}</span>
            <span class="slate-name">
              <b>{nameOf(ctx, o.give.item)}</b>
              <small>{o.left ? ctx.t('stall.left', { n: o.left }) : ctx.t(worn(o) ? 'stall.worn' : 'stall.out')}</small>
            </span>
            <Price ctx={ctx} goods={o.price} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Buyer({ m, s }: { m: Market; s: Stall }) {
  const { ctx } = m;
  const { t } = ctx;
  const chosen = useSignal<number | undefined>(undefined);
  const lots = useSignal(1);
  const o = s.offers.find((x) => x.id === chosen.value);
  const buy = async (x: Offer, n: number): Promise<void> => {
    const { revision } = s;
    if (!(await m.agreed(x.price.map((g) => ({ ...g, qty: g.qty * n })), [{ ...x.give, qty: x.give.qty * n }]))) return;
    ctx.send('stall.buy', { entity: s.entity, offer: x.id, times: n, revision });
  };
  const deal = (x: Offer) => {
    const most = Math.min(Math.max(Math.min(x.left, ...x.price.map((g) => Math.floor(m.has(g.item) / g.qty))), 1), 255);
    const n = Math.min(lots.value, most);
    const short = x.price.map((g) => ({ item: g.item, qty: g.qty * n - m.has(g.item) })).find((g) => g.qty > 0);
    const cells = x.price.length === 1 && x.price[0]!.item === CELL ? x.price[0]!.qty * n : undefined;
    const label = !x.left ? t('stall.out') : short ? t('stall.short', { n: short.qty, item: nameOf(ctx, short.item) }) : cells === 1 ? t('stall.buyOne') : cells ? t('stall.buy', { n: cells }) : t('stall.swap');
    return (
      <>
        <p>{content.items.byId(x.give.item)?.desc?.[ctx.lang.value]}</p>
        <p class="quiet">{t('stall.gets', { n: x.give.qty * n, item: nameOf(ctx, x.give.item) })} {t('stall.purse', { n: m.has(CELL), item: nameOf(ctx, CELL) })}</p>
        <div class="foot-row">
          <Stepper ctx={ctx} value={n} most={most} set={(v) => (lots.value = v)} />
          <Button tone="primary" disabled={!x.left || !!short} onClick={() => void buy(x, n)}>{label}</Button>
        </div>
      </>
    );
  };
  if (!s.offers.length) return <Empty title={t('stall.empty')} text={t('stall.emptyText')} />;
  return (
    <>
      {s.access !== 'everyone' && <p class="quiet">{t(`stall.only.${s.access}`)}</p>}
      <Slate m={m} s={s} chosen={chosen.value} choose={(id) => { chosen.value = id; lots.value = 1; }} />
      {o && <Crease class="foot">{deal(o)}</Crease>}
    </>
  );
}

function PriceForm({ m, s, offer, form, done }: { m: Market; s: Stall; offer: Offer | undefined; form: ReturnType<typeof useForm>['form']; done(): void }) {
  const { ctx } = m;
  const { t } = ctx;
  const stock = [box(m, s, 'stall'), ...m.own.value].flatMap((c) => c?.slots ?? []).flatMap((x) => (x ? [x.item] : []));
  const give = useSignal<Goods[]>([offer?.give ?? { item: stock.find((i) => i !== CELL) ?? content.items.need('wood').id, qty: 1 }]);
  const price = useSignal<Goods[]>(offer?.price ?? [{ item: CELL, qty: 10 }]);
  const good = [...give.value, ...price.value].every((g) => g.qty > 0) && price.value.every((g) => g.item !== give.value[0]!.item);
  // The slate has changed: the price is on it. Refused, what he wrote stays here.
  const sent = useRef<number>(undefined);
  useEffect(() => void (sent.current !== undefined && sent.current !== s.revision && done()), [s.revision]);
  /** The same thing cannot be on both sides: the two change places. */
  const choose = (v: Goods[]): void => {
    const old = give.value[0]!.item;
    price.value = price.value.map((g) => (g.item === v[0]!.item ? { ...g, item: old } : g));
    give.value = v;
  };
  return (
    <form
      ref={form}
      tabIndex={-1}
      aria-label={t(offer ? 'stall.rewrite' : 'stall.write')}
      class="form"
      onSubmit={(e) => {
        e.preventDefault();
        ctx.send('stall.offer', { entity: s.entity, ...(offer && { offer: offer.id }), sale: { give: give.value[0]!, price: price.value } });
        sent.current = s.revision;
      }}
    >
      <GoodsLines m={m} label={t('stall.sell')} value={give.value} set={choose} most={1} {...(stock.length && { from: stock })} />
      <GoodsLines m={m} label={t('stall.for')} value={price.value} set={(v) => (price.value = v)} />
      <div class="foot-row">
        {offer ? <Button tone="danger" onClick={() => { ctx.send('stall.offer', { entity: s.entity, offer: offer.id }); done(); }}>{t('stall.remove')}</Button> : <Button tone="quiet" onClick={done}>{t('ui.cancel')}</Button>}
        <Button tone="primary" type="submit" disabled={!good}>{t('stall.show')}</Button>
      </div>
    </form>
  );
}
function Prices({ m, s }: { m: Market; s: Stall }) {
  const { ctx } = m;
  const { t } = ctx;
  const writing = useSignal<number | 'new' | undefined>(undefined);
  const offer = s.offers.find((o) => o.id === writing.value);
  const close = (): void => void (writing.value = undefined);
  const open = writing.value === 'new' || !!offer;
  const { form, back } = useForm(open);
  return (
    <>
      {s.offers.length > 0 ? <Slate m={m} s={s} chosen={offer?.id} choose={(id) => (writing.value = writing.value === id ? undefined : id)} /> : writing.value === undefined && <Empty title={t('stall.emptyMine')} text={t('stall.emptyMineText')} />}
      {open ? (
        <Crease><PriceForm key={writing.value} form={form} m={m} s={s} offer={offer} done={close} /></Crease>
      ) : (
        <>
          <div ref={back}><Button tone="primary" onClick={() => (writing.value = 'new')}>{t('stall.write')}</Button></div>
          <Crease>
            <Field label={t('stall.access')}>
              <select value={s.access} onChange={(e) => ctx.send('stall.access', { entity: s.entity, access: e.currentTarget.value as Stall['access'] })}>
                {STALL_ACCESS.map((a) => <option key={a} value={a}>{t(`stall.access.${a}`)}</option>)}
              </select>
            </Field>
          </Crease>
        </>
      )}
    </>
  );
}
function Sales({ m, s }: { m: Market; s: Stall }) {
  const { ctx, sales } = m;
  const { t } = ctx;
  useEffect(() => ctx.send('stall.log', { entity: s.entity }), [s.entity, s.revision, s.offers.reduce((n, o) => n + o.left, 0)]);
  const log = sales.value?.entity === s.entity ? sales.value : undefined;
  const me = m.here();
  const when = (at: number): string => {
    const days = Math.floor((ctx.state.now() - at) / 86_400_000);
    return days ? new Date(at).toLocaleDateString(ctx.lang.value, { day: 'numeric', month: 'long' }) : clockText(at, me?.x ?? 0, ctx.lang.value);
  };
  return (
    <>
      <List
        label={t('stall.tab.sales')}
        empty={log && <Empty title={t('stall.noSale')} text={t('stall.noSaleText')} />}
        rows={(log?.sales ?? []).map((x) => ({ id: x.id, title: words(ctx, [x.give]), detail: t('stall.sale', { buyer: x.buyer, time: when(x.at) }), picture: <Thing ctx={ctx} item={x.give.item} />, end: <Price ctx={ctx} goods={x.price} /> }))}
      />
      {log?.more && <div><Button tone="quiet" onClick={() => ctx.send('stall.log', { entity: s.entity, before: log.sales.at(-1)!.id })}>{t('stall.older')}</Button></div>}
    </>
  );
}

export function createStall(m: Market) {
  const { ctx } = m;
  const { t } = ctx;
  const { Slots } = createSlots({
    paint: (canvas, stack) => paintStack(ctx, canvas, stack),
    name: (stack) => stackName(ctx, stack),
    move: (from, to, stack) => ctx.send('inv.move', { from, to, qty: stack.qty }),
  });
  const Box = ({ c, label }: { c: ClientContainer | undefined; label: string }) => (c ? <section><h3>{label}</h3><Slots container={c.id} label={label} slots={c.slots} /></section> : null);
  const Bag = () => <Crease class="boxes">{m.own.value.map((c) => <Box key={c.id} c={c} label={t(c.kind === 'bag' ? 'stall.bag' : 'stall.belt')} />)}</Crease>;
  const Stock = ({ s }: { s: Stall }) => (
    <>
      <p class="quiet">{t('stall.stockHint')}</p>
      <Box c={box(m, s, 'stall')} label={t('stall.stock')} />
      <Bag />
      <Crease class="boxes">
        <Box c={box(m, s, 'takings')} label={t('stall.takings')} />
        {box(m, s, 'tax')?.slots.some((x) => x) && <Box c={box(m, s, 'tax')} label={t('stall.tax')} />}
      </Crease>
    </>
  );
  return () => {
    const tab = useSignal('prices');
    const s = m.stall.value;
    if (!s) return <p class="quiet" aria-busy="true">…</p>;
    const tax = box(m, s, 'tax');
    const tabs = [
      { id: 'prices', title: t('stall.tab.prices'), content: () => (s.mine ? <Prices m={m} s={s} /> : <Buyer m={m} s={s} />) },
      ...(s.mine ? [{ id: 'stock', title: t('stall.tab.stock'), content: () => <Stock s={s} /> }, { id: 'sales', title: t('stall.tab.sales'), content: () => <Sales m={m} s={s} /> }] : []),
      // A collector of the clan: only the share of the clan, and his bag.
      ...(!s.mine && tax ? [{ id: 'tax', title: t('stall.tax'), content: () => <><Box c={tax} label={t('stall.tax')} /><Bag /></> }] : []),
      { id: 'contracts', title: t('stall.tab.contracts'), content: () => <Contracts m={m} stall={s} /> },
    ];
    return (
      <>
        {!s.mine && <p class="stall-by">{s.owner ? t('stall.by', { name: s.owner }) : t('stall.byNobody')}</p>}
        <Tabs label={t('stall.title')} value={tab} tabs={tabs} />
      </>
    );
  };
}
