import { content } from '@bml/content';
import { ANIMAL_GEAR, type AnimalDef, DAY_MS, isNight } from '@bml/shared';
import { KEEPS, WINDED, nextTrust } from '@bml/shared/rules/r-animals/index';
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { ClientEntity } from '../../core/api.ts';
import { Button, Crease, Empty, Field, List, Progress } from '../../core/kit.tsx';
import { coatKey, says, timeLeft, word } from './look.ts';
import type { Info, Stock } from './stock.ts';

/** It looks at whoever looks at it, for a while: asked again before it goes back to its grass. */
const AGAIN_MS = 4000;
const PAIR_TILES = 8;
const GEAR_ITEM = { saddle: 'saddle', harness: 'harness', bags: 'pack-bags' } as const;
export function Book({ s }: { s: Stock }) {
  const { ctx, chosen } = s;
  void ctx.state.revision.value;
  const e = ctx.state.entities.get(chosen.value ?? 0);
  useEffect(() => {
    const timer = setInterval(() => {
      const now = ctx.state.entities.get(chosen.peek() ?? 0);
      if (now && s.near(now) && s.mine(now)) ctx.send('animal.info', { entity: now.id });
    }, AGAIN_MS);
    return () => clearInterval(timer);
  }, []);
  const def = e && s.def(e);
  if (!e || !def || !e.comps.animal) return <Empty title={ctx.t('error.gone')} />;
  return <Sheet key={e.id} s={s} e={e} def={def} />;
}

