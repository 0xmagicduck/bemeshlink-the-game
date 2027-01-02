import { content } from '@bml/content';
import { type ServerMessages, TILE_ZOOM, type Vec, WORLD_ZONES, ZONE_ZOOM, distance, hash } from '@bml/shared';
import { HOME_RIGHT } from '@bml/shared/rules/permissions';
import { WANTS, type Want } from '@bml/shared/rules/q-homes/comfort';
import { useSignal, signal } from '@preact/signals';
import type { JSX } from 'preact';
import type { Action, ClientContext, ClientEntity } from '../../core/api.ts';
import { Button, Crease, Empty, Field, List, Progress, Tabs } from '../../core/kit.tsx';
import type { edit } from './edit.tsx';
import { type Model, defOf } from './model.ts';
import { contours } from './relief.ts';
import { fr } from './texts.ts';

const HOUSE = 'M4 11l8-7 8 7v9h-5v-6H9v6H4z';
const RIGHTS = Object.values(HOME_RIGHT);
/** Voice range. */
const TALK = 12;
const PAGES = Object.keys(fr).filter((k) => k.startsWith('home.pages.')).length;
const WORDS = [15, 35, 60, 85];
const WRITES = new Set(['write', 'display', 'radio']);
type Shown = NonNullable<ClientEntity['comps']['display']>;
type ContactCard = ServerMessages['radio.cards']['cards'][number];
type Place = { fr: string; en: string; kind: string; x: number; y: number };
/** One picture of the atlas names the sheets around: four by four of them. */
const SHEETS = 4;
const NAMES_ZOOM = ZONE_ZOOM - 2;
const TOWNS = new Set(['city', 'town', 'village']);
/** Letters one may still copy on a wall. */
const LETTERS = 12;
type Guest = ServerMessages['home.rights']['list'][number];

/** One does not play a clock. */
const VERB: Record<string, string> = { 'longcase-clock': 'home.wind', 'horn-gramophone': 'home.wind', 'tea-set': 'home.pour', 'wind-chime': 'home.ring', 'morse-trainer': 'home.tap' };

