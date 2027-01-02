import { content } from '@bml/content';
import { DAY_MS, FLAG, HOME_RIGHT, type ItemStack, type Pos, distance, reaches, wrapX, zoneIdAt, zoneOrigin, ZONE_TILES } from '@bml/shared';
import { type Entity, PHASE, type Player } from '../../core/api.ts';
import { REACH } from '../../core/inventory.ts';
import { openTile } from '../a-world/index.ts';
import type { Body } from './body.ts';
import type { Claims } from './build.ts';
import type { Craft } from './craft.ts';
import { type Rights, WIDEST_CLAIM } from './rights.ts';
import { type Survival, ofUse } from './state.ts';

type Base = { id: number; label: string; owner: number; name: string; x: number; y: number; radius: number };
type Row = { id: number; owner_id: number; clan_id: number | null; zone_id: number; x: number; y: number; radius: number; label: string; upkeep_until: number; last_defender_at: number; shared_with: number[] };
type Far = Pick<Row, 'id' | 'zone_id' | 'x' | 'y' | 'radius' | 'upkeep_until'>;
/** Real time between two looks at the claims of other zones. */
const AFAR_MS = 60_000;
/** Time on the ground before one may get up, and on the road. */
const DOWN_MS = 5000;
const ROAD_MS = 12_000;
/** A lost bag waits so long: three days of the game. */
const CORPSE_MS = 3 * DAY_MS;
/** Getting up with nothing: somewhere around, never on the very spot. */
const WALK_BACK = { from: 40, to: 90 };
const RADIO_DEFS = content.structures.list.filter((d) => d.radio).map((d) => d.id);

