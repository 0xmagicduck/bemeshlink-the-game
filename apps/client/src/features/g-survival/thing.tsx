import { content } from '@bml/content';
import type { ItemDef, StructureDef } from '@bml/shared';
import { WEEK_MS, WIRE_TILES, mendCost } from '@bml/shared/rules/g-survival/index';
import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Action, ClientContext, ClientEntity } from '../../core/api.ts';
import { Button, Crease, Field, List, Progress, Tabs } from '../../core/kit.tsx';
import type { BagParts } from './bag.tsx';
import type { Build } from './build.tsx';
import type { Catalogue } from './catalogue.tsx';
import type { Model } from './model.ts';

const ACCESS = ['owner', 'clan', 'allies', 'everyone'] as const;
/** As the server judges it: one hitches what is at hand. */
const HITCH_TILES = 3;
const QUIET = new Set(['wall', 'window', 'roof']);
const electric = (def: StructureDef | undefined): boolean => !!def?.power || !!def?.workshop?.drawW;
const isFire = (def: StructureDef | undefined): boolean => !!def?.warmth && !electric(def);

/** One sheet for all that is built: what it does first, then its current, its land, and its upkeep. */
export function thing(ctx: ClientContext, m: Model, { Recipes, Queue, Cost, lacking, Picture }: Catalogue, { Chest }: BagParts, build: Build) {
  const { t } = ctx;
  /** Asked for, then told by the dynamo itself: he may have let go, tired or called away. */
  const cranking = signal<{ id: number; at: number } | undefined>(undefined);
  const cranks = (e: ClientEntity): boolean => cranking.value?.id === e.id && (performance.now() - cranking.value.at < 2500 || !!e.comps.power?.supplied);
  const defOf = (e: ClientEntity): StructureDef | undefined => (e.kind === 'structure' ? content.structures.byId(e.def) : undefined);
  const mine = (e: ClientEntity): boolean => e.comps.build?.owner !== undefined && e.comps.build.owner === ctx.state.me.value?.id;
  const nameOf = (e: ClientEntity): string => e.comps.label || ctx.name(defOf(e) ?? content.vehicles.byId(e.def));
  const on = (e: ClientEntity): boolean => !!e.comps.power?.on;

  // ---- Workshop --------------------------------------------------------------------------------------------------------
  const Work = ({ e, def }: { e: ClientEntity; def: StructureDef }) => {
    const state = m.craft.value.get(e.id);
    const ready = state?.done ?? [];
    const { power, work } = e.comps;
    const full = !!work && m.until(work.until) < -1500;
    void m.beat.value;
    return (
      <>
        {ready.length > 0 && (
          <section>
            <h3>{t('craft.ready')}</h3>
            <div class="ready">
              {ready.map((s, i) => <span key={i} class="ready-one" role="img" aria-label={t('slots.full', { name: ctx.name(content.items.byId(s.item)), n: s.qty })}><Picture sprite={m.picture(s)} />{s.qty > 1 && <b>{s.qty}</b>}</span>)}
              <Button onClick={() => (ctx.send('craft.collect', { station: e.id }), ctx.sound.cue('ui.move'))}>{t('craft.collect')}</Button>
            </div>
          </section>
        )}
        <Queue station={e.id} stopped={def.workshop?.drawW && power && !power.supplied ? t('craft.stopped') : full ? t('craft.full') : undefined} />
        <Recipes station={{ id: e.id, key: def.key }} />
      </>
    );
  };

  // ---- Current and fire ------------------------------------------------------------------------------------------------
  /** Things of the bag that go in, each with its button. */
  const Feed = ({ e, fits, title, none }: { e: ClientEntity; fits: (d: ItemDef) => unknown; title: string; none: string }) => {
    const seen = new Set<number>();
    const rows = m.carried(fits).filter((c) => !seen.has(c.def.id) && seen.add(c.def.id));
    return (
      <section>
        <h3>{title}</h3>
        {rows.length === 0 ? <p class="quiet">{none}</p> : (
          <List label={title} rows={rows.map((c) => ({
            id: `${c.container}.${c.slot}`, title: ctx.name(c.def), picture: <Picture sprite={m.picture(c.stack)} />, end: m.count(c.def.key),
            onSelect: () => {
              ctx.send('inv.useOn', { container: c.container, slot: c.slot, entity: e.id });
              ctx.sound.cue('item.use', { at: e.shown });
            },
          }))} />
        )}
      </section>
    );
  };
  const Fire = ({ e }: { e: ClientEntity }) => (
    <>
      <FireLeft e={e} />
      <Feed e={e} fits={(d) => d.fuelWh} title={t('power.feed')} none={t('power.feedNone')} />
    </>
  );
  const FireLeft = ({ e }: { e: ClientEntity }) => {
    useAsked(e);
    const left = (m.power.value?.entity === e.id && m.power.value.autonomy) || 0;
    return <p>{t(!e.comps.power?.supplied ? 'power.fireOut' : left ? 'power.fireFor' : 'power.fireOn', { time: m.span(left * 1000) })}</p>;
  };
  const useAsked = (e: ClientEntity): void =>
    useEffect(() => {
      const ask = (): void => ctx.send('power.info', { entity: e.id });
      ask();
      const timer = setInterval(ask, 2000);
      return () => clearInterval(timer);
    }, [e.id]);
  const Current = ({ e, def }: { e: ClientEntity; def: StructureDef }) => {
    const info = m.power.value?.entity === e.id ? m.power.value : undefined;
    void ctx.state.revision.value;
    useAsked(e);
    const watts = (n: number): string => t('power.watts', { n: n.toLocaleString(ctx.lang.value, { maximumFractionDigits: 1 }) });
    const near = [...ctx.state.entities.values()].filter((o) => o !== e && electric(defOf(o)) && Math.hypot(o.shown.x - e.shown.x, o.shown.y - e.shown.y) <= WIRE_TILES && o.shown.level === e.shown.level);
    const { source, capacityWh } = def.power ?? {};
    return (
      <>
        {info && (
          <section class="current">
            <dl>
              <div><dt>{t('power.makes')}</dt><dd>{watts(info.supplyW)}</dd></div>
              <div><dt>{t('power.takes')}</dt><dd class={info.drawW > info.supplyW && !info.chargeWh ? 'short' : ''}>{watts(info.drawW)}</dd></div>
            </dl>
            {info.capacityWh > 0 ? <Progress label={t('power.stored')} value={info.chargeWh} max={info.capacityWh} low={info.chargeWh < info.capacityWh * 0.15} reading={info.autonomy !== undefined ? t('power.lasts', { time: m.span(info.autonomy * 1000) }) : t('power.storedOf', { n: Math.round(info.chargeWh), max: Math.round(info.capacityWh) })} /> : <p class="quiet">{t('power.none')}</p>}
          </section>
        )}
        {source === 'crank' && (
          <Button
            tone="primary"
            onClick={() => {
              const turning = !cranks(e);
              cranking.value = turning ? { id: e.id, at: performance.now() } : undefined;
              ctx.send('power.crank', { entity: e.id, on: turning });
            }}
          >
            {t(cranks(e) ? 'power.letGo' : 'power.crank')}
          </Button>
        )}
        {source === 'fuel' && <Feed e={e} fits={(d) => d.fuelWh} title={t('power.feed')} none={t('power.feedNone')} />}
        {capacityWh && <Feed e={e} fits={(d) => d.battery ?? d.radio?.batteryWh} title={t('power.charging')} none={t('power.chargeNone')} />}
        {/* Not before one knows what is joined: a touch would undo it. */}
        {info && <section>
          <h3>{t('power.lines')}</h3>
          {near.length === 0 ? <p class="quiet">{t('power.noLines', { n: WIRE_TILES })}</p> : (
            <List label={t('power.lines')} rows={near.map((o) => {
              const joined = info.links.includes(o.id);
              return { id: o.id, title: nameOf(o), detail: m.way(e.shown, o.shown), picture: <Picture sprite={build.spriteOf(defOf(o)!)} />, end: t(joined ? 'power.joined' : 'power.join'), selected: joined, onSelect: () => ctx.send('power.link', { from: e.id, to: o.id, on: !joined }) };
            })} />
          )}
        </section>}
      </>
    );
  };

  // ---- Land ------------------------------------------------------------------------------------------------------------
  const Land = ({ e, def }: { e: ClientEntity; def: StructureDef }) => {
    const info = m.claims.value.get(e.id);
    useEffect(() => {
      ctx.send('claim.info', { entity: e.id });
      ctx.send('travel.list', {});
    }, [e.id]);
    void ctx.state.revision.value;
    if (!info) return null;
    // Who only passes by learns whose it is, and no more.
    if (!info.builds) return <><p class="owner">{t('thing.by', { name: info.owner })}</p><p>{t('claim.theirs', { n: info.radius })}</p></>;
    const left = m.until(info.upkeepUntil);
    const upkeep = def.claim!.upkeep;
    const why = lacking(upkeep);
    const near = [...ctx.state.entities.values()].filter((o) => o.kind === 'player' && o.id !== ctx.state.me.value?.id && m.near(o) < 5 && !info.shared.some((x) => x.id === o.id));
    return (
      <>
        {!info.mine && <p class="owner">{t('thing.by', { name: info.owner })}</p>}
        <p>{t(info.mine ? 'claim.radius' : 'claim.yours', { n: info.radius })}</p>
        <section class="upkeep">
          <p class={left > 0 ? '' : 'short'}>{left > 0 ? t('claim.kept', { time: m.span(left) }) : t('claim.unkept')}</p>
          <Cost cost={upkeep} />
          <Button tone="primary" disabled={!!why} onClick={() => ctx.send('build.repair', { entity: e.id })}>{why ?? t('claim.pay', { time: m.span(WEEK_MS) })}</Button>
        </section>
        <Travel />
        {info.mine && (
          <Crease class="guests">
            <h3>{t('claim.friends')}</h3>
            {info.shared.length + near.length === 0 && <p class="quiet">{t('claim.noFriends')}</p>}
            {info.shared.map((x) => <Button key={x.id} onClick={() => ctx.send('claim.share', { entity: e.id, player: x.id, on: false })}>{t('claim.drop', { name: x.name })}</Button>)}
            {near.map((o) => <Button key={o.id} onClick={() => ctx.send('claim.share', { entity: e.id, player: o.id, on: true })}>{t('claim.add', { name: o.comps.name ?? '' })}</Button>)}
          </Crease>
        )}
      </>
    );
  };
  const Travel = () => {
    const list = m.travel.value?.bases ?? [];
    return (
      <Crease class="guests">
        <h3>{t('travel.title')}</h3>
        <p class="quiet">{t(list.length ? 'travel.text' : 'travel.none')}</p>
        {list.length > 0 && (
          <List label={t('travel.title')} rows={list.map((b) => ({
            id: b.id, title: b.label || t('travel.unnamed', { name: b.owner }), detail: b.owner, end: t(b.linked ? 'travel.linked' : 'travel.mute'),
            ...(b.linked && { onSelect: () => (ctx.send('travel.go', { base: b.id }), ctx.ui.close()) }),
          }))} />
        )}
      </Crease>
    );
  };

  // ---- Upkeep ----------------------------------------------------------------------------------------------------------
  const Care = ({ e, def }: { e: ClientEntity; def: StructureDef | undefined }) => {
    const { hp, build: b } = e.comps;
    const what = def ?? content.vehicles.byId(e.def)!;
    const health = Math.min(hp ? hp.now / hp.max : 1, 1 - (b?.decay ?? 0) / 100);
    const cost = mendCost(what.cost, 1 - health);
    const next = def?.upgrade ? content.structures.get(def.upgrade) : undefined;
    const sleeps = def?.category === 'bed' || def?.furniture?.use === 'sleep';
    const why = lacking(cost);
    const whyNext = next && lacking(next.cost);
    return (
      <>
        {(sleeps || def?.claim) && <Button onClick={() => ctx.send('home.set', { entity: e.id })}>{t('thing.home')}</Button>}
        <section class="upkeep">
          <Progress label={t('thing.state')} value={health} low={health < 0.3} reading={t('thing.solid', { n: Math.round(health * 100) })} />
          {!!b?.decay && <p class="quiet">{t('thing.decay')}</p>}
          {health < 1 && (
            <>
              <Cost cost={cost} />
              <Button tone="primary" disabled={!!why} onClick={() => ctx.send('build.repair', { entity: e.id })}>{why ?? t('thing.mend')}</Button>
            </>
          )}
        </section>
        {next && (
          <Crease class="upkeep">
            <h3>{t('thing.better', { name: ctx.name(next) })}</h3>
            <Cost cost={next.cost} />
            <Button disabled={!!whyNext} onClick={() => (ctx.send('build.upgrade', { entity: e.id }), ctx.ui.close())}>{whyNext ?? t('thing.better', { name: ctx.name(next) })}</Button>
          </Crease>
        )}
        <Crease class="upkeep">
          {mine(e) && def && !def.crop && (def.slots || def.opens || def.workshop || def.power || def.radio || sleeps) && (
            <Field label={t('thing.access')}>
              <select value={b?.access} onChange={(c) => ctx.send('build.access', { entity: e.id, access: c.currentTarget.value as (typeof ACCESS)[number] })}>
                {ACCESS.map((a) => <option key={a} value={a}>{t(`access.${a}`)}</option>)}
              </select>
            </Field>
          )}
          {def && !def.crop && (def.slots || def.claim || def.radio || sleeps) && (
            <form
              class="naming"
              onSubmit={(f) => {
                f.preventDefault();
                ctx.send('build.label', { entity: e.id, label: (f.currentTarget.elements.namedItem('label') as HTMLInputElement).value.trim() });
              }}
            >
              <Field label={t('thing.name')}><input name="label" maxLength={24} autoComplete="off" defaultValue={e.comps.label ?? ''} /></Field>
              <Button type="submit">{t('thing.rename')}</Button>
            </form>
          )}
          <Button
            tone="danger"
            onClick={async () => {
              const yes = await ctx.ui.confirm({ title: t('thing.removeAsk', { name: nameOf(e) }), text: t(def?.crop ? 'thing.removeCrop' : 'thing.removeText'), confirm: t('thing.remove'), danger: true });
              if (yes) ctx.send('build.remove', { entity: e.id });
            }}
          >
            {t('thing.remove')}
          </Button>
        </Crease>
      </>
    );
  };

  const Thing = () => {
    void ctx.state.revision.value;
    const e = ctx.state.entities.get(m.thing.value ?? 0);
    if (!e) return null;
    const def = defOf(e);
    const box = m.of(e.id, 'chest') ?? m.of(e.id, 'vehicle') ?? m.of(e.id, 'corpse');
    const tabs = [
      ...(def?.workshop ? [{ id: 'work', title: t('craft.title'), content: () => <Work e={e} def={def} /> }] : []),
      ...(box ? [{ id: 'chest', title: t('thing.chest'), content: () => <Chest box={box} /> }] : []),
      ...(electric(def) ? [{ id: 'power', title: t('power.title'), content: () => <Current e={e} def={def!} /> }] : []),
      ...(isFire(def) ? [{ id: 'fire', title: t('power.fire'), content: () => <Fire e={e} /> }] : []),
      ...(def?.claim ? [{ id: 'land', title: t('claim.title'), content: () => <Land e={e} def={def} /> }] : []),
      ...(m.mayTend(e) ? [{ id: 'care', title: t('thing.state'), content: () => <Care e={e} def={def} /> }] : []),
    ];
    return tabs.length > 1 ? <Tabs label={t('thing.parts')} tabs={tabs} value={m.partOf} /> : tabs[0]?.content();
  };

  // ---- What the hand offers --------------------------------------------------------------------------------------------
  const open = (e: ClientEntity, part: string, box = false): void => (box ? m.openBox(e, part) : m.open(e, part));
  /** What could pull this cart, standing beside it. */
  const team = (cart: ClientEntity): ClientEntity | undefined =>
    [...ctx.state.entities.values()].filter((o) => o !== cart && o.comps.carrier?.tows === undefined && (o.kind === 'vehicle' ? content.vehicles.byId(o.def) : o.kind === 'animal' ? content.animals.byId(o.def)?.carrier : undefined)?.tows && Math.hypot(o.shown.x - cart.shown.x, o.shown.y - cart.shown.y) < HITCH_TILES).toSorted((a, b) => m.near(a) - m.near(b))[0];
  const hitch = (cart: ClientEntity): Action[] => {
    const puller = cart.comps.carrier?.towedBy;
    const by = puller === undefined ? team(cart) : undefined;
    return puller !== undefined ? [{ label: 'ride.unhitch', run: () => ctx.send('ride.hitch', { carrier: puller }) }] : by ? [{ label: 'ride.hitch', run: () => ctx.send('ride.hitch', { carrier: by.id, cart: cart.id }) }] : [];
  };
  ctx.actions((e): Action[] => {
    if (e.kind === 'item') return [{ label: 'bag.pickup', run: () => ctx.send('inv.pickup', { entity: e.id }) }];
    if (e.kind === 'corpse') return [{ label: 'gather.search', run: () => open(e, 'chest', true) }];
    const def = defOf(e);
    const built = e.comps.build?.owner !== undefined;
    // A wall does not ask for anything as one walks by: one touches it, or aims at it while building.
    const care: Action[] = built && !(def && QUIET.has(def.category)) && m.mayTend(e) ? [{ label: 'thing.care', run: () => open(e, 'care') }] : [];
    if (e.kind === 'vehicle') return [...(content.vehicles.byId(e.def)?.hands ? hitch(e) : []), ...(content.vehicles.byId(e.def)?.slots ? [{ label: 'bag.open', run: () => open(e, 'chest', true) }] : []), ...care];
    if (!def || def.category === 'stall' || def.category === 'treasury') return [];
    // Lot P says what the hand does with a machine of a mine. Its bin, its lines and its upkeep are as for the rest, further down the menu.
    if (def.category === 'mine') return [
      ...(def.slots ? [{ label: 'bag.open', run: () => open(e, 'chest', true) }] : []),
      ...(built && electric(def) && e.comps.power ? [{ label: 'power.title', run: () => open(e, 'power') }] : []),
      ...care,
    ].map((a) => ({ ...a, aside: true }));
    const toggle = (label: string, to: boolean): Action => ({
      label,
      run: () => {
        ctx.send('build.toggle', { entity: e.id, on: to });
        ctx.sound.cue(def.opens ? 'door.move' : 'ui.switch', { at: e.shown });
      },
    });
    if (def.crop) return [...((e.comps.stage ?? 0) >= def.crop.stages ? [{ label: 'gather.harvest', run: () => ctx.send('gather.start', { x: Math.floor(e.shown.x), y: Math.floor(e.shown.y) }) }] : []), ...care];
    return [
      ...(def.opens ? [toggle(e.comps.open ? 'thing.shut' : 'thing.open', !e.comps.open)] : []),
      ...(def.workshop && built ? [{ label: 'craft.title', run: () => open(e, 'work', true) }] : []),
      ...(def.slots && !def.stall ? [{ label: 'bag.open', run: () => open(e, 'chest', true) }] : []),
      ...(def.category === 'bed' || def.furniture?.use === 'sleep' ? [{ label: 'thing.sleep', run: () => ctx.send('rest', { on: true, entity: e.id }) }] : []),
      ...(def.claim ? [{ label: 'claim.title', run: () => open(e, 'land') }] : []),
      ...(built && isFire(def) ? [{ label: 'power.feed', run: () => open(e, 'fire') }] : []),
      ...(built && electric(def) && e.comps.power ? [{ label: 'power.title', run: () => open(e, 'power') }, toggle(on(e) ? 'thing.off' : 'thing.on', !on(e))] : []),
      ...(def.trap && !def.power && built ? [toggle(e.comps.open ? 'thing.disarm' : 'thing.arm', !e.comps.open)] : []),
      ...care,
    ];
  });
  ctx.onTap(10, (_at, e) => {
    const def = e && defOf(e);
    if (!e || !def || !QUIET.has(def.category) || e.comps.build?.owner === undefined || m.near(e) > 4) return false;
    if (!m.mayTend(e)) ctx.ui.toast('info', 'build.notYours');
    else open(e, 'care');
    return true;
  });
  let called = '';
  ctx.ui.panel({
    id: 'thing', component: Thing,
    // A sheet is called after what it is about, and keeps the name while it folds back.
    get title() {
      void ctx.state.revision.value;
      const e = ctx.state.entities.get(m.thing.value ?? 0);
      return (called = e ? nameOf(e) : called);
    },
  });
}
