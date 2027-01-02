import { content } from '@bml/content';
import { GONE, SCENE_OF, SIGNS } from '@bml/content/o-story/index';
import { type FragmentDef, type I18nText, type Pos, type Replicas, type ServerEvents, type StoryChoice, type StoryCondition, type StoryDef, type StoryEffect, type StoryStep, type Vec, ZONE_TILES, distance, hash, isNight, reaches, zoneIdAt, zoneOrigin } from '@bml/shared';
import { type Seen, bearing, factsOf, lacking, matches, meets, playersOf, readable, regional, stale } from '@bml/shared/rules/o-story/index';
import type { Player, ServerContext } from '../../core/api.ts';
import type { Note, Wanted } from './names.ts';
import { choosePlace } from './places.ts';
import { stillTrue } from './requests.ts';
import type { Cities } from './service.ts';
import { IN_SIGHT, type signs } from './signs.ts';

type Run = {
  step: string;
  /** What has happened since the step began, in the order of `factsOf`. */
  counts: number[];
  /** Last place of the story, and the step that asked for it. */
  at?: Pos;
  placed?: string;
  /** Done: he has to answer. */
  asks?: true;
  /** What he has answered so far. */
  said?: string[];
  /** The way to `at` as it was last said, and how far it was then. */
  way?: { dir: string; far: string; d: number };
};
/** Everything a player has lived. It is saved with his inventory, in one transaction. */
export type Life = { run: Record<string, Run>; /** Answers given, by story */ done: Record<string, string[]>; standing: Record<string, number>; memory: string[]; fragments: string[]; start?: Pos; /** Last story heard, and last end of a request */ heardAt?: number; again: Record<string, number> };

type Relay = Replicas['storyRelay'];

/** At once, the main one aside: a notebook, not a list of errands. */
const AT_ONCE = 4;
/** Game time between two voices that ask for something. */
const PAUSE_MS = 8 * 60_000;
/** Tiles around a place where things can be given, taken or left. */
const HAND = 12;
/** Between a door and the thing one came in for. */
const SCENE = 26;
/** The answer that asks for the way once more: no step may have one of that name. */
const WAY = 'way';
const HOUR_MS = 5 * 60_000;
const stories = content.stories;
const factions = content.factions.list;
const middleOf = (zone: number): Vec => ({ x: zoneOrigin(zone).x + ZONE_TILES / 2, y: zoneOrigin(zone).y + ZONE_TILES / 2 });
const capped = (v: number): number => Math.min(Math.max(v, -100), 100);

