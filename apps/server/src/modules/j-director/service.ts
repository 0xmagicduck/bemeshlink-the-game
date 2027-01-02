import { content } from '@bml/content';
import { NEEDS, STATIONS } from '@bml/content/j-director/cities';
import { DAY_MS, SEASON_MS, type I18nText, type ItemStack, type Pos, type Replicas, type Vec, distance, hash, lonLatToTile, regionOf, seasonAt, weatherAt, zoneIdAt } from '@bml/shared';
import { LORA_KHZ } from '@bml/shared/rules/d-radio/lora';
import { metresBetween } from '@bml/shared/rules/d-radio/waves';
import { EVENT_TILES, REGIONS, REGION_TILES } from '@bml/shared/rules/j-director/index';
import type { ServerContext, ServiceHandle } from '../../core/api.ts';
import { textOf } from '../../core/core.ts';
import { createBoards } from './boards.ts';
import { type Fact, FORCES, type Force, type Push, type Region, STEP_MS, around, pressure, regionAt, settle, shown, step } from './world.ts';

declare module '@bml/shared/registry' {
  interface DirectorMethods {
    /** Test mode: what the days would bring, now. */
    'director.test': [{ what: string; args: string[]; at: Vec }, void];
  }
  interface Replicas {
    /** A station, for the process that holds its zone. `done`: what it has received, in the order of `NEEDS`. */
    'j-director.station': { city: number; on: boolean; done: number[]; /** Neighbours it has a way to. Not all of its network: those its board shows */ linked: number[] };
    /** Dust over a region: share of the sun it hides. Kept for a season once it is over, for whoever counts later what panels gave. */
    'j-director.veil': Pick<Replicas['worldEvent'], 'startsAt' | 'endsAt' | 'zone' | 'radius'> & { loss: number };
  }
  interface Mail {
    /** To the director: what somebody brought to a station where he stands. */
    'director.supply': { city: number; need: number; stack: ItemStack; at: Pos };
  }
}

type City = { id: number; name: string; pos: Vec; zone: number; region: number; node: number; voice: number; done: number[]; repaired?: number; connected?: number; linked: number[]; /** Checks missed in a row */ missed: number; spoke: number; sent: number };
type Spell = Replicas['worldEvent'] & { /** Who held the region when they came */ data: { told?: boolean; /** Kept for its dates */ over?: boolean } };
type Note = { id: number; at: number; text: I18nText; region?: number; wide: boolean };
type State = { at: number; regions: [number, Region][] };

const HOUR_MS = DAY_MS / 24;
/** What a world asleep for weeks catches up on at most: after two months, one day more changes nothing. */
const CATCH_UP = 240;
/** Real time between two looks at the network, one city each time. */
const LOOK_MS = 5000;
/** A link that drops for one look is a shower of rain. */
const MISSES = 3;
/** Its voice, like the other stations of the band; its packets, rare: everybody shares that channel. */
const VOICE_MS = 90_000;
const PACKET_MS = DAY_MS / 4;
/** Nearest towns of a station, those of its board: see `neighbours`. */
export const NEIGHBOURS = 7;
/**
 * The voice comes from the top of the mast and carries far. The mesh set is an old one with a wire at the window: it needs
 * somebody's relay within a few kilometres, or two stations would answer each other without anyone in between.
 */
const MAST_M = 24;
const MESH = { height: 6, gain: 0, txPower: 7 };
/** One event for a region every five days, and one for everybody every twenty-one. */
const REGION_CHANCE = 1 / 20;
const WORLD_CHANCE = 1 / 84;
/** A region nobody has seen for so long is left to itself. */
const FORGET_MS = 30 * DAY_MS;
/** Kept in memory, for the voices of the stations. */
const RECENT = 200;
/** Read again at the start: the last page of every board. */
const PINNED = 2000;
/** Strength of an event, out of 255. */
const POWER = [170, 255] as const;
/** Degrees without which a frost or a heatwave is not one: see `bites`. */
const FROST = 0;
const HEAT = 28;
const MARCH: Record<string, Force> = { 'march-drifters': 'drifters', 'march-mutes': 'mutes', 'march-machine': 'machine' };