/** The claims of the whole world, in PostgreSQL: a base is found without waking its zone. */
export function claimTable(s: Survival, rights: () => Rights): Claims & { of(player: number): Promise<Base[]> } {
  const { ctx } = s;
  let dirty = new Map<number, Row | undefined>();
  ctx.persist<Map<number, Row | undefined>>({
    copy() {
      if (!dirty.size) return undefined;
      const copy = dirty;
      dirty = new Map();
      return copy;
    },
    async write(tx, copy) {
      for (const [id, r] of copy) {
        if (!r) await tx.query('DELETE FROM claims WHERE id = $1', [id]);
        else await tx.query(
          `INSERT INTO claims (id, owner_id, clan_id, zone_id, x, y, radius, label, upkeep_until, last_defender_at, shared_with) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (id) DO UPDATE SET owner_id = $2, clan_id = $3, radius = $7, label = $8, upkeep_until = $9, last_defender_at = $10, shared_with = $11`,
          [r.id, r.owner_id, r.clan_id, r.zone_id, r.x, r.y, r.radius, r.label, r.upkeep_until, r.last_defender_at, r.shared_with]);
      }
    },
  });
  /** Claims around the zones of this process whose own zone is not here: asleep, or next door. What they protect must not wear out because one does not see them. */
  let distant = new Map<number, Far>();
  const FAR = 'SELECT id, zone_id, x, y, radius, upkeep_until FROM claims WHERE zone_id = ANY($1)';
  const around = (zone: number): number[] => {
    const { x, y } = zoneOrigin(zone);
    return [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => zoneIdAt(wrapX(x + dx * ZONE_TILES), y + dy * ZONE_TILES)));
  };
  ctx.zones.preload(async (zone) => {
    for (const r of (await ctx.db.query<Far>(FAR, [around(zone)])).rows) distant.set(r.id, r);
  });
  let asked = 0;
  ctx.system(PHASE.late + 1, () => {
    const t = performance.now();
    if (t < asked + AFAR_MS) return;
    asked = t;
    const zones = [...new Set([...ctx.zones.list()].flatMap((z) => around(z.id)))];
    if (zones.length) void ctx.db.query<Far>(FAR, [zones]).then(({ rows }) => void (distant = new Map(rows.map((r) => [r.id, r]))), (e: Error) => ctx.log('warn', 'claims not read', { error: e.message }));
  });
  ctx.onReset(() => {
    dirty = new Map();
    distant = new Map();
  });
  return {
    afar(at) {
      let until: number | undefined;
      for (const r of distant.values()) if (Math.abs(r.y - at.y) <= WIDEST_CLAIM && distance(r, at) <= r.radius && !s.here(r.x, r.y)) until = Math.max(until ?? 0, r.upkeep_until);
      return until;
    },
    changed(e) {
      const claim = s.built(e)!.claim!;
      const owner = e.comps.build!.owner!;
      dirty.set(e.id, { id: e.id, owner_id: owner, clan_id: rights().clanOf(owner) ?? null, zone_id: zoneIdAt(e.pos.x, e.pos.y), x: e.pos.x, y: e.pos.y, radius: s.defOf(e)!.claim!.radius, label: claim.label, upkeep_until: claim.upkeepUntil, last_defender_at: claim.defendedAt, shared_with: claim.shared.map((x) => x.id) });
    },
    gone: (id) => void dirty.set(id, undefined),
    async count(player) {
      await ctx.flush();
      return (await ctx.db.query<{ n: number }>('SELECT count(*)::int AS n FROM claims WHERE owner_id = $1', [player])).rows[0]!.n;
    },
    /** His, those of his clan and of its allies, those shared with him: his own first. */
    async of(player) {
      // A post planted a moment ago counts, also while it is being written.
      await ctx.flush();
      const { rows } = await ctx.db.query<Base & { clan: number | null; mine: boolean }>(
        `SELECT c.id, c.label, c.owner_id AS owner, p.name, c.x, c.y, c.radius, m.clan_id AS clan FROM claims c JOIN players p ON p.id = c.owner_id LEFT JOIN clan_members m ON m.player_id = c.owner_id
         WHERE c.owner_id = $1 OR $1 = ANY(c.shared_with) OR ($2::bigint IS NOT NULL AND m.clan_id IS NOT NULL AND (m.clan_id = $2 OR EXISTS (SELECT 1 FROM clan_relations r WHERE r.kind = 'alliance' AND ((r.a = $2 AND r.b = m.clan_id) OR (r.b = $2 AND r.a = m.clan_id)))))
         ORDER BY c.owner_id <> $1, c.id LIMIT 64`, [player, rights().clanOf(player) ?? null]);
      return rows;
    },
  };
}

