import type { Goods } from '@bml/shared';
import { content } from '@bml/content';
import { noticeBytes } from '@bml/shared/rules/n-economy/index';
import type { Place } from '@bml/shared/rules/n-economy/places';
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { Button, Crease, Empty, Field, Tabs } from '../../core/kit.tsx';
import { clockText } from '../../core/time.ts';
import { Contracts } from './contracts.tsx';
import { GoodsLines, PlaceField, Price, Thing, left, nameOf, where } from './parts.tsx';
import { CELL, type Market, type Notice } from './state.ts';

const HOURS = [6, 24, 48, 72] as const;

/** A strip torn from the machine: who, what, against what, towards which town. */
const Slip = ({ m, n }: { m: Market; n: Notice }) => {
  const { ctx } = m;
  const { t } = ctx;
  return (
    <li class="slip">
      <header><b>{!n.mine && n.from}</b><time>{clockText(n.heardAt, m.here()?.x ?? 0, ctx.lang.value)}</time></header>
      <div class="slip-what">
        <Thing ctx={ctx} item={n.goods.item} />
        <p>{t(n.kind === 'sell' ? 'economy.sells' : 'economy.buys')} <b>{n.goods.qty} × {nameOf(ctx, n.goods.item)}</b></p>
      </div>
      <p class="slip-price"><span>{t('economy.against')}</span> <Price ctx={ctx} goods={n.price} /></p>
      <footer><span>{where(ctx, n.place)}</span><span>{left(ctx, n.until)}</span></footer>
      {n.mine && <div class="foot-row"><Button onClick={() => ctx.send('notice.withdraw', { notice: n.id })}>{t('economy.notice.withdraw')}</Button></div>}
    </li>
  );
};
function Publish({ m }: { m: Market }) {
  const { ctx } = m;
  const { t } = ctx;
  const kind = useSignal<Notice['kind']>('sell');
  const goods = useSignal<Goods[]>([{ item: m.own.value.flatMap((c) => c.slots).find((s) => s && s.item !== CELL)?.item ?? content.items.need('wood').id, qty: 10 }]);
  const price = useSignal<Goods[]>([{ item: CELL, qty: 10 }]);
  const to = useSignal('');
  const place = useSignal<Place>(m.places()[0]!);
  const hours = useSignal(24);
  const set = m.set.value;
  if (!set) return <Empty title={t('economy.tab.mine')} text={t('economy.noSet')} />;
  const rooms = m.contacts.value.filter((c) => c.role === 'room');
  const target = to.value || `channel:${m.channels.value[0]?.id ?? 1}`;
  const send = (): void => {
    const [where_, id] = target.split(':');
    ctx.send('notice.publish', { node: set.id, to: where_ === 'room' ? { t: 'room', room: Number(id) } : { t: 'channel', channel: Number(id) }, kind: kind.value, goods: goods.value[0]!, price: price.value, place: place.value, hours: hours.value });
  };
  const good = [...goods.value, ...price.value].every((g) => g.qty > 0) && price.value.every((g) => g.item !== goods.value[0]!.item);
  return (
    <form class="form" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <Field label={t('economy.notice.kind')}>
        <select value={kind.value} onChange={(e) => (kind.value = e.currentTarget.value as Notice['kind'])}>
          <option value="sell">{t('economy.notice.sell')}</option>
          <option value="buy">{t('economy.notice.buy')}</option>
        </select>
      </Field>
      <GoodsLines m={m} label={t('goods.item')} value={goods.value} set={(v) => (goods.value = v)} most={1} />
      <GoodsLines m={m} label={t('stall.for')} value={price.value} set={(v) => (price.value = v)} />
      <PlaceField m={m} label={t('economy.notice.place')} hint={t('economy.notice.placeHint')} value={place.value} set={(p) => (place.value = p)} />
      <div class="pair">
        <Field label={t('economy.notice.to')}>
          <select value={target} onChange={(e) => (to.value = e.currentTarget.value)}>
            {m.channels.value.map((c) => <option key={c.id} value={`channel:${c.id}`}>{c.name}</option>)}
            {rooms.map((c) => <option key={c.id} value={`room:${c.id}`}>{t('economy.notice.room', { name: c.callsign })}</option>)}
          </select>
        </Field>
        <Field label={t('economy.notice.hours')}>
          <select value={hours.value} onChange={(e) => (hours.value = Number(e.currentTarget.value))}>{HOURS.map((n) => <option key={n} value={n}>{t('economy.notice.hoursOf', { n })}</option>)}</select>
        </Field>
      </div>
      <Crease class="foot">
        <p class="quiet">{t('economy.notice.air', { n: noticeBytes(price.value) })}</p>
        <div class="foot-row"><Button type="submit" class="radio-button" disabled={!good}>{t('economy.notice.send')}</Button></div>
      </Crease>
    </form>
  );
}
export const createLedger = (m: Market) => () => {
  const { ctx } = m;
  const { t } = ctx;
  const tab = useSignal('heard');
  useEffect(() => ctx.send('notice.list', {}), []);
  // The papers he signed are in his bag; the rest of the ledger is heard by radio.
  if (!ctx.state.readouts.value.has('contacts')) return <Contracts m={m} />;
  const alive = m.notices.value.filter((n) => n.until > ctx.state.now()).toSorted((a, b) => b.heardAt - a.heardAt);
  const [mine, heard] = [alive.filter((n) => n.mine), alive.filter((n) => !n.mine)];
  return (
    <Tabs
      label={t('economy.title')}
      value={tab}
      tabs={[
        { id: 'heard', title: t('economy.tab.heard'), content: () => (heard.length ? <ul class="slips">{heard.map((n) => <Slip key={n.id} m={m} n={n} />)}</ul> : <Empty title={t('economy.silence')} text={t('economy.silenceText')} />) },
        {
          id: 'mine',
          title: t('economy.tab.mine'),
          content: () => (
            <>
              <Publish m={m} />
              {mine.length > 0 && <Crease><h3>{t('economy.notice.running')}</h3><p class="quiet">{t('economy.notice.withdrawHint')}</p><ul class="slips">{mine.map((n) => <Slip key={n.id} m={m} n={n} />)}</ul></Crease>}
            </>
          ),
        },
        { id: 'contracts', title: t('economy.tab.contracts'), content: () => <Contracts m={m} /> },
      ]}
    />
  );
};
