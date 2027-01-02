import { content } from '@bml/content';
import { INDOORS } from '@bml/content/e-content/sources';
import { NEEDS } from '@bml/content/j-director/cities';
import { DAY_MS, type ObjectDef, type Pos, type Replicas, SEASON_MS, type ServerMessages, type Vec, ZONE_TILES, distance, footprint, haze, reaches, regionOf, tileKey, tileOf, zoneIdAt, zoneOrigin } from '@bml/shared';
import { covers } from '@bml/shared/rules/j-director/index';
import type { Entity, Player, ServerModule, Zone } from '../../core/api.ts';
import { REACH } from '../../core/inventory.ts';
import { rollLoot } from '../a-world/index.ts';
import { PAGE } from './boards.ts';
import { CITIES, NEIGHBOURS, neighbours, directorService, nearby, nearest } from './service.ts';

declare module '@bml/shared/registry' {
  interface Effects {
    /** Test mode: tells the director where the player who asks stands. */
    'director.test': { what: string; args: string[] };
    /** To a building outside this process: its owner is beside it, on this side of the border. */
    'director.visited': { by: number };
  }
}

type ZoneData = {
  /** What was gathered: tile, then ground and object that stood there, and when it comes back. */
  gone: Record<string, [ground: number, object: number, due: number]>;
  /** Number of the season its crates were filled for. */
  season?: number;
  /** Stations already put up here. */
  stations?: number[];
};
/** Events he has been told of, and their end. It follows him from one process to the next, or nobody would tell him he has walked out of one. */
type PlayerData = { felt: Record<string, number> };
type StructureData = { /** Last time its owner was near */ kept: number; city?: number };

/** What opens elsewhere after this, once it is exhausted: ore, dead wood, what lies about outdoors. The rest comes back where it stood, with the season. */
const MOVES = new Set(['mining', 'woodcutting', 'foraging']);
const MOVE_DAYS = 6;
/** Between two tries, when the place is taken or none is found. */
const RETRY_MS = DAY_MS / 8;
/** Nothing grows, falls or opens under the eyes of somebody. */
const UNSEEN = 20;
/** Spots remembered in a zone: beyond, the oldest come back first, seen or not. */
const KEPT = 6000;
/** Real time. */
const WORK_MS = 3000;
const REPORT_MS = 30_000;
const DECAY_MS = 60_000;
/** An owner who passes at this distance looks after what he built. */
const CARE = 48;
/** The date of his last visit is written again after this long only: a base would otherwise be saved whole every minute. */
const VISIT_MS = DAY_MS;
/** From the first crack to the ground, as a share of the time it had held. */
const RUIN = 0.5;
/** Nobody builds across a street while there is a square next to it. */
const STREET = new Set(['asphalt', 'track', 'rails', 'ballast']);
/** Tiles kept free around the middle of a square. */
const SQUARE = 12;
const STATION = content.structures.need('city-station');
const CRATE = content.structures.get('forgotten-crate')?.id;

