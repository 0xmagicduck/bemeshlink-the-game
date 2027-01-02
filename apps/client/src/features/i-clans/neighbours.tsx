import { content } from '@bml/content';
import { type Goods, RAID_SLOT_MINUTES, type RaidSlot, type Vec, WAR_GOALS, ZONE_TILES, deltaX, zoneOrigin } from '@bml/shared';
import { PACT_DAYS, leastPact, territoryLimit } from '@bml/shared/rules/i-clans/index';
import { useSignal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { drawContours } from '../../core/contours.ts';
import { Button, Crease, Field, List } from '../../core/kit.tsx';
import { Over } from './people.tsx';
import { Pennant, hex } from './pennant.tsx';
import { type Badge, type Clans, type War, hour } from './state.ts';
import { goodsText } from './stores.tsx';

const Sign = ({ b }: { b: Badge }) => <Pennant tag={b.clan.tag} color={b.clan.color} />;
const MINUTE = 60_000;
const local = (minute: number): number => (((minute - new Date().getTimezoneOffset()) % 1440) + 1440) % 1440;

/** A day as a ruler, in the hours of the player: when one may strike, and where one stands in the day. */
function Day({ c, slot }: { c: Clans; slot: RaidSlot }) {
  void c.beat.value;
  const lang = c.ctx.lang.value;
  const from = local(slot.startMinute);
  const midnight = new Date(c.ctx.state.now()).setHours(0, 0, 0, 0);
  const now = (c.ctx.state.now() - midnight) / MINUTE;
  const say = (m: number): string => hour(midnight + (m % 1440) * MINUTE, lang);
  const bands = from + slot.minutes > 1440 ? [[from, 1440 - from], [0, from + slot.minutes - 1440]] : [[from, slot.minutes]];
  return (
    <svg class="clan-day" viewBox="0 0 360 44" role="img" aria-label={c.ctx.t('clan.war.ruler', { from: say(from), to: say(from + slot.minutes) })}>
      {bands.map(([x, w]) => <rect key={x} x={x! / 4} y="6" width={w! / 4} height="16" fill="var(--hurt)" />)}
      {Array.from({ length: 25 }, (_, h) => <path key={h} d={`M${Math.min(Math.max(h * 15, 0.5), 359.5)} 22v-${h % 6 ? 6 : 12}`} stroke="var(--contour)" />)}
      <path d="M0 22.5h360" stroke="var(--contour)" />
      <path d={`M${now / 4} 2v24`} stroke="var(--text)" stroke-width="2" />
      {[0, 6, 12, 18, 24].map((h) => <text key={h} x={h * 15} y="40" text-anchor={h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}>{h}</text>)}
    </svg>
  );
}

/** Two sides pull the same rope. */
const Score = ({ c, w }: { c: Clans; w: War }) => (
  <div class="clan-score">
    <p>{c.ctx.t('clan.war.score', { ours: w.ourScore, theirs: w.theirScore, target: w.target })}</p>
    <div aria-hidden="true">
      <i style={{ width: `${Math.min(w.ourScore / w.target, 1) * 50}%` }} />
      <i style={{ width: `${Math.min(w.theirScore / w.target, 1) * 50}%` }} />
    </div>
  </div>
);

function WarPart({ c, w }: { c: Clans; w: War }) {
  void c.beat.value;
  const { t, send, ui } = c.ctx;
  const lang = c.ctx.lang.value;
  const raids = c.raids(w);
  const now = c.ctx.state.now();
  const early = w.attacker && now < w.startsAt;
  const phase = !raids ? t('clan.war.last', { when: c.when(w.endsAt) }) : raids.opens <= now ? t('clan.war.open', { left: c.left(raids.closes - now), until: hour(raids.closes, lang) }) : t(now < w.startsAt ? 'clan.war.notice' : 'clan.war.closed', { when: c.when(raids.opens) });
  const goal = w.goal === 'raids' ? t('clan.war.goal.raids') : t(`clan.war.goal.${w.goal}.${w.attacker ? 'attack' : 'defend'}`, { goods: goodsText(c, w.tribute ?? []) });
  const surrender = async (): Promise<void> => {
    const way = early ? 'clan.war.callOff' : 'clan.war.surrender';
    if (await ui.confirm({ title: t(`${way}.ask`, { clan: w.name }), text: t(`${way}.text`, { clan: w.name }), confirm: t(way), danger: true })) send('war.surrender', { war: w.id });
  };
  return (
    <section class="clan-war">
      <header><Sign b={w} /><h3 class="clan-name">{t('clan.war.with', { clan: w.name })}</h3></header>
      <p class={raids && raids.opens <= now ? 'clan-open' : ''}>{phase}</p>
      <Day c={c} slot={w.slot} />
      <Score c={c} w={w} />
      <p class="clan-quiet">{w.under === undefined ? goal : t('clan.war.under', { clan: w.under })}</p>
      {w.under === undefined && (
        <div class="clan-choice">
          {c.may('diplomacy') && !c.ties.value.proposals.some((p) => p.clan.id === w.clan.id && p.kind === 'peace' && !p.refused) && <Button onClick={() => send('diplomacy.propose', { clan: w.clan.id, kind: 'peace', days: 0 })}>{t('clan.war.peace')}</Button>}
          {c.may('war') && <Button tone="danger" onClick={() => void surrender()}>{t(early ? 'clan.war.callOff' : 'clan.war.surrender')}</Button>}
        </div>
      )}
    </section>
  );
}
/** One who left his clan keeps its wars, and must know when he may be struck. */
export const Wars = ({ c }: { c: Clans }) => <>{c.ties.value.wars.map((w) => <WarPart key={w.id} c={c} w={w} />)}</>;

/** The relief, and who holds which square of it. Lands are public; the people on them are not. */
function LandMap({ c }: { c: Clans }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const at = c.me()?.shown;
  const mine = c.clan.value?.id;
  const lands = c.lands.value;
  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el || !at) return;
    const ratio = Math.min(devicePixelRatio, 2);
    const [width, height] = [el.clientWidth, el.clientHeight];
    [el.width, el.height] = [width * ratio, height * ratio];
    const g = el.getContext('2d')!;
    const color = (name: string): string => getComputedStyle(el).getPropertyValue(name);
    g.fillStyle = color('--ink');
    g.fillRect(0, 0, el.width, el.height);
    const span = 5 * ZONE_TILES;
    const origin: Vec = { x: at.x - span / 2, y: at.y - span / 2 };
    g.save();
    g.translate(0, (el.height - el.width) / 2);
    drawContours(g, origin, span, el.width, { cell: 64, step: 10, color: '#1f565b', strong: '#2f7471' });
    g.restore();
    const scale = el.width / span;
    const side = ZONE_TILES * scale;
    const spot = (v: Vec): [number, number] => [el.width / 2 + deltaX(at.x, v.x) * scale, el.height / 2 + (v.y - at.y) * scale];
    for (const l of lands) for (const cell of l.cells) {
      const [x, y] = spot(zoneOrigin(cell));
      if (x > el.width || y > el.height || x + side < 0 || y + side < 0) continue;
      const ours = l.clan.id === mine;
      g.save();
      g.beginPath();
      g.rect(x, y, side, side);
      g.clip();
      g.strokeStyle = hex(l.clan.color);
      g.lineWidth = (ours ? 2 : 1) * ratio;
      // Ours leans one way, close; theirs the other way, wide: not by colour alone.
      const step = (ours ? 7 : 12) * ratio;
      g.beginPath();
      for (let d = -side; d < side; d += step) {
        g.moveTo(x + d, ours ? y + side : y);
        g.lineTo(x + d + side, ours ? y : y + side);
      }
      g.globalAlpha = 0.55;
      g.stroke();
      g.globalAlpha = 1;
      g.lineWidth = 3 * ratio;
      g.strokeRect(x, y, side, side);
      g.restore();
      g.font = `700 ${13 * ratio}px B612`;
      g.textAlign = 'center';
      g.lineWidth = 4 * ratio;
      g.strokeStyle = color('--deep');
      g.fillStyle = color('--text');
      g.strokeText(l.clan.tag, x + side / 2, y + side / 2 + 5 * ratio);
      g.fillText(l.clan.tag, x + side / 2, y + side / 2 + 5 * ratio);
    }
    g.strokeStyle = color('--text');
    g.lineWidth = 2 * ratio;
    g.beginPath();
    g.moveTo(el.width / 2 - 7 * ratio, el.height / 2);
    g.lineTo(el.width / 2 + 7 * ratio, el.height / 2);
    g.moveTo(el.width / 2, el.height / 2 - 7 * ratio);
    g.lineTo(el.width / 2, el.height / 2 + 7 * ratio);
    g.stroke();
  }, [lands, mine, Math.round((at?.x ?? 0) / 32), Math.round((at?.y ?? 0) / 32)]);
  return <canvas ref={canvas} class="clan-map" role="img" aria-label={`${c.ctx.t('clan.map')}. ${c.ctx.t('clan.map.seen', { list: lands.map((l) => `${l.name} ${l.cells.length}`).join(', ') || '0' })}`} />;
}

