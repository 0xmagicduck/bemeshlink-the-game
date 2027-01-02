import { content } from '@bml/content';
import { MAX_TAX, shareOut } from '@bml/shared/rules/i-clans/index';
import type { ItemStack } from '@bml/shared';
import { useSignal } from '@preact/signals';
import { Button, Crease, Empty, Field } from '../../core/kit.tsx';
import type { Clans } from './state.ts';

/** The same thing in several piles is one thing to whoever takes some. */
const heaps = (stacks: readonly ItemStack[]): ItemStack[] => {
  const all = new Map<number, ItemStack>();
  for (const s of stacks) all.set(s.item, { ...(all.get(s.item) ?? s), qty: (all.get(s.item)?.qty ?? 0) + s.qty });
  return [...all.values()];
};
export const goodsText = (c: Clans, goods: readonly { item: number; qty: number }[]): string => goods.map((g) => `${g.qty}\u00a0×\u00a0${c.ctx.name(content.items.byId(g.item))}`).join(', ');

const MOVING_MS = 15_000;
type Cell = { id: string; stack: ItemStack };
/** Things one points at, one at a time. */
function Cells({ c, label, cells, chosen, onPick }: { c: Clans; label: string; cells: Cell[]; chosen: string | undefined; onPick(id: string): void }) {
  return (
    <div class="slots-grid" role="group" aria-label={label} style={{ '--columns': 6 }}>
      {cells.map(({ id, stack }) => {
        const def = content.items.byId(stack.item);
        return (
          <button key={id} type="button" class="slot-cell" aria-pressed={id === chosen} aria-label={`${c.ctx.name(def)}, ${stack.qty}`} onClick={() => onPick(id)}>
            <canvas key={stack.item} aria-hidden="true" ref={(el) => void (el && c.ctx.sprites.paint(el, def?.sprite ?? `items.${def?.key}${stack.tint ? `.${stack.tint}` : ''}`))} />
            {stack.qty > 1 && <b aria-hidden="true">{stack.qty}</b>}
          </button>
        );
      })}
    </div>
  );
}

