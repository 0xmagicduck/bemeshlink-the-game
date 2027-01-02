import { content } from '@bml/content';
import { AIR } from '@bml/content/o-story/index';
import { type ChapterDef, type ChapterState, DAY_MS, type RadioDef, type RadioNodeSpec, type Vec, ZONE_TILES, distance, isNight, lonLatToTile, zoneIdAt, zoneOrigin } from '@bml/shared';
import { type Ballot, tally, verdict } from '@bml/shared/rules/o-story/index';
import type { ServerContext, ServiceHandle } from '../../core/api.ts';
import type { Wanted } from './names.ts';
import { choosePlace } from './places.ts';

/** A relay runs for so long on the batteries somebody gave it: one real week. */
const BATTERY_MS = 84 * DAY_MS;
/** Two lines, a breath between them. */
const SPEAK_MS = 30_000;
/** Zones from which a relay is listened to, and after which a new one is found. */
export const EARSHOT = 12;
const LISTENED_MS = 90_000;
/** Between two counts of the votes, for everybody. */
export const COUNT_MS = 10_000;
/** Zones around his town where a character starts to exist. */
const NEAR_HOME = 4;
/** Lowest that a first set can be tuned to without a beacon of lot D on it, and the line of the relays. */
export const FIRST_KHZ = 1010;
export const LINE_KHZ = 145_220;
const station = (band: RadioDef['band'], more: Partial<RadioDef>): RadioDef => ({ role: 'beacon', band, freq: [0, 1_000_000], txPower: 60, canTransmit: true, gain: 3, sensitivity: -120, idleW: 0, txW: 0, ...more });
/** What each one of the three sets of a relay is: for a first receiver, for who answers, and for the messages of everybody. */
const SETS = { crystal: station('crystal', { txPower: 60 }), vhf: station('vhf', { txPower: 44 }), lora: station('lora', { role: 'repeater', txPower: 22, sensitivity: -130 }) };

type Chapter = { key: string; state: ChapterState; openedAt?: number; voteUntil?: number; outcome?: string; /** The last one, while the ten cities hold: since when, and whether it has been through a storm */ held?: { since: number; storm: boolean } };
type Relay = { zone: number; at: Vec; tendedAt: number; vhf: number; crystal: number; lora: number };
/** Where a character lives while lot J has not put his city on the map. */
const TOWNS: Record<string, [lon: number, lat: number]> = {
  Bruxelles: [4.35, 50.85], Namur: [4.87, 50.46], København: [12.57, 55.68], Casablanca: [-7.59, 33.57], Dakar: [-17.44, 14.69], Tōkyō: [139.69, 35.69], 'Buenos Aires': [-58.38, -34.6], Oslo: [10.75, 59.91],
  Roma: [12.5, 41.9], Warszawa: [21.01, 52.23], Athína: [23.73, 37.98], London: [-0.13, 51.51], Lisboa: [-9.14, 38.72], Québec: [-71.21, 46.81], Wien: [16.37, 48.21], Liège: [5.57, 50.63],
};
const chapters = content.chapters.list.toSorted((a, b) => a.order - b.order);
/** Lot J may have storms among its events: the last link then has to hold through one. */
const storms = new Set(content.events.list.filter((e) => /storm/.test(e.key)).map((e) => e.key));

/** The map when it has cities, otherwise the last count announced: links that break are seen at once. Test mode has the last word. */
export type Cities = { now(): number; onChange(then: () => void): void };
export function linkedCities(ctx: ServerContext): Cities {
  let told = 0;
  let forced: number | undefined;
  const then: (() => void)[] = [];
  const changed = (): void => then.forEach((f) => f());
  ctx.events.on('city.linked', ({ total }) => {
    told = total;
    changed();
  });
  ctx.bus.on('story.cities', ({ total }) => {
    forced = total;
    changed();
  });
  ctx.replica('city').onChange(changed);
  return {
    now() {
      const map = [...ctx.replica('city').values()];
      return forced ?? (map.length ? map.filter((c) => c.connected).length : told);
    },
    onChange: (f) => void then.push(f),
  };
}