export function Neighbours({ c }: { c: Clans }) {
  void c.beat.value;
  const { t, send } = c.ctx;
  const clan = c.clan.value!;
  const { relations, proposals, dues } = c.ties.value;
  const bound = new Set(relations.map((r) => r.clan.id));
  const others = c.known().filter((b) => !bound.has(b.clan.id));
  return (
    <>
      <Wars c={c} />
      {dues.length > 0 && (
        <section class="clan-part">
          <h3>{t('clan.dues')}</h3>
          {dues.map((d) => (
            <div key={`${d.clan.id}:${d.ours}`} class="clan-tie">
              <Sign b={d} />
              <p><b>{d.name}</b><small>{t(d.ours ? 'clan.due.ours' : 'clan.due.theirs', { goods: goodsText(c, d.goods), until: c.date(d.until) })}</small></p>
            </div>
          ))}
        </section>
      )}
      {proposals.length > 0 && (
        <section class="clan-part">
          <h3>{t('clan.offers')}</h3>
          {proposals.map((p) => (
            <div key={p.id} class="clan-tie">
              <Sign b={p} />
              <p><b>{p.name}</b><small>{t(`clan.offer.${p.refused ? 'no.' : p.mine ? 'mine.' : ''}${p.kind}`, { n: p.days })}</small></p>
              <div class="clan-choice">
                {!p.mine && <Button tone="primary" onClick={() => send('diplomacy.answer', { proposal: p.id, accept: true })}>{t('clan.offer.accept')}</Button>}
                <Button onClick={() => send('diplomacy.answer', { proposal: p.id, accept: false })}>{t(p.refused ? 'clan.offer.clear' : p.mine ? 'clan.offer.withdraw' : 'clan.offer.refuse')}</Button>
              </div>
            </div>
          ))}
        </section>
      )}
      <section class="clan-part">
        <div class="clan-line"><h3>{t('clan.map')}</h3><p>{t('clan.map.ours', { n: clan.territory.length, max: territoryLimit(clan.members.length) })}</p></div>
        <LandMap c={c} />
        {!clan.territory.length && <p class="clan-quiet">{t('clan.map.none')}</p>}
      </section>
      <Crease>
        <h3>{t('clan.ties')}</h3>
        <List
          label={t('clan.ties')}
          empty={<p class="clan-quiet">{t('clan.ties.none')}</p>}
          rows={relations.map((r) => ({
            id: r.clan.id, title: r.name, picture: <Sign b={r} />, onSelect: () => (c.page.value = { is: 'clan', id: r.clan.id }),
            detail: r.kind === 'alliance' ? t('clan.tie.alliance') : t('clan.tie.pact', { until: c.date(r.until ?? 0) }),
          }))}
        />
      </Crease>
      <Crease>
        <h3>{t('clan.talk')}</h3>
        <List label={t('clan.talk')} empty={<p class="clan-quiet">{t('clan.talk.none')}</p>} rows={others.map((b) => ({ id: b.clan.id, title: b.name, picture: <Sign b={b} />, onSelect: () => (c.page.value = { is: 'clan', id: b.clan.id }) }))} />
      </Crease>
    </>
  );
}