export type Engine = ReturnType<typeof createEngine>;
export function createEngine(ctx: ServerContext, cities: Cities, sign: ReturnType<typeof signs>) {
  const now = (): number => ctx.clock.now();
  const life = (p: Player): Life => ctx.data<Life>(p, () => ({ run: {}, done: {}, standing: {}, memory: [], fragments: [], again: {} }));
  const searching = new Set<string>();
  let notes: Note[] = [];
  ctx.persist<Note[]>({
    copy() {
      const copy = notes;
      notes = [];
      return copy.length ? copy : undefined;
    },
    async write(tx, copy) {
      await tx.query('INSERT INTO story_notes (id, player_id, at, story, text) SELECT * FROM unnest($1::bigint[], $2::bigint[], $3::bigint[], $4::int[], $5::jsonb[]) ON CONFLICT (id) DO NOTHING', [copy.map((n) => n.id), copy.map((n) => n.player), copy.map((n) => Math.round(n.at)), copy.map((n) => n.story ?? null), copy.map((n) => JSON.stringify(n.text))]);
    },
  });
  /** What each player was last told he may answer. */
  const told = new Map<number, string>();
  ctx.onReset(() => {
    notes = [];
    searching.clear();
    told.clear();
  });
  for (const gone of ['player.left', 'player.departed'] as const) ctx.events.on(gone, ({ player }) => void told.delete(player));

  // ---- What he knows ----------------------------------------------------------------------------------------------------
  const standing = (l: Life, faction: string): number => l.standing[faction] ?? content.factions.get(faction)?.start ?? 0;
  const holds = (l: Life) => (key: string): boolean => l.fragments.includes(key);
  const companions = (p: Player, at: Pos, radius: number): number => ctx.entities.near(at, radius, 'player').filter((e) => e.id !== p.id && !((e.comps.flags ?? 0) & 9)).length;
  /** The entrance and what is under it are one place: what is below is found by going there. */
  const inPlace = (p: Player, at: Pos | undefined, radius: number): boolean => at !== undefined && distance(p.pos, at) <= radius && (at.level < 0 || p.pos.level === at.level);
  function seen(p: Player, run?: Run, step?: StoryStep): Seen {
    const l = life(p);
    const radius = step?.place?.radius ?? HAND;
    const placed = !step?.place || run?.placed === step.key;
    return {
      counts: run?.counts ?? [],
      inPlace: placed && inPlace(p, run?.at, radius),
      companions: placed ? companions(p, run?.at ?? p.pos, run?.at ? radius : HAND) : 0,
      night: isNight(now(), p.pos.x),
      cities: cities.now(),
      count: (item) => ctx.inventory.count(p, content.items.need(item).id),
      readout: (r) => p.containers.some((c) => c.slots.some((s) => s && content.items.byId(s.item)?.readouts?.includes(r))),
      standing: (f) => standing(l, f),
      remembers: (of, what) => (what === 'done' && stories.get(of) ? l.done[of] !== undefined : l.memory.includes(`${of}:${what}`)),
      fragment: (key) => holds(l)(key) && readable(content.fragments.need(key), holds(l)),
      chapter: (key) => ctx.replica('chapter').get(key),
      chose: (option, story) => ctx.replica('chapter').get(story)?.outcome === option || (l.done[story] ?? l.run[story]?.said ?? []).includes(option),
    };
  }
  const allowed = (p: Player, when: StoryCondition | undefined, run?: Run, step?: StoryStep): boolean => !when || meets(when, seen(p, run, step));

  // ---- Notebook ---------------------------------------------------------------------------------------------------------
  function note(p: Player, key: string, story?: StoryDef, params: I18nText['params'] = []): void {
    const n: Note = { id: ctx.newId(), player: p.id, at: now(), ...(story && { story: story.id }), text: { key, params } };
    notes.push(n);
    ctx.send(p.id, 'notebook.entry', { id: n.id, at: n.at, ...(story && { story: story.id }), text: n.text });
  }
  /** By the hour: ids come in blocks, one for each process he has been in. */
  async function readNotes(player: number, before?: number): Promise<void> {
    if (notes.some((n) => n.player === player)) await ctx.flush();
    const { rows } = await ctx.db.query<{ id: string; at: string; story: number | null; text: I18nText }>('SELECT id, at, story, text FROM story_notes WHERE player_id = $1 AND ($2::bigint IS NULL OR (at, id) < (SELECT at, id FROM story_notes WHERE id = $2 AND player_id = $1)) ORDER BY at DESC, id DESC LIMIT 51', [player, before ?? null]);
    ctx.send(player, 'notebook', { entries: rows.slice(0, 50).map((r) => ({ id: Number(r.id), at: Number(r.at), ...(r.story !== null && { story: r.story }), text: r.text })), more: rows.length > 50 });
  }
  const radiusOf = (story: StoryDef, run: Run): number => Math.max(story.steps.findLast((s) => s.key === run.placed)?.place?.radius ?? 0, run.asks ? HAND : 0);
  const onSite = (c: StoryChoice): boolean => (c.effects ?? []).some((e) => 'take' in e || 'give' in e || 'spawn' in e);
  /** Where he was headed, in the same words as the note. They are said again when half the way is done: see `stale`. */
  function wayOf(p: Player, story: StoryDef, run: Run, step: StoryStep): Run['way'] {
    const headed = run.asks ? step.choices?.some(onSite) : step.place && run.placed === step.key;
    if (!headed || !run.at || inPlace(p, run.at, radiusOf(story, run))) {
      if (run.way) ctx.touch(p);
      delete run.way;
      return undefined;
    }
    const d = distance(p.pos, run.at);
    if (!run.way || stale(run.way.d, d)) {
      run.way = { ...bearing(p.pos, run.at), d };
      ctx.touch(p);
    }
    return run.way;
  }
  const wordsOf = ({ dir, far }: { dir: string; far: string }): I18nText['params'] => [{ key: 'dir', value: { t: 'key', v: dir } }, { key: 'far', value: { t: 'key', v: far } }];
  /** Sent when it is not what he already knows: an answer opens with what comes into his bag, and the way changes as he walks. */
  function tellChoices(p: Player, again = false): void {
    const list = Object.entries(life(p).run).flatMap(([key, run]) => {
      const story = stories.get(key);
      const step = story?.steps.find((s) => s.key === run.step);
      if (!story || !step) return [];
      const way = wayOf(p, story, run, step);
      const hint = SIGNS[key]?.[run.placed ?? '']?.hint;
      const choices: { key: string; text: I18nText }[] = [
        ...(run.asks ? (step.choices ?? []).filter((c) => allowed(p, c.when, run)).map((c) => ({ key: c.key, text: { key: c.text, params: [] } })) : []),
        ...(way ? [{ key: WAY, text: { key: hint ? 'story.way' : 'story.way.there', params: [...wordsOf(way), ...(hint ? [{ key: 'sign', value: { t: 'key' as const, v: hint } }] : [])] } }] : []),
      ];
      return run.asks || way ? [{ story: story.id, step: step.key, choices }] : [];
    }).slice(0, 32);
    const now = JSON.stringify(list);
    if (!again && told.get(p.id) === now) return;
    told.set(p.id, now);
    ctx.send(p.id, 'story.choices', { list });
  }
  const tellStanding = (p: Player): boolean => ctx.send(p.id, 'faction.standing', { list: factions.filter((f) => life(p).standing[f.key] !== undefined).map((f) => ({ faction: f.id, standing: Math.round(standing(life(p), f.key)) })) });
  const tellFragments = (p: Player): boolean => ctx.send(p.id, 'fragment.list', { list: life(p).fragments.flatMap((k) => content.fragments.get(k) ?? []).map((f) => ({ fragment: f.id, readable: readable(f, holds(life(p))) })) });

  // ---- What a step does ---------------------------------------------------------------------------------------------------
  function changeStanding(p: Player, faction: string, by: number): void {
    const l = life(p);
    l.standing[faction] = capped(standing(l, faction) + by);
    ctx.touch(p);
    tellStanding(p);
    ctx.events.emit('standing.changed', { player: p.id, faction, standing: l.standing[faction] });
  }
  function gainFragment(p: Player, f: FragmentDef, from?: string): void {
    const l = life(p);
    if (holds(l)(f.key)) return;
    l.fragments.push(f.key);
    ctx.touch(p);
    const whole = readable(f, holds(l));
    note(p, from ? 'story.fragment.given' : whole ? 'story.fragment.found' : 'story.fragment.half', undefined, [{ key: 'fragment', value: { t: 'fragment', v: f.id } }, ...(from ? [{ key: 'who', value: { t: 'text' as const, v: from } }] : [])]);
    tellFragments(p);
  }
  function put(at: Pos, what: { structure?: string; mob?: string }, qty: number): void {
    if (!place(at, what, qty)) ctx.mail({ zone: zoneIdAt(at.x, at.y) }, 'story.spawn', { at, ...what, qty });
  }
  /** False when another process has the ground. */
  function place(at: Pos, { structure, mob }: { structure?: string; mob?: string }, qty: number): boolean {
    const def = structure ? content.structures.get(structure) : content.mobs.get(mob ?? '');
    if (!def) return true;
    // Two people do the same step together: one bench is enough.
    if (structure && ctx.entities.near(at, HAND, 'structure').some((e) => e.def === def.id)) return true;
    const size = 'size' in def ? def.size : { w: 1, h: 1 };
    const free = (x: number, y: number): boolean => Array.from({ length: size.w * size.h }, (_, i) => [x + (i % size.w), y + Math.floor(i / size.w)] as const).every(([a, b]) => !ctx.tiles.blocked(a, b, at.level) && !ctx.entities.structureAt(a, b, at.level) && !ctx.entities.near({ x: a + 0.5, y: b + 0.5, level: at.level }, 0.8, 'player').length);
    let left = qty;
    for (let r = 1; r < HAND && left > 0; r++) for (let i = 0; i < 8 && left > 0; i++) {
      const [x, y] = [Math.floor(at.x + Math.round(Math.cos((i * Math.PI) / 4) * r)), Math.floor(at.y + Math.round(Math.sin((i * Math.PI) / 4) * r))];
      if (!ctx.tiles.get(x, y, at.level)) return false;
      if (!free(x, y)) continue;
      const pos = { x: x + 0.5, y: y + 0.5, level: at.level };
      const hp = { now: def.hp, max: def.hp };
      const made = structure
        ? ctx.entities.spawn({ kind: 'structure', def: def.id, pos, comps: { hp, build: { rot: 0, tier: 1, decay: 0, access: 'everyone' } }, ...('slots' in def && def.slots && { containers: [{ kind: 'chest', slots: def.slots }] }) })
        : ctx.entities.spawn({ kind: 'mob', def: def.id, pos, comps: { hp, mood: 'alert' } });
      if (!made) return false;
      left--;
    }
    return true;
  }
  ctx.onMail('story.spawn', (_to, { at, qty, ...what }) => void place(at, what, qty));

  function apply(p: Player, effects: readonly StoryEffect[], story?: StoryDef, run?: Run): void {
    for (const e of effects) {
      if ('give' in e) for (const { item, qty } of e.give) {
        const def = content.items.need(item);
        const left = ctx.inventory.give(p, { item: def.id, qty });
        if (left) ctx.inventory.drop(p.pos, [{ item: def.id, qty: left }]);
      }
      else if ('remember' in e) {
        const fact = `${e.of}:${e.remember}`;
        if (!life(p).memory.includes(fact)) life(p).memory.push(fact);
      } else if ('standing' in e) changeStanding(p, e.standing, e.by);
      else if ('fragment' in e) gainFragment(p, regional(content.fragments.need(e.fragment), zoneIdAt(p.pos.x, p.pos.y), (k) => content.fragments.get(k)));
      else if ('note' in e) note(p, e.note, story);
      else if ('spawn' in e) put(run?.at ?? p.pos, e.spawn, e.qty);
      else if ('chronicle' in e) ctx.service('director').call('note', { text: { key: e.chronicle, params: [] } }).catch(() => ctx.log('info', 'no chronicle to write in'));
    }
    ctx.touch(p);
  }
  /** What is taken goes first, and all of it or nothing: see `choose`. */
  const pay = (p: Player, effects: readonly StoryEffect[]): boolean => {
    const items = effects.flatMap((e) => ('take' in e ? e.take : [])).map(({ item, qty }) => ({ item: content.items.need(item).id, qty }));
    return !items.length || ctx.inventory.take(p, items);
  };

  // ---- Going forward --------------------------------------------------------------------------------------------------------
  function begin(p: Player, story: StoryDef, key = story.steps[0]!.key, at?: Pos, start: number[] = []): void {
    const l = life(p);
    const step = story.steps.find((s) => s.key === key)!;
    const old = l.run[story.key];
    const run: Run = { step: key, counts: start, ...(old?.at && { at: old.at }), ...(old?.placed && { placed: old.placed }), ...(old?.said && { said: old.said }) };
    l.run[story.key] = run;
    // What a place or a beast begins stays where it began.
    if (at && !step.place) run.at = at;
    ctx.touch(p);
    if (!step.place) {
      // Two ways through a step: whoever has already taken the other one has nothing to write about this one.
      if (step.note && !('any' in step.until && meets(step.until, seen(p, run, step)))) note(p, step.note, story);
      advance(p, story);
    } else if (at) settle(p, story, step, at);
    else void search(p.id, story, step);
  }
  function settle(p: Player, story: StoryDef, step: StoryStep, at: Pos): void {
    const run = life(p).run[story.key];
    if (!run || run.step !== step.key || run.placed === step.key) return;
    Object.assign(run, { at, placed: step.key, way: { ...bearing(p.pos, at), d: distance(p.pos, at) } });
    ctx.touch(p);
    if (step.note) note(p, step.note, story, wordsOf(run.way!));
    tellChoices(p);
  }
  /** One at a time in a process: each costs a few zones of terrain. */
  let queue: Promise<unknown> = Promise.resolve();
  function search(player: number, story: StoryDef, step: StoryStep): Promise<void> {
    const key = `${player}:${story.key}:${step.key}`;
    if (searching.has(key)) return Promise.resolve();
    searching.add(key);
    const work = async (): Promise<void> => {
      const p = ctx.players.get(player);
      const run = p && life(p).run[story.key];
      if (!p || run?.step !== step.key || !step.place) return;
      const { from } = step.place;
      const at = from === 'start' ? await relayFor(life(p).start ?? p.pos) : await choosePlace(from === 'previous' ? (run.at ?? p.pos) : p.pos, step.place, ctx.rng, (zone) => ctx.terrain.read(zone, 0));
      // He may have gone to another process while the map was read: it looks for the place again there.
      const still = ctx.players.get(player);
      if (still && !still.frozen) settle(still, story, step, at);
    };
    const mine = queue.then(work).catch((e: Error) => ctx.log('warn', 'no place for a story', { story: story.key, error: e.message })).finally(() => searching.delete(key));
    queue = mine;
    return mine;
  }
  /** The same for everybody of a zone: chosen from its middle, and told to the service, who keeps the first answer. */
  async function relayFor(pos: Pos): Promise<Pos> {
    const zone = zoneIdAt(pos.x, pos.y);
    const known = nearestRelay(zone, 3);
    if (known) return { ...known.at, level: 0 };
    const at = await choosePlace({ ...middleOf(zone), level: 0 }, { distance: [120, 240], prefer: [{ height: 'hill' }] }, ctx.rng, (z) => ctx.terrain.read(z, 0));
    return { ...(await ctx.service('story').call('relay', { zone, at })), level: 0 };
  }
  const nearestRelay = (zone: number, within: number): Relay | undefined => relayNear(middleOf(zone), within);
  const relayNear = (here: Vec, within: number, which: (r: Relay) => boolean = () => true): Relay | undefined => {
    let best: Relay | undefined;
    for (const r of ctx.replica('storyRelay').values()) if (which(r) && distance(here, r.at) <= within * ZONE_TILES && (!best || distance(here, r.at) < distance(here, best.at))) best = r;
    return best;
  };

  function finish(p: Player, story: StoryDef): void {
    const l = life(p);
    const answers = l.run[story.key]?.said ?? [];
    delete l.run[story.key];
    if (story.kind === 'request') l.again[story.key] = now();
    else l.done[story.key] = answers;
    ctx.touch(p);
  }
  /** What was picked up, or replaced, no longer marks the place. */
  function clear(story: StoryDef, by: string, run: Run): void {
    const s = SIGNS[story.key]?.[run.placed ?? ''];
    if (s && run.at && GONE.has(`${story.key}.${by}`)) sign((s.structure ?? s.character)!, run.at, true);
  }
  function advance(p: Player, story: StoryDef): void {
    const run = life(p).run[story.key];
    const step = run && story.steps.find((s) => s.key === run.step);
    if (!run || run.asks) return;
    if (!step) {
      // A step that is no longer written: the story is over, rather than stuck.
      finish(p, story);
      return;
    }
    if (step.place && run.placed !== step.key) return void search(p.id, story, step);
    if (!meets(step.until, seen(p, run, step))) return;
    if (step.choices) {
      run.asks = true;
      ctx.touch(p);
      tellChoices(p);
      return;
    }
    if (!pay(p, step.effects ?? [])) return;
    clear(story, step.key, run);
    apply(p, step.effects ?? [], story, run);
    if (step.next) begin(p, story, step.next);
    else finish(p, story);
  }
  /** An answer, once: the step moves on in the same tick as what it gives. */
  function choose(p: Player, story: StoryDef | undefined, stepKey: string, choiceKey: string): void {
    const run = story && life(p).run[story.key];
    const step = story?.steps.find((s) => s.key === stepKey);
    if (story && run?.step === stepKey && choiceKey === WAY) {
      delete run.way;
      return tellChoices(p);
    }
    const choice: StoryChoice | undefined = step?.choices?.find((c) => c.key === choiceKey);
    if (!story || !run?.asks || run.step !== stepKey || !choice) return;
    const effects = choice.effects ?? [];
    if (!allowed(p, choice.when, run)) {
      const [lacks] = lacking(choice.when!, seen(p).count);
      if (lacks) ctx.toast(p.id, 'info', 'story.missing', { item: { t: 'item', v: content.items.need(lacks.item).id } });
      return tellChoices(p);
    }
    // Goods do not travel: what is laid down or picked up there is there.
    if (run.at && onSite(choice) && !inPlace(p, run.at, radiusOf(story, run))) return ctx.toast(p.id, 'info', 'story.notThere', Object.fromEntries(wordsOf(bearing(p.pos, run.at)).map(({ key, value }) => [key, value])));
    if (!pay(p, effects)) return tellChoices(p);
    delete run.asks;
    run.said = [...(run.said ?? []), choice.key];
    clear(story, choice.key, run);
    apply(p, effects, story, run);
    if (story.kind === 'request') onAnswer(story, choice, run.at ?? p.pos);
    if (choice.next) begin(p, story, choice.next);
    else finish(p, story);
    tellChoices(p);
  }
  /** Test mode: his place is there. */
  function move(p: Player, story: StoryDef, at: Pos): void {
    const run = life(p).run[story.key];
    if (run) Object.assign(run, { at, placed: run.step, way: { ...bearing(p.pos, at), d: distance(p.pos, at) } });
    tellChoices(p);
  }
  let onAnswer: (story: StoryDef, choice: StoryChoice, at: Pos) => void = () => undefined;

  // ---- Starting --------------------------------------------------------------------------------------------------------------
  const dryNear = (at: Vec): Relay | undefined => relayNear(at, 8, (r) => r.dry);
  const busy = (l: Life): number => Object.keys(l.run).filter((k) => stories.get(k)?.kind !== 'main').length;
  /** May this story begin for him now? `event`: what has just happened. */
  function open(p: Player, story: StoryDef, event: number[] = []): boolean {
    const l = life(p);
    if (l.run[story.key] || l.done[story.key]) return false;
    if (story.kind !== 'main' && busy(l) >= AT_ONCE) return false;
    if (story.kind === 'request' && (now() - (l.again[story.key] ?? -Infinity) < (story.againHours ?? 24) * HOUR_MS || !stillTrue(ctx, story.key, p.pos, dryNear(p.pos)))) return false;
    return meets(story.starts.when, { ...seen(p), counts: event });
  }
  const order = (player: number) => (a: StoryDef, b: StoryDef): number => Number(b.kind === 'main') - Number(a.kind === 'main') || hash(player, a.id) - hash(player, b.id);
  const spoken = stories.list.filter((s) => s.starts.from === 'voice');
  /** Nobody gets the same errands in the same order as his neighbour. */
  const offers = (p: Player, from?: string): StoryDef[] => spoken.filter((s) => (from === undefined || s.starts.character === from) && open(p, s)).toSorted(order(p.id));
  /** What he has to hear on the air: first the voice a story waits for, then a new one if he has had time to breathe. */
  function wanted(p: Player): Wanted[] {
    const l = life(p);
    const waits = Object.entries(l.run).flatMap(([key, run]) => {
      const step = stories.get(key)?.steps.find((s) => s.key === run.step);
      return step && !run.asks ? factsOf(step.until).flatMap((f, i) => (f.fact === 'radio.received' && !run.counts[i] && content.characters.get(String((f.where as { beacon?: string } | undefined)?.beacon)) ? [{ character: String((f.where as { beacon?: string }).beacon) }] : [])) : [];
    });
    if (now() - (l.heardAt ?? -Infinity) < PAUSE_MS || !l.done['first-night']) return waits;
    return [...waits, ...offers(p).slice(0, 2).map((s) => ({ character: s.starts.character!, story: s.key }))].slice(0, 6);
  }
  function hear(p: Player, story: StoryDef): void {
    if (!open(p, story)) return;
    life(p).heardAt = now();
    start(p, story);
  }
  /** A request is about one box: the dry one, and not the nearest. */
  function start(p: Player, story: StoryDef, at?: Pos): void {
    const box = story.key === 'silent-relay' ? dryNear(p.pos)?.at : undefined;
    begin(p, story, undefined, box ? { ...box, level: 0 } : at);
  }

  // ---- What happens in the world ------------------------------------------------------------------------------------------------
  const facts = new Set(stories.list.flatMap((s) => [...factsOf(s.starts.when), ...s.steps.flatMap((x) => factsOf(x.until))]).map((f) => f.fact));
  const onFact = new Map<string, StoryDef[]>();
  for (const s of stories.list) if (s.starts.from !== 'voice') for (const f of factsOf(s.starts.when)) onFact.set(f.fact, [...(onFact.get(f.fact) ?? []), s]);
  for (const name of facts) ctx.events.on(name, (data) => {
    for (const id of playersOf(name, data as ServerEvents[typeof name])) {
      const p = ctx.players.get(id);
      if (p && !p.frozen) happened(p, name, data);
      else ctx.effect(id, 'story.fact', { name, data });
    }
  });
  ctx.onEffect('story.fact', (e, { name, data }) => {
    const p = ctx.players.get(e.id);
    if (p) happened(p, name, data);
  });
  function happened(p: Player, name: string, data: object): void {
    const l = life(p);
    // Odile has the switchboard: whoever answers the relay passes the line to the one he is waiting for.
    const passes = name === 'radio.delivered' && content.characters.get((data as { beacon?: string }).beacon ?? '');
    for (const [key, run] of Object.entries(l.run)) {
      const story = stories.get(key);
      const step = story?.steps.find((s) => s.key === run.step);
      if (!story || !step || run.asks) continue;
      let counted = false;
      factsOf(step.until).forEach((f, i) => {
        const beacon = (f.where as { beacon?: string } | undefined)?.beacon;
        if (!matches(f, name, passes && beacon ? { ...data, beacon } : data) || (f.here && !inPlace(p, run.at, step.place?.radius ?? HAND))) return;
        run.counts[i] = (run.counts[i] ?? 0) + 1;
        counted = true;
      });
      if (!counted) continue;
      ctx.touch(p);
      advance(p, story);
    }
    const faction = name === 'mob.killed' && (content.mobs.get((data as { mob: string }).mob) ?? content.bosses.get((data as { mob: string }).mob))?.faction;
    if (faction && content.factions.get(faction)) changeStanding(p, faction, -3);
    // One thing leads to one story, never to three.
    const next = (onFact.get(name) ?? []).filter((s) => factsOf(s.starts.when).some((f) => matches(f, name, data)) && open(p, s, [1])).toSorted(order(p.id));
    for (const s of next) {
      // A place tells its story only where there is something to see.
      const at = SCENE_OF[s.key] ? sceneNear(p.pos, SCENE_OF[s.key]!) : name === 'mob.killed' ? ((data as { at?: Pos }).at ?? { ...p.pos }) : name === 'place.entered' ? { ...p.pos } : undefined;
      if (SCENE_OF[s.key] && !at) continue;
      begin(p, s, undefined, at);
      break;
    }
  }
  function sceneNear({ x, y, level }: Pos, scene: string): Pos | undefined {
    const object = content.objects.need(scene).id;
    for (let r = 0; r <= SCENE; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += Math.abs(dy) < r ? 2 * r : 1) {
      const at = { x: Math.floor(x) + dx, y: Math.floor(y) + dy };
      if (ctx.tiles.get(at.x, at.y, level)?.object === object) return { x: at.x + 0.5, y: at.y + 0.5, level };
    }
    return undefined;
  }
  // A station of one's own pleases those who link, up to a point: words do the rest.
  ctx.events.on('structure.built', ({ structure, by }) => {
    const p = by === undefined ? undefined : ctx.players.get(by);
    if (p && content.structures.get(structure)?.radio && standing(life(p), 'tuners') < 20) changeStanding(p, 'tuners', 2);
  });

  /** Once a second: what nobody announces, like the night or an empty bag. */
  function look(p: Player): void {
    const l = life(p);
    for (const key of Object.keys(l.run)) {
      const story = stories.get(key);
      if (!story) {
        delete l.run[key];
        ctx.touch(p);
        continue;
      }
      if (story.kind === 'request' && !stillTrue(ctx, key, l.run[key]!.at ?? p.pos, relayNear(l.run[key]!.at ?? p.pos, 1))) {
        finish(p, story);
        note(p, 'story.request.over', story);
        tellChoices(p);
        continue;
      }
      const run = l.run[key]!;
      const step = story.steps.find((s) => s.key === run.step);
      if (step?.place && run.placed === step.key && !run.asks && (story.players ?? 1) > 1 && JSON.stringify(step.until).includes('"with"') && inPlace(p, run.at, step.place.radius)) {
        for (const e of ctx.entities.near(run.at!, step.place.radius, 'player')) if (e.id !== p.id) ctx.effect(e.id, 'story.join', { story: key, step: step.key, at: run.at! });
      }
      const marked = step && run.placed && !(step.key !== run.placed && GONE.has(`${key}.${run.placed}`)) ? SIGNS[key]?.[run.placed] : undefined;
      const what = marked?.structure ?? marked?.character;
      if (what && run.at && distance(p.pos, run.at) < IN_SIGHT) sign(what, run.at);
      advance(p, story);
    }
    tellChoices(p);
    for (const s of stories.list) if (s.starts.from !== 'voice' && !factsOf(s.starts.when).length && open(p, s)) {
      l.start ??= { ...p.pos };
      begin(p, s);
      break;
    }
  }
  ctx.onEffect('story.join', (e, { story: key, step, at }) => {
    const p = ctx.players.get(e.id);
    const story = stories.get(key);
    if (!p || !p.online || !story) return;
    const l = life(p);
    const run = l.run[key];
    // Already his: he keeps his own place, unless it is the same step somewhere else.
    if (l.done[key] || (run && (run.asks || run.step !== step || (run.at && reaches(run.at, at, 1))))) return;
    if (run) {
      Object.assign(run, { at, placed: step });
      ctx.touch(p);
    } else begin(p, story, step, at);
  });

  return {
    life, seen, allowed, note, readNotes, tellChoices, tellStanding, tellFragments, standing, changeStanding, gainFragment, apply, pay, choose, begin, offers, wanted, hear, start, move, look, place, nearestRelay, relayFor, happened,
    onAnswer(then: typeof onAnswer): void {
      onAnswer = then;
    },
  };
}