export function Stores({ c }: { c: Clans }) {
  const { t, send, state, name } = c.ctx;
  const clan = c.clan.value!;
  const chosen = useSignal<string | undefined>(undefined);
  const qty = useSignal(1);
  const tax = useSignal(clan.tax);
  /** Left his hands, and not in the chest yet: goods are saved on the way. Given up after a while, if they came back to him. */
  const moving = useSignal<{ goods: ItemStack[]; before: number; until: number } | undefined>(undefined);
  const before = clan.treasury.reduce((n, s) => n + s.qty, 0);
  void c.beat.value;
  const onTheWay = moving.value?.before === before && performance.now() < moving.value.until ? moving.value.goods : [];
  const boss = c.may('economy');
  const economy = (
    <Crease>
      {boss ? (
        <div class="clan-form">
          <Field label={t('clan.store.tax', { n: tax.value })} hint={t('clan.store.tax.hint')}>
            <input type="range" min={0} max={MAX_TAX} value={tax.value} aria-valuetext={`${tax.value} %`} onInput={(e) => (tax.value = e.currentTarget.valueAsNumber)} />
          </Field>
          <Button disabled={tax.value === clan.tax} onClick={() => send('clan.tax', { percent: tax.value })}>{t('clan.store.tax.set')}</Button>
          <h3>{t('clan.store.weights')}</h3>
          <ul class="clan-weights">
            {clan.members.map((m) => (
              <li key={m.id}>
                <span>{m.name}</span>
                <button type="button" class="btn" aria-label={`${t('clan.store.weight', { who: m.name })}, −1`} disabled={m.share === 0} onClick={() => send('clan.share', { player: m.id, weight: m.share - 1 })}>−</button>
                <output aria-label={t('clan.store.weight', { who: m.name })}>{m.share}</output>
                <button type="button" class="btn" aria-label={`${t('clan.store.weight', { who: m.name })}, +1`} disabled={m.share >= 20} onClick={() => send('clan.share', { player: m.id, weight: m.share + 1 })}>+</button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p class="clan-quiet">{t('clan.store.tax', { n: clan.tax })}</p>
      )}
    </Crease>
  );
  const owed = clan.owed.length > 0 && (
    <section class="clan-offer">
      <p>{t(clan.atTreasury ? 'clan.store.owed' : 'clan.store.tribute')}</p>
      <p><b>{goodsText(c, heaps(clan.owed))}</b></p>
      <Button tone="primary" onClick={() => send('clan.collect', {})}>{t(clan.atTreasury ? 'clan.store.owed.take' : 'clan.store.tribute.take')}</Button>
    </section>
  );
  /** Gone from the shelf and still in the chest: whose it is now, and what is missing. */
  const aside = c.ties.value.dues.filter((d) => d.ours).map((d) => {
    const missing = d.goods.flatMap((g) => ((n) => (n > 0 ? [{ item: g.item, qty: n }] : []))(g.qty - (d.ready.find((r) => r.item === g.item)?.qty ?? 0)));
    return (
      <section key={d.clan.id} class="clan-offer">
        <p>{t('clan.store.aside', { clan: d.name })}</p>
        {d.ready.length > 0 && <p><b>{goodsText(c, d.ready)}</b></p>}
        <p class="clan-quiet">{missing.length ? t('clan.store.aside.missing', { goods: goodsText(c, missing), until: c.date(d.until) }) : t('clan.store.aside.ready', { until: c.date(d.until) })}</p>
      </section>
    );
  });
  if (!clan.atTreasury) return <>{owed}<Empty title={t('clan.store.away')} text={t('clan.store.away.text')} />{economy}</>;

  const inside: Cell[] = heaps(clan.treasury).map((stack) => ({ id: `in:${stack.item}`, stack }));
  const bags: Cell[] = [...state.containers.value.values()].filter((b) => b.entity === undefined && (b.kind === 'bag' || b.kind === 'hotbar')).flatMap((b) => b.slots.flatMap((stack, slot) => (stack ? [{ id: `${b.id}:${slot}`, stack }] : [])));
  const pick = (id: string): void => {
    chosen.value = chosen.value === id ? undefined : id;
    qty.value = [...inside, ...bags].find((x) => x.id === id)?.stack.qty ?? 1;
  };
  /** What to do with what is pointed at, under it. */
  const Hand = ({ cells }: { cells: Cell[] }) => {
    const it = cells.find((x) => x.id === chosen.value);
    if (!it) return null;
    const { item, qty: max } = it.stack;
    const n = Math.min(qty.value, max);
    const shares = shareOut(n, clan.members.map((m) => m.share));
    const from = it.id.startsWith('in:') ? undefined : it.id.split(':').map(Number);
    const done = (): void => void (chosen.value = undefined);
    return (
      <div class="clan-hand">
        <b class="clan-name">{name(content.items.byId(item))}</b>
        {max > 1 && (
          <Field label={`${t('clan.store.qty')}, ${n}`}>
            <input type="range" min={1} max={max} value={n} onInput={(e) => (qty.value = e.currentTarget.valueAsNumber)} />
          </Field>
        )}
        {!from && boss && shares.parts.some((p) => p) && clan.members.length > 1 && (
          <p class="clan-quiet">{t(shares.left ? 'clan.store.parts.rest' : 'clan.store.parts', { n: shares.left, parts: clan.members.flatMap((m, i) => (shares.parts[i] ? [`${m.name} ${shares.parts[i]}`] : [])).slice(0, 8).join(', ') })}</p>
        )}
        <div class="clan-choice">
          {from ? (
            <Button tone="primary" onClick={() => (send('clan.deposit', { container: from[0]!, slot: from[1]!, qty: n }), (moving.value = { goods: heaps([...onTheWay, { ...it.stack, qty: n }]), before, until: performance.now() + MOVING_MS }), done())}>{t('clan.store.deposit')}</Button>
          ) : (
            <>
              {c.may('treasuryWithdraw') && <Button tone="primary" onClick={() => (send('clan.withdraw', { item, qty: n }), done())}>{t('clan.store.take')}</Button>}
              {boss && clan.members.length > 1 && <Button onClick={() => (send('clan.payout', { goods: [{ item, qty: n }] }), done())}>{t('clan.store.share')}</Button>}
            </>
          )}
        </div>
      </div>
    );
  };
  return (
    <>
      {owed}
      {aside}
      <section class="clan-part">
        <h3>{t('clan.store.here')}</h3>
        {inside.length ? <Cells c={c} label={t('clan.store.here')} cells={inside} chosen={chosen.value} onPick={pick} /> : !onTheWay.length && <p class="clan-quiet">{t('clan.store.empty')}</p>}
        {onTheWay.length > 0 && <p class="clan-quiet" role="status">{t('clan.store.moving', { goods: goodsText(c, onTheWay) })}</p>}
        {Hand({ cells: inside })}
      </section>
      {c.may('treasuryDeposit') && (
        <Crease>
          <section class="clan-part">
            <h3>{t('clan.store.bag')}</h3>
            {bags.length ? <Cells c={c} label={t('clan.store.bag')} cells={bags} chosen={chosen.value} onPick={pick} /> : <p class="clan-quiet">{t('clan.store.bagEmpty')}</p>}
            {Hand({ cells: bags })}
          </section>
        </Crease>
      )}
      {economy}
    </>
  );
}