/** Another clan: what binds the two, and what one may say to it. */
export function Other({ c, id }: { c: Clans; id: number }) {
  void c.beat.value;
  const { t, send, ui } = c.ctx;
  const { b, here } = c.about(id);
  const days = useSignal(14);
  if (!b) return <Over c={c} title={t('clan.talk.gone')}>{null}</Over>;
  const tie = c.ties.value.relations.find((r) => r.clan.id === id);
  const war = c.ties.value.wars.find((w) => w.clan.id === id);
  const least = Math.max(2, leastPact(tie?.until, c.ctx.state.now()));
  const wanted = Math.max(days.value, least);
  const back = (): void => void (c.page.value = undefined);
  const lapse = async (): Promise<void> => {
    if (await ui.confirm({ title: t('clan.tie.break.ask', { clan: b.name }), text: t('clan.tie.break.text'), confirm: t('clan.tie.break'), danger: true })) {
      send('diplomacy.break', { clan: id });
      back();
    }
  };
  return (
    <Over c={c} title={b.name === b.clan.tag ? t('clan.talk.unknown') : b.name} sign={b.clan}>
      {c.may('diplomacy') && !war && tie?.kind !== 'alliance' && (
        <>
          <p class="clan-quiet">{t(here ? 'clan.talk.reach' : 'clan.talk.gone.text')}</p>
          <div class="clan-form">
            <p>{t('clan.talk.alliance.text')}</p>
            <Button onClick={() => (send('diplomacy.propose', { clan: id, kind: 'alliance', days: 0 }), back())}>{t('clan.talk.alliance')}</Button>
          </div>
          {least <= PACT_DAYS.max && (
            <Crease>
              <div class="clan-form">
                <Field label={t('clan.talk.days', { n: wanted })}>
                  <input type="range" min={least} max={PACT_DAYS.max} value={wanted} onInput={(e) => (days.value = e.currentTarget.valueAsNumber)} />
                </Field>
                <Button onClick={() => (send('diplomacy.propose', { clan: id, kind: 'pact', days: wanted }), back())}>{t('clan.talk.pact')}</Button>
              </div>
            </Crease>
          )}
        </>
      )}
      <Crease>
        <div class="clan-choice">
          {tie && c.may('diplomacy') && <Button tone="danger" onClick={() => void lapse()}>{t('clan.tie.break')}</Button>}
          {!war && c.may('war') && <Button onClick={() => (c.page.value = { is: 'war', id })}>{t('clan.talk.war')}</Button>}
        </div>
      </Crease>
    </Over>
  );
}