function Sheet({ s, e, def }: { s: Stock; e: ClientEntity; def: AnimalDef }) {
  const { ctx } = s;
  const { t, send } = ctx;
  const info = s.infos.value.get(e.id);
  const { animal, hp, carrier } = e.comps;
  const { age, gear, led, coat, keeper } = animal!;
  const now = ctx.state.now();
  const me = ctx.state.me.value?.id;
  const young = age === 'young';
  const near = s.near(e);
  // The server tells nothing of an animal that answers to somebody else, his clan apart.
  const theirs = !info && keeper !== undefined && keeper !== me;
  const ready = info && !young && info.trust >= KEEPS ? info.harvest.filter((h) => h.readyAt <= now) : [];
  const cure = s.carried((i) => !!content.items.byId(i)?.tags?.includes('medicine'));
  const hurt = !!info && (info.needs.health < 60 || (!!hp && hp.now < hp.max));
  const held = s.carried(() => true);
  const next = info && nextTrust(def, info);
  const scent = def.talent === 'guard' && held && !s.feeds(def, held.stack.item) && !content.items.byId(held.stack.item)?.tags?.includes('medicine') ? held : undefined;
  const pigeon = def.talent === 'pigeon' && !young && !!info?.loft;
  // One lamp on the sheet: care first, then what there is to take.
  const first = hurt && cure ? 'cure' : info && (info.needs.food < 70 || info.trust < KEEPS) ? 'feed' : ready.length ? 'harvest' : pigeon ? 'write' : '';
  const tone = (one: string): 'primary' | 'plain' => (one === first ? 'primary' : 'plain');
  const need = says(info, { near, young, night: isNight(now, e.shown.x), theirs });
  const item = (id: number): string => ctx.name(content.items.byId(id));
  return (
    <>
      <header class="beast">
        <canvas aria-hidden="true" ref={(c) => void (c && ctx.sprites.paint(c, `animals.${coatKey(def, coat)}`))} />
        <div>
          <h2>{s.nameOf(e)}</h2>
          <p>{animal!.name ? t('animals.line', { species: ctx.name(def), age: t(`animals.age.${age}`) }) : t(`animals.age.${age}`)}</p>
        </div>
      </header>
      <p class="beast-says">{need ? t(need, { time: timeLeft(t, (info?.dueAt ?? now) - now) }) : def.desc?.[ctx.lang.value]}</p>
      {info && (
        <div class="beast-needs">
          {(['food', 'water', 'warmth', 'health'] as const).map((n) => <Progress key={n} label={t(`animals.need.${n}`)} value={info.needs[n]} max={100} low={info.needs[n] < 40} reading={t(word(n, info.needs[n]))} />)}
          <Progress label={t('animals.need.trust')} value={info.trust} max={100} low={info.trust < KEEPS} reading={t(word('trust', info.trust))} />
          {carrier && <Progress label={t('animals.need.breath')} value={carrier.energy} max={100} low={carrier.energy <= WINDED} reading={t(word('breath', carrier.energy))} />}
        </div>
      )}
      {next && !young && <p class="beast-note">{t('animals.nextMeals', { left: next.meals, minutes: def.taming.everyMinutes, goal: t(`animals.opens.${next.opens}`) })}</p>}
      <div class="beast-acts">
        {hurt && cure && <Button tone={tone('cure')} onClick={() => send('inv.useOn', { container: cure.container, slot: cure.slot, entity: e.id })}>{t('animals.cure', { item: item(cure.stack.item) })}</Button>}
        {ready.length > 0 && <Button tone={tone('harvest')} onClick={() => send('animal.harvest', { entity: e.id })}>{t('animals.harvest')}</Button>}
        {pigeon && <Button tone={tone('write')} onClick={() => ctx.ui.open('r-animals.write')}>{t('animals.write')}</Button>}
        {!theirs && <Button tone={tone('feed')} onClick={() => s.feed(e)}>{t('animals.feed')}</Button>}
        {/* Seen only when somebody could answer. */}
        {(theirs ? ctx.state.entities.has(keeper) : !ctx.state.me.value?.comps.ride) && <Button tone={theirs ? 'primary' : 'plain'} aria-pressed={theirs ? undefined : led !== undefined && led === me} onClick={() => send('animal.lead', { entity: e.id, on: led !== me })}>{t(led === me ? 'animals.letGo' : theirs ? 'animals.askRope' : 'animals.lead')}</Button>}
        {theirs && led === undefined && near && <Button tone="danger" onClick={() => void s.steal(e)}>{t('animals.steal')}</Button>}
        {scent && <Button onClick={() => send('inv.useOn', { container: scent.container, slot: scent.slot, entity: e.id })}>{t('animals.smell', { item: item(scent.stack.item) })}</Button>}
        {gear.includes('bags') && <Button onClick={() => (send('container.open', { entity: e.id }), ctx.ui.open('bag'))}>{t('animals.openBags')}</Button>}
      </div>
      {def.talent === 'pigeon' && info && <p class="beast-note">{info.loft ? t('animals.nest', { loft: info.loft }) : t('animals.nestless')}</p>}
      {!!info?.harvest.length && !young && (
        <Crease>
          <h3>{t('animals.gives')}</h3>
          <List
            label={t('animals.gives')}
            rows={info.harvest.map((h) => ({ id: h.item, title: item(h.item), picture: <canvas aria-hidden="true" ref={(c) => void (c && ctx.sprites.paint(c, `items.${content.items.byId(h.item)?.key}`))} />, end: h.readyAt <= now ? t('animals.ready') : t('animals.in', { time: timeLeft(t, h.readyAt - now) }) }))}
          />
        </Crease>
      )}
      {def.carrier && info && !young && (
        <Crease>
          <h3>{t('animals.gear')}</h3>
          <div class="beast-tack">
            {ANIMAL_GEAR.filter((g) => g !== 'harness' || def.carrier!.tows).map((g) => {
              const on = gear.includes(g);
              const have = !!s.carried((i) => content.items.byId(i)?.key === GEAR_ITEM[g]);
              return (
                <button key={g} type="button" aria-pressed={on} disabled={!on && !have} onClick={() => send('animal.gear', { entity: e.id, gear: g, on: !on })}>
                  <canvas aria-hidden="true" ref={(c) => void (c && ctx.sprites.paint(c, `items.${GEAR_ITEM[g]}`))} />
                  <b>{t(`animals.gear.${g}`)}</b>
                  <small>{t(on ? 'animals.gear.on' : have ? 'animals.gear.have' : 'animals.gear.none')}</small>
                </button>
              );
            })}
          </div>
        </Crease>
      )}
      {info && <Lineage s={s} e={e} def={def} info={info} />}
      {info && keeper === me && <Keeping s={s} e={e} def={def} />}
    </>
  );
}

function Lineage({ s, e, def, info }: { s: Stock; e: ClientEntity; def: AnimalDef; info: Info }) {
  const { ctx, infos } = s;
  const { t } = ctx;
  const mates = [...ctx.state.entities.values()].filter((o) => o.id !== e.id && o.def === e.def && s.mine(o) && o.comps.animal?.age !== 'young' && s.near(o, PAIR_TILES));
  const [a, b] = info.parents.map((name) => name || t('animals.unnamed'));
  return (
    <Crease class="beast-part">
      <h3>{t('animals.lineage')}</h3>
      <dl class="beast-traits">
        {(['hardiness', 'yield', 'temper'] as const).map((k) => <div key={k}><dt>{t(`animals.trait.${k}`)}</dt><dd>{info.traits[k]}</dd></div>)}
      </dl>
      <p class="beast-note">{a ? t('animals.born.of', { a, b: b ?? t('animals.unnamed') }) : t('animals.born.wild')}</p>
      {def.breeding && info.dueAt === undefined && e.comps.animal?.age !== 'young' && (
        <>
          <List
            label={t('animals.mates')}
            empty={<p class="beast-note">{t('animals.noMate')}</p>}
            rows={mates.slice(0, 6).map((o) => {
              const known = infos.value.get(o.id)?.traits;
              return {
                id: o.id, title: s.nameOf(o), detail: known ? t('animals.mate.traits', { h: known.hardiness, y: known.yield, t: known.temper }) : t('animals.mate.unknown'),
                picture: <canvas aria-hidden="true" ref={(c) => void (c && ctx.sprites.paint(c, `animals.${coatKey(def, o.comps.animal?.coat ?? 0)}`))} />, end: <u>{t('animals.breedWith')}</u>, onSelect: () => ctx.send('animal.breed', { a: e.id, b: o.id }),
              };
            })}
          />
          {mates.length > 0 && <p class="beast-note">{t('animals.rule')}</p>}
        </>
      )}
    </Crease>
  );
}