/** What outlives every player: the chapters, the vote, the relays of the Watchers and who speaks on them. */
export function storyService(ctx: ServerContext, cities: Cities): void {
  const now = (): number => ctx.clock.now();
  const radio = ctx.service('radio');
  let handle: ServiceHandle | undefined;
  let state = new Map<string, Chapter>();
  const relays = new Map<number, Relay>();
  const ears = new Map<number, { zone: number; until: number; wanted: Wanted[] }>();
  const spoke = new Map<number, { at: number; turn: number }>();
  let dirty = new Set<string>();
  let tended = new Set<number>();
  let homed = new Set<string>();
  let looked = 0;
  let countedAt = 0;

  // ---- Chapters -----------------------------------------------------------------------------------------------------------
  const show = ({ key, state: s, openedAt, outcome }: Chapter): void => handle?.publish('chapter', key, { key, state: s, ...(openedAt !== undefined && { openedAt }), ...(outcome && { outcome }) });
  function change(c: Chapter): void {
    state.set(c.key, c);
    dirty.add(c.key);
    show(c);
  }
  const tell = (key: string, name: string, value: string): void => void ctx.service('director').call('note', { text: { key, params: [{ key: name, value: { t: 'key', v: value } }] } }).catch(() => ctx.log('info', 'no chronicle to write in'));
  function open(def: ChapterDef): void {
    const before = chapters[chapters.indexOf(def) - 1];
    if (before && state.get(before.key)?.state !== 'done') change({ ...state.get(before.key)!, state: 'done' });
    // A question comes with its count: nobody sees one without the other.
    countedAt = 0;
    change({ key: def.key, state: 'open', openedAt: now(), ...(def.choice && { voteUntil: now() + def.choice.days * DAY_MS }) });
    if (before) tell('story.chronicle.opened', 'chapter', `chapter.${def.key}.name`);
  }
  function lookAtChapters(): void {
    const next = chapters.find((c) => (state.get(c.key)?.state ?? 'closed') === 'closed');
    const enough = next && cities.now() >= next.opens.citiesLinked;
    if (enough && !next.choice) return open(next);
    const last = next?.choice && (state.get(next.key) ?? { key: next.key, state: 'closed' as const });
    if (!last) return;
    // The last one is earned: the links hold for a whole day and night, through a storm when there are any.
    const before = last.held;
    const held = enough ? { since: before?.since ?? now(), storm: before?.storm || !storms.size || [...ctx.replica('worldEvent').values()].some((e) => storms.has(e.event) && e.startsAt <= now() && e.endsAt > now()) } : undefined;
    if (held?.storm && now() - held.since >= DAY_MS) return open(next);
    if (held?.since === before?.since && held?.storm === before?.storm) return;
    // Written down: the service may change process during the night.
    state.set(last.key, { key: last.key, state: 'closed', ...(held && { held }) });
    dirty.add(last.key);
  }
  /** Read each time from the tables: a station that is no more has no voice. */
  async function ballots(chapter: string): Promise<Ballot[]> {
    const { rows } = await ctx.db.query<{ node_id: string; option: string; at: string; zone_id: string }>('SELECT v.node_id, v.option, v.at, e.zone_id FROM story_votes v JOIN entities e ON e.id = v.node_id WHERE v.chapter = $1', [chapter]);
    return rows.map((r) => ({ node: Number(r.node_id), zone: Number(r.zone_id), option: r.option, at: Number(r.at) }));
  }
  async function count(): Promise<void> {
    const def = chapters.find((c) => c.choice && state.get(c.key)?.state === 'open');
    if (!def?.choice) return;
    const c = state.get(def.key)!;
    const counted = tally(await ballots(def.key));
    if (!handle || state.get(def.key)?.state !== 'open') return;
    const won = now() >= (c.voteUntil ?? 0) ? verdict(counted, def.choice.quorum) : undefined;
    handle.publish('storyVote', def.key, { chapter: def.key, until: Math.max(c.voteUntil ?? 0, now()), stations: counted.stations, shares: def.choice.options.map(({ key }) => ({ option: key, percent: counted.stations ? Math.round(((counted.shares.get(key) ?? 0) / counted.stations) * 100) : 0 })) });
    if (!won) return;
    change({ ...c, state: 'done', outcome: won });
    tell('story.chronicle.choice', 'option', `chapter.choice.${won}`);
    for (const r of relays.values()) declare(r);
  }

  // ---- Relays ----------------------------------------------------------------------------------------------------------------
  const dry = (r: Relay): boolean => now() - r.tendedAt > BATTERY_MS;
  const outcome = (): string | undefined => state.get('choice')?.outcome;
  function node(id: number, r: Relay, radioDef: RadioDef, freq: number, on: boolean, speaker?: string): RadioNodeSpec {
    const who = content.characters.get(speaker ?? 'odile')!;
    return { id, beacon: who.key, pos: { ...r.at, level: 0 }, height: 14, gain: radioDef.gain, radio: radioDef, callsign: who.callsign ?? who.key, freq, on, relay: radioDef.role === 'repeater', txPower: radioDef.txPower, power: { installation: id, chargeWh: 1, capacityWh: 1, load: { drawW: 0, supplyW: 1, solarW: 0, windW: 0 }, at: now() } };
  }
  function declare(r: Relay, speaker?: string): void {
    radio.cast('node.set', node(r.vhf, r, SETS.vhf, LINE_KHZ, true, speaker));
    radio.cast('node.set', node(r.crystal, r, SETS.crystal, FIRST_KHZ, !dry(r), speaker));
    // What they chose to keep: the boxes open, and pass on the messages of everybody.
    if (outcome() === 'keep') radio.cast('node.set', { ...node(r.lora, r, SETS.lora, content.structures.need('repeater').radio!.freq[0], !dry(r)), callsign: `N° ${r.zone % 1000}`, beacon: 'watch-relay' });
    handle?.publish('storyRelay', r.zone, { zone: r.zone, at: r.at, dry: dry(r) });
  }
  const nearest = (zone: number, within: number): Relay | undefined => {
    const o = zoneOrigin(zone);
    const here = { x: o.x + ZONE_TILES / 2, y: o.y + ZONE_TILES / 2 };
    return [...relays.values()].filter((r) => distance(r.at, here) <= within * ZONE_TILES).toSorted((a, b) => distance(a.at, here) - distance(b.at, here))[0];
  };
  const save = (db: Pick<typeof ctx.db, 'query'>, r: Relay): Promise<unknown> => db.query('INSERT INTO story_relays (zone_id, x, y, tended_at, vhf_node, crystal_node, lora_node) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (zone_id) DO UPDATE SET tended_at = $4', [r.zone, r.at.x, r.at.y, Math.round(r.tendedAt), r.vhf, r.crystal, r.lora]);
  /** The next one to speak, to whoever is there: what they wait for first, each in turn, then whatever is on somebody's mind. */
  function speak(r: Relay, t: number, first: boolean): boolean {
    const known = spoke.get(r.zone);
    if (!known && !first) return false;
    const last = known ?? { at: 0, turn: 0 };
    if (t - last.at < SPEAK_MS) return false;
    const around = [...ears.values()].filter((e) => e.until > t && distance(zoneOrigin(e.zone), zoneOrigin(r.zone)) <= EARSHOT * ZONE_TILES);
    if (!around.length) return false;
    const turn = last.turn + 1;
    spoke.set(r.zone, { at: t, turn });
    // At dusk, everybody: what they chose to relight.
    if (outcome() === 'relight' && !dry(r) && turn % 3 === 0 && isNight(t, r.at.x)) {
      say(r, 'odile', `air.everyone.${(Math.floor(turn / 3) % 3) + 1}`);
      return true;
    }
    const asked = around.flatMap((e) => e.wanted.slice(0, 2));
    const next = asked.length && turn % 4 ? asked[turn % asked.length]! : undefined;
    const names = Object.keys(AIR);
    const character = next?.character ?? names[(turn * 7 + r.zone) % names.length]!;
    ctx.bus.send('all', 'story.said', { zone: r.zone, character, ...(next?.story && { story: next.story }) });
    say(r, character, next?.story ? `story.${next.story}.air` : `air.${character}.${(turn % AIR[character]!) + 1}`);
    return true;
  }
  function say(r: Relay, character: string, key: string): void {
    declare(r, character);
    for (const id of [r.vhf, ...(dry(r) ? [] : [r.crystal])]) radio.cast('beacon.say', { node: id, text: { key, params: [] } });
  }

  // ---- Where they live ----------------------------------------------------------------------------------------------------------
  /** Chosen when somebody comes near his town: to draw sixteen towns at once would slow down the start of the game. */
  async function findHomes(zone: number): Promise<void> {
    const cities = new Map((await ctx.db.query<{ name: string; zone_id: string }>('SELECT name, zone_id FROM cities')).rows.map((r) => [r.name, r]));
    for (const c of content.characters.list) {
      if (homed.has(c.key) || !handle) continue;
      const city = cities.get(c.home.city);
      const middle: Vec | undefined = city ? zoneOrigin(Number(city.zone_id)) : TOWNS[c.home.city] && lonLatToTile({ lon: TOWNS[c.home.city]![0], lat: TOWNS[c.home.city]![1] });
      if (!middle || distance(middle, zoneOrigin(zone)) > NEAR_HOME * ZONE_TILES) continue;
      homed.add(c.key);
      const at = await choosePlace({ x: middle.x, y: middle.y, level: 0 }, { distance: [20, 500], prefer: [{ poi: c.home.poi ?? 'village' }, { ground: 'grass' }] }, ctx.rng, (z) => ctx.terrain.read(z, 0));
      if (!handle) return;
      await ctx.db.query('INSERT INTO story_homes (character, x, y, level) VALUES ($1, $2, $3, $4) ON CONFLICT (character) DO NOTHING', [c.key, at.x, at.y, at.level]);
      handle?.publish('storyHome', c.key, { character: c.key, at });
    }
  }

  // By mail, so that a service on the move gets it all the same: erased in the transaction that writes the batteries.
  ctx.onMail('story.tend', (_to, { at, dry: empty }) => {
    const r = [...relays.values()].filter((x) => distance(x.at, at) <= EARSHOT * ZONE_TILES).toSorted((a, b) => distance(a.at, at) - distance(b.at, at))[0];
    if (!r) return;
    r.tendedAt = empty ? now() - BATTERY_MS - 1 : now();
    tended.add(r.zone);
    declare(r);
  });

  ctx.defineService('story', {
    async start(h) {
      const [rows, boxes, homes] = await Promise.all([
        ctx.db.query<{ key: string; state: ChapterState; opened_at: string | null; vote_until: string | null; outcome: string | null; held_since: string | null; held_storm: boolean | null }>('SELECT * FROM story_chapters'),
        ctx.db.query<{ zone_id: string; x: number; y: number; tended_at: string; vhf_node: string; crystal_node: string; lora_node: string }>('SELECT * FROM story_relays'),
        ctx.db.query<{ character: string; x: number; y: number; level: number }>('SELECT * FROM story_homes'),
      ]);
      handle = h;
      state = new Map(rows.rows.map((r) => [r.key, { key: r.key, state: r.state, ...(r.opened_at !== null && { openedAt: Number(r.opened_at) }), ...(r.vote_until !== null && { voteUntil: Number(r.vote_until) }), ...(r.outcome !== null && { outcome: r.outcome }), ...(r.held_since !== null && { held: { since: Number(r.held_since), storm: r.held_storm === true } }) }]));
      h.reset('chapter', [...state.values()].map((c) => [c.key, { key: c.key, state: c.state, ...(c.openedAt !== undefined && { openedAt: c.openedAt }), ...(c.outcome && { outcome: c.outcome }) }] as const));
      h.reset('storyVote', []);
      h.reset('storyHome', homes.rows.map((r) => [r.character, { character: r.character, at: { x: r.x, y: r.y, level: r.level } }] as const));
      for (const r of boxes.rows) relays.set(Number(r.zone_id), { zone: Number(r.zone_id), at: { x: r.x, y: r.y }, tendedAt: Number(r.tended_at), vhf: Number(r.vhf_node), crystal: Number(r.crystal_node), lora: Number(r.lora_node) });
      h.reset('storyRelay', [...relays.values()].map((r) => [r.zone, { zone: r.zone, at: r.at, dry: dry(r) }] as const));
      for (const r of relays.values()) declare(r);
      homed = new Set(homes.rows.map((r) => r.character));
    },
    stop() {
      handle = undefined;
      for (const m of [state, relays, ears, spoke]) m.clear();
      dirty = new Set();
      tended = new Set();
      countedAt = 0;
    },
    tick() {
      // Real time for the pace, game time for what is said.
      const real = Date.now();
      if (real - looked < 1000) return;
      looked = real;
      const t = now();
      lookAtChapters();
      // The first line of a set makes the radio read the ground for miles around: one relay a second learns to speak. After that
      // it costs nothing, and all of them speak when they want.
      let first = true;
      for (const r of relays.values()) if (speak(r, t, first) && spoke.get(r.zone)!.turn === 1) first = false;
      for (const [id, e] of ears) if (e.until < t) ears.delete(id);
      if (real - countedAt >= COUNT_MS) {
        countedAt = real;
        void count().catch((e: Error) => ctx.log('warn', 'votes not counted', { error: e.message }));
      }
      for (const r of relays.values()) if (ctx.replica('storyRelay').get(r.zone)?.dry !== dry(r)) declare(r);
    },
    methods: {
      async vote({ chapter, option, node: station_, player }) {
        const def = content.chapters.get(chapter);
        if (!def?.choice?.options.some((o) => o.key === option) || state.get(chapter)?.state !== 'open') return false;
        const { rows } = await ctx.db.query<{ def: number; owner: string | null }>("SELECT def, comps->'build'->>'owner' AS owner FROM entities WHERE id = $1", [station_]);
        const held = rows[0] && content.structures.byId(rows[0].def)?.radio?.role;
        if (!held || held === 'beacon' || Number(rows[0]!.owner) !== player) return false;
        // Once cities are on the map, a station counts when it is part of their network.
        const towns = (await ctx.db.query<{ node_id: string }>('SELECT node_id FROM cities')).rows.map((r) => Number(r.node_id));
        if (towns.length && !(await radio.call('linked', { from: [station_], to: towns }))) return false;
        await ctx.db.query('INSERT INTO story_votes (chapter, node_id, player_id, option, at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (chapter, node_id) DO UPDATE SET option = $4, player_id = $3', [chapter, station_, player, option, Math.round(now())]);
        // Counted by the clock of the service, with those of everybody: a voice costs one line, whoever listens.
        return true;
      },
      near: ({ zone }) => findHomes(zone),
      async forget({ player }) {
        ears.delete(player);
        for (const table of ['story_notes', 'story_fragments', 'story_votes']) await ctx.db.query(`DELETE FROM ${table} WHERE player_id = $1`, [player]);
      },
      async relay({ zone, at }) {
        const known = nearest(zone, 3);
        if (known) return known.at;
        const r: Relay = { zone: zoneIdAt(at.x, at.y), at: { x: at.x, y: at.y }, tendedAt: now(), vhf: ctx.newId(), crystal: ctx.newId(), lora: ctx.newId() };
        relays.set(r.zone, r);
        await save(ctx.db, r);
        declare(r);
        return r.at;
      },
      listen({ zone, player, wanted }) {
        ears.set(player, { zone, until: now() + LISTENED_MS, wanted });
      },
    },
    persist: {
      copy() {
        const copy = { chapters: [...dirty].map((k) => state.get(k)!), relays: [...tended].flatMap((z) => relays.get(z) ?? []).map((r) => ({ ...r })) };
        dirty = new Set();
        tended = new Set();
        return copy.chapters.length || copy.relays.length ? copy : undefined;
      },
      async write(tx, copy: { chapters: Chapter[]; relays: Relay[] }) {
        for (const r of copy.relays) await save(tx, r);
        for (const c of copy.chapters) await tx.query('INSERT INTO story_chapters (key, state, opened_at, vote_until, outcome, held_since, held_storm) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (key) DO UPDATE SET state = $2, opened_at = $3, vote_until = $4, outcome = $5, held_since = $6, held_storm = $7', [c.key, c.state, c.openedAt === undefined ? null : Math.round(c.openedAt), c.voteUntil === undefined ? null : Math.round(c.voteUntil), c.outcome ?? null, c.held ? Math.round(c.held.since) : null, c.held?.storm ?? null]);
      },
    },
  });
}