export function bases(s: Survival, deps: { body: Body; craft: Craft; rights: Rights; table: ReturnType<typeof claimTable> }) {
  const { ctx } = s;
  const { body, craft, rights, table } = deps;
  const radio = ctx.service('radio');
  const oops = (e: unknown): void => ctx.log('warn', 'bases not read', { error: (e as Error).message });

  // ---- Where one wakes up ----------------------------------------------------------------------------------------------
  async function homes(p: Player): Promise<{ id: number; label: string; x: number; y: number; level: number }[]> {
    const list = (await table.of(p.id)).filter((b) => b.owner === p.id).map((b) => ({ id: b.id, label: b.label, x: b.x, y: b.y, level: 0 }));
    const { home } = s.mine(p);
    if (!home || list.some((b) => b.id === home.id)) return list;
    return (await mayWake(p, home)) ? [home, ...list] : list;
  }
  /** A bed taken down or burnt wakes nobody up, wherever that happened, nor one that he may no longer use: he would be inside, behind the doors. */
  async function mayWake(p: Player, home: Pos & { id: number }): Promise<boolean> {
    const e = ctx.entities.get(home.id);
    if (e && !e.ghost) return !ctx.allowed('structure.use', p, e);
    const { rows } = await ctx.db.query<{ build: Entity['comps']['build'] | null; friend: boolean }>(
      `SELECT e.comps->'build' AS build, EXISTS (SELECT 1 FROM claims c WHERE $2 = ANY(c.shared_with) AND (c.x - e.x) ^ 2 + (c.y - e.y) ^ 2 <= c.radius ^ 2) AS friend FROM entities e WHERE e.id = $1`, [home.id, p.id]);
    return !!rows[0] && rights.mayUseAs(p.id, rows[0].build ?? {}, home, HOME_RIGHT.enter, () => rows[0]!.friend);
  }
  async function tellHome(p: Player): Promise<void> {
    const list = await homes(p);
    const { home } = s.mine(p);
    ctx.send(p.id, 'home.state', { bases: list.slice(0, 16).map(({ id, label }) => ({ id, label })), ...(home && list.some((b) => b.id === home.id) && { chosen: home.id }) });
  }
  ctx.intent('home.set', (p, { entity }) => {
    const e = s.seen(p, entity);
    const def = e && s.defOf(e);
    if (!e || !def || !(def.category === 'bed' || def.claim || def.furniture?.use === 'sleep')) return s.warn(p, 'error.gone');
    if (e.ghost) return s.warn(p, 'error.acrossBorder');
    if (!reaches(p.pos, e.pos, REACH)) return s.warn(p, 'error.tooFar');
    const veto = ctx.allowed('structure.use', p, e);
    if (veto) return s.warn(p, veto);
    const claim = rights.claimAt(e.pos);
    s.mine(p).home = { id: e.id, label: e.comps.label || (claim && !claim.ghost && s.built(claim)?.claim?.label) || '', x: e.pos.x, y: e.pos.y, level: e.pos.level };
    ctx.touch(p);
    ctx.toast(p.id, 'success', 'home.chosen');
    return tellHome(p).catch(oops);
  });

  // ---- Death -------------------------------------------------------------------------------------------------------------
  function tellDeath(p: Player): void {
    const { death } = s.mine(p);
    if (!death) return;
    const { cause, respawnAt, bag, x, y, level } = death;
    void homes(p).catch((e): [] => (oops(e), [])).then((list) => {
      if (s.mine(p).death) ctx.send(p.id, 'death', { cause, pos: { x, y, level }, respawnAt, bases: list.slice(0, 16).map(({ id, label }) => ({ id, label })), bag });
    });
  }
  /** All he carries, but what he wears and what serves at his belt. */
  const goods = (p: Player) => p.containers.filter((c) => c.kind === 'bag' || c.kind === 'hotbar').flatMap((box) => box.slots.flatMap((stack, slot) => (stack && (box.kind === 'bag' || !ofUse(stack.item)) ? [{ box, slot, qty: stack.qty }] : [])));
  ctx.events.on('player.died', ({ player, cause }) => {
    const p = ctx.players.get(player);
    if (!p || s.mine(p).death) return;
    const data = s.mine(p);
    ctx.riding.dismount(p);
    body.getUp(p);
    cancel(p);
    // The bag falls. What one wears, and the tools and food at the belt, stay.
    const slots: ItemStack[] = goods(p).map(({ box, slot, qty }) => ctx.inventory.takeSlot(box, slot, qty)!);
    slots.push(...craft.back(data.jobs));
    data.jobs = [];
    const { x, y, level } = p.pos;
    if (slots.length) {
      const corpse = ctx.entities.spawn({ kind: 'corpse', def: 0, pos: p.pos, comps: { label: p.name }, data: { owner: p.id, at: s.now(), until: s.now() + CORPSE_MS }, containers: [{ kind: 'corpse', slots }] });
      if (!corpse) ctx.inventory.drop(p.pos, slots);
    }
    data.death = { cause, x, y, level, respawnAt: s.now() + DOWN_MS, bag: slots.length > 0 };
    data.buffs = [];
    if (p.comps.hp) ctx.entities.set(p, { hp: { ...p.comps.hp, now: 0 } });
    ctx.entities.flag(p, 'dead', true);
    ctx.touch(p);
    tellDeath(p);
  });
  /** A free place around, in the same zone so that it is there already. */
  async function around(at: Pos): Promise<Pos> {
    const zone = zoneIdAt(at.x, at.y);
    const terrain = await ctx.terrain.read(zone, 0);
    for (let n = 0; n < 12; n++) {
      const turn = ctx.rng.next() * Math.PI * 2;
      const far = WALK_BACK.from + ctx.rng.next() * (WALK_BACK.to - WALK_BACK.from);
      const to = { x: at.x + Math.cos(turn) * far, y: at.y + Math.sin(turn) * far, level: 0 };
      if (zoneIdAt(to.x, to.y) !== zone) continue;
      const origin = { x: to.x - (((to.x % 512) + 512) % 512), y: to.y - (to.y % 512) };
      const spot = openTile(terrain, { x: Math.floor(to.x - origin.x), y: Math.floor(to.y - origin.y) });
      const pos = spot && { x: origin.x + spot.x + 0.5, y: origin.y + spot.y + 0.5, level: 0 };
      if (pos && distance(pos, at) > WALK_BACK.from / 2 && distance(pos, at) < WALK_BACK.to * 2) return pos;
    }
    return { ...at, level: 0 };
  }
  const rising = new Set<number>();
  ctx.intent('respawn', async (p, { at, base }) => {
    const data = s.mine(p);
    if (!data.death || s.now() < data.death.respawnAt || rising.has(p.id)) return;
    rising.add(p.id);
    try {
      const list = at === 'base' ? await homes(p) : [];
      const home = list.find((b) => b.id === (base ?? data.home?.id)) ?? list[0];
      if (at === 'base' && !home) return s.warn(p, 'death.noBase');
      const to = home ?? (await around(data.death.level ? { ...data.death, level: 0 } : data.death));
      if (p.frozen || ctx.players.get(p.id) !== p || !data.death) return;
      delete data.death;
      // Weak, but not about to fall again.
      Object.assign(data, { hunger: Math.max(data.hunger, 50), thirst: Math.max(data.thirst, 50), fatigue: Math.max(data.fatigue, 50), warmth: 50, wet: 0, buffs: [] });
      const max = p.comps.hp?.max ?? 100;
      ctx.entities.set(p, { hp: { now: Math.round(max * 0.6), max } });
      ctx.entities.flag(p, 'dead', false);
      ctx.touch(p);
      ctx.events.emit('player.respawned', { player: p.id });
      body.tell(p, true);
      await ctx.players.teleport(p, to);
    } finally {
      rising.delete(p.id);
    }
  }, { dead: true });

  // ---- Travel between bases that hear each other ------------------------------------------------------------------------
  const roads = new Map<number, { base: Base; from: Pos; arrivesAt: number }>();
  const said = (p: Player, to?: { id: number; at: number }): void => void ctx.send(p.id, 'travel.state', { ...(to && { to: to.id }), arrivesAt: to?.at ?? 0 });
  function cancel(p: Player): void {
    if (roads.delete(p.id)) said(p);
  }
  /** Antennas inside a claim. */
  const antennas = async (b: Base): Promise<number[]> =>
    (await ctx.db.query<{ id: number }>("SELECT id FROM entities WHERE zone_id = ANY($1) AND kind = 'structure' AND def = ANY($2) AND (x - $3) ^ 2 + (y - $4) ^ 2 <= $5 ^ 2 LIMIT 64", [[...new Set([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([dx, dy]) => zoneIdAt(b.x + dx! * b.radius, b.y + dy! * b.radius)))], RADIO_DEFS, b.x, b.y, b.radius])).rows.map((r) => r.id);
  async function linked(a: Base, b: Base): Promise<boolean> {
    const [from, to] = await Promise.all([antennas(a), antennas(b)]);
    return from.length > 0 && to.length > 0 && radio.call('linked', { from, to });
  }
  const homeBase = (p: Player, list: readonly Base[]): Base | undefined => {
    const claim = rights.claimAt(p.pos);
    return claim && list.find((b) => b.id === claim.id);
  };
  ctx.intent('travel.list', async (p) => {
    const list = await table.of(p.id);
    const here = homeBase(p, list);
    const others = list.filter((b) => b !== here);
    const links = await Promise.all(others.map((b) => (here ? linked(here, b).catch(() => false) : false)));
    ctx.send(p.id, 'travel.list', { bases: others.map((b, i) => ({ id: b.id, label: b.label, owner: b.name, linked: links[i]!, cost: [] })) });
  });
  const barred = (p: Player): string | undefined => ((p.comps.flags ?? 0) & FLAG.inCombat ? 'travel.combat' : p.comps.ride ? 'body.riding' : loaded(p) ? 'travel.loaded' : ctx.allowed('travel', p));
  /** Goods go by road: one leaves with his belt and his clothes. */
  const loaded = (p: Player): boolean => goods(p).length > 0 || s.mine(p).jobs.length > 0;
  ctx.intent('travel.go', async (p, { base }) => {
    const why = barred(p);
    if (why) return s.warn(p, why);
    const list = await table.of(p.id);
    const [here, there] = [homeBase(p, list), list.find((b) => b.id === base)];
    if (!here) return s.warn(p, 'travel.notHome');
    if (!there || there === here) return s.warn(p, 'error.gone');
    if (!(await linked(here, there).catch(() => false))) return s.warn(p, 'travel.silent');
    if (p.frozen || ctx.players.get(p.id) !== p || body.dead(p)) return;
    roads.set(p.id, { base: there, from: p.pos, arrivesAt: s.now() + ROAD_MS });
    said(p, { id: there.id, at: s.now() + ROAD_MS });
  });
  const hp = new Map<number, number>();
  ctx.system(PHASE.survival + 5, () => {
    for (const [id, road] of roads) {
      const p = ctx.players.get(id);
      if (!p || p.frozen || !p.online) {
        roads.delete(id);
        continue;
      }
      const why = distance(p.pos, road.from) > 0.6 || p.pos.level !== road.from.level ? 'travel.stopped' : (p.comps.hp?.now ?? 0) < (hp.get(id) ?? 0) ? 'travel.stopped' : barred(p);
      hp.set(id, p.comps.hp?.now ?? 0);
      if (why) {
        s.warn(p, why);
        cancel(p);
        hp.delete(id);
      } else if (s.now() >= road.arrivesAt) {
        roads.delete(id);
        hp.delete(id);
        said(p);
        void ctx.players.teleport(p, { x: road.base.x, y: road.base.y, level: 0 }).catch(oops);
      }
    }
  });

  // ---- The bag that waits ------------------------------------------------------------------------------------------------
  let next = 0;
  ctx.system(PHASE.late, () => {
    const t = performance.now();
    if (t < next) return;
    next = t + 2000;
    for (const e of ctx.entities.owned('corpse')) {
      const data = ctx.data<{ owner?: number; until?: number }>(e, () => ({}));
      if (data.owner === undefined) continue;
      if (e.containers.some((c) => c.slots.some(Boolean)) && s.now() < data.until!) continue;
      const left = e.containers.flatMap((c) => c.slots.flatMap((stack, i) => (stack ? [ctx.inventory.takeSlot(c, i, stack.qty)!] : [])));
      const { pos } = e;
      ctx.entities.remove(e);
      if (left.length) ctx.inventory.drop(pos, left);
    }
  });
  ctx.events.on('player.connected', ({ player }) => {
    const p = ctx.players.get(player);
    if (!p) return;
    tellDeath(p);
    void tellHome(p).catch(oops);
  });
  const forget = ({ player }: { player: number }): void => void roads.delete(player);
  ctx.events.on('player.left', forget);
  ctx.events.on('player.departed', forget);
  ctx.onReset(() => {
    roads.clear();
    rising.clear();
    hp.clear();
  });
  /** A claim or a bed was replaced by a better one. */
  function moved(from: number, to: Entity): void {
    for (const p of ctx.players.list()) {
      const { home } = s.mine(p);
      if (home?.id !== from) continue;
      home.id = to.id;
      ctx.touch(p);
    }
  }
  return { moved, tellHome };
}
