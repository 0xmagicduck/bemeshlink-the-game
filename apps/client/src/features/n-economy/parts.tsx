import { content } from '@bml/content';
import type { Goods, ItemStack } from '@bml/shared';
import type { Place } from '@bml/shared/rules/n-economy/places';
import { useId } from 'preact/hooks';
import type { ClientContext } from '../../core/api.ts';
import { Button, Field } from '../../core/kit.tsx';
import { CELL, type Market } from './state.ts';

type Ctx = { ctx: ClientContext };
export const nameOf = (ctx: ClientContext, item: number): string => ctx.name(content.items.byId(item));
export const Thing = ({ ctx, item, tint }: Ctx & { item: number; tint?: number | undefined }) => {
  const def = content.items.byId(item);
  return <canvas key={`${item}.${tint}`} aria-hidden="true" ref={(c) => void (c && ctx.sprites.paint(c, def?.sprite ?? `items.${def?.key}${tint ? `.${tint}` : ''}`))} />;
};
/** What is asked for: a number and a cell say it all, anything else gives its name. */
export const Price = ({ ctx, goods }: Ctx & { goods: readonly Goods[] }) => (
  <span class="price">
    {goods.map(({ item, qty }) => (
      <span key={item} class="price-part">
        <b>{qty}</b>
        <Thing ctx={ctx} item={item} />
        <span class={item === CELL ? 'unseen' : 'price-name'}>{nameOf(ctx, item)}</span>
      </span>
    ))}
  </span>
);
export const words = (ctx: ClientContext, goods: readonly Goods[]): string => goods.map(({ item, qty }) => `${qty} × ${nameOf(ctx, item)}`).join(', ');
export const where = (ctx: ClientContext, p: Place): string => ctx.t(`economy.at.${p.t}`, { name: p.name });
export function left(ctx: ClientContext, until: number): string {
  const minutes = (until - ctx.state.now()) / 60_000;
  if (minutes <= 0) return ctx.t('economy.left.none');
  if (minutes < 60) return ctx.t('economy.left.minutes', { n: Math.ceil(minutes) });
  return minutes < 48 * 60 ? ctx.t('economy.left.hours', { n: Math.round(minutes / 60) }) : ctx.t('economy.left.days', { n: Math.round(minutes / 1440) });
}

const everything = content.items.list;
/** Lines of goods to write: a thing and a number. `from`: only what he has. */
export function GoodsLines({ m, value, set, most = 4, from, label, add }: { m: Market; value: Goods[]; set(value: Goods[]): void; most?: number; from?: number[]; label: string; /** Words of the button that adds a line */ add?: string }) {
  const { ctx } = m;
  const items = (from ? [...new Set(from)].map((i) => content.items.byId(i)!) : everything).toSorted((a, b) => ctx.name(a).localeCompare(ctx.name(b), ctx.lang.value));
  const change = (i: number, line: Goods): void => set(value.map((x, j) => (i === j ? line : x)));
  const next = (): number => items.find((d) => d.id === CELL && !value.some((v) => v.item === CELL))?.id ?? items.find((d) => !value.some((v) => v.item === d.id))?.id ?? CELL;
  return (
    <fieldset class="lines">
      <legend>{label}</legend>
      {value.map((line, i) => (
        <div key={i} class="line">
          <span class="line-picture"><Thing ctx={ctx} item={line.item} /></span>
          <input type="number" inputMode="numeric" min={1} max={65535} aria-label={ctx.t('goods.qty')} value={line.qty || ''} onInput={(e) => change(i, { ...line, qty: Math.min(Math.max(Math.floor(Number(e.currentTarget.value)), 0), 65_535) })} />
          <select aria-label={ctx.t('goods.item')} value={line.item} onChange={(e) => change(i, { ...line, item: Number(e.currentTarget.value) })}>
            {!items.some((d) => d.id === line.item) && <option value={line.item}>{nameOf(ctx, line.item)}</option>}
            {items.map((d) => <option key={d.id} value={d.id}>{ctx.name(d)}</option>)}
          </select>
          {(value.length > 1 || add) && (
            <button type="button" class="line-off" aria-label={`${ctx.t('goods.remove')}, ${nameOf(ctx, line.item)}`} onClick={() => set(value.filter((_, j) => j !== i))}>
              <i aria-hidden="true" />
            </button>
          )}
        </div>
      ))}
      {value.length < most && <button type="button" class="plain-link" onClick={() => set([...value, { item: next(), qty: 1 }])}>{add && !value.length ? add : ctx.t('goods.add')}</button>}
    </fieldset>
  );
}
export const PlaceField = ({ m, label, hint, value, set }: { m: Market; label: string; hint?: string; value: Place; set(p: Place): void }) => {
  const list = m.places();
  const all = list.some((p) => JSON.stringify(p) === JSON.stringify(value)) ? list : [value, ...list];
  return (
    <Field label={label} {...(hint && { hint })}>
      <select value={JSON.stringify(value)} onChange={(e) => set(JSON.parse(e.currentTarget.value) as Place)}>
        {all.map((p) => <option key={JSON.stringify(p)} value={JSON.stringify(p)}>{p.name}</option>)}
      </select>
    </Field>
  );
};

/** The ruler of the radio, set level: a needle leans to the side that gives more. Never red. */
export function Scale({ ctx, mine, theirs }: Ctx & { mine: number; theirs: number }) {
  const lean = mine + theirs > 0 ? (theirs - mine) / Math.max(theirs, mine) : 0;
  const id = useId();
  const [gives, gets] = [ctx.t('trade.gives', { n: Math.round(mine) }), ctx.t('trade.gets', { n: Math.round(theirs) })];
  return (
    <div class="scale" role="group" aria-labelledby={id}>
      <h3 id={id}>{ctx.t('trade.scale')}</h3>
      <div class="scale-line" aria-hidden="true"><i style={{ insetInlineStart: `${50 + lean * 46}%` }} /></div>
      <div class="scale-ends"><span>{gives}</span><span>{gets}</span></div>
    </div>
  );
}
export const Stepper = ({ ctx, value, most, set }: Ctx & { value: number; most: number; set(n: number): void }) => (
  <div class="stepper" role="group" aria-label={ctx.t('stall.lots')}>
    <Button aria-label={ctx.t('stall.less')} disabled={value <= 1} onClick={() => set(value - 1)}>−</Button>
    <output>{value}</output>
    <Button aria-label={ctx.t('stall.more')} disabled={value >= most} onClick={() => set(value + 1)}>+</Button>
  </div>
);
/** One stack he may pick up, or only look at. */
export const Cell = ({ ctx, stack, pressed, onClick }: Ctx & { stack: ItemStack; pressed?: boolean; onClick?: () => void }) => {
  const label = ctx.t('slots.full', { name: nameOf(ctx, stack.item), n: stack.qty });
  const inside = <><Thing ctx={ctx} item={stack.item} tint={stack.tint} />{stack.qty > 1 && <b aria-hidden="true">{stack.qty}</b>}</>;
  return onClick ? (
    <button type="button" class="slot-cell" aria-label={label} title={nameOf(ctx, stack.item)} aria-pressed={pressed ?? false} onClick={onClick}>{inside}</button>
  ) : (
    <div class="slot-cell slot-still" role="img" aria-label={label} title={nameOf(ctx, stack.item)}>{inside}</div>
  );
};
