import type { ItemStack } from '@bml/shared';
import { Button, Crease } from '../../core/kit.tsx';
import { Cell, Scale, Stepper, nameOf } from './parts.tsx';
import { type Market, priced, worth } from './state.ts';

/** Two people, one table: what the other lays down, the scale, what one lays down oneself. */
export function Barter({ m }: { m: Market }) {
  const { ctx, laid, own } = m;
  const { t, send } = ctx;
  const d = m.deal.value;
  if (!d) return null;
  const stackOf = (x: { container: number; slot: number }): ItemStack | undefined => ctx.state.containers.value.get(x.container)?.slots[x.slot];
  const last = laid.value.at(-1);
  const lastStack = last && stackOf(last);
  const side = (title: string, stacks: ItemStack[]) => (
    <section>
      <h3>{title}</h3>
      {stacks.length ? <div class="table">{stacks.map((s, i) => <Cell key={i} ctx={ctx} stack={s} />)}</div> : <p class="table-bare">{t('trade.nothing')}</p>}
    </section>
  );
  const accept = async (): Promise<void> => {
    const { revision } = d;
    const how = await m.agreed(d.mine, d.theirs);
    if (!how) return;
    send('trade.lock', { revision });
    // The server asks a newcomer twice: this is his second answer, given to the question he has just read.
    if (how === 'insisted') send('trade.lock', { revision });
  };
  return (
    <>
      <div class="barter" aria-live="polite">
        {side(t('trade.theirs', { name: d.name }), d.theirs)}
        <Scale ctx={ctx} mine={worth(d.mine)} theirs={worth(d.theirs)} known={[priced(d.mine), priced(d.theirs)]} />
        {side(t('trade.mine'), d.mine)}
      </div>
      {last && lastStack && lastStack.qty > 1 && (
        <div class="barter-qty">
          <span>{nameOf(ctx, lastStack.item)}</span>
          <input type="range" aria-label={`${t('goods.qty')}, ${nameOf(ctx, lastStack.item)}`} min={1} max={lastStack.qty} value={last.qty} onChange={(e) => m.lay([...laid.value.slice(0, -1), { ...last, qty: Number(e.currentTarget.value) }])} />
          <Stepper ctx={ctx} value={last.qty} most={lastStack.qty} set={(qty) => m.lay([...laid.value.slice(0, -1), { ...last, qty }])} />
        </div>
      )}
      <Crease>
        <h3>{t('trade.bag')}</h3>
        <p class="quiet">{t('trade.add')}</p>
        <div class="table">
          {own.value.flatMap((c) => c.slots.map((stack, slot) => {
            if (!stack) return null;
            const on = laid.value.some((x) => x.container === c.id && x.slot === slot);
            return <Cell key={`${c.id}.${slot}`} ctx={ctx} stack={stack} pressed={on} onClick={() => m.lay(on ? laid.value.filter((x) => x.container !== c.id || x.slot !== slot) : [...laid.value, { container: c.id, slot, qty: stack.qty }].slice(-16))} />;
          }))}
        </div>
      </Crease>
      <Crease class="foot">
        <p role="status">{d.theirLock && t('trade.theyAccept', { name: d.name })}</p>
        <div class="foot-row">
          <Button tone="quiet" onClick={() => send('trade.cancel', {})}>{t('ui.cancel')}</Button>
          <Button tone="primary" disabled={d.myLock || (!d.mine.length && !d.theirs.length)} onClick={() => void accept()}>{d.myLock ? t('trade.accepted', { name: d.name }) : t('trade.accept')}</Button>
        </div>
      </Crease>
    </>
  );
}
/** Somebody holds out his hand: said on the map, without stopping the one who walks. */
export function Asked({ m }: { m: Market }) {
  const a = m.asked.value;
  if (!a) return null;
  const answer = (accept: boolean): void => {
    m.ctx.send('trade.answer', { player: a.player, accept });
    m.asked.value = undefined;
  };
  return (
    <div class="asked" role="status">
      <p>{m.ctx.t('trade.asked', { name: a.name })}</p>
      <div class="foot-row">
        <Button tone="quiet" onClick={() => answer(false)}>{m.ctx.t('trade.no')}</Button>
        <Button onClick={() => answer(true)}>{m.ctx.t('trade.yes')}</Button>
      </div>
    </div>
  );
}