export function Declare({ c, id }: { c: Clans; id: number }) {
  void c.beat.value;
  const { t, send, ui, name } = c.ctx;
  const lang = c.ctx.lang.value;
  const { b, here } = c.about(id);
  const items = [...content.items.list].toSorted((x, y) => name(x).localeCompare(name(y)));
  const [goal, start, minutes] = [useSignal<(typeof WAR_GOALS)[number]>('raids'), useSignal(20 * 60), useSignal(120)];
  const goods = useSignal<Goods[]>([]);
  const [item, qty] = [useSignal(items[0]!.id), useSignal(10)];
  if (!b) return <Over c={c} title={t('clan.talk.gone')}>{null}</Over>;
  const slot: RaidSlot = { startMinute: (((start.value + new Date().getTimezoneOffset()) % 1440) + 1440) % 1440, minutes: minutes.value };
  const midnight = new Date(c.ctx.state.now()).setHours(0, 0, 0, 0);
  const time = hour(midnight + start.value * MINUTE, lang);
  const length = t(minutes.value % 60 ? 'clan.hours.half' : 'clan.hours', { n: Math.floor(minutes.value / 60) });
  const go = async (): Promise<void> => {
    if (await ui.confirm({ title: t('clan.declare.ask', { clan: b.name }), text: t('clan.declare.text'), confirm: t('clan.declare'), danger: true })) {
      send('war.declare', { clan: id, slot, goal: goal.value, ...(goal.value === 'tribute' && { tribute: goods.value }) });
      c.page.value = undefined;
    }
  };
  return (
    <Over c={c} title={t('clan.war.with', { clan: b.name })} sign={b.clan} to={() => void (c.page.value = { is: 'clan', id })}>
      <form
        class="clan-form"
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
      >
        <fieldset class="clan-rights">
          <legend>{t('clan.declare.goal')}</legend>
          {WAR_GOALS.map((g) => (
            <label key={g} class="clan-check"><input type="radio" name="goal" checked={goal.value === g} onChange={() => (goal.value = g)} />{t(`clan.declare.${g}`)}</label>
          ))}
        </fieldset>
        {goal.value === 'tribute' && (
          <div class="clan-goods">
            {goods.value.map((g) => (
              <p key={g.item}><b>{goodsText(c, [g])}</b><Button tone="quiet" aria-label={t('clan.declare.drop', { item: name(content.items.byId(g.item)) })} onClick={() => (goods.value = goods.value.filter((x) => x !== g))}>{t('clan.offer.withdraw')}</Button></p>
            ))}
            {goods.value.length < 4 && (
              <>
                <Field label={t('clan.declare.item')}>
                  <select value={item.value} onChange={(e) => (item.value = Number(e.currentTarget.value))}>{items.map((i) => <option key={i.id} value={i.id}>{name(i)}</option>)}</select>
                </Field>
                <div class="clan-add">
                  <Field label={t('clan.store.qty')}><input type="number" inputMode="numeric" min={1} max={999} value={qty.value} onInput={(e) => (qty.value = Math.min(Math.max(Math.floor(e.currentTarget.valueAsNumber) || 1, 1), 999))} /></Field>
                  <Button onClick={() => (goods.value = [...goods.value.filter((g) => g.item !== item.value), { item: item.value, qty: qty.value }])}>{t('clan.declare.add')}</Button>
                </div>
              </>
            )}
          </div>
        )}
        <Day c={c} slot={slot} />
        <Field label={t('clan.declare.from', { time })}>
          <input type="range" min={0} max={1425} step={15} value={start.value} aria-valuetext={time} onInput={(e) => (start.value = e.currentTarget.valueAsNumber)} />
        </Field>
        <Field label={t('clan.declare.length', { n: length })}>
          <input type="range" min={RAID_SLOT_MINUTES.min} max={RAID_SLOT_MINUTES.max} step={30} value={minutes.value} aria-valuetext={length} onInput={(e) => (minutes.value = e.currentTarget.valueAsNumber)} />
        </Field>
        {!here && <p class="clan-quiet" role="status">{t('clan.talk.gone.text')}</p>}
        <Button type="submit" tone="danger" disabled={goal.value === 'tribute' && !goods.value.length}>{t('clan.declare')}</Button>
      </form>
    </Over>
  );
}