/** Nine squares around: what people of a town call "around here". */
export const nearby = (region: number): number[] => [region, ...around(region), ...[-1, 1].flatMap((dy) => [-1, 1].map((dx) => regionAt((region % REGIONS) + dx, Math.floor(region / REGIONS) + dy)))];
export const CITIES: readonly (Pick<City, 'id' | 'name' | 'pos' | 'zone' | 'region'>)[] = STATIONS.map(([name, lat, lon], i) => {
  const at = lonLatToTile({ lon, lat });
  const pos = { x: Math.floor(at.x), y: Math.floor(at.y) };
  const zone = zoneIdAt(pos.x, pos.y);
  return { id: i + 1, name, pos, zone, region: regionOf(zone) };
});
const middle = (region: number): Vec => ({ x: ((region % REGIONS) + 0.5) * REGION_TILES, y: (Math.floor(region / REGIONS) + 0.5) * REGION_TILES });
export const nearest = (to: Vec): (typeof CITIES)[number] => CITIES.reduce((a, b) => (distance(b.pos, to) < distance(a.pos, to) ? b : a));
/** Regions that live without anybody: those of the towns, and around. */
const ALIVE = new Set(CITIES.flatMap((c) => nearby(c.region)));
/** The town a region is called after. None: nobody is there to tell. */
const NAMED = new Map(CITIES.map((c) => [c.region, nearest(middle(c.region)).name]));
/** Towns whose board tells the news of a region. */
const READERS = new Map([...ALIVE].map((id) => [id, CITIES.filter((c) => nearby(c.region).includes(id)).map((c) => c.id)]));
/** Towns from the closest to the farthest. */
export const closest = (to: { id: number; pos: Vec }): (typeof CITIES)[number][] => CITIES.filter((c) => c.id !== to.id).toSorted((a, b) => metresBetween(a.pos, to.pos) - metresBetween(b.pos, to.pos));

const first = new Map(CITIES.map((c) => [c.id, new Set(closest(c).slice(0, NEIGHBOURS).map((o) => o.id))]));
/** Towns a station looks for a way to. Mutual: a town alone by the sea is not among the nearest of its nearest, and one would call the other lost. */
export const neighbours = (c: { id: number; pos: Vec }): (typeof CITIES)[number][] => closest(c).filter((o) => first.get(c.id)!.has(o.id) || first.get(o.id)!.has(c.id));

/** Would it be felt there in the day to come, even at its weakest? No river bears anybody in Dakar. */
export function bites(event: 'cold-snap' | 'heat-wave', t: number, { x, y }: Vec): boolean {
  const day = Array.from({ length: 12 }, (_, n) => weatherAt(t + (n * DAY_MS) / 12, x, y).celsius);
  const change = (content.events.need(event).effects.celsius! * POWER[0]) / 255;
  return event === 'cold-snap' ? Math.min(...day) + change < FROST : Math.max(...day) + change >= HEAT;
}

