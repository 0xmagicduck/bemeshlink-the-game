import { content } from '@bml/content';
import { DAY_MS, FLAG, GEAR_SLOTS, type Pos, distance } from '@bml/shared';
import { COMFORTABLE, ILLS, LOW, SHOWN } from '@bml/shared/rules/g-survival/index';
import { computed, signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import type { ClientContext } from '../../core/api.ts';
import { Button, Crease, List, Progress } from '../../core/kit.tsx';
import type { BagParts } from './bag.tsx';
import type { Model } from './model.ts';

/** 16 x 16, drawn on the grid of the map signs. */
const MARKS: Record<string, string> = {
  hp: 'M6 2h4v4h4v4h-4v4H6v-4H2V6h4z',
  thirst: 'M8 1l4 6v4l-2 3H6l-2-3V7z',
  hunger: 'M3 1h2v4h1V1h2v4h1V1h2v6l-2 2v6H5V9L3 7z',
  fatigue: 'M3 2h10v2L8 8l5 4v2H3v-2l5-4-5-4z',
  cold: 'M6 1h4v8l2 2v3l-1 1H5l-1-1v-3l2-2zM7 2v4h2V2z',
  hot: 'M6 1h4v8l2 2v3l-1 1H5l-1-1v-3l2-2z',
};
const grade = (n: number): 1 | 2 | 3 => (n <= LOW ? 1 : n <= SHOWN ? 2 : 3);
type Lost = Pos & { at: number };
const KEPT = 'bml.lost';

/** How one is, on the map when something is short, and whole in the sheet. */
export function body(ctx: ClientContext, m: Model, { Box, Held }: BagParts) {
  const { t } = ctx;
  const hp = computed(() => {
    const has = ctx.state.me.value?.comps.hp;
    void ctx.state.revision.value;
    return has ? Math.ceil((has.now / has.max) * 100) : 100;
  });
  const flag = (bit: number): boolean => ((ctx.state.me.value?.comps.flags ?? 0) & bit) !== 0;
  const openBody = (): void => {
    m.tab.value = 'body';
    ctx.ui.open('bag');
  };
  const warm = (v: number): string => (v <= 10 ? 'cold' : v < COMFORTABLE[0] ? 'cool' : v <= COMFORTABLE[1] ? 'fine' : v < 90 ? 'hot' : 'burning');

  // ---- On the map ------------------------------------------------------------------------------------------------------
  const Sign = ({ mark, value, word }: { mark: string; value: number; word?: string }) => (
    <div class={value <= LOW ? 'vital vital-low' : 'vital'}>
      <svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges" aria-hidden="true"><path fill-rule="evenodd" d={MARKS[mark]} /></svg>
      <i><u style={{ width: `${Math.max(value, 2)}%` }} /></i>
      {word && <span aria-hidden="true">{word}</span>}
    </div>
  );
  /** A vital sign is there only when it is short. */
  const Vitals = () => {
    const v = m.vitals.value;
    void ctx.state.revision.value;
    // The sheet says it better.
    if (!v || flag(FLAG.dead) || (ctx.ui.opened.value === 'bag' && m.tab.value === 'body')) return null;
    const short = (['thirst', 'hunger', 'fatigue'] as const).filter((k) => v[k] <= SHOWN);
    const [cold, hot] = [v.warmth < COMFORTABLE[0], v.warmth > COMFORTABLE[1]];
    const ills = m.buffs.value.filter((b) => ILLS[b.key]);
    if (hp.value >= 100 && !short.length && !cold && !hot && !ills.length) return null;
    const heat = Math.round(cold ? (v.warmth / COMFORTABLE[0]) * 100 : ((100 - v.warmth) / (100 - COMFORTABLE[1])) * 100);
    const said = [
      ...(hp.value < 100 ? [`${t('body.hp')} ${hp.value} %`] : []), ...short.map((k) => `${t(`body.${k}`)} ${v[k]} %`),
      ...(cold || hot ? [`${t('body.warmth')} ${t(`body.warm.${warm(v.warmth)}`)}`] : []), ...ills.map((b) => t(`ill.${b.key}`)),
    ];
    return (
      // A button has one name: what is short is in it, or nobody hears it.
      <button type="button" class="vitals" aria-label={`${t('body.vitals')}${said.length ? `, ${said.join(', ')}` : ''}`} onClick={openBody}>
        {hp.value < 100 && <Sign mark="hp" value={hp.value} />}
        {short.map((k) => <Sign key={k} mark={k} value={v[k]} />)}
        {(cold || hot) && <Sign mark={cold ? 'cold' : 'hot'} value={heat} word={t(`body.warm.${warm(v.warmth)}`)} />}
        {ills.map((b) => <span key={b.key} class="ill">{t(`ill.${b.key}`)}</span>)}
      </button>
    );
  };
  ctx.ui.hud('topLeft', { order: 10, component: Vitals });
  const Resting = () => {
    void ctx.state.revision.value;
    void m.beat.value;
    if (m.leaving.value !== undefined) return <p class="said" role="status">{t('travel.going', { n: Math.max(Math.ceil(m.until(m.leaving.value) / 1000), 0) })}</p>;
    return flag(FLAG.sleeping) ? <p class="said" role="status">{t('body.resting')}</p> : null;
  };
  ctx.ui.hud('centre', { order: 30, component: Resting });
  // A step is enough to get up.
  let lay: Pos | undefined;
  ctx.scene.onFrame((_ms, { centre }) => {
    if (!((ctx.state.me.peek()?.comps.flags ?? 0) & FLAG.sleeping)) lay = undefined;
    else if (!lay) lay = { ...centre };
    else if (distance(lay, centre) > 0.15) {
      ctx.send('rest', { on: false });
      lay = { ...centre };
    }
  });

  // ---- In the sheet ----------------------------------------------------------------------------------------------------
  const cures = (ill: string): string => content.items.list.filter((i) => i.consume?.cures?.includes(ill)).slice(0, 3).map((i) => ctx.name(i)).join(', ');
  const Body = () => {
    const v = m.vitals.value;
    void m.beat.value;
    const ills = m.buffs.value.filter((b) => m.until(b.until) > 0);
    return (
      <>
        {v && (
          <section class="body-vitals" aria-label={t('body.vitals')}>
            <Progress label={t('body.hp')} value={hp.value} max={100} low={hp.value <= LOW} reading={t(`body.hp.${grade(hp.value)}`)} />
            {(['thirst', 'hunger', 'fatigue'] as const).map((k) => <Progress key={k} label={t(`body.${k}`)} value={v[k]} max={100} low={v[k] <= LOW} reading={t(`body.${k}.${grade(v[k])}`)} />)}
            <div class="warmth">
              <div class="progress-text"><span>{t('body.warmth')}</span><span>{t(`body.warm.${warm(v.warmth)}`)}{v.wetness > 20 && `, ${t('body.wetness').toLocaleLowerCase(ctx.lang.value)}`}</span></div>
              {/* A scale with its comfortable part, and a needle: neither end is good. */}
              <div class="warmth-scale" role="img" aria-label={`${t('body.warmth')} ${v.warmth} %`}>
                <i style={{ left: `${COMFORTABLE[0]}%`, right: `${100 - COMFORTABLE[1]}%` }} />
                <b style={{ left: `${v.warmth}%` }} />
              </div>
            </div>
          </section>
        )}
        {ills.length > 0 && (
          <section>
            <h3>{t('body.ills')}</h3>
            <List label={t('body.ills')} rows={ills.map((b) => ({ id: b.key, title: t(`ill.${b.key}`), end: t('ill.left', { time: m.span(m.until(b.until)) }), ...(cures(b.key) && { detail: t('body.cure', { names: cures(b.key) }) }) }))} />
          </section>
        )}
        <Button onClick={() => ctx.send('rest', { on: !flag(FLAG.sleeping) })}>{t(flag(FLAG.sleeping) ? 'body.up' : 'body.sit')}</Button>
        <Crease class="worn">
          <Box box={m.own('gear')} title={t('bag.gear')} columns={GEAR_SLOTS.length} />
          <div class="worn-names" aria-hidden="true" style={{ '--columns': GEAR_SLOTS.length }}>{GEAR_SLOTS.map((g) => <span key={g}>{t(`gear.${g}`)}</span>)}</div>
          <Held />
          {/* Lot F: what one looks like, beside what one wears. */}
          <Button onClick={() => ctx.ui.open('looks')}>{t('look.title')}</Button>
        </Crease>
        <Crease class="skills">
          <h3>{t('body.skills')}</h3>
          {m.skills.value.map(({ skill, level, progress }) => <Progress key={skill} label={ctx.name(content.skills.byId(skill))} value={progress} max={100} reading={t('body.level', { n: level })} />)}
        </Crease>
      </>
    );
  };

  // ---- Death, and the bag that waits ---------------------------------------------------------------------------------
  const stored = localStorage.getItem(KEPT);
  /** Kept on this device: a place of the game, where he fell. */
  const lost = signal<readonly Lost[]>(stored ? [JSON.parse(stored) as Lost | Lost[]].flat() : []);
  const remember = (list: readonly Lost[]): void => {
    lost.value = list;
    localStorage.setItem(KEPT, JSON.stringify(list));
  };
  const nearest = (to: Pos): Lost | undefined => lost.value.toSorted((a, b) => distance(a, to) - distance(b, to))[0];
  // Told again at each return: the same fall counts once. One that left no bag does not make him forget the other.
  ctx.on('death', (d) => d.bag && !lost.peek().some((l) => distance(l, d.pos) < 0.5 && l.level === d.pos.level) && remember([...lost.peek(), { ...d.pos, at: ctx.state.now() }].slice(-8)));
  let close = 0;
  ctx.scene.onFrame((ms, { centre }) => {
    const at = lost.peek().length ? nearest(centre) : undefined;
    if (!at || (ctx.state.me.peek()?.comps.flags ?? 0) & FLAG.dead) return void (close = 0);
    const forget = (): void => remember(lost.peek().filter((l) => l !== at));
    if (ctx.state.now() - at.at > 3 * DAY_MS) return forget();
    // He stands there, and it is gone: taken back, or by somebody else.
    close = distance(centre, at) < 5 && centre.level === at.level && ![...ctx.state.entities.values()].some((e) => e.kind === 'corpse' && distance(e.shown, at) < 2) ? close + ms : 0;
    if (close < 1500) return;
    close = 0;
    forget();
  });
  const LostBag = () => {
    void m.beat.value;
    const me = m.here();
    const at = me && nearest(me);
    if (!at || !me || flag(FLAG.dead)) return null;
    const far = distance(me, at);
    return far < 4 ? null : <p class="lost-bag">{t('death.lost', { n: far < 20 ? Math.round(far) : Math.round(far / 10) * 10, way: m.way(me, at) })}</p>;
  };
  ctx.ui.hud('topLeft', { order: 20, component: LostBag });

  const down = computed(() => {
    void ctx.state.revision.value;
    const is = !!m.death.value && ctx.state.playing.value && flag(FLAG.dead);
    return is;
  });
  down.subscribe((is) => {
    document.documentElement.classList.toggle('is-down', is);
    ctx.sound.describe({ dead: is });
  });
  const Death = () => {
    const d = m.death.value;
    void m.beat.value;
    const words = useRef<HTMLHeadingElement>(null);
    // It comes by itself, over whatever he was doing: it takes the focus, and is read at once.
    useEffect(() => words.current?.focus(), []);
    if (!d) return null;
    const wait = Math.ceil(m.until(d.respawnAt) / 1000);
    const go = (base?: number): void => ctx.send('respawn', { at: base === undefined ? 'here' : 'base', ...(base !== undefined && { base }) });
    return (
      <div class="death" role="alertdialog" aria-labelledby="death-title" aria-describedby="death-cause">
        <h1 id="death-title" ref={words} tabIndex={-1}>{t('death.title')}</h1>
        <p id="death-cause" class="death-cause">{ctx.text(d.cause)}</p>
        <p>{t(d.bag ? 'death.bag' : 'death.noBag')}</p>
        <p class="quiet">{wait > 0 ? t('death.soon', { n: wait }) : t('death.awake')}</p>
        <div class="death-ways">
          {d.bases.map((b) => <Button key={b.id} tone="primary" disabled={wait > 0} onClick={() => go(b.id)}>{b.label ? t('death.home', { name: b.label }) : t('death.homeUnnamed')}</Button>)}
          <Button tone={d.bases.length ? 'plain' : 'primary'} disabled={wait > 0} onClick={() => go()}>{t('death.here')}</Button>
        </div>
      </div>
    );
  };
  ctx.ui.screen({ id: 'death', priority: 40, when: down, component: Death });
  return { Body, openBody };
}
