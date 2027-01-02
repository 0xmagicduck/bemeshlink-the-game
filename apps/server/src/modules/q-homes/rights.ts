import { type ClientMessages, HOME_RIGHT, WORLD_ZONES, type ServerMessages, reaches, zoneOf } from '@bml/shared';
import type { PoolClient } from 'pg';
import { type Home, defOf } from './home.ts';

declare module '@bml/shared/registry' {
  interface BusMessages {
    /** Rights of one home, whole, for the neighbours who see its doors. */
    'home.rights': { claim: number; list: Granted[] };
  }
}
type Who = ClientMessages['home.rights']['who'];
type Granted = { kind: Who['t']; id: number; rights: number; /** As it was when the right was given */ name: string };
const ALL = Object.values(HOME_RIGHT).reduce((a, b) => a + b, 0);
const MAX_GUESTS = 64;
/** Voice range: one gives a key to somebody, not to a name. */
const TALK = 12;
const idOf = (who: Who): number => (who.t === 'player' || who.t === 'clan' ? who.id : 0);
const whoOf = ({ kind, id }: Granted): Who => (kind === 'player' || kind === 'clan' ? { t: kind, id } : { t: kind });

/** Who may enter, use, store and decorate, person by person or group by group. It opens what lot G would have kept shut, never the contrary. */
export function rights({ ctx, warn, claimAt }: Home): void {
  const homes = new Map<number, Granted[]>();
  const dirty = new Set<number>();
  /** Homes this process has read or heard of. Every change is told to all: from then on its memory is newer than any row. */
  const heard = new Set<number>();
  const allied = (a: number, b: number): boolean => ctx.replica('pact').get(`${Math.min(a, b)}:${Math.max(a, b)}`)?.kind === 'alliance';
  ctx.answer('homeRights', ({ player, at }) => {
    const claim = claimAt(at);
    if (!claim) return 0;
    if (claim.owner === player) return ALL;
    const clan = ctx.replica('member').get(player)?.clan;
    return (homes.get(claim.entity) ?? []).reduce((bits, g) => {
      const his = g.kind === 'everyone' || (g.kind === 'player' ? g.id === player : clan !== undefined && (g.kind === 'clan' ? g.id === clan : claim.clan !== undefined && (clan === claim.clan || allied(clan, claim.clan))));
      return his ? bits | g.rights : bits;
    }, 0);
  });

  // The doors of the neighbours are seen from here: their rights too.
  ctx.zones.preload(async (zone) => {
    const { x, y } = zoneOf(zone);
    const near = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => zoneIdOf(x + dx, y + dy)));
    const { rows } = await ctx.db.query<{ claim_id: string; who_kind: Granted['kind']; who_id: string; rights: number; name: string | null }>(
      `SELECT r.claim_id, r.who_kind, r.who_id, r.rights, coalesce(p.name, c.name) AS name FROM home_rights r JOIN entities e ON e.id = r.claim_id
       LEFT JOIN players p ON r.who_kind = 'player' AND p.id = r.who_id LEFT JOIN clans c ON r.who_kind = 'clan' AND c.id = r.who_id WHERE e.zone_id = ANY($1)`, [near]);
    const fresh = new Map<number, Granted[]>();
    for (const r of rows) fresh.set(Number(r.claim_id), [...(fresh.get(Number(r.claim_id)) ?? []), { kind: r.who_kind, id: Number(r.who_id), rights: r.rights, name: r.name ?? '' }]);
    for (const [claim, list] of fresh) if (!heard.has(claim)) {
      heard.add(claim);
      homes.set(claim, list);
    }
  });
  ctx.persist<[number, Granted[]][]>({
    copy: () => {
      if (!dirty.size) return undefined;
      const out = [...dirty].map((claim): [number, Granted[]] => [claim, [...(homes.get(claim) ?? [])]]);
      dirty.clear();
      // For a process born since the change: it has read the rows that are being replaced.
      for (const [claim, list] of out) ctx.bus.send('all', 'home.rights', { claim, list });
      return out;
    },
    async write(tx: PoolClient, copy) {
      await tx.query('DELETE FROM home_rights WHERE claim_id = ANY($1)', [copy.map(([claim]) => claim)]);
      const rows = copy.flatMap(([claim, list]) => list.map((g) => ({ claim_id: claim, who_kind: g.kind, who_id: g.id, rights: g.rights })));
      if (rows.length) await tx.query('INSERT INTO home_rights SELECT * FROM jsonb_populate_recordset(null::home_rights, $1)', [JSON.stringify(rows)]);
    },
  });
  ctx.onReset(() => {
    homes.clear();
    dirty.clear();
    heard.clear();
  });
  function learn(claim: number, list: Granted[]): void {
    heard.add(claim);
    if (list.length) homes.set(claim, list);
    else homes.delete(claim);
  }
  ctx.bus.on('home.rights', ({ claim, list }, from) => void (from !== ctx.config.process && learn(claim, list)));
  function save(claim: number, list: Granted[]): void {
    learn(claim, list);
    dirty.add(claim);
    ctx.bus.send('all', 'home.rights', { claim, list });
  }
  const tell = (player: number, claim: number): void => void ctx.send(player, 'home.rights', { claim, list: (homes.get(claim) ?? []).map((g): ServerMessages['home.rights']['list'][number] => ({ who: whoOf(g), name: g.name, rights: g.rights })) });

  ctx.intent('home.rights', (p, { claim: id, who, rights: bits }) => {
    const e = ctx.entities.get(id);
    const claim = e && !e.ghost && defOf(e)?.claim ? claimAt(e.pos) : undefined;
    if (!e || claim?.entity !== id) return warn(p, 'error.gone');
    if (claim.owner !== p.id) return warn(p, 'home.no.owner');
    if (bits & ~ALL || (who.t === 'player' && who.id === p.id)) return;
    const list = homes.get(id) ?? [];
    const known = list.find((g) => g.kind === who.t && g.id === idOf(who));
    const rest = list.filter((g) => g !== known);
    // Storing or decorating without going in means nothing.
    const given = bits ? bits | HOME_RIGHT.enter : 0;
    let name = known?.name ?? '';
    if (given && !known) {
      if (rest.length >= MAX_GUESTS) return warn(p, 'home.no.guests', { n: MAX_GUESTS });
      if (who.t === 'player') {
        const guest = ctx.entities.get(who.id);
        if (guest?.kind !== 'player' || !reaches(p.pos, guest.pos, TALK) || !ctx.canPerceive(p, guest)) return warn(p, 'home.no.here');
        name = guest.comps.name ?? '';
      } else if (who.t === 'clan') {
        const clan = ctx.replica('clan').get(who.id);
        if (!clan) return warn(p, 'error.gone');
        name = clan.name.slice(0, 24);
      }
    }
    save(id, given ? [...rest, { kind: who.t, id: idOf(who), rights: given, name }] : rest);
    tell(p.id, id);
  });
  ctx.events.on('structure.removed', ({ entity }) => {
    if (homes.has(entity)) save(entity, []);
  });

  // ---- Who comes home ------------------------------------------------------------------------------------------------
  const within = new Map<number, number>();
  let next = 0;
  ctx.system(940, () => {
    const t = performance.now();
    if (t < next) return;
    next = t + 1000;
    for (const p of ctx.players.list()) {
      const claim = claimAt(p.pos);
      const mine = claim?.owner === p.id ? claim.entity : 0;
      if ((within.get(p.id) ?? 0) === mine) continue;
      within.set(p.id, mine);
      if (mine) tell(p.id, mine);
    }
  });
  for (const gone of ['player.left', 'player.departed', 'player.connected'] as const) ctx.events.on(gone, ({ player }) => void within.delete(player));
  ctx.onReset(() => within.clear());
}
const zoneIdOf = (x: number, y: number): number => Math.min(Math.max(y, 0), WORLD_ZONES - 1) * WORLD_ZONES + ((x % WORLD_ZONES) + WORLD_ZONES) % WORLD_ZONES;
