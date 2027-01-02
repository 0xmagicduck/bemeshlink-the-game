import { content } from '@bml/content';
import { LEFT, content as own } from '@bml/content/o-story/index';
import { type ServerMessages, DAY_MS, distance } from '@bml/shared';
import { lacking } from '@bml/shared/rules/o-story/index';
import { computed, effect, signal, untracked } from '@preact/signals';
import type { ClientContext, ClientEntity, ClientFeature } from '../../core/api.ts';
import { Button, Crease, Empty, Field, Progress, Tabs } from '../../core/kit.tsx';
import './style.css';
import { texts } from './texts.ts';

type Entry = ServerMessages['notebook.entry'];
type Chapter = ServerMessages['chapter.state']['chapters'][number];
const NOTEBOOK = 'M6 3h12v18H6zM9 3v18M4 7h3M4 12h3M4 17h3M12 8h4M12 12h4';
/** What he has just written stays under his eyes long enough to be read. */
const READ_MS = 14_000;
/** Arm's length, in tiles: the server checks it. */
const HAND = 4;
/** The server takes back a question nobody answers. */
const ASK_MS = 60_000;
/** Questions that are asked at the other end of a handset. */
const BOX = new Set(['first-night', 'name-board', 'silent-relay'].map((k) => content.stories.need(k).id));
type Asked = ServerMessages['story.choices']['list'][number];
/** What the server adds to the answers: the way to the place, as it is from here. */
const wayOf = (a: Asked | undefined) => a?.choices.find((c) => c.key === 'way');
const asks = (a: Asked): boolean => a.choices.some((c) => c.key !== 'way');