/** The room, the guests, and what hangs on the walls. */
export function sheets(ctx: ClientContext, m: Model, crate: ReturnType<typeof edit>): void {
  const { t } = ctx;
  const room = signal<ServerMessages['home.room']['room']>(undefined);
  const home = signal<ServerMessages['home.rights'] | undefined>(undefined);
  const tab = signal('room');
  ctx.on('home.room', (e) => {
    room.value = e.room;
    m.rights.value = e.rights;
  });
  ctx.on('home.rights', (e) => void (home.value = e));

  // ---- The room --------------------------------------------------------------------------------------------------------
  const Room = () => {
    void ctx.state.revision.value;
    const r = room.value;
    const me = m.here();
    if (!r || !me) return <Empty title={t('home.outside')} text={t('home.outsideText')}><Button tone="primary" onClick={() => crate.start()}>{t('home.arrange')}</Button></Empty>;
    const got = m.wants(me);
    const missing = got ? (Object.keys(WANTS) as Want[]).filter((w) => got[w] < WANTS[w] / 2).toSorted((a, b) => WANTS[b] - WANTS[a]) : [];
    const word = WORDS.filter((w) => r.comfort >= w).length;
    const warm = r.celsius < 5 ? 'cold' : r.celsius < 14 ? 'cool' : r.celsius < 27 ? 'mild' : 'hot';
    return (
      <>
        <div class="worth">
          <Progress label={t('home.comfort')} value={r.comfort} max={100} reading={t('home.of', { n: r.comfort })} />
          <p class="worth-word" style={{ color: 'var(--text)' }}>{t(`home.worth${word}`)}</p>
          <p>{t('home.rests')}</p>
          <p>{ctx.state.readouts.value.has('temperature') && `${t('home.degrees', { n: r.celsius })}. `}{t(`home.${warm}`)} {m.doorOpen(me) && t('home.draught')}</p>
        </div>
        <Button tone="primary" onClick={() => crate.start()}>{t('home.arrange')}</Button>
        <Crease>
          <h3>{t('home.lacks')}</h3>
          {missing.length ? <ul class="lacks">{missing.slice(0, 5).map((w) => <li key={w}>{t(`home.want.${w}`)}</li>)}</ul> : <p>{t('home.lacksNone')}</p>}
        </Crease>
      </>
    );
  };

  // ---- The guests ------------------------------------------------------------------------------------------------------
  /** The post of this ground, when it is mine. */
  const post = (): ClientEntity | undefined => {
    const [me, here] = [ctx.state.me.peek(), m.here()];
    return me && here && [...ctx.state.entities.values()].find((e) => e.comps.build?.owner === me.id && distance(e.shown, here) <= (defOf(e)?.claim?.radius ?? -1));
  };
  const nameOf = ({ who, name }: Guest): string => (who.t === 'player' ? name : who.t === 'clan' ? name || t('home.who.clan') : t(`home.who.${who.t}`));
  const Guests = () => {
    void ctx.state.revision.value;
    const me = ctx.state.me.value;
    const claim = post();
    if (!me || !claim) return <Empty title={t('home.noClaim')} text={t('home.noClaimText')} />;
    const list = home.value?.claim === claim.id ? home.value.list : [];
    const give = (who: Guest['who'], rights: number): void => {
      ctx.send('home.rights', { claim: claim.id, who, rights });
      ctx.sound.cue(rights ? 'home.key' : 'ui.move');
    };
    const given = (kind: string, id?: number): boolean => list.some((g) => g.who.t === kind && (id === undefined || ('id' in g.who && g.who.id === id)));
    const near = [...ctx.state.entities.values()].filter((e) => e.kind === 'player' && e.id !== me.id && e.comps.name && distance(e.shown, m.here()!) <= TALK && !given('player', e.id));
    const clan = me.comps.clan?.id;
    const groups = [...(clan !== undefined && !given('clan', clan) ? [{ t: 'clan' as const, id: clan }] : []), ...(clan !== undefined && !given('allies') ? [{ t: 'allies' as const }] : []), ...(given('everyone') ? [] : [{ t: 'everyone' as const }])] satisfies Guest['who'][];
    return (
      <>
        {near.length > 0 && <div class="home-row">{near.map((e, i) => <Button key={e.id} tone={i ? 'plain' : 'primary'} onClick={() => give({ t: 'player', id: e.id }, HOME_RIGHT.enter | HOME_RIGHT.use)}>{t('home.key', { name: e.comps.name! })}</Button>)}</div>}
        {!list.length && <Empty title={t('home.guests')} text={t('home.noGuests')} />}
        {list.map((g) => (
          <section key={`${g.who.t}${'id' in g.who ? g.who.id : ''}`} class="guest">
            <h3 class="guest-name" style={{ color: 'var(--text)' }}>{nameOf(g)}</h3>
            <div class="guest-rights" role="group" aria-label={nameOf(g)}>
              {RIGHTS.map((bit) => (
                <button key={bit} type="button" aria-pressed={!!(g.rights & bit)} onClick={() => give(g.who, bit === HOME_RIGHT.enter ? (g.rights & bit ? 0 : bit) : g.rights ^ bit)}>{t(`home.right.${bit}`)}</button>
              ))}
            </div>
            <div><Button tone="quiet" onClick={() => give(g.who, 0)}>{t('home.takeBack')}</Button></div>
          </section>
        ))}
        {groups.length > 0 && (
          <Crease>
            <h3>{t('home.keyGroup')}</h3>
            <div class="home-row">{groups.map((who) => <Button key={who.t} onClick={() => give(who, HOME_RIGHT.enter)}>{t(`home.who.${who.t}`)}</Button>)}</div>
          </Crease>
        )}
        <p class="talk-hint">{t('home.visit')}</p>
      </>
    );
  };
  ctx.ui.panel({
    id: 'q-homes.home', title: 'home.title', icon: HOUSE, order: 25, key: 'KeyG',
    component: () => <Tabs label={t('home.parts')} value={tab} tabs={[{ id: 'room', title: t('home.room'), content: () => <Room /> }, { id: 'guests', title: t('home.guests'), content: () => <Guests /> }]} />,
  });

  // ---- On the wall -----------------------------------------------------------------------------------------------------
  const thing = signal(0);
  const cards = signal<ContactCard[]>([]);
  const memories = signal<ServerMessages['home.memories']>({ bosses: [], sheets: [] });
  const fragments = signal<number[]>([]);
  const book = signal<ServerMessages['home.notes'] | undefined>(undefined);
  ctx.on('home.memories', (e) => void (memories.value = e));
  ctx.on('fragment.list', ({ list }) => void (fragments.value = list.flatMap((f) => (f.readable ? [f.fragment] : []))));
  ctx.on('home.notes', (e) => void (book.value = e));
  /** What was heard since the game was opened: enough for the letter one has just read. */
  const letters = signal<{ id: number; text: string; from: string }[]>([]);
  ctx.on('radio.message', ({ id, from, text }) => {
    // With holes, or in the code of a machine, it is not a letter.
    if (!text.length || text.some((part) => part.t !== 'said')) return;
    const said = text.map((part) => (part.t === 'said' ? part.v : '')).join(' ');
    // Two sets on the same frequency hear it twice.
    letters.value = [{ id, from, text: said }, ...letters.peek().filter((l) => l.text !== said || l.from !== from)].slice(0, LETTERS);
  });
  ctx.on('radio.cards', (e) => {
    const known = new Map([...cards.peek(), ...e.cards].map((c) => [c.id, c]));
    cards.value = [...known.values()].toSorted((a, b) => b.at - a.at);
  });
  const look = (e: ClientEntity): void => {
    thing.value = e.id;
    book.value = undefined;
    if (shows(e) && m.mine(e)) ctx.send('radio.cards', {});
    ctx.send('home.notes', { entity: e.id });
    ctx.ui.open('q-homes.wall');
  };
  const shows = (e: ClientEntity): boolean => defOf(e)?.furniture?.use === 'display';
  const creature = (id: number) => content.bosses.byId(id) ?? content.mobs.byId(id);
  // ---- What a walked sheet is called: the nearest place the atlas names, and on which side of it
  const places = signal<ReadonlyMap<string, readonly Place[]>>(new Map());
  const asked = new Set<string>();
  const sheetOf = (cell: number): { key: string; x: number; y: number } => {
    const [x, y] = [cell % WORLD_ZONES, Math.floor(cell / WORLD_ZONES)];
    return { key: `${NAMES_ZOOM}/${Math.floor(x / SHEETS)}/${Math.floor(y / SHEETS)}`, x: ((x % SHEETS) + 0.5) / SHEETS, y: ((y % SHEETS) + 0.5) / SHEETS };
  };
  async function learn(key: string): Promise<void> {
    if (asked.has(key)) return;
    asked.add(key);
    try {
      const answer = await fetch(`/api/a-world/map/${key}.json`);
      if (!answer.ok) throw new Error(String(answer.status));
      const list = (await answer.json()) as Place[];
      places.value = new Map([...places.peek(), [key, list]]);
    } catch {
      // The sheet keeps its number; asked again the next time one looks.
      setTimeout(() => asked.delete(key), 5000);
    }
  }
  const cellName = (cell: number): string => {
    const s = sheetOf(cell);
    const found = places.value.get(s.key);
    if (!found) setTimeout(() => void learn(s.key));
    const far = (p: Place): number => Math.hypot(p.x - s.x, p.y - s.y);
    const [near] = (found ?? []).filter((p) => TOWNS.has(p.kind)).toSorted((a, b) => far(a) - far(b));
    if (!near) return t('home.sheet', { x: cell % WORLD_ZONES, y: Math.floor(cell / WORLD_ZONES) });
    const name = near[ctx.lang.value];
    if (far(near) < 1 / SHEETS) return name;
    const way = Math.round((Math.atan2(s.y - near.y, s.x - near.x) / Math.PI) * 4 + 8) % 8;
    return t('home.sheetBy', { name, way: t(`home.way.${way}`) });
  };
  const Relief = ({ cell }: { cell: number }) => <canvas key={cell} class="hung-sheet" aria-hidden="true" width={96} height={72} ref={(c) => void c?.getContext('2d')!.drawImage(contours(cell, 96, 72), 0, 0)} />;
  const day = (at: number): string => new Date(at).toLocaleDateString(ctx.lang.value, { day: 'numeric', month: 'long' });
  const cardLine = (c: ContactCard): string => t('home.cardLine', { band: t(`home.band.${c.distance}`), date: day(c.at) });
  const spriteOf = (id: number): string => (content.items.byId(id) ? `items.${content.items.byId(id)!.key}` : `structures.${content.structures.byId(id)?.key}`);
  const Picture = ({ sprite }: { sprite: string }) => <canvas key={sprite} aria-hidden="true" ref={(c) => void (c && ctx.sprites.paint(c, sprite))} />;
  const Hung = ({ d }: { d: Shown }): JSX.Element => {
    if (d.t === 'text') return <p class="hung-words">{d.v}</p>;
    if (d.t === 'card') return <><Picture sprite={spriteOf(d.card.equipment)} /><p class="hung-name" style={{ color: 'var(--text)' }}>{d.card.callsign}</p><p>{cardLine(d.card)}</p></>;
    if (d.t === 'trophy') return <><Picture sprite={`${content.bosses.byId(d.boss) ? 'bosses' : 'mobs'}.${creature(d.boss)?.key}`} /><p class="hung-name" style={{ color: 'var(--text)' }}>{ctx.name(creature(d.boss))}</p></>;
    if (d.t === 'sheet') return <><Relief cell={d.cell} /><p class="hung-name" style={{ color: 'var(--text)' }}>{cellName(d.cell)}</p></>;
    return <p class="hung-words">{content.fragments.byId(d.fragment) ? t(content.fragments.byId(d.fragment)!.text) : t('home.fragment', { n: d.fragment })}</p>;
  };
  const Hang = ({ e }: { e: ClientEntity }) => {
    const words = useSignal('');
    const hang = (display: Shown | undefined): void => {
      ctx.send('home.display', { entity: e.id, ...(display && { display }) });
      ctx.sound.cue('home.hang', { at: e.shown });
    };
    const me = m.here();
    const side = 2 ** (TILE_ZOOM - ZONE_ZOOM);
    const here = me && Math.floor(me.y / side) * WORLD_ZONES + Math.floor(me.x / side);
    const sheetsWalked = memories.value.sheets.toReversed().slice(0, 12);
    return (
      <>
        {e.comps.display && <div><Button onClick={() => hang(undefined)}>{t('home.takeOff')}</Button></div>}
        <Crease>
          <form class="home-form" onSubmit={(ev) => { ev.preventDefault(); if (words.value.trim()) hang({ t: 'text', v: words.value.trim() }); words.value = ''; }}>
            <Field label={t('home.words')} hint={t('home.wordsHint')}><input value={words.value} maxLength={140} autoComplete="off" onInput={(ev) => void (words.value = ev.currentTarget.value)} /></Field>
            <div><Button tone="primary" type="submit" disabled={!words.value.trim()}>{t('home.hang')}</Button></div>
          </form>
        </Crease>
        {letters.value.length > 0 && <section><h3>{t('home.letters')}</h3><List label={t('home.letters')} rows={letters.value.map(({ id, text, from }) => ({ id, title: text, detail: from, onSelect: () => hang({ t: 'text', v: `${text.slice(0, 138 - from.length)}, ${from}` }) }))} /></section>}
        {cards.value.length > 0 && <section><h3>{t('home.cards')}</h3><List label={t('home.cards')} rows={cards.value.map((card) => ({ id: card.id, title: card.callsign, detail: cardLine(card), onSelect: () => hang({ t: 'card', card }) }))} /></section>}
        {memories.value.bosses.length > 0 && <section><h3>{t('home.trophies')}</h3><List label={t('home.trophies')} rows={memories.value.bosses.map((boss) => ({ id: boss, title: ctx.name(creature(boss)), onSelect: () => hang({ t: 'trophy', boss }) }))} /></section>}
        {fragments.value.length > 0 && <section><h3>{t('home.fragments')}</h3><List label={t('home.fragments')} rows={fragments.value.map((fragment) => ({ id: fragment, title: ctx.name(content.fragments.byId(fragment)), onSelect: () => hang({ t: 'fragment', fragment }) }))} /></section>}
        {sheetsWalked.length > 0 && <section><h3>{t('home.sheets')}</h3><List label={t('home.sheets')} rows={sheetsWalked.map((cell) => ({ id: cell, title: cellName(cell), ...(cell === here && { end: t('home.sheetHere') }), onSelect: () => hang({ t: 'sheet', cell }) }))} /></section>}
      </>
    );
  };
  const Notes = ({ e }: { e: ClientEntity }) => {
    const text = useSignal('');
    const list = book.value?.entity === e.id ? book.value.notes : [];
    const me = ctx.state.me.value;
    const host = m.mine(e);
    const his = list.some((n) => n.from === me?.comps.name);
    const clear = async (): Promise<void> => {
      if (await ctx.ui.confirm({ title: t('home.clearAsk'), text: t('home.clearText'), confirm: t(host ? 'home.clearNotes' : 'home.takeNotes'), cancel: t('home.leave'), danger: true })) ctx.send('home.note', { entity: e.id, text: '' });
    };
    return (
      <Crease>
        <h3>{t('home.notes')}</h3>
        {list.length ? <ol class="home-notes">{list.map((n) => <li key={n.id}><q>{n.text}</q><small>{n.from}, {day(n.at)}</small></li>)}</ol> : <p>{t('home.notesNone')}</p>}
        <form class="home-form" onSubmit={(ev) => { ev.preventDefault(); if (text.value.trim()) ctx.send('home.note', { entity: e.id, text: text.value.trim() }); text.value = ''; }}>
          <Field label={t('home.write')}><input value={text.value} maxLength={140} autoComplete="off" onInput={(ev) => void (text.value = ev.currentTarget.value)} /></Field>
          <div class="home-row">
            <Button tone={shows(e) && host ? 'plain' : 'primary'} type="submit" disabled={!text.value.trim()}>{t('home.leaveNote')}</Button>
            {list.length > 0 && (host || his) && <Button tone="quiet" onClick={() => void clear()}>{t(host ? 'home.clearNotes' : 'home.takeNotes')}</Button>}
          </div>
        </form>
      </Crease>
    );
  };
  const Wall = () => {
    void ctx.state.revision.value;
    const e = ctx.state.entities.get(thing.value);
    if (!e) return null;
    const host = m.mine(e);
    return (
      <>
        {shows(e) && (e.comps.display ? <div class="hung"><Hung d={e.comps.display} /></div> : <Empty title={t('home.bare')} text={t(host ? 'home.bareText' : 'home.bareGuest')} />)}
        {shows(e) && host && <Hang e={e} />}
        <Notes e={e} />
      </>
    );
  };
  ctx.ui.panel({ id: 'q-homes.wall', title: 'home.wall', component: Wall });
  // Walked away, or gone: the sheet folds.
  ctx.state.revision.subscribe(() => {
    if (ctx.ui.opened.peek() !== 'q-homes.wall') return;
    const [e, me] = [ctx.state.entities.get(thing.peek()), m.here()];
    if (!e || !me || distance(e.shown, me) > 9) ctx.ui.close();
  });

  // ---- Pages of the ruins ----------------------------------------------------------------------------------------------
  const page = signal(0);
  const Page = () => <div class="hung"><p class="page" style={{ color: 'var(--text)' }}>{t(`home.pages.${page.value}`)}</p><p>{t('home.pageFrom')}</p></div>;
  ctx.ui.panel({ id: 'q-homes.page', title: 'home.page', component: Page });
  const NOTE = content.objects.need('left-note').id;
  const read = ({ x, y }: Vec): void => {
    page.value = (hash(x, y) >>> 7) % PAGES;
    ctx.ui.open('q-homes.page');
    ctx.sound.cue('ui.paper');
  };
  ctx.tileActions((at, { object }) => (object === NOTE ? [{ label: 'home.readPage', run: () => read(at) }] : []));

  // ---- What furniture does ---------------------------------------------------------------------------------------------
  ctx.actions((e) => {
    const def = defOf(e);
    if (!def || e.comps.build?.owner === undefined) return [];
    const use = def.furniture?.use;
    const on = !!e.comps.power?.on;
    const flip = (to: boolean) => (): void => {
      ctx.send('build.toggle', { entity: e.id, on: to });
      if (use !== 'play') ctx.sound.cue(to ? 'home.light' : 'home.unlight', { at: e.shown });
    };
    const list: Action[] = [];
    if (!def.power && !def.warmth && def.light && (use === 'light' || def.category === 'light')) list.push({ label: on ? 'home.unlight' : 'home.light', run: flip(!on) });
    if (def.category === 'decor' && def.opaque) list.push({ label: e.comps.open ? 'home.draw' : 'home.part', run: () => { ctx.send('build.toggle', { entity: e.id, on: !e.comps.open }); ctx.sound.cue('home.curtain', { at: e.shown }); } });
    if (use === 'play' && !def.power) list.push({ label: on ? 'home.stop' : VERB[def.key] ?? 'home.play', run: flip(!on) });
    if (use === 'grow' && e.comps.stage) list.push({ label: 'home.pick', run: flip(true) });
    if (use === 'sit') list.push({ label: 'home.sit', run: () => ctx.send('rest', { on: true }) });
    if (use === 'radio' && ctx.state.readouts.peek().has('dial')) list.push({ label: 'home.desk', run: () => ctx.ui.open('radio') });
    if (use && WRITES.has(use) && def.category !== 'floor') list.push({ label: use === 'display' ? 'home.look' : 'home.book', run: () => look(e) });
    // One stands on a rug: it would be proposed at every step. The crate takes it.
    if (def.furniture && def.category !== 'floor' && m.mine(e)) list.push({ label: 'home.edit', run: () => crate.take(e) });
    return list;
  });
}