export function directorService(ctx: ServerContext): void {
  let handle!: ServiceHandle;
  let cities = new Map<number, City>();
  let regions = new Map<number, Region>();
  let spells = new Map<number, Spell>();
  /** Events that are over and that somebody may still have to count: see `j-director.veil`. */
  let past = new Map<number, Spell>();
  let recent: Note[] = [];
  let at = 0;
  let looked = 0;
  let turn = 0;
  let busy = false;
  let running = false;
  const dirty = { cities: new Set<number>(), spells: new Set<number>(), notes: [] as Note[], state: false };
  /** Last published, so that what does not move costs nothing. */
  let told = new Map<number, string>();
  let boards = createBoards(READERS, ctx.rng);
  const now = (): number => ctx.clock.now();
  const radio = ctx.service('radio');

  // ---- What is told --------------------------------------------------------------------------------------------------
  /** What the whole network reads is always written. Around a town, one would rather write nothing than the same thing again. */
  function note(key: string, params: Parameters<typeof textOf>[1], where: { region?: number; wide?: boolean }): void {
    const text = boards.choose(key, where, where.wide);
    if (text) push(textOf(text, params), where);
  }
  function push(text: I18nText, { region, wide = false }: { region?: number; wide?: boolean } = {}): void {
    const entry: Note = { id: ctx.newId(), at: now(), text, wide, ...(region !== undefined && { region }) };
    dirty.notes.push(entry);
    boards.pin(text.key, { ...(region !== undefined && { region }), wide });
    recent = [...recent, entry].slice(-RECENT);
  }
  function tell(f: Fact): void {
    const city = NAMED.get(f.region);
    if (city) note(`chronicle.${f.kind}${'force' in f ? `.${f.force}` : ''}`, { city }, { region: f.region });
  }

  // ---- Regions -------------------------------------------------------------------------------------------------------
  const region = (id: number): Region => {
    let r = regions.get(id);
    if (!r) regions.set(id, (r = settle(ctx.rng, now())));
    return r;
  };
  const onNow = (s: Spell, t: number): boolean => s.startsAt <= t && t < s.endsAt;
  const marching = (id: number, t: number): boolean => [...spells.values()].some((s) => MARCH[s.event] && onNow(s, t) && regionOf(s.zone!) === id);
  function publish(id: number): void {
    const r = regions.get(id);
    const view = r && shown(r, marching(id, now()));
    const key = JSON.stringify(view);
    if (told.get(id) === key) return;
    if (view) told.set(id, key);
    else told.delete(id);
    handle.publish('region', id, view);
  }
  function advance(t: number): void {
    const push = new Map<number, Push>();
    for (const s of spells.values()) if (s.zone !== undefined && onNow(s, t)) push.set(regionOf(s.zone), { ...(MARCH[s.event] && { march: MARCH[s.event]! }), good: s.event === 'good-season' });
    for (const c of cities.values()) if (c.connected !== undefined) push.set(c.region, { ...push.get(c.region), linked: true });
    const facts = step(regions, ctx.rng, (id) => ({ ...push.get(id), winter: seasonAt(t, middle(id).y) === 'winter' }));
    for (const f of facts) tell(f);
    for (const [id, r] of regions) if (!ALIVE.has(id) && t - r.seen > FORGET_MS) regions.delete(id);
    dirty.state = true;
  }

  // ---- Events -------------------------------------------------------------------------------------------------------
  function start(event: string, where: number | undefined, from: number, hours?: number): Spell {
    const def = content.events.need(event);
    const startsAt = Math.round(from);
    const s: Spell = {
      id: ctx.newId(), event, startsAt, endsAt: startsAt + Math.round((hours ?? ctx.rng.int(...def.hours)) * HOUR_MS), power: ctx.rng.int(...POWER), radius: where === undefined ? 0 : EVENT_TILES, data: {},
      ...(where !== undefined && { zone: zoneIdAt(middle(where).x, middle(where).y) }),
    };
    spells.set(s.id, s);
    save(s);
    return s;
  }
  const publicly = ({ data: _data, ...view }: Spell): Replicas['worldEvent'] => view;
  const dust = (s: Spell): number => ((content.events.get(s.event)?.effects.powerLoss ?? 0) * s.power) / 255;
  const veil = (s: Spell): Replicas['j-director.veil'] => ({ startsAt: s.startsAt, endsAt: s.endsAt, radius: s.radius, loss: dust(s), ...(s.zone !== undefined && { zone: s.zone }) });
  function save(s: Spell): void {
    dirty.spells.add(s.id);
    handle.publish('worldEvent', s.id, publicly(s));
    if (dust(s)) handle.publish('j-director.veil', s.id, veil(s));
  }
  function draw(t: number): void {
    const soon = (): number => t + ctx.rng.int(2, 4) * HOUR_MS;
    if (![...spells.values()].some((s) => s.zone === undefined) && ctx.rng.chance(WORLD_CHANCE)) start('solar-storm', undefined, soon());
    const taken = new Set([...spells.values()].flatMap((s) => (s.zone === undefined ? [] : [regionOf(s.zone)])));
    for (const [id, r] of regions) {
      if (taken.has(id) || !(NAMED.has(id) || t - r.seen < 4 * DAY_MS) || !ctx.rng.chance(REGION_CHANCE)) continue;
      const season = seasonAt(t, middle(id).y);
      const weights: Record<string, number> = {
        blackout: 1.2, 'good-season': season === 'winter' ? 0 : 1.2,
        'cold-snap': bites('cold-snap', t, middle(id)) ? { spring: 0.6, summer: 0, autumn: 1, winter: 1.6 }[season] : 0,
        'heat-wave': bites('heat-wave', t, middle(id)) ? { spring: 0.6, summer: 1.6, autumn: 0.3, winter: 0 }[season] : 0,
        ...Object.fromEntries(Object.entries(MARCH).map(([key, f]) => [key, pressure(regions, id, f)])),
      };
      start(ctx.rng.weighted(weights)!, id, soon());
    }
  }
  function turnPages(t: number): void {
    for (const s of past.values()) if (t - s.endsAt > SEASON_MS) {
      past.delete(s.id);
      dirty.spells.add(s.id);
      handle.publish('j-director.veil', s.id, undefined);
    }
    for (const s of spells.values()) {
      const where = s.zone === undefined ? undefined : regionOf(s.zone);
      const city = where === undefined ? undefined : NAMED.get(where);
      if (!s.data.told && t >= s.startsAt) {
        s.data.told = true;
        save(s);
        if (where === undefined || city) note(`chronicle.event.${s.event}`, city ? { city } : {}, where === undefined ? { wide: true } : { region: where });
        if (where !== undefined) publish(where);
      }
      if (t < s.endsAt) continue;
      spells.delete(s.id);
      if (dust(s)) {
        s.data.over = true;
        past.set(s.id, s);
      }
      dirty.spells.add(s.id);
      handle.publish('worldEvent', s.id, undefined);
      if (where === undefined) continue;
      const force = MARCH[s.event];
      if (force && city) note(`chronicle.after.${regions.get(where)?.held === force ? 'stayed' : 'gone'}.${force}`, { city }, { region: where });
      publish(where);
    }
  }

  // ---- Cities -------------------------------------------------------------------------------------------------------
  const view = (c: City): Replicas['j-director.station'] => ({ city: c.id, on: c.repaired !== undefined, done: [...c.done], linked: c.linked });
  function saveCity(c: City): void {
    dirty.cities.add(c.id);
    handle.publish('j-director.station', c.id, view(c));
    handle.publish('city', c.id, { id: c.id, connected: c.connected !== undefined });
  }
  function declare(c: City): void {
    const power = { installation: c.node, chargeWh: 0, capacityWh: 0, load: { drawW: 0, supplyW: 0, solarW: 0, windW: 0 }, at: now() };
    const common = { beacon: `city:${c.id}`, pos: { ...c.pos, level: 0 }, callsign: c.name, on: c.repaired !== undefined, power };
    const [mesh, voice] = [content.structures.need('ridge-repeater').radio!, content.structures.need('vhf-base').radio!];
    radio.cast('node.set', { ...common, ...MESH, id: c.node, radio: mesh, freq: LORA_KHZ, relay: true });
    // Between those of the other stations, which are 50 kHz apart.
    radio.cast('node.set', { ...common, id: c.voice, height: MAST_M, gain: voice.gain, radio: voice, freq: 144_175 + 50 * (c.id % 36), relay: false });
  }
  function repair(c: City): void {
    c.repaired = now();
    c.spoke = 0;
    saveCity(c);
    declare(c);
    note('chronicle.city.repaired', { city: c.name }, { region: c.region, wide: true });
  }
  function link(c: City, others: City[]): void {
    if (!others.length) {
      if (c.connected === undefined || ++c.missed < MISSES) return;
      delete c.connected;
      c.linked = [];
      note('chronicle.city.lost', { city: c.name }, { region: c.region, wide: true });
      return saveCity(c);
    }
    c.missed = 0;
    const ids = others.map((o) => o.id);
    if (c.connected !== undefined && ids.join() === c.linked.join()) return;
    c.linked = ids;
    const fresh = c.connected === undefined;
    c.connected ??= now();
    saveCity(c);
    if (!fresh) return;
    const [other] = others as [City];
    note('chronicle.city.linked', { city: c.name, other: other.name, n: [...cities.values()].filter((x) => x.connected !== undefined || x === other).length }, { region: c.region, wide: true });
    // Both have just joined: one sheet tells it.
    if (other.connected !== undefined) return;
    Object.assign(other, { connected: now(), linked: [c.id], missed: 0 });
    saveCity(other);
  }
  /** One city at a time, in turn: looking for a path may cross the whole network. */
  async function look(): Promise<void> {
    const lit = [...cities.values()].filter((c) => c.repaired !== undefined);
    const c = lit[turn++ % lit.length];
    if (!c) return;
    declare(c);
    const found: City[] = [];
    for (const { id } of neighbours(c)) {
      const o = cities.get(id)!;
      if (o.repaired !== undefined && (await radio.call('linked', { from: [c.node], to: [o.node] }))) found.push(o);
      // Stopped, or started again with other objects, during the wait.
      if (!running || cities.get(c.id) !== c) return;
    }
    link(c, found);
  }
  /** What a station says: what is coming, what has happened, or that it is there. */
  function line(c: City): I18nText {
    const around = new Set(nearby(c.region));
    const t = now();
    const coming = [...spells.values()].find((s) => s.startsAt > t && (s.zone === undefined || around.has(regionOf(s.zone))));
    const n = Math.floor(t / VOICE_MS) + c.id;
    if (coming && n % 2) return textOf(`city.air.soon.${coming.event}`, { city: c.name, hours: Math.max(Math.ceil((coming.startsAt - t) / HOUR_MS), 2) });
    const news = recent.filter((e) => t - e.at < 2 * DAY_MS && ((e.region !== undefined && around.has(e.region)) || (e.wide && c.connected !== undefined)));
    return news.length && n % 3 ? news[hash(c.id, n) % news.length]!.text : textOf(`city.air.idle.${(hash(n, c.id) % 4) + 1}`, { city: c.name });
  }
  function speak(t: number): void {
    for (const c of cities.values()) {
      if (c.repaired === undefined) continue;
      if (t - c.spoke >= VOICE_MS) {
        // Spread: they do not all speak at once after a restart.
        c.spoke = c.spoke ? t : t - ctx.rng.int(0, VOICE_MS);
        radio.cast('beacon.say', { node: c.voice, text: line(c) });
      }
      if (t - c.sent >= PACKET_MS) {
        if (c.sent) radio.cast('beacon.say', { node: c.node, text: line(c) });
        c.sent = c.sent ? t : t - ctx.rng.int(0, PACKET_MS);
      }
    }
  }
  ctx.onMail('director.supply', (_to, { city, need, stack, at: where }) => {
    const c = cities.get(city);
    const [, total] = NEEDS[need]!;
    const used = c && c.repaired === undefined ? Math.min(stack.qty, total - c.done[need]!) : 0;
    // Somebody else brought the last one in the meantime: it is at their feet.
    if (used < stack.qty) ctx.mail({ zone: zoneIdAt(where.x, where.y) }, 'spill', { at: where, stacks: [{ ...stack, qty: stack.qty - used }] });
    if (!c || !used) return;
    c.done[need]! += used;
    if (NEEDS.every(([, n], i) => c.done[i]! >= n)) repair(c);
    else saveCity(c);
  });

  // ---- Service -------------------------------------------------------------------------------------------------------
  const clear = (): void => {
    [cities, regions, spells, past, told, recent, at, looked, turn] = [new Map(), new Map(), new Map(), new Map(), new Map(), [], 0, 0, 0];
    Object.assign(dirty, { cities: new Set(), spells: new Set(), notes: [], state: false });
    boards = createBoards(READERS, ctx.rng);
    running = false;
  };
  clear();
  type Id = string | number;
  async function load(): Promise<void> {
    clear();
    const all = async <T>(sql: string): Promise<T[]> => (await ctx.db.query(sql)).rows as T[];
    const saved = new Map((await all<{ id: Id; node_id: Id; voice_id: Id; connected_at: Id | null; repaired_at: Id | null; needs: number[]; linked: number[] }>('SELECT * FROM cities')).map((r) => [Number(r.id), r]));
    for (const c of CITIES) {
      const r = saved.get(c.id);
      cities.set(c.id, {
        ...c, node: r ? Number(r.node_id) : ctx.newId(), voice: r ? Number(r.voice_id) : ctx.newId(), done: NEEDS.map((_, i) => r?.needs[i] ?? 0), linked: r?.linked ?? [], missed: 0, spoke: 0, sent: 0,
        ...(r?.repaired_at && { repaired: Number(r.repaired_at) }), ...(r?.connected_at && { connected: Number(r.connected_at) }),
      });
      if (!r) dirty.cities.add(c.id);
    }
    for (const r of await all<{ id: Id; event: string; starts_at: Id; ends_at: Id; power: number; zone_id: Id | null; radius: number; data: Spell['data'] }>('SELECT * FROM world_events')) {
      if (content.events.get(r.event)) (r.data.over ? past : spells).set(Number(r.id), { id: Number(r.id), event: r.event, startsAt: Number(r.starts_at), endsAt: Number(r.ends_at), power: r.power, radius: r.radius, data: r.data, ...(r.zone_id !== null && { zone: Number(r.zone_id) }) });
    }
    const pinned = (await all<{ id: Id; at: Id; text: I18nText; region: number | null; wide: boolean }>(`SELECT * FROM chronicle ORDER BY at DESC, id DESC LIMIT ${PINNED}`)).map((r) => ({ id: Number(r.id), at: Number(r.at), text: r.text, wide: r.wide, ...(r.region !== null && { region: r.region }) })).toReversed();
    for (const { text, ...where } of pinned) boards.pin(text.key, where);
    recent = pinned.slice(-RECENT);
    const state = (await all<{ value: State }>("SELECT value FROM world_state WHERE key = 'j-director'"))[0]?.value;
    for (const [id, r] of state?.regions ?? []) regions.set(id, r);
    for (const id of ALIVE) region(id);
    at = Math.max(state?.at ?? now(), now() - CATCH_UP * STEP_MS);
    dirty.state ||= !state;
  }
  ctx.defineService('director', {
    async start(h) {
      handle = h;
      await load();
      running = true;
      handle.reset('worldEvent', [...spells].map(([id, s]) => [id, publicly(s)]));
      handle.reset('j-director.veil', [...spells.values(), ...past.values()].filter(dust).map((s) => [s.id, veil(s)]));
      handle.reset('region', [...regions].map(([id, r]) => [id, shown(r, marching(id, now()))]));
      for (const [id, r] of regions) told.set(id, JSON.stringify(shown(r, marching(id, now()))));
      handle.reset('city', [...cities.values()].map((c) => [c.id, { id: c.id, connected: c.connected !== undefined }]));
      handle.reset('j-director.station', [...cities.values()].map((c) => [c.id, view(c)]));
    },
    stop: clear,
    tick(t) {
      // A few steps at a time, when the clock is ahead: the others keep their turn.
      for (let n = 0; n < 4 && at + STEP_MS <= t; n++) {
        at += STEP_MS;
        advance(at);
        // What would have begun during an absence has been and gone.
        if (t - at < STEP_MS) draw(t);
        for (const id of [...told.keys(), ...regions.keys()]) publish(id);
      }
      turnPages(t);
      speak(t);
      if (busy || performance.now() - looked < LOOK_MS) return;
      [busy, looked] = [true, performance.now()];
      void look().catch((e: Error) => ctx.log('warn', 'the network was not read', { error: e.message })).finally(() => void (busy = false));
    },
    methods: {
      note: ({ text }) => push(text, { wide: true }),
      report({ zone, counts }) {
        const id = regionOf(zone);
        const r = region(id);
        r.seen = now();
        for (const [key, n] of Object.entries(counts)) {
          const [what, name = ''] = key.split(':');
          if (what === 'gathered' || what === 'mined') r.got.gathered += n;
          const mob = what === 'killed' ? content.mobs.get(name) : undefined;
          if (mob) {
            const force = FORCES.find((f) => f === mob.faction);
            if (force) r.got[force] = (r.got[force] ?? 0) + n;
            else r.got.hunted += n;
          }
        }
        dirty.state = true;
      },
      forget: () => undefined,
      'director.test'({ what, args: [a = '', b], at: where }) {
        if (!ctx.config.testMode) return;
        const here = regionOf(zoneIdAt(where.x, where.y));
        if (what === 'event') start(a, content.events.need(a).scope === 'world' ? undefined : here, now() + Number(b ?? 0));
        if (what === 'end') for (const s of spells.values()) if (s.event === a) {
          s.endsAt = now();
          save(s);
        }
        if (what === 'repair') repair(cities.get(nearest(where).id)!);
        if (what === 'hold') {
          const r = region(here);
          for (const f of FORCES) r.force[f] = f === a ? 1 : 0.02;
        }
        // Runs the world ahead: `days` of it.
        if (what === 'days') for (let n = 0; n < Number(a) * 4; n++) advance(at);
        for (const id of regions.keys()) publish(id);
      },
    },
    persist: {
      copy() {
        if (!running || (!dirty.cities.size && !dirty.spells.size && !dirty.notes.length && !dirty.state)) return undefined;
        const copy = {
          cities: [...dirty.cities].map((id) => structuredClone(cities.get(id)!)), spells: [...dirty.spells].map((id) => [id, structuredClone(spells.get(id) ?? past.get(id))] as const), notes: dirty.notes,
          ...(dirty.state && { state: JSON.stringify({ at, regions: [...regions] } satisfies State) }),
        };
        Object.assign(dirty, { cities: new Set(), spells: new Set(), notes: [], state: false });
        return copy;
      },
      async write(tx, copy: { cities: City[]; spells: (readonly [number, Spell | undefined])[]; notes: Note[]; state?: string }) {
        for (const c of copy.cities) {
          await tx.query(
            `INSERT INTO cities (id, name, zone_id, node_id, voice_id, repaired_at, connected_at, needs, linked) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
             ON CONFLICT (id) DO UPDATE SET name = $2, zone_id = $3, repaired_at = $6, connected_at = $7, needs = $8, linked = $9`,
            [c.id, c.name, c.zone, c.node, c.voice, c.repaired ?? null, c.connected ?? null, JSON.stringify(c.done), JSON.stringify(c.linked)],
          );
        }
        for (const [id, s] of copy.spells) {
          if (!s) await tx.query('DELETE FROM world_events WHERE id = $1', [id]);
          else await tx.query('INSERT INTO world_events (id, event, starts_at, ends_at, power, zone_id, radius, data) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO UPDATE SET ends_at = $4, data = $8', [id, s.event, s.startsAt, s.endsAt, s.power, s.zone ?? null, s.radius, JSON.stringify(s.data)]);
        }
        for (const n of copy.notes) await tx.query('INSERT INTO chronicle (id, at, text, region, wide) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING', [n.id, n.at, JSON.stringify(n.text), n.region ?? null, n.wide]);
        if (copy.state) await tx.query("INSERT INTO world_state (key, value) VALUES ('j-director', $1) ON CONFLICT (key) DO UPDATE SET value = $1", [copy.state]);
      },
    },
  });
}