export const feature: ClientFeature = {
  i18n: texts,
  setup(ctx) {
    const { t, state, ui } = ctx;
    const entries = signal<Entry[]>([]);
    const more = signal(false);
    const fresh = signal(0);
    const choices = signal<Asked[]>([]);
    const tab = signal('notes');
    const open = (at: string): void => {
      tab.value = at;
      ui.open('notebook');
    };

    // ---- What he has just written, in his own hand, on the map ------------------------------------------------------------
    const line = signal<{ text: string; note: boolean } | undefined>(undefined);
    let fade: ReturnType<typeof setTimeout>;
    const write = (text: string, note: boolean): void => {
      line.value = { text, note };
      clearTimeout(fade);
      fade = setTimeout(() => (line.value = undefined), READ_MS);
    };
    // Low on the left, over what he has at hand: the top is for what the world says.
    ui.hud('bottomLeft', {
      order: 0,
      component: () => (
        <div class="story-line" aria-live="polite">
          {line.value && !ui.opened.value && (line.value.note ? <button type="button" onClick={() => open('notes')}>{line.value.text}</button> : <p>{line.value.text}</p>)}
        </div>
      ),
    });

    // ---- Notes ----------------------------------------------------------------------------------------------------------------
    const keep = (list: Entry[]): void => {
      entries.value = [...new Map([...entries.value, ...list].map((n) => [n.id, n])).values()].toSorted((a, b) => b.at - a.at || b.id - a.id);
    };
    ctx.on('notebook', (m) => {
      keep(m.entries);
      more.value = m.more;
    });
    ctx.on('notebook.entry', (n) => {
      keep([n]);
      if (ui.opened.peek() !== 'notebook') fresh.value++;
      write(ctx.text(n.text), true);
      ctx.sound.cue('story.note');
    });
    ctx.on('story.choices', ({ list }) => {
      // The words change on the way: he reads the new ones without opening anything.
      for (const a of list) {
        const [now, before] = [wayOf(a), wayOf(choices.value.find((b) => b.story === a.story && b.step === a.step))];
        if (now && before && ctx.text(now.text) !== ctx.text(before.text) && ui.opened.peek() !== 'notebook') write(ctx.text(now.text), true);
      }
      choices.value = list;
    });
    const count = (item: number): number => [...state.containers.value.values()].filter((c) => c.entity === undefined).flatMap((c) => c.slots).reduce((n, s) => n + (s?.item === item ? s.qty : 0), 0);
    /** Those he may give, and those that only lack something: one has to know that they exist. */
    const Answers = ({ a }: { a: Asked }) => {
      const way = wayOf(a);
      const step = content.stories.byId(a.story)?.steps.find((s) => s.key === a.step);
      return (
        <div class="story-answers">
          {asks(a) && step?.choices?.map((c) => {
            const open = a.choices.find((x) => x.key === c.key);
            if (open) return <Button key={c.key} onClick={() => ctx.send('story.choose', { story: a.story, step: a.step, choice: c.key })}>{ctx.text(open.text)}</Button>;
            const lacks = c.when ? lacking(c.when, (k) => count(content.items.need(k).id)) : [];
            return lacks.length > 0 && <Button key={c.key} disabled><span>{t(c.text)}<small>{t('notebook.lacks', { list: lacks.map((l) => `${l.qty} × ${ctx.name(content.items.need(l.item))}`).join(', ') })}</small></span></Button>;
          })}
          {way && (
            <>
              <p class="story-hand">{ctx.text(way.text)}</p>
              <Button tone="quiet" onClick={() => ctx.send('story.choose', { story: a.story, step: a.step, choice: way.key })}>{t('notebook.way')}</Button>
            </>
          )}
        </div>
      );
    };
    effect(() => {
      if (state.playing.value) ctx.send('notebook.read', {});
    });
    effect(() => {
      if (ui.opened.value === 'notebook') fresh.value = 0;
    });
    const dayOf = (at: number): string => {
      const n = Math.floor(state.now() / DAY_MS) - Math.floor(at / DAY_MS);
      return n <= 0 ? t('notebook.today') : n === 1 ? t('notebook.yesterday') : t('notebook.daysAgo', { n });
    };
    const Notes = () => {
      const list = entries.value;
      const asked = choices.value;
      if (!list.length && !asked.length) return <Empty title={t('notebook.empty')} text={t('notebook.empty.text')} />;
      // What is read above, with its answers, is not read again below.
      const above = new Map(asked.map((a) => [a, list.find((n) => n.story === a.story)]));
      const rest = list.filter((n) => ![...above.values()].includes(n));
      return (
        <>
          {[[t('notebook.now'), asked.filter(asks)] as const, [t('notebook.headed'), asked.filter((a) => !asks(a))] as const].map(([title, those]) => those.length > 0 && (
            <section key={title}>
              <h3>{title}</h3>
              {those.map((a) => {
                const last = above.get(a);
                return (
                  <div key={a.story} class="story-asks">
                    <h4>{ctx.name(content.stories.byId(a.story))}</h4>
                    {last && <p class="story-hand">{ctx.text(last.text)}</p>}
                    <Answers a={a} />
                  </div>
                );
              })}
            </section>
          ))}
          <ol class="story-notes">
            {rest.map((n, i) => {
              const before = rest[i - 1];
              const day = dayOf(n.at);
              const newDay = !before || dayOf(before.at) !== day;
              return (
                <li key={n.id} class={newDay ? 'crease' : ''}>
                  {newDay && <h3>{day}</h3>}
                  {n.story !== undefined && (newDay || before?.story !== n.story) && <h4>{ctx.name(content.stories.byId(n.story))}</h4>}
                  <p class="story-hand">{ctx.text(n.text)}</p>
                </li>
              );
            })}
          </ol>
          {more.value && <Button tone="quiet" onClick={() => ctx.send('notebook.read', { before: list.at(-1)!.id })}>{t('notebook.more')}</Button>}
        </>
      );
    };

    // ---- The Register ---------------------------------------------------------------------------------------------------------
    const pages = signal<ServerMessages['fragment.list']['list']>([]);
    const asked = signal<ServerMessages['fragment.asked'] | undefined>(undefined);
    /** Whom he has asked for the other half, and for which page: nothing is heard of it until an answer comes. */
    const waiting = signal<{ player: number; page: number } | undefined>(undefined);
    let patience: ReturnType<typeof setTimeout>;
    const settle = (): void => {
      clearTimeout(patience);
      waiting.value = undefined;
    };
    const ask = (player: number, mine: number, theirs: number): void => {
      ctx.send('fragment.combine', { player, mine, theirs });
      settle();
      waiting.value = { player, page: mine };
      patience = setTimeout(() => {
        waiting.value = undefined;
        ui.toast('info', 'pages.noAnswer');
      }, ASK_MS);
    };
    ctx.on('toast', ({ text }) => {
      if (['story.declined', 'story.noHalf', 'story.tooFar'].includes(text.key)) settle();
    });
    const contacts = signal<string[]>([]);
    ctx.on('fragment.list', ({ list }) => {
      pages.value = list;
      if (list.some((p) => p.fragment === waiting.value?.page && p.readable)) settle();
    });
    ctx.on('radio.contacts', ({ list }) => void (contacts.value = list.filter((c) => c.role === 'companion').map((c) => c.callsign)));
    ctx.on('fragment.asked', (q) => {
      asked.value = q;
      if (ui.opened.peek() !== 'notebook') fresh.value++;
      write(t('pages.asked', { name: q.name, page: ctx.name(content.fragments.byId(q.mine)) }), true);
      tab.value = 'pages';
    });
    // Who stands near changes without a message: the open notebook looks again every second.
    const beat = signal(0);
    setInterval(() => ui.opened.peek() === 'notebook' && beat.value++, 1000);
    const beside = (): ClientEntity[] => {
      void beat.value;
      const me = state.me.value;
      return me ? [...state.entities.values()].filter((e) => e.kind === 'player' && e.id !== me.id && e.shown.level === me.shown.level && distance(e.shown, me.shown) <= HAND) : [];
    };
    const Page = ({ id, readable }: { id: number; readable: boolean }) => {
      const f = content.fragments.byId(id)!;
      const near = beside();
      const other = f.needs?.[0] === undefined ? undefined : content.fragments.get(f.needs[0]);
      return (
        <details class="story-page">
          <summary>
            <b>{ctx.name(f)}</b>
            {!readable && <small>{t('pages.half')}</small>}
          </summary>
          {near.map((p) =>
            readable || !other ? (
              <Button key={p.id} onClick={() => ctx.send('fragment.share', { fragment: id, to: { t: 'hand', player: p.id } })}>{t('pages.show', { name: p.comps.name ?? '' })}</Button>
            ) : (
              <Button key={p.id} tone="primary" disabled={waiting.value?.player === p.id && waiting.value.page === id} onClick={() => ask(p.id, id, other.id)}>{t(waiting.value?.player === p.id && waiting.value.page === id ? 'pages.waiting' : 'pages.join', { name: p.comps.name ?? '' })}</Button>
            ),
          )}
          {readable ? (
            <p class="story-sheet">{t(f.text)}</p>
          ) : (
            <>
              <div class={other && other.id < f.id ? 'story-sheet story-torn story-right' : 'story-sheet story-torn'} aria-hidden="true">
                <p>{t(f.text)}</p>
              </div>
              <p>{t('pages.half.read')}</p>
            </>
          )}
          {contacts.value.length > 0 ? (
            <form
              class="story-send"
              onSubmit={(e) => {
                e.preventDefault();
                ctx.send('fragment.share', { fragment: id, to: { t: 'radio', node: 0, callsign: (e.currentTarget.elements.namedItem('to') as HTMLSelectElement).value } });
              }}
            >
              <Field label={t('pages.send')}>
                <select name="to">{contacts.value.map((c) => <option key={c}>{c}</option>)}</select>
              </Field>
              <Button type="submit">{t('pages.send.go')}</Button>
            </form>
          ) : (
            near.length === 0 && <p class="story-quiet">{t('pages.near')}</p>
          )}
        </details>
      );
    };
    const answer = (accept: boolean): void => {
      if (asked.value) ctx.send('fragment.answer', { player: asked.value.player, accept });
      asked.value = undefined;
    };
    const Pages = () => (
      <>
        {asked.value && (
          <div class="story-asks">
            <p>{t('pages.asked', { name: asked.value.name, page: ctx.name(content.fragments.byId(asked.value.mine)) })}</p>
            <div class="story-answers">
              <Button tone="primary" onClick={() => answer(true)}>{t('pages.asked.yes')}</Button>
              <Button tone="quiet" onClick={() => answer(false)}>{t('pages.asked.no')}</Button>
            </div>
          </div>
        )}
        {pages.value.length ? pages.value.toReversed().map((p) => {
          const { needs: [half = ''] = [] } = content.fragments.byId(p.fragment)!;
          const other = content.fragments.get(half)?.id ?? p.fragment;
          // Two edges put together are one page.
          return p.readable && other < p.fragment ? null : <Page key={Math.min(other, p.fragment)} id={p.fragment} readable={p.readable} />;
        }) : <Empty title={t('pages.empty')} text={t('pages.empty.text')} />}
      </>
    );

    // ---- People -----------------------------------------------------------------------------------------------------------------
    const standing = signal<ServerMessages['faction.standing']['list']>([]);
    ctx.on('faction.standing', ({ list }) => void (standing.value = list));
    const People = () =>
      standing.value.length ? (
        <ul class="story-people">
          {standing.value.map(({ faction, standing: n }) => {
            const f = content.factions.byId(faction)!;
            const level = n <= f.hostile ? 0 : n < -5 ? 1 : n < 10 ? 2 : n < f.friendly ? 3 : 4;
            return (
              <li key={faction}>
                <h3>{ctx.name(f)}</h3>
                <p>{f.desc?.[ctx.lang.value]}</p>
                <b>{t(`people.level.${level}`)}</b>
                <div class="story-scale" aria-hidden="true"><i style={{ left: `${(n + 100) / 2}%` }} /></div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty title={t('people.empty')} text={t('people.empty.text')} />
      );

    // ---- The world ----------------------------------------------------------------------------------------------------------------
    const chapters = signal<Chapter[]>([]);
    ctx.on('chapter.state', (m) => void (chapters.value = m.chapters));
    const World = () => {
      const known = chapters.value.filter((c) => c.state !== 'closed');
      const next = chapters.value.find((c) => c.state === 'closed');
      const cities = next && (content.chapters.byId(next.chapter)?.opens.citiesLinked ?? 0);
      return (
        <>
          {known.toReversed().map((c) => <ChapterView key={c.chapter} ctx={ctx} c={c} beat={beat.value} />)}
          {next && cities ? (
            <Crease>
              <Progress label={t('world.cities')} value={next.progress} max={100} reading={t('world.cities.n', { n: Math.round((next.progress * cities) / 100), max: cities })} />
              {next.progress === 100 && <p class="story-quiet">{t('world.hold')}</p>}
            </Crease>
          ) : null}
        </>
      );
    };

    const Notebook = () => (
      <Tabs
        label={t('notebook.title')}
        value={tab}
        tabs={[
          { id: 'notes', title: t('notebook.tab.notes'), content: Notes },
          { id: 'pages', title: t('notebook.tab.pages'), content: Pages },
          { id: 'people', title: t('notebook.tab.people'), content: People },
          { id: 'world', title: t('notebook.tab.world'), content: World },
        ]}
      />
    );
    ui.panel({ id: 'notebook', title: 'notebook.title', component: Notebook, icon: NOTEBOOK, order: 30, badge: computed(() => fresh.value), key: 'KeyN' });

    // ---- Somebody, face to face ------------------------------------------------------------------------------------------------------
    const talk = signal<(ServerMessages['dialogue.line'] & { asked?: string }) | undefined>(undefined);
    let asking: string | undefined;
    const Talk = () => {
      const now = talk.value;
      if (!now) return null;
      const c = content.characters.byId(now.character)!;
      return (
        <div class="story-talk">
          <p class="story-quiet">{now.asked ? t('talk.asked', { text: now.asked }) : c.desc?.[ctx.lang.value]}</p>
          <p class="story-said" aria-live="polite">{ctx.text(now.text)}</p>
          <div class="story-answers">
            {now.choices.map((x) => (
              <Button
                key={`${now.line}.${x.key}`}
                {...(x.key === 'leave' && { tone: 'quiet' as const })}
                onClick={() => {
                  asking = ctx.text(x.text);
                  ctx.send('dialogue.choose', { npc: now.npc, line: now.line, choice: x.key });
                }}
              >
                {ctx.text(x.text)}
              </Button>
            ))}
          </div>
        </div>
      );
    };
    // One panel each: its title is a name. Without an icon, it has no place in the bar.
    for (const c of content.characters.list) ui.panel({ id: `talk-${c.key}`, title: `who.${c.key}.name`, component: Talk, order: 90 });
    ctx.on('dialogue.line', (l) => {
      talk.value = { ...l, ...(asking && { asked: asking }) };
      asking = undefined;
      const id = `talk-${content.characters.byId(l.character)!.key}`;
      if (ui.opened.peek() !== id) ui.open(id);
    });
    const hangUp = (): void => {
      talk.value = undefined;
      asking = undefined;
      if (ui.opened.peek()?.startsWith('talk-')) ui.close();
    };
    ctx.on('dialogue.end', hangUp);
    effect(() => {
      // Closing the sheet is taking leave.
      if (ui.opened.value?.startsWith('talk-')) return;
      untracked(() => {
        if (!talk.value) return;
        talk.value = undefined;
        ctx.send('dialogue.close', {});
      });
    });

    // ---- What one looks at --------------------------------------------------------------------------------------------------------------
    const left = new Map(own.structures!.map((s) => [s.id, s]));
    /** What a story left on his own land is his to take down: the server has the last word. */
    const clears = (e: ClientEntity): boolean => {
      if (e.kind !== 'structure' || !e.comps.build || e.comps.build.owner !== undefined || !LEFT.has(content.structures.byId(e.def)?.key ?? '')) return false;
      return [...state.entities.values()].some((p) => p.kind === 'structure' && p.comps.build?.owner === state.me.peek()?.id && distance(p.shown, e.shown) <= (content.structures.byId(p.def)?.claim?.radius ?? -1));
    };
    const takeDown = async (e: ClientEntity): Promise<void> => {
      const name = ctx.name(content.structures.byId(e.def)!);
      if (await ui.confirm({ title: t('look.clear.sure', { name }), text: t('look.clear.text'), confirm: t('look.clear'), danger: true })) ctx.send('build.remove', { entity: e.id });
    };
    ctx.actions((e) => {
      if (e.kind === 'npc' && content.characters.byId(e.def)) return [{ label: 'talk.start', run: () => ctx.send('dialogue.open', { npc: e.id }) }];
      const clear = clears(e) ? [{ label: 'look.clear', run: () => void takeDown(e) }] : [];
      const def = e.kind === 'structure' ? left.get(e.def) : undefined;
      if (!def) return clear;
      const look = { label: 'look.start', run: () => write(def.desc?.[ctx.lang.value] ?? '', false) };
      if (def.key !== 'watch-relay') return [look, ...clear];
      return [{ label: 'look.handset', run: () => (choices.value.some((a) => BOX.has(a.story) && asks(a)) ? open('notes') : write(t('look.handset.none'), false)) }, look];
    });
    ctx.tileActions((_at, { object }) => {
      const def = content.objects.byId(object);
      return def?.key.startsWith('scene-') ? [{ label: 'look.start', run: () => write(def.desc?.[ctx.lang.value] ?? '', false) }] : [];
    });
  },
};

/** `beat`: drawn again with it, for the station one walks up to. */
function ChapterView({ ctx, c }: { ctx: ClientContext; c: Chapter; beat: number }) {
  const { t, state } = ctx;
  const def = content.chapters.byId(c.chapter)!;
  const me = state.me.value;
  const station = c.vote && c.state === 'open' && me ? [...state.entities.values()].find((e) => e.kind === 'structure' && content.structures.byId(e.def)?.radio && e.comps.build?.owner === me.id && distance(e.shown, me.shown) <= HAND) : undefined;
  const days = c.vote ? Math.ceil((c.vote.until - state.now()) / DAY_MS) : 0;
  const won = c.state === 'done' ? c.vote?.shares[0]?.option : undefined;
  return (
    <section class={c.state === 'done' ? 'story-chapter story-done' : 'story-chapter'}>
      <h3>{ctx.name(def)}</h3>
      <p>{won ? t(`chapter.choice.${won}.done`) : def.desc?.[ctx.lang.value]}</p>
      {c.vote && c.state === 'open' && def.choice && (
        <>
          <p class="story-quiet">{days > 1 ? t('world.vote.left', { n: days }) : t('world.vote.last')}</p>
          {def.choice.options.map((o) => {
            const share = c.vote!.shares.find((s) => s.option === o.key)?.percent ?? 0;
            return (
              <div key={o.key} class="story-option">
                <h4>{t(o.text)}</h4>
                <p>{t(`${o.text}.what`)}</p>
                <Progress label={c.vote!.mine === o.key ? t('world.vote.mine') : ''} value={share} max={100} reading={t('world.vote.share', { n: share })} />
                {station && c.vote!.mine !== o.key && (
                  <Button
                    onClick={async () => {
                      if (await ctx.ui.confirm({ title: t('world.vote.sure'), text: t('world.vote.sure.text', { option: t(o.text) }), confirm: t('world.vote.for') })) ctx.send('chapter.vote', { chapter: c.chapter, option: o.key, node: station.id });
                    }}
                  >
                    {t('world.vote.for')}
                  </Button>
                )}
              </div>
            );
          })}
          <p class="story-quiet">{t('world.vote.stations', { n: c.vote.stations, quorum: def.choice.quorum })}</p>
          {!station && <p class="story-quiet">{t('world.vote.where')}</p>}
        </>
      )}
    </section>
  );
}
