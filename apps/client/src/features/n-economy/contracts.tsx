import type { ClientMessages, Goods } from '@bml/shared';
import { CHUNK_TILES, ZONE_TILES, clampY, wrapX, zoneIdAt } from '@bml/shared';
import { type Terms, owed } from '@bml/shared/rules/n-economy/index';
import type { Place } from '@bml/shared/rules/n-economy/places';
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { Button, Crease, Empty, Field } from '../../core/kit.tsx';
import { GoodsLines, PlaceField, Price, left, nameOf, where, words } from './parts.tsx';
import { CELL, type Contract, type Market, type Stall, wayTo } from './state.ts';

const KINDS = ['delivery', 'energy', 'relay', 'escort'] as const;
const AROUND = [[0, 0], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]] as const;

function sheet(m: Market, cell: number): string {
  const { t } = m.ctx;
  const { n, way } = wayTo(m.here() ?? { x: 0, y: 0 }, cell);
  return n === 0 ? t('economy.here') : t(n === 1 ? 'economy.sheet' : 'economy.sheets', { n, way: t(`economy.way.${way}`) });
}
function sentence(m: Market, { terms: x, by }: Contract): string {
  const { ctx } = m;
  switch (x.t) {
    case 'delivery': return ctx.t('economy.say.delivery', { by, goods: words(ctx, x.goods), at: where(ctx, x.to) });
    case 'energy': return ctx.t('economy.say.energy', { by, n: x.wh, at: where(ctx, x.to) });
    case 'relay': return ctx.t('economy.say.relay', { n: x.hours, where: sheet(m, x.cell) });
    default: return ctx.t('economy.say.escort', { by, from: x.from.name, to: x.to.name });
  }
}

/** A sheet of paper, with what is owed at the bottom. What can be done with it is under it. */
function Paper({ m, c }: { m: Market; c: Contract }) {
  const { ctx } = m;
  const { t, send } = ctx;
  const mine = c.role !== 'reader' && owed({ state: c.state, author: 1, signer: 2 }, c.role === 'author' ? 1 : 2).some((part) => c[part].length);
  const sign = async (): Promise<void> => {
    if (!c.deposit.length || (await ctx.ui.confirm({ title: t('economy.signTitle'), text: `${words(ctx, c.deposit)}. ${t('economy.signText', { name: c.by })}`, confirm: t('economy.sign') }))) send('contract.sign', { contract: c.id });
  };
  const giveUp = async (): Promise<void> => {
    if (await ctx.ui.confirm({ title: t('economy.giveUpTitle'), text: c.terms.t === 'escort' ? t('economy.giveUpEscort') : t('economy.giveUpText', { name: c.by }), confirm: t('economy.giveUp'), danger: true })) send('contract.cancel', { contract: c.id });
  };
  return (
    <li class="paper" data-over={!['open', 'signed'].includes(c.state) || undefined}>
      <header><b>{t(`economy.contract.${c.terms.t}`)}</b><span class="stamp">{t(`economy.state.${c.state}`)}</span></header>
      <p>{sentence(m, c)}</p>
      <dl>
        <div><dt>{t('economy.pay')}</dt><dd><Price ctx={ctx} goods={c.pay} /></dd></div>
        {c.terms.t !== 'escort' && <div><dt>{t('economy.deposit')}</dt><dd>{c.deposit.length ? <Price ctx={ctx} goods={c.deposit} /> : t('economy.noDeposit')}</dd></div>}
        <div><dt>{t('economy.where')}</dt><dd>{where(ctx, c.at)}</dd></div>
        {c.signedBy && c.role !== 'signer' && <div><dt>{t('economy.signer')}</dt><dd>{c.signedBy}</dd></div>}
        {['open', 'signed'].includes(c.state) && <div><dt>{t('economy.until')}</dt><dd>{left(ctx, c.until)}</dd></div>}
      </dl>
      {c.role === 'signer' && c.state === 'signed' && (
        <>
          <p class="paper-how">{t(`economy.prove.${c.terms.t}`, { name: c.by })}</p>
          <div class="foot-row">
            <Button tone="danger" onClick={() => void giveUp()}>{t('economy.giveUp')}</Button>
            <Button onClick={() => send('contract.prove', { contract: c.id })}>{t('economy.prove')}</Button>
          </div>
        </>
      )}
      {c.role === 'reader' && c.state === 'open' && <div class="foot-row"><Button onClick={() => void sign()}>{t(c.deposit.length ? 'economy.signDeposit' : 'economy.sign')}</Button></div>}
      {c.role === 'author' && c.state === 'open' && <div class="foot-row"><Button tone="danger" onClick={() => send('contract.cancel', { contract: c.id })}>{t('economy.withdraw')}</Button></div>}
      {mine && (
        <>
          <p class="paper-how">{t('economy.collectHint')}</p>
          <div class="foot-row"><Button onClick={() => send('contract.collect', { contract: c.id })}>{t('economy.collect')}</Button></div>
        </>
      )}
    </li>
  );
}