/** A world that goes on by itself: what the zones do, and what they tell the director. */
export const module: ServerModule = {
  setup(ctx) {
    directorService(ctx);
    const director = ctx.service('director');
    const now = (): number => ctx.clock.now();
    const data = (zone: Zone): ZoneData => ctx.zones.data<ZoneData>(zone, () => ({ gone: {} }));
    const own = (e: Entity): StructureData => ctx.data<StructureData>(e, () => ({ kept: now() }));
    const level = (zone: number): Pick<Replicas['region'], 'resources'> => ctx.replica('region').get(regionOf(zone)) ?? { resources: 1 };
    const loaded = new Map<number, Zone>();
    ctx.zones.onLoad((zone) => void loaded.set(zone.id, zone));
    ctx.zones.onUnload((zone) => void loaded.delete(zone.id));
    const counts = new Map<number, Record<string, number>>();
    const reading = new Map<number, number>();
    ctx.onReset(() => [loaded, counts, reading].forEach((m) => m.clear()));

    // ---- What people take ------------------------------------------------------------------------------------------------
    function count(at: Vec, key: string): void {
      const zone = zoneIdAt(at.x, at.y);
      const c = counts.get(zone) ?? {};
      c[key] = (c[key] ?? 0) + 1;
      counts.set(zone, c);
    }
    const moves = ({ key, gather }: ObjectDef): boolean => !!gather && MOVES.has(gather.skill) && !INDOORS.has(key);
    // Deaths are not counted here: lot H sends its own with `report`.
    ctx.events.on('object.gathered', ({ object, at }) => {
      count(at, `gathered:${object}`);
      const def = content.objects.get(object);
      const zone = loaded.get(zoneIdAt(at.x, at.y));
      const [x, y] = [Math.floor(at.x), Math.floor(at.y)];
      const tile = ctx.tiles.get(x, y, at.level);
      // What grows again by itself is brought back by lot G, and veins under the ground by lot P.
      if (!def?.gather || def.gather.regrowMinutes !== undefined || !zone || !tile || at.level < 0) return;
      // One piece of it: the rest still stands.
      if (tile.object === def.id) return;
      const d = data(zone);
      const key = String(tileKey(x, y, at.level));
      delete d.gone[key];
      d.gone[key] = [tile.ground, def.id, now() + (moves(def) ? MOVE_DAYS * DAY_MS : SEASON_MS) / level(zone.id).resources];
      const keys = Object.keys(d.gone);
      if (keys.length > KEPT) back(d, keys.reduce((a, b) => (d.gone[b]![2] < d.gone[a]![2] ? b : a)), true);
      ctx.touch(zone);
    });

    const alone = (at: Pos): boolean => !ctx.entities.near({ x: at.x + 0.5, y: at.y + 0.5, level: at.level }, UNSEEN, 'player').length;
    const free = ({ x, y, level: l }: Pos): boolean => !ctx.tiles.blocked(x, y, l) && !ctx.entities.structuresAt(x, y, l).length && !ctx.entities.near({ x: x + 0.5, y: y + 0.5, level: l }, 1.5).length;
    /** One thing comes back, here or elsewhere, unless somebody made something of the place. Nobody must be looking. */
    function back(d: ZoneData, key: string, force = false): void {
      const at = tileOf(Number(key));
      const [ground, object] = d.gone[key]!;
      const tile = ctx.tiles.get(at.x, at.y, at.level);
      // That level sleeps.
      if (!tile) return;
      if (!force && !alone(at)) return;
      delete d.gone[key];
      const def = content.objects.byId(object);
      if (!def || tile.object === object) return;
      if (moves(def)) {
        const to = elsewhere(at, ground);
        if (to) ctx.tiles.set({ ...to, object });
        else d.gone[key] = [ground, object, now() + RETRY_MS];
        return;
      }
      const left = def.gather?.leaves ? content.objects.get(def.gather.leaves)?.id : 0;
      // Somebody made something of the place.
      if (tile.ground !== ground || (tile.object !== 0 && tile.object !== left) || ctx.ask('claim', at) || ctx.entities.structuresAt(at.x, at.y, at.level).length) return;
      if (!free(at)) {
        // A beast, or something dropped: it will not stay for ever.
        d.gone[key] = [ground, object, now() + RETRY_MS];
        return;
      }
      ctx.tiles.restore(at.x, at.y, at.level);
      const there = ctx.tiles.get(at.x, at.y, at.level)!;
      // It was not the first thing there: a tree somebody had planted.
      if (there.object !== object || there.ground !== ground) ctx.tiles.set({ ...at, ground, object });
    }
    /** The same ground, not far, in the open, closing nothing. */
    function elsewhere(from: Pos, ground: number): Pos | undefined {
      const o = zoneOrigin(zoneIdAt(from.x, from.y));
      const inside = (v: number, first: number): number => Math.min(Math.max(v, first + 1), first + ZONE_TILES - 2);
      for (let n = 0; n < 60; n++) {
        const at = { x: inside(from.x + ctx.rng.int(-90, 90), o.x), y: inside(from.y + ctx.rng.int(-90, 90), o.y), level: from.level };
        if (ctx.tiles.get(at.x, at.y, at.level)?.ground !== ground || ctx.tiles.get(at.x, at.y, at.level)?.object) continue;
        let open = free(at) && alone(at) && !ctx.ask('claim', at) && !ctx.roomOf(at);
        for (let i = 0; open && i < 9; i++) open = !ctx.tiles.blocked(at.x + (i % 3) - 1, at.y + Math.floor(i / 3) - 1, at.level);
        if (open) return at;
      }
      return undefined;
    }

    // ---- What falls apart ---------------------------------------------------------------------------------------------------
    /** What nobody looks after goes back to the ground. Inside a claim, its upkeep answers for it. */
    const mates = (owner: number, by: number): boolean => {
      const clan = ctx.replica('member').get(owner)?.clan;
      return owner === by || (clan !== undefined && ctx.replica('member').get(by)?.clan === clan);
    };
    function visit(e: Entity): void {
      const d = own(e);
      if (now() - d.kept < VISIT_MS) return;
      d.kept = now();
      ctx.touch(e);
    }
    /** What people here have built on the other side of a border: the process that holds it does not see them. On their level only. */
    function lookAfter(): void {
      for (const p of ctx.players.list()) for (const e of ctx.entities.near(p.pos, CARE, 'structure')) {
        const owner = e.ghost ? e.comps.build?.owner : undefined;
        if (owner !== undefined && content.structures.byId(e.def)?.decayDays && mates(owner, p.id)) ctx.effect(e.id, 'director.visited', { by: p.id });
      }
    }
    ctx.onEffect('director.visited', (e, { by }) => {
      if (e.kind === 'structure' && e.comps.build?.owner !== undefined && mates(e.comps.build.owner, by)) visit(e);
    });
    function decay(zone: Zone): void {
      const people = [...ctx.players.list()];
      for (const e of ctx.zones.entities(zone)) {
        const days = e.kind === 'structure' ? content.structures.byId(e.def)?.decayDays : undefined;
        const { build, hp } = e.comps;
        if (!days || !build || build.owner === undefined || e.frozen) continue;
        // Seen for the first time.
        const d = ctx.data<StructureData>(e, () => (ctx.touch(e), { kept: now() }));
        if (ctx.ask('claim', e.pos) || people.some((p) => mates(build.owner!, p.id) && distance(p.pos, e.pos) <= CARE)) visit(e);
        const worn = Math.min(Math.max((now() - d.kept) / DAY_MS / days - 1, 0) / RUIN, 1);
        const cracks = Math.round(worn * 100);
        if (cracks !== build.decay) ctx.entities.set(e, { build: { ...build, decay: cracks } });
        // Not at the round that finds it so: its owner may just be back, on the other side of a border.
        if (build.decay === 100 && worn === 1 && hp) ctx.effect(e.id, 'damage', { amount: Math.ceil(hp.max / 10), kind: 'blunt', direct: true });
      }
    }
    /** What was left behind in the houses changes with the seasons: whoever comes back finds something else. */
    ctx.zones.onLoad((zone) => {
      const d = data(zone);
      const season = Math.floor(now() / SEASON_MS);
      if (d.season === season) return;
      const first = d.season === undefined;
      d.season = season;
      ctx.touch(zone);
      if (first) return;
      for (const e of ctx.zones.entities(zone)) {
        const box = e.def === CRATE && e.kind === 'structure' && e.comps.build?.owner === undefined ? ctx.inventory.of(e, 'chest') : undefined;
        if (!box || box.slots.some(Boolean)) continue;
        for (const s of rollLoot(e.pos.level < 0 ? 'crate-cave' : 'crate-house', box.slots.length, ctx.rng)) if (s) ctx.inventory.add(box, s);
      }
    });

    // ---- Stations -----------------------------------------------------------------------------------------------------------
    const stationOf = (id: number): Replicas['j-director.station'] | undefined => ctx.replica('j-director.station').get(id);
    const isStation = (e: Entity): boolean => e.kind === 'structure' && e.def === STATION.id;
    /** Open and dry, with room to walk around it, as near as can be to the middle of the town, but never on its nearest square: that is where people arrive and meet. */
    function site(pos: Vec): Vec | undefined {
      const zone = zoneIdAt(pos.x, pos.y);
      const fits = (x: number, y: number, street: boolean): boolean => {
        for (let dy = -1; dy <= STATION.size.h; dy++) for (let dx = -1; dx <= STATION.size.w; dx++) {
          const [a, b] = [x + dx, y + dy];
          const t = zoneIdAt(a, b) === zone ? ctx.tiles.get(a, b, 0) : undefined;
          const g = t && content.grounds.byId(t.ground);
          if (!t || t.object || !g || g.water || g.cover || (!street && STREET.has(g.key)) || ctx.tiles.blocked(a, b, 0) || ctx.entities.structuresAt(a, b, 0).length || ctx.roomOf({ x: a, y: b, level: 0 })) return false;
        }
        return true;
      };
      const clear = (x: number, y: number): boolean => {
        const t = ctx.tiles.get(x, y, 0);
        const g = t && content.grounds.byId(t.ground);
        return !!t && !t.object && !!g && !g.solid && !g.water && !g.cover;
      };
      const middle = { x: Infinity, y: Infinity };
      let far = Infinity;
      for (let dy = -90; dy <= 90; dy++) for (let dx = -90; dx <= 90; dx++) {
        if (Math.hypot(dx, dy) >= far) continue;
        let open = true;
        for (let i = 0; open && i < 121; i++) open = clear(pos.x + dx - 5 + (i % 11), pos.y + dy - 5 + Math.floor(i / 11));
        if (open) [far, middle.x, middle.y] = [Math.hypot(dx, dy), pos.x + dx, pos.y + dy];
      }
      for (const street of [false, true]) for (let r = 0; r < (street ? ZONE_TILES : 90); r++) for (let i = -r; i <= r; i++) {
        for (const [x, y] of [[pos.x + i, pos.y - r], [pos.x + i, pos.y + r], [pos.x - r, pos.y + i], [pos.x + r, pos.y + i]] as const) if (Math.hypot(x + 1 - middle.x, y - middle.y) > SQUARE && fits(x, y, street)) return { x, y };
      }
      return undefined;
    }
    const light = (e: Entity): void => {
      const on = stationOf(own(e).city ?? 0)?.on ?? false;
      if (!e.comps.power || e.comps.power.on !== on) ctx.entities.set(e, { power: { on, supplied: on } });
    };
    ctx.zones.onLevel((zone, l) => {
      if (l !== 0) return;
      for (const c of CITIES) {
        if (c.zone !== zone.id || data(zone).stations?.includes(c.id)) continue;
        const at = site(c.pos);
        const e = at && ctx.entities.spawn({ kind: 'structure', def: STATION.id, pos: { x: at.x + 0.5, y: at.y + 0.5, level: 0 }, comps: { hp: { now: STATION.hp, max: STATION.hp }, build: { rot: 0, tier: 0, decay: 0, access: 'everyone' }, power: { on: false, supplied: false } }, data: { kept: 0, city: c.id } satisfies StructureData });
        if (!e) {
          ctx.log('warn', 'no ground for a station', { city: c.id });
          continue;
        }
        data(zone).stations = [...(data(zone).stations ?? []), c.id];
        ctx.touch(zone);
      }
      for (const e of ctx.zones.entities(zone)) if (isStation(e)) light(e);
    });
    ctx.replica('j-director.station').onChange((key) => {
      const zone = loaded.get(CITIES[Number(key) - 1]?.zone ?? -1);
      if (zone) for (const e of ctx.zones.entities(zone)) if (isStation(e) && own(e).city === Number(key)) light(e);
      for (const [player, city] of reading) if (city === Number(key)) {
        const p = ctx.players.get(player);
        if (p && at(p)?.id === city) list(p, city);
        else reading.delete(player);
      }
    });
    for (const name of ['attack', 'structure.remove'] as const) ctx.guard(name, (_who, e) => (isStation(e) ? 'city.untouchable' : undefined));
    const near = (p: Player, e: Entity): boolean => e.pos.level === p.pos.level && footprint(e.pos.x, e.pos.y, STATION.size, 0).some((t) => reaches(p.pos, { x: t.x + 0.5, y: t.y + 0.5, level: p.pos.level }, REACH));
    /** The station in front of him: nothing of this is read from anywhere else. */
    function at(p: Player): (typeof CITIES)[number] | undefined {
      const e = ctx.entities.near(p.pos, REACH + STATION.size.w, 'structure').find((s) => !s.ghost && isStation(s) && near(p, s) && ctx.canPerceive(p, s));
      return e && CITIES[(own(e).city ?? 0) - 1];
    }
    function list(p: Player, id: number): void {
      const here = CITIES[id - 1]!;
      // What the others have become, only the network can tell.
      const ways = stationOf(id)?.linked ?? [];
      const heard = ways.length > 0;
      ctx.send(p.id, 'city.list', {
        cities: [here, ...neighbours(here).filter((c, i) => i < NEIGHBOURS || ways.includes(c.id))].map((c) => {
          const s = stationOf(c.id);
          const known = c === here || heard;
          const done = NEEDS.map(([, total], i) => Math.min(s?.done[i] ?? 0, total));
          return {
            id: c.id, name: c.name, cell: c.zone, connected: c === here ? heard : ways.includes(c.id), progress: !known ? 0 : s?.on ? 100 : Math.floor((done.reduce((sum, n, i) => sum + n / NEEDS[i]![1], 0) / NEEDS.length) * 99),
            needs: c === here && !s?.on ? NEEDS.map(([item, total], i) => ({ item: content.items.need(item).id, done: done[i]!, total })) : [],
          };
        }),
      });
    }
    const away = (p: Player): void => ctx.toast(p.id, 'warning', 'city.away');
    ctx.intent('city.list', (p) => {
      const here = at(p);
      if (!here) return away(p);
      reading.set(p.id, here.id);
      list(p, here.id);
    });
    ctx.intent('chronicle.read', async (p, { before }) => {
      const here = at(p);
      if (!here) return away(p);
      const { rows } = await ctx.db.query<{ id: string; at: string; text: ServerMessages['chronicle']['entries'][number]['text'] }>(
        `SELECT id, at, text FROM chronicle WHERE (region = ANY($1) OR (wide AND $2)) AND ($3::bigint IS NULL OR (at, id) < (SELECT at, id FROM chronicle WHERE id = $3)) ORDER BY at DESC, id DESC LIMIT ${PAGE + 1}`,
        [nearby(here.region), (stationOf(here.id)?.linked.length ?? 0) > 0, before ?? null],
      );
      ctx.send(p.id, 'chronicle', { entries: rows.slice(0, PAGE).map((r) => ({ id: Number(r.id), at: Number(r.at), text: r.text })), more: rows.length > PAGE });
    });
    ctx.intent('city.contribute', (p, { city, container, slot, qty }) => {
      if (at(p)?.id !== city) return away(p);
      const s = stationOf(city);
      const box = p.containers.find((c) => c.id === container);
      const stack = box?.slots[slot];
      const need = NEEDS.findIndex(([key]) => content.items.get(key)?.id === stack?.item);
      const left = need < 0 || !s || s.on ? 0 : NEEDS[need]![1] - s.done[need]!;
      const give = Math.min(qty, stack?.qty ?? 0, left);
      if (!box || give <= 0) return ctx.toast(p.id, 'warning', 'city.useless');
      // Whole, with its wear and its charge: what is too much comes back as it was.
      const taken = ctx.inventory.takeSlot(box, slot, give)!;
      ctx.mail({ service: 'director' }, 'director.supply', { city, need, stack: taken, at: { ...p.pos } });
      reading.set(p.id, city);
    });
    // Told in every process: a city is known once its first state has been read.
    const linked = new Map<string, boolean>();
    ctx.replica('city').onChange((key, value) => {
      const before = linked.get(key);
      if (!value) return void linked.delete(key);
      linked.set(key, value.connected);
      if (before === false && value.connected) ctx.events.emit('city.linked', { city: value.id, total: [...ctx.replica('city').values()].filter((c) => c.connected).length });
    });

    // ---- The sky ------------------------------------------------------------------------------------------------------------
    /** Events that change the weather: read for every player and every station, many times a second. */
    let skies: (Replicas['worldEvent'] & { celsius: number; haze: boolean })[] = [];
    // Those of the last season too: a base asleep counts later what its panels gave meanwhile.
    haze.at = (t, x, y) => {
      let loss = 0;
      for (const e of ctx.replica('j-director.veil').values()) if (covers(e, { x, y }, t)) loss = Math.max(loss, e.loss);
      return loss;
    };
    ctx.replica('worldEvent').onChange(() => {
      skies = [...ctx.replica('worldEvent').values()].flatMap((e) => {
        const { celsius = 0, powerLoss = 0 } = content.events.get(e.event)?.effects ?? {};
        return celsius || powerLoss ? [{ ...e, celsius: Math.round((celsius * e.power) / 255), haze: powerLoss > 0 }] : [];
      });
    });
    ctx.weather.adjust((w, pos, t) => {
      for (const e of skies) {
        if (!covers(e, pos, t)) continue;
        const celsius = Math.min(Math.max(w.celsius + e.celsius, -60), 60);
        const kind = e.haze ? 'fog' : celsius <= 0 && (w.kind === 'rain' || w.kind === 'storm') ? 'snow' : celsius > 2 && w.kind === 'snow' ? 'rain' : w.kind;
        w = { ...w, celsius, kind, ...(e.haze && { intensity: Math.max(w.intensity, 200) }) };
      }
      return w;
    });
    /** One feels what happens where one stands, and nothing else. */
    function feel(p: Player): void {
      const d = ctx.data<PlayerData>(p, () => ({ felt: {} }));
      const after: PlayerData['felt'] = {};
      for (const e of ctx.replica('worldEvent').values()) {
        if (!covers(e, p.pos, now())) continue;
        after[e.id] = e.endsAt;
        if (d.felt[e.id] !== e.endsAt) ctx.send(p.id, 'world.event', { id: e.id, event: content.events.need(e.event).id, startsAt: e.startsAt, endsAt: e.endsAt, power: e.power, radius: e.radius, ...(e.zone !== undefined && { cell: e.zone }) });
      }
      for (const id of Object.keys(d.felt)) if (!(id in after)) ctx.send(p.id, 'world.event.end', { id: Number(id) });
      d.felt = after;
    }
    ctx.events.on('player.connected', ({ player }) => {
      const p = ctx.players.get(player);
      if (p) ctx.data<PlayerData>(p, () => ({ felt: {} })).felt = {};
    });
    for (const gone of ['player.left', 'player.departed'] as const) ctx.events.on(gone, ({ player }) => void reading.delete(player));

    // ---- Rounds -------------------------------------------------------------------------------------------------------------
    let [worked, reported, decayed] = [0, 0, 0];
    ctx.system(450, () => {
      const t = performance.now();
      if (t - worked < WORK_MS) return;
      worked = t;
      for (const p of ctx.players.list()) feel(p);
      for (const zone of loaded.values()) {
        const d = data(zone);
        const due = Object.keys(d.gone).filter((key) => d.gone[key]![2] <= now());
        for (const key of due) back(d, key);
        if (due.length) ctx.touch(zone);
      }
      if (t - reported >= REPORT_MS) {
        reported = t;
        lookAfter();
        // Somebody walking there is enough to wake a region.
        for (const p of ctx.players.list()) counts.set(zoneIdAt(p.pos.x, p.pos.y), counts.get(zoneIdAt(p.pos.x, p.pos.y)) ?? {});
        for (const [zone, c] of counts) director.cast('report', { zone, counts: c });
        counts.clear();
      }
      if (t - decayed < DECAY_MS) return;
      decayed = t;
      for (const zone of loaded.values()) decay(zone);
    });

    // ---- Tests --------------------------------------------------------------------------------------------------------------
    /**
     * Where the player stands: `director event <key> [<ms before it starts>]`, `director end <key>`, `director repair`, `director hold <force>`,
     * `director days <n>`, `director work` (rounds at once, whoever is looking), `director station` (takes him to it).
     */
    ctx.command('director', { test: true }, async (session, [what = '', ...args]) => {
      // The town may be in another zone, or in another process, where the second half of the way is done.
      for (let n = what === 'station' ? 4 : 1; n > 0 && session.player !== undefined; n--) {
        ctx.effect(session.player, 'director.test', { what, args });
        if (n > 1) await new Promise((r) => setTimeout(r, 800));
      }
    });
    ctx.onEffect('director.test', (target, { what, args }) => {
      const p = ctx.players.get(target.id);
      if (!p || !ctx.config.testMode) return;
      const zone = loaded.get(zoneIdAt(p.pos.x, p.pos.y));
      if (what === 'station') {
        const town = nearest(p.pos);
        const e = zone && [...ctx.zones.entities(zone)].find(isStation);
        if (zone?.id !== town.zone) void ctx.players.teleport(p, { ...town.pos, level: 0 });
        else if (e && !near(p, e)) void ctx.players.teleport(p, { x: e.pos.x + 1, y: e.pos.y + STATION.size.h + 0.3, level: 0 });
      } else if (what === 'work' && zone) {
        lookAfter();
        for (const key of Object.keys(data(zone).gone)) if (data(zone).gone[key]![2] <= now()) back(data(zone), key, true);
        decay(zone);
        reported = decayed = -Infinity;
      } else director.cast('director.test', { what, args, at: { x: p.pos.x, y: p.pos.y } });
    });
  },
};
