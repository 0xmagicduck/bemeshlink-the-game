import { content } from '@bml/content';
import type { Count, RecipeDef } from '@bml/shared';
import { type Signal, signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import type { ClientContext } from '../../core/api.ts';
import { Button, Crease, Icon, Progress, rove } from '../../core/kit.tsx';
import type { Model } from './model.ts';

const MINUS = 'M6 12h12';
const PLUS = 'M6 12h12M12 6v12';
const CROSS = 'M6 6l12 12M18 6L6 18';

export type Sign = { id: number; sprite: string; name: string; ready: boolean };
export type Group = { key: string; title: string; signs: Sign[] };

/** What can be made or built, as the legend of a map: signs by family, those one has the means of in full light. */
export function catalogue(ctx: ClientContext, m: Model) {
  const { t } = ctx;
  const Picture = ({ sprite, class: className = '' }: { sprite: string; class?: string }) => <canvas key={sprite} class={className} aria-hidden="true" ref={(c) => void (c && ctx.sprites.paint(c, sprite))} />;

  const Legend = ({ groups, chosen, children }: { groups: Group[]; chosen: Signal<number | undefined>; children: ComponentChildren }) => (
    <>
      <div class="legend">
        {groups.filter((g) => g.signs.length).map((g) => (
          <section key={g.key}>
            <h3>{g.title}</h3>
            <div class="slots-grid legend-grid" role="group" aria-label={g.title} style={{ '--columns': 7 }} onKeyDown={(e) => rove(e, true)}>
              {g.signs.map((s, i) => (
                <button key={s.id} type="button" class={s.ready ? 'slot-cell' : 'slot-cell sign-short'} data-rove tabIndex={i === Math.max(g.signs.findIndex((x) => x.id === chosen.value), 0) ? 0 : -1} aria-pressed={chosen.value === s.id} aria-label={t(s.ready ? 'craft.some' : 'craft.lacks', { n: s.name })} onClick={() => (chosen.value = s.id)}>
                  <Picture sprite={s.sprite} />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      <Crease class="legend-detail">{children}</Crease>
    </>
  );

  const Title = ({ sprite, name, text, note }: { sprite: string; name: string; text?: string | undefined; note?: string | undefined }) => (
    <div class="detail-head">
      <div class="detail-picture"><Picture sprite={sprite} /></div>
      <div>
        <h2>{name}</h2>
        {text && <p>{text}</p>}
        {note && <p class="detail-note">{note}</p>}
      </div>
    </div>
  );
  /** What it takes: what one has, and where to look for the rest. */
  const Cost = ({ cost, times = 1 }: { cost: readonly Count[]; times?: number }) => (
    <ul class="cost">
      {cost.map(({ item, qty }) => {
        const def = content.items.need(item);
        const [have, n] = [m.count(item), qty * times];
        const lacks = have < n;
        const hint = lacks ? m.where(item) : undefined;
        return (
          <li key={item}>
            <Picture sprite={m.picture({ item: def.id })} />
            {lacks && m.recipeOf(item) ? (
              <button type="button" class="cost-way" onClick={() => show(m.recipeOf(item)!)}>{ctx.name(def)}<small>{hint}</small></button>
            ) : (
              <span>
                {ctx.name(def)}
                {hint && <small>{hint}</small>}
              </span>
            )}
            <b class={lacks ? 'short' : ''}>{t('need.of', { have, n })}</b>
          </li>
        );
      })}
    </ul>
  );
  const lacking = (cost: readonly Count[], times = 1): string | undefined => {
    const c = cost.find(({ item, qty }) => m.count(item) < qty * times);
    return c && t('need.short', { item: ctx.name(content.items.need(c.item)) });
  };

  // ---- Recipes -------------------------------------------------------------------------------------------------------
  const FAMILIES: [key: string, fits: (r: RecipeDef) => unknown][] = [
    ['tools', (r) => content.items.get(r.output[0]!.item)?.tool],
    ['care', (r) => content.items.get(r.output[0]!.item)?.consume],
    ['arms', (r) => content.items.get(r.output[0]!.item)?.weapon ?? content.items.get(r.output[0]!.item)?.ammo],
    ['clothes', (r) => content.items.get(r.output[0]!.item)?.armor ?? content.items.get(r.output[0]!.item)?.bagSlots],
    ['radio', (r) => r.skill?.key === 'radio' || content.items.get(r.output[0]!.item)?.radio],
    ['matter', () => true],
  ];
  const picked = new Map<number, Signal<number | undefined>>();
  const amount = signal(1);
  const choice = (spot: number): Signal<number | undefined> => picked.get(spot) ?? picked.set(spot, signal(undefined)).get(spot)!;
  /** From something missing to the way of making it: here if this workshop does it, else among all one knows. */
  function show(r: RecipeDef): void {
    const e = ctx.ui.opened.peek() === 'thing' ? ctx.state.entities.get(m.thing.peek() ?? 0) : undefined;
    const here = e && content.structures.byId(e.def)?.key === r.station && m.partOf.peek() !== 'care';
    choice(here ? e.id : 0).value = r.id;
    amount.value = 1;
    if (!here) {
      m.tab.value = 'craft';
      ctx.ui.open('bag');
    }
    setTimeout(() => document.querySelector('.legend [aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' }), 60);
  }
  const signOf = (r: RecipeDef, ready: boolean): Sign => ({ id: r.id, sprite: m.picture({ item: content.items.need(r.output[0]!.item).id }), name: ctx.name(r), ready });
  const tooled = (r: RecipeDef): boolean => !r.tool || m.carried((d) => d.tool?.kind === r.tool).length > 0;

  /** `station`: absent, by hand; what is made elsewhere comes after, so that one knows what to build. */
  const Recipes = ({ station }: { station?: { id: number; key: string } }) => {
    const chosen = choice(station?.id ?? 0);
    const all = content.recipes.list.filter((r) => m.known.value.has(r.id));
    const here = all.filter((r) => r.station === station?.key);
    const ready = (r: RecipeDef): boolean => tooled(r) && m.times(r.input) > 0;
    const sorted = (list: RecipeDef[], able: boolean): Sign[] => list.map((r) => signOf(r, able && ready(r))).toSorted((a, b) => Number(b.ready) - Number(a.ready));
    const taken = new Set<number>();
    const groups: Group[] = FAMILIES.map(([key, fits]) => ({ key, title: t(`craft.${key}`), signs: sorted(here.filter((r) => !taken.has(r.id) && fits(r) && taken.add(r.id)), true) }));
    if (!station) for (const s of content.structures.list) if (s.workshop) groups.push({ key: s.key, title: t('craft.station', { place: ctx.name(s) }), signs: sorted(all.filter((r) => r.station === s.key), false) });
    const list = groups.flatMap((g) => g.signs);
    const now = list.find((s) => s.id === chosen.value) ?? list.find((s) => s.ready) ?? list[0];
    if (now && chosen.peek() !== now.id) queueMicrotask(() => void (chosen.value = now.id));
    const r = now && content.recipes.byId(now.id);
    if (!r) return null;
    const elsewhere = r.station !== station?.key;
    const most = Math.max(m.times(r.input), 1);
    const n = Math.min(amount.value, most);
    const out = content.items.need(r.output[0]!.item);
    const why = elsewhere ? t('craft.station', { place: ctx.name(content.structures.need(r.station!)) }) : (lacking(r.input, n) ?? (tooled(r) ? undefined : t('craft.tool', { tool: t(`tool.${r.tool}`) })));
    const seconds = Math.round(r.seconds * n);
    return (
      <Legend groups={groups} chosen={chosen}>
        <Title sprite={m.picture({ item: out.id })} name={ctx.name(out)} text={out.desc?.[ctx.lang.value]} note={[seconds < 90 ? t('craft.seconds', { n: seconds }) : t('craft.minutes', { n: Math.round(seconds / 60) }), r.output[0]!.qty * n > 1 ? t('craft.makes', { n: r.output[0]!.qty * n }) : '', r.tool ? t('craft.tool', { tool: t(`tool.${r.tool}`) }) : ''].filter(Boolean).join('. ')} />
        <Cost cost={r.input} times={n} />
        <div class="make">
          {!elsewhere && most > 1 && (
            <>
              <Button class="btn-icon" aria-label={t('craft.less')} disabled={n <= 1} onClick={() => (amount.value = n - 1)}><Icon path={MINUS} /></Button>
              <output>{n}</output>
              <Button class="btn-icon" aria-label={t('craft.more')} disabled={n >= most} onClick={() => (amount.value = n + 1)}><Icon path={PLUS} /></Button>
            </>
          )}
          <Button
            tone="primary"
            disabled={!!why}
            onClick={() => {
              ctx.send('craft.queue', { recipe: r.id, times: n, ...(station && { station: station.id }) });
              ctx.sound.cue('craft.start');
              amount.value = 1;
            }}
          >
            {why ?? (n > 1 ? t('craft.goMany', { n }) : t('craft.go'))}
          </Button>
        </div>
      </Legend>
    );
  };

  /** What is under way, and how long it still takes. */
  const Queue = ({ station, stopped }: { station?: number; stopped?: string | undefined }) => {
    const state = m.craft.value.get(station ?? 0);
    void m.beat.value;
    if (!state?.jobs.length) return null;
    return (
      <section>
        <h3>{t('craft.now')}</h3>
        <ul class="queue">
          {state.jobs.map((j, i) => {
            const r = content.recipes.byId(j.recipe)!;
            const left = m.until(j.endsAt);
            const began = m.until(j.startedAt) <= 0;
            const name = ctx.name(r) + (j.times > 1 ? ` (${j.times})` : '');
            return (
              <li key={`${i}.${j.recipe}`}>
                <Picture sprite={m.picture({ item: content.items.need(r.output[0]!.item).id })} />
                <Progress label={name} value={began ? 1 - left / Math.max(j.endsAt - j.startedAt, 1) : 0} low={!!stopped && i === 0} reading={stopped && i === 0 ? stopped : !began || (i > 0 && !!stopped) ? t('craft.waiting') : m.span(left)} />
                <button type="button" class="btn btn-quiet btn-icon" aria-label={t('craft.cancel', { name: ctx.name(r) })} onClick={() => ctx.send('craft.cancel', { index: i, ...(station !== undefined && { station }) })}>
                  <Icon path={CROSS} />
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  };
  return { Picture, Legend, Title, Cost, lacking, Recipes, Queue };
}
export type Catalogue = ReturnType<typeof catalogue>;
