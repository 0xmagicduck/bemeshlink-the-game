import { content } from '@bml/content';
import { TABLES, YIELDS } from '@bml/content/q-homes/index';
import { HOME_RIGHT, type Pos, type ServerMessages, reaches, tileKey, wrapX, zoneIdAt } from '@bml/shared';
import { type RoomFacts, comfortOf, pieceOf } from '@bml/shared/rules/q-homes/comfort';
import type { Entity } from '../../core/api.ts';
import { REACH } from '../../core/inventory.ts';
import { type Home, type Piece, defOf } from './home.ts';

/** Real time. */
const LOOK_MS = 1000;
const GROW_MS = 10_000;
/** What a room is worth is read again this often: a stove goes out, somebody leaves. */
const FRESH_MS = 900;
const PLAY_MS = 40_000;
const HOUR_MS = 5 * 60_000;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** What a room is worth, and the furniture that does something when it is touched. */
export function rooms({ ctx, warn, decorates, inView }: Home): void {
  // ---- Comfort -------------------------------------------------------------------------------------------------------
  const known = new Map<number, { at: number; tiles: Pos[]; reading: NonNullable<ServerMessages['home.room']['room']> }>();
  const keyOf = (t: Pos): number => tileKey(t.x, t.y, t.level);
  function tilesAround(at: Pos, room: number): Pos[] {
    const first = { x: Math.floor(at.x), y: Math.floor(at.y), level: at.level };
    const out = [first];
    const seen = new Set([keyOf(first)]);
    for (const t of out) for (const [dx, dy] of SIDES) {
      const n = { x: wrapX(t.x + dx), y: t.y + dy, level: t.level };
      if (seen.has(keyOf(n)) || ctx.roomOf(n) !== room) continue;
      seen.add(keyOf(n));
      out.push(n);
    }
    return out;
  }
  function facts(tiles: Pos[]): RoomFacts {
    const inside = new Set(tiles.map(keyOf));
    const met = new Map<number, Entity>();
    let open = false;
    for (const t of tiles) {
      for (const e of ctx.entities.structuresAt(t.x, t.y, t.level)) met.set(e.id, e);
      for (const [dx, dy] of SIDES) {
        const n = { x: wrapX(t.x + dx), y: t.y + dy, level: t.level };
        if (inside.has(keyOf(n))) continue;
        for (const e of ctx.entities.structuresAt(n.x, n.y, n.level)) {
          const def = defOf(e);
          if (def?.opens) open ||= !!e.comps.open;
          // What hangs on the wall of a room belongs to it.
          else if (def?.furniture && dy === -1) met.set(e.id, e);
        }
        const object = content.objects.byId(ctx.tiles.get(n.x, n.y, n.level)?.object ?? 0);
        if (object?.toggles && !object.solid) open = true;
      }
    }
    const pieces = [...met.values()].flatMap((e) => {
      const def = defOf(e);
      return (def && pieceOf(def, e.comps, TABLES.has(def.key))) ?? [];
    });
    const people = ctx.entities.near(tiles[0]!, 40, 'player').filter((e) => inside.has(keyOf({ x: Math.floor(e.pos.x), y: Math.floor(e.pos.y), level: e.pos.level }))).length;
    return { tiles: tiles.length, pieces, people, outside: ctx.weather.at(tiles[0]!).celsius, open };
  }
  function read(at: Pos): NonNullable<ServerMessages['home.room']['room']> | undefined {
    const room = ctx.roomOf(at);
    if (!room) return undefined;
    const now = performance.now();
    const before = known.get(room);
    if (before && now - before.at < FRESH_MS) return before.reading;
    const tiles = before?.tiles ?? tilesAround(at, room);
    const reading = { tiles: tiles.length, ...comfortOf(facts(tiles)) };
    known.set(room, { at: now, tiles, reading });
    return reading;
  }
  ctx.answer('room', (at) => {
    const r = read(at);
    return r && { comfort: r.comfort, shelter: r.shelter, celsius: r.celsius };
  });
  const told = new Map<number, string>();
  let [look, grow] = [0, 0];
  ctx.system(930, () => {
    const t = performance.now();
    if (t >= grow) {
      grow = t + GROW_MS;
      for (const e of planters.values()) ripen(e);
    }
    const now = ctx.clock.now();
    for (const [id, until] of playing) if (now >= until) {
      playing.delete(id);
      const e = ctx.entities.get(id);
      if (e && !e.ghost) ctx.entities.set(e, { power: { on: false, supplied: false } });
    }
    if (t < look) return;
    look = t + LOOK_MS;
    // The number of a room is never used again: what nobody has read for a while is no more.
    for (const [room, { at }] of known) if (t - at > 30_000) known.delete(room);
    for (const p of ctx.players.list()) {
      const room = read(p.pos);
      // His browser offers what he may do here, and nothing else.
      const rights = (ctx.ask('homeRights', { player: p.id, at: p.pos }) ?? 0) | (decorates(p, p.pos) ? HOME_RIGHT.decorate : 0);
      const said = JSON.stringify([room, rights]);
      if (told.get(p.id) === said) continue;
      if (ctx.send(p.id, 'home.room', { ...(room && { room }), rights })) told.set(p.id, said);
    }
  });
  for (const gone of ['player.left', 'player.departed', 'player.connected'] as const) ctx.events.on(gone, ({ player }) => void told.delete(player));

  // ---- What one does with it -----------------------------------------------------------------------------------------
  const playing = new Map<number, number>();
  const planters = new Map<number, Entity>();
  const data = (e: Entity): Piece => ctx.data<Piece>(e, () => ({}));
  const isPlanter = (e: Entity): boolean => YIELDS.has(defOf(e)?.key ?? '');
  /** What draws current belongs to lot G. */
  const isFlame = (e: Entity): boolean => {
    const def = defOf(e);
    return !!def?.light && !def.power && !def.warmth && (def.furniture?.use === 'light' || def.category === 'light');
  };
  function ripen(e: Entity): void {
    const { hours } = YIELDS.get(defOf(e)!.key)!;
    const ripe = ctx.clock.now() - (data(e).since ?? 0) >= hours * HOUR_MS ? 1 : 0;
    if ((e.comps.stage ?? 0) !== ripe) ctx.entities.set(e, { stage: ripe });
  }
  function plant(e: Entity): void {
    data(e).since = ctx.clock.now();
    ctx.touch(e);
    ctx.entities.set(e, { stage: 0 });
  }
  ctx.events.on('structure.built', ({ entity }) => {
    const e = ctx.entities.get(entity);
    if (!e || e.ghost) return;
    if (isPlanter(e)) {
      planters.set(e.id, e);
      plant(e);
    }
    // One sees through it: its shutters are drawn back.
    if (defOf(e)?.category === 'window') ctx.entities.set(e, { open: true });
    if (defOf(e)?.furniture?.use === 'play' && !defOf(e)?.power) ctx.entities.set(e, { power: { on: false, supplied: false } });
    // The hand that sets a lamp down lights it.
    if (isFlame(e)) ctx.entities.set(e, { power: { on: true, supplied: true } });
  });
  ctx.events.on('structure.removed', ({ entity }) => {
    planters.delete(entity);
    playing.delete(entity);
  });
  ctx.zones.onLoad((zone) => {
    for (const e of ctx.zones.entities(zone)) {
      if (e.kind !== 'structure') continue;
      if (isPlanter(e) && e.comps.build?.owner !== undefined) planters.set(e.id, e);
      if (isFlame(e) && e.comps.build?.owner !== undefined && !e.comps.power) ctx.entities.set(e, { power: { on: true, supplied: true } });
      // A record does not turn for ever because a zone went to sleep.
      if (e.comps.power?.on && defOf(e)?.furniture?.use === 'play' && !defOf(e)?.power) ctx.entities.set(e, { power: { on: false, supplied: false } });
    }
  });
  ctx.zones.onUnload((zone) => {
    for (const [id, e] of planters) if (ctx.entities.get(id) !== e || zoneIdAt(e.pos.x, e.pos.y) === zone.id) planters.delete(id);
  });
  ctx.onReset(() => {
    for (const m of [known, told, playing, planters]) m.clear();
  });
  ctx.use('build.toggle', 60, (p, { entity, on }) => {
    const e = ctx.entities.get(entity);
    const def = e && defOf(e);
    const use = def?.furniture?.use;
    const flame = !!e && isFlame(e);
    const curtain = !!def && def.category === 'decor' && !!def.opaque;
    if (!e || !def || def.power || !(flame || curtain || use === 'play' || isPlanter(e)) || !inView(p, e)) return false;
    const no = e.ghost ? 'error.acrossBorder' : !reaches(p.pos, e.pos, REACH) ? 'error.tooFar' : ctx.allowed('structure.use', p, e);
    if (no) return warn(p, no), true;
    if (curtain) ctx.entities.set(e, { open: on });
    else if (flame) ctx.entities.set(e, { power: { on, supplied: true } });
    else if (use === 'play') {
      ctx.entities.set(e, { power: { on, supplied: on } });
      if (on) playing.set(e.id, ctx.clock.now() + PLAY_MS);
      else playing.delete(e.id);
    } else {
      const { item, qty } = YIELDS.get(def.key)!;
      ripen(e);
      if (!e.comps.stage) return warn(p, 'home.no.ripe'), true;
      plant(e);
      const id = content.items.need(item).id;
      const left = ctx.inventory.give(p, { item: id, qty });
      if (left) ctx.inventory.drop(p.pos, [{ item: id, qty: left }]);
      ctx.events.emit('item.gained', { player: p.id, item, qty, how: 'gather' });
    }
    ctx.events.emit('structure.changed', { entity: e.id });
    return true;
  });
}
