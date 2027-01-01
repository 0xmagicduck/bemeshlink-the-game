import { content } from '@bml/content';
import { type FragmentDef, type I18nText, type Pos, type Replicas, type ServerEvents, type StoryChoice, type StoryCondition, type StoryDef, type StoryEffect, type StoryStep, type Vec, ZONE_TILES, distance, hash, isNight, reaches, zoneIdAt, zoneOrigin } from '@bml/shared';
import { type Seen, bearing, factsOf, matches, meets, playersOf, readable, regional } from '@bml/shared/rules/o-story/index';
import type { Player, ServerContext } from '../../core/api.ts';
import type { Note, Wanted } from './names.ts';
import { choosePlace } from './places.ts';
import { stillTrue } from './requests.ts';
import type { Cities } from './service.ts';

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
const HOUR_MS = 5 * 60_000;
const stories = content.stories;
const factions = content.factions.list;
const middleOf = (zone: number): Vec => ({ x: zoneOrigin(zone).x + ZONE_TILES / 2, y: zoneOrigin(zone).y + ZONE_TILES / 2 });
const capped = (v: number): number => Math.min(Math.max(v, -100), 100);

export type Engine = ReturnType<typeof createEngine>;
export function createEngine(ctx: ServerContext, cities: Cities) {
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
  ctx.onReset(() => {
    notes = [];
    searching.clear();
  });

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
  async function readNotes(player: number, before?: number): Promise<void> {
    if (notes.some((n) => n.player === player)) await ctx.flush();
    const { rows } = await ctx.db.query<{ id: string; at: string; story: number | null; text: I18nText }>('SELECT id, at, story, text FROM story_notes WHERE player_id = $1 AND id < $2 ORDER BY id DESC LIMIT 51', [player, before ?? Number.MAX_SAFE_INTEGER]);
    ctx.send(player, 'notebook', { entries: rows.slice(0, 50).map((r) => ({ id: Number(r.id), at: Number(r.at), ...(r.story !== null && { story: r.story }), text: r.text })), more: rows.length > 50 });
  }
  function tellChoices(p: Player): void {
    const list = Object.entries(life(p).run).flatMap(([key, run]) => {
      const story = stories.get(key);
      const step = story?.steps.find((s) => s.key === run.step);
      return run.asks && story && step?.choices ? [{ story: story.id, step: step.key, choices: step.choices.filter((c) => allowed(p, c.when, run)).map((c) => ({ key: c.key, text: { key: c.text, params: [] } })) }] : [];
    });
    ctx.send(p.id, 'story.choices', { list: list.slice(0, 32) });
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
  const where = (run: Run, p: Player): I18nText['params'] => {
    if (!run.at) return [];
    const { dir, far } = bearing(p.pos, run.at);
    return [{ key: 'dir', value: { t: 'key', v: dir } }, { key: 'far', value: { t: 'key', v: far } }];
  };
  function begin(p: Player, story: StoryDef, key = story.steps[0]!.key, at?: Pos, start: number[] = []): void {
    const l = life(p);
    const step = story.steps.find((s) => s.key === key)!;
    const old = l.run[story.key];
    const run: Run = { step: key, counts: start, ...(old?.at && { at: old.at }), ...(old?.said && { said: old.said }) };
    l.run[story.key] = run;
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
    Object.assign(run, { at, placed: step.key });
    ctx.touch(p);
    if (step.note) note(p, step.note, story, where(run, p));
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
      const at = from === 'start' || from === 'giver' ? await relayFor(from === 'start' ? (life(p).start ?? p.pos) : p.pos) : await choosePlace(from === 'previous' ? (run.at ?? p.pos) : p.pos, step.place, ctx.rng, (zone) => ctx.terrain.read(zone, 0));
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
  const nearestRelay = (zone: number, within: number): Relay | undefined => {
    const here = middleOf(zone);
    let best: Relay | undefined;
    for (const r of ctx.replica('storyRelay').values()) if (distance(here, r.at) <= within * ZONE_TILES && (!best || distance(here, r.at) < distance(here, best.at))) best = r;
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
    apply(p, step.effects ?? [], story, run);
    if (step.next) begin(p, story, step.next);
    else finish(p, story);
  }
  /** An answer, once: the step moves on in the same tick as what it gives. */
  function choose(p: Player, story: StoryDef | undefined, stepKey: string, choiceKey: string): void {
    const run = story && life(p).run[story.key];
    const step = story?.steps.find((s) => s.key === stepKey);
    const choice: StoryChoice | undefined = step?.choices?.find((c) => c.key === choiceKey);
    if (!story || !run?.asks || run.step !== stepKey || !choice) return;
    const effects = choice.effects ?? [];
    if (!allowed(p, choice.when, run)) return tellChoices(p);
    // Goods do not travel: what is laid down or picked up there is there.
    if (run.at && effects.some((e) => 'take' in e || 'give' in e || 'spawn' in e) && !inPlace(p, run.at, Math.max(story.steps.findLast((s) => s.key === run.placed)?.place?.radius ?? 0, HAND))) return ctx.toast(p.id, 'info', 'story.notThere', Object.fromEntries(where(run, p).map(({ key, value }) => [key, value])));
    if (!pay(p, effects)) return tellChoices(p);
    delete run.asks;
    run.said = [...(run.said ?? []), choice.key];
    apply(p, effects, story, run);
    if (story.kind === 'request') onAnswer(p, story, choice);
    if (choice.next) begin(p, story, choice.next);
    else finish(p, story);
    tellChoices(p);
  }
  let onAnswer: (p: Player, story: StoryDef, choice: StoryChoice) => void = () => undefined;

  // ---- Starting --------------------------------------------------------------------------------------------------------------
  const busy = (l: Life): number => Object.keys(l.run).filter((k) => stories.get(k)?.kind !== 'main').length;
  /** May this story begin for him now? `event`: what has just happened. */
  function open(p: Player, story: StoryDef, event: number[] = []): boolean {
    const l = life(p);
    if (l.run[story.key] || l.done[story.key]) return false;
    if (story.kind !== 'main' && busy(l) >= AT_ONCE) return false;
    if (story.kind === 'request' && (now() - (l.again[story.key] ?? -Infinity) < (story.againHours ?? 24) * HOUR_MS || !stillTrue(ctx, story.key, p.pos, nearestRelay))) return false;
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
    begin(p, story);
  }

  // ---- What happens in the world ------------------------------------------------------------------------------------------------
  const facts = new Set(stories.list.flatMap((s) => [...factsOf(s.starts.when), ...s.steps.flatMap((x) => factsOf(x.until))]).map((f) => f.fact));
  const onFact = new Map<string, StoryDef[]>();
  for (const s of stories.list) if (s.starts.from !== 'voice') for (const f of factsOf(s.starts.when)) onFact.set(f.fact, [...(onFact.get(f.fact) ?? []), s]);
  for (const name of facts) ctx.events.on(name, (data) => {
    for (const id of playersOf(name, data as ServerEvents[typeof name])) {
      const p = ctx.players.get(id);
      if (p && !p.frozen) happened(p, name, data);
    }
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
    // One thing leads to one story, never to three.
    const next = (onFact.get(name) ?? []).filter((s) => factsOf(s.starts.when).some((f) => matches(f, name, data)) && open(p, s, [1])).toSorted(order(p.id))[0];
    if (next) begin(p, next);
  }
  ctx.events.on('mob.killed', ({ mob, killer }) => {
    const p = killer === undefined ? undefined : ctx.players.get(killer);
    const faction = (content.mobs.get(mob) ?? content.bosses.get(mob))?.faction;
    if (p && faction && content.factions.get(faction)) changeStanding(p, faction, -3);
  });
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
      if (story.kind === 'request' && !stillTrue(ctx, key, l.run[key]!.at ?? p.pos, nearestRelay)) {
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
      advance(p, story);
    }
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
    life, seen, allowed, note, readNotes, tellChoices, tellStanding, tellFragments, standing, changeStanding, gainFragment, apply, pay, choose, begin, offers, wanted, hear, look, place, nearestRelay, relayFor, happened,
    onAnswer(then: typeof onAnswer): void {
      onAnswer = then;
    },
  };
}