function Keeping({ s, e, def }: { s: Stock; e: ClientEntity; def: AnimalDef }) {
  const { ctx } = s;
  const { t } = ctx;
  const name = useSignal(e.comps.animal?.name ?? '');
  return (
    <Crease class="beast-part">
      <form
        class="beast-name"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.value.trim()) ctx.send('animal.name', { entity: e.id, name: name.value.trim() });
        }}
      >
        <Field label={t('animals.name')}>
          <input value={name.value} maxLength={24} autoComplete="off" onInput={(i) => (name.value = i.currentTarget.value)} />
        </Field>
        <Button type="submit" disabled={!name.value.trim() || name.value.trim() === e.comps.animal?.name}>{t('animals.rename')}</Button>
      </form>
      {def.slaughter && e.comps.animal?.age !== 'young' && (
        <Button
          class="beast-last"
          tone="danger"
          onClick={async () => {
            if (await ctx.ui.confirm({ title: t('animals.slaughter.title'), text: t('animals.slaughter.text', { who: s.nameOf(e) }), confirm: t('animals.slaughter'), danger: true })) ctx.send('animal.slaughter', { entity: e.id });
          }}
        >
          {t('animals.slaughter')}
        </Button>
      )}
    </Crease>
  );
}

// ---- Letters ---------------------------------------------------------------------------------------------------------------
const LONGEST = 280;
export function Write({ s }: { s: Stock }) {
  const { ctx, chosen, infos } = s;
  const { t } = ctx;
  const text = useSignal('');
  const e = ctx.state.entities.get(chosen.value ?? 0);
  void ctx.state.revision.value;
  const loft = infos.value.get(chosen.value ?? 0)?.loft;
  // Gone with the letter, or out of sight: what was written and sent is in the list.
  useEffect(() => void (!e && ctx.ui.open('r-animals.letters')), [!e]);
  if (!e || !loft) return null;
  return (
    <form
      class="letter-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (text.value.trim()) ctx.send('letter.send', { pigeon: e.id, text: text.value.trim() });
      }}
    >
      <p>{t('animals.letter.to', { loft })}</p>
      <label class="letter letter-blank">
        <span>{t('animals.letter.text')}</span>
        <textarea rows={6} maxLength={LONGEST} value={text.value} aria-describedby="letter-left" onInput={(i) => (text.value = i.currentTarget.value)} />
        <small id="letter-left">{t('animals.letter.left', { n: LONGEST - text.value.length })}</small>
      </label>
      <Button tone="primary" type="submit" disabled={!text.value.trim()}>{t('animals.letter.send')}</Button>
    </form>
  );
}

export function Mail({ s }: { s: Stock }) {
  const { ctx, letters } = s;
  const { t } = ctx;
  useEffect(() => ctx.send('letter.list', {}), []);
  const list = letters.value;
  if (!list?.letters.length) return <Empty title={t('animals.letter.empty')} text={t('animals.letter.emptyText')} />;
  return (
    <>
      <ol class="letters">
        {list.letters.map((l) => {
          const days = Math.floor((ctx.state.now() - l.at) / DAY_MS);
          return (
            <li key={l.id} class={l.mine ? 'letter letter-sent' : 'letter'}>
              <header>
                <b>{l.mine ? t('animals.letter.mine', { loft: l.loft }) : t('animals.letter.from', { from: l.from })}</b>
                <time dateTime={new Date(l.at).toISOString()}>{days < 2 ? t(days < 1 ? 'animals.letter.today' : 'animals.letter.yesterday') : t('animals.letter.days', { n: days })}</time>
              </header>
              <p>{l.text}</p>
              {l.mine && <small>{t('animals.letter.flying')}</small>}
            </li>
          );
        })}
      </ol>
      {list.more && <Button onClick={() => ctx.send('letter.list', { before: list.letters.at(-1)!.id })}>{t('animals.letter.more')}</Button>}
    </>
  );
}