const RANK = { signed: 0, kept: 1, broken: 1, expired: 2, cancelled: 2, open: 3 } as const;
export function Contracts({ m, stall }: { m: Market; /** Where he stands: a contract can be written there */ stall?: Stall }) {
  const { ctx } = m;
  const { t } = ctx;
  const writing = useSignal(false);
  useEffect(() => ctx.send('contract.list', {}), [stall?.entity]);
  if (writing.value && stall) return <Draft m={m} stall={stall} done={() => (writing.value = false)} />;
  const list = m.contracts.value.toSorted((a, b) => RANK[a.state] - RANK[b.state] || b.id - a.id);
  return (
    <>
      {stall?.mine && <div><Button onClick={() => (writing.value = true)}>{t('economy.offer')}</Button></div>}
      {list.length ? <ul class="papers">{list.map((c) => <Paper key={c.id} m={m} c={c} />)}</ul> : <Empty title={t('economy.noContract')} text={t('economy.noContractText')} />}
    </>
  );
}

function Draft({ m, stall, done }: { m: Market; stall: Stall; done(): void }) {
  const { ctx } = m;
  const { t } = ctx;
  const kind = useSignal<Terms['t']>('delivery');
  const goods = useSignal<Goods[]>([{ item: CELL, qty: 10 }]);
  const [to, from] = [useSignal<Place>(m.places()[0]!), useSignal<Place>(m.places()[0]!)];
  const number = useSignal(48);
  const cell = useSignal(0);
  const pay = useSignal<Goods[]>([{ item: CELL, qty: 20 }]);
  const deposit = useSignal<Goods[]>([]);
  const days = useSignal(3);
  const person = useSignal('');
  const at = m.here() ?? { x: 0, y: 0 };
  const cells = AROUND.map(([dx, dy]) => zoneIdAt(wrapX(at.x + dx * ZONE_TILES), clampY(at.y + dy * ZONE_TILES)));
  const me = ctx.state.me.value?.id;
  void ctx.state.revision.value;
  const near = [...ctx.state.entities.values()].filter((e) => e.kind === 'player' && e.id !== me && e.comps.name && Math.hypot(e.shown.x - at.x, e.shown.y - at.y) < CHUNK_TILES / 2);
  const terms = (): Terms => (kind.value === 'delivery' ? { t: 'delivery', goods: goods.value, to: to.value } : kind.value === 'energy' ? { t: 'energy', wh: number.value, to: to.value } : kind.value === 'relay' ? { t: 'relay', cell: cells[cell.value]!, hours: number.value } : { t: 'escort', from: from.value, to: to.value });
  const short = pay.value.find((g) => m.has(g.item) < g.qty);
  const payable = m.own.value.flatMap((c) => c.slots).flatMap((s) => (s ? [s.item] : []));
  const send = (): void => {
    const [how, ...rest] = person.value.split(':');
    const who: ClientMessages['contract.offer']['to'] = how === 'near' ? { t: 'near', player: Number(rest[0]) } : how === 'radio' ? { t: 'radio', callsign: rest.join(':') } : undefined;
    ctx.send('contract.offer', { entity: stall.entity, terms: terms(), pay: pay.value, deposit: kind.value === 'escort' ? [] : deposit.value, hours: days.value * 24, ...(who && { to: who }) });
    done();
  };
  const amount = ({ label, value, most, set }: { label: string; value: number; most: number; set(n: number): void }) => (
    <Field label={label}><input type="number" inputMode="numeric" min={1} max={most} required value={value || ''} onInput={(e) => set(Math.min(Math.floor(Number(e.currentTarget.value)), most))} /></Field>
  );
  return (
    <form class="form" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <Field label={t('economy.offer.kind')}>
        <select value={kind.value} onChange={(e) => (kind.value = e.currentTarget.value as Terms['t'])}>{KINDS.map((k) => <option key={k} value={k}>{t(`economy.contract.${k}`)}</option>)}</select>
      </Field>
      {kind.value === 'delivery' && <GoodsLines m={m} label={t('economy.offer.goods')} value={goods.value} set={(v) => (goods.value = v)} most={8} />}
      {kind.value === 'energy' && amount({ label: t('economy.offer.wh'), value: number.value, most: 100_000, set: (n) => (number.value = n) })}
      {kind.value === 'relay' && amount({ label: t('economy.offer.hours'), value: number.value, most: 240, set: (n) => (number.value = n) })}
      {kind.value === 'relay' && <Field label={t('economy.offer.cell')}><select value={cell.value} onChange={(e) => (cell.value = Number(e.currentTarget.value))}>{cells.map((c, i) => <option key={i} value={i}>{sheet(m, c)}</option>)}</select></Field>}
      {kind.value === 'escort' && <PlaceField m={m} label={t('economy.offer.from')} value={from.value} set={(p) => (from.value = p)} />}
      {kind.value !== 'relay' && <PlaceField m={m} label={t('economy.offer.to')} value={to.value} set={(p) => (to.value = p)} />}
      <Crease>
        <GoodsLines m={m} label={t('economy.offer.pay')} value={pay.value} set={(v) => (pay.value = v)} from={payable} />
        {kind.value !== 'escort' && (
          <div>
            <GoodsLines m={m} label={t('economy.offer.deposit')} value={deposit.value} set={(v) => (deposit.value = v)} add={t('economy.offer.depositAdd')} />
            <p class="field-hint">{t('economy.offer.depositHint')}</p>
          </div>
        )}
      </Crease>
      <Crease>
        {amount({ label: t('economy.offer.days'), value: days.value, most: 30, set: (n) => (days.value = n) })}
        <Field label={t('economy.offer.person')}>
          <select value={person.value} onChange={(e) => (person.value = e.currentTarget.value)}>
            <option value="">{t('economy.offer.anyone')}</option>
            {near.map((e) => <option key={e.id} value={`near:${e.id}`}>{t('economy.offer.near', { name: e.comps.name! })}</option>)}
            {m.contacts.value.filter((c) => c.role === 'companion').map((c) => <option key={c.id} value={`radio:${c.callsign}`}>{t('economy.offer.radio', { name: c.callsign })}</option>)}
          </select>
        </Field>
      </Crease>
      <Crease class="foot"><div class="foot-row">
        <Button tone="quiet" onClick={done}>{t('ui.cancel')}</Button>
        <Button tone="primary" type="submit" disabled={!!short || [...pay.value, ...deposit.value].some((g) => !g.qty)}>{short ? t('stall.short', { n: short.qty - m.has(short.item), item: nameOf(ctx, short.item) }) : t('economy.offer.go')}</Button>
      </div></Crease>
    </form>
  );
}
