import { content, stackSize } from '@bml/content';
import { ALL_CLAN_PERMISSIONS, type ClanPermission, type ClientMessages, type Goods, type I18nText, type ItemStack, type Pos, type RaidSlot, type Replicas, type ServerMessages, WAR_NOTICE_MS, addStack, can, canGrant, canManage, countItem, takeSlot, validSlot, warActive, zoneIdAt } from '@bml/shared';
import {
  BREAK_NOTICE_MS, DAY, FIRST_ROLES, INVITE_MS, KILL_POINTS, MAX_MEMBERS, MAX_ROLES, MAX_TAX, MAX_WARS, type Outcome, PACT_DAYS, PROPOSAL_MS, SAME_VICTIM_MS, TREASURY_SLOTS, TRUCE_MS, WAR_MS, WAR_TARGET, type WarGoal, bound,
  LEDGER_LINES, clanKey, cleanTag, opposed, razePoints, shareOut, territoryLimit, validColor, validName, warOutcome,
} from '@bml/shared/rules/i-clans/index';
import { randomBytes } from 'node:crypto';
import type { ServerContext, ServiceHandle, TextParams } from '../../core/api.ts';
import { textOf } from '../../core/core.ts';
import { Rows } from './rows.ts';

type Slots = (ItemStack | undefined)[];
type Role = { id: number; name: string; permissions: number; rank: number };
type Member = { player: number; name: string; role: number; joinedAt: number; share: number };
/** Tribute of a lost war, set aside in the treasury of the loser until the winner comes for it. */
type Due = { to: number; name: string; slots: Slots; missing: Goods[]; until: number };
type Kept = {
  /** Key of the channel. Who has it listens, who does not hears a hiss. */
  key: string;
  treasury?: { entity: number; at: Pos };
  stock: Slots;
  owed: Record<number, Slots>;
  dues: Due[];
  /** Treasuries that fell: a deposit under way must fall there too. */
  fallen: { entity: number; at: Pos }[];
  /** No land until then: the goal of a lost war. */
  landless?: number;
  /** By clan: what ended a war cannot be taken back. */
  truces?: Record<number, number>;
  /** By clan: a war declared and called off before its first day. Not another one against them until then. */
  calledOff?: Record<number, number>;
};
type Clan = { id: number; name: string; tag: string; color: number; motto: string; leader: number; channel: number; createdAt: number; tax: number; kept: Kept; roles: Map<number, Role>; members: Map<number, Member>; land: Map<number, { claim: number; owner: number }> };
type Relation = { a: number; b: number; kind: 'alliance' | 'pact'; since: number; until?: number; channel?: number; key?: string };
type Proposal = { id: number; from: number; to: number; kind: 'alliance' | 'pact' | 'peace'; days: number; at: number; /** They said no: its authors have not put it away yet */ refused: boolean };
type War = { id: number; a: number; b: number; goal: WarGoal; tribute: Goods[]; declaredAt: number; startsAt: number; endsAt: number; slot: RaidSlot; attackerScore: number; defenderScore: number; target: number; begun: boolean; people: Map<number, number>; names: [string, string] };
type Invite = { by: string; until: number };

/** Intents the service handles by itself: the zone only says who speaks, and from where. */
export const FORWARDED = [
  'clan.create', 'clan.settings', 'clan.disband', 'clan.answer', 'clan.leave', 'clan.kick', 'clan.role.save', 'clan.role.delete', 'clan.role.assign', 'clan.leader', 'clan.withdraw', 'clan.tax', 'clan.share', 'clan.payout', 'clan.collect', 'clan.log',
  'clan.key.rotate', 'diplomacy.propose', 'diplomacy.answer', 'diplomacy.break', 'diplomacy.log', 'war.declare', 'war.surrender',
] as const;
export type Act = { [K in (typeof FORWARDED)[number]]: { name: K; data: ClientMessages[K] } }[(typeof FORWARDED)[number]];
/** What the zone knows of a player, and the service cannot: who is around, and whether he stands at a treasury. */
export type Stand = { player: number; name: string; /** Treasury structure at hand */ at?: number; /** Clans within reach of voice, or whose land this is */ near: number[] };

declare module '@bml/shared/registry' {
  interface ClansMethods {
    act: [Stand & { act: Act }, void];
    /** Said when he connects, when he comes to a treasury, when he leaves it, and every few seconds while he stays there. */
    stand: [Stand & { greet?: boolean }, void];
    /** By voice: the other one is there. By radio: the number goes in the packet, and the invitation exists only once it is heard. */
    invite: [{ player: number; name: string } & ({ who: number } | { callsign: string }), void];
    'invite.heard': [{ letter: number; player: number }, void];
    land: [{ player: number; claim: number; on: boolean; /** Where it stands and whose it is, when it is in view */ zone?: number; owner?: number }, void];
    /** Somebody was killed, something was torn down. The service knows whether it belongs to a war. */
    'war.fact': [{ by: number; victim: number } | { by: number; owners: number[]; structure: string }, void];
  }
  interface Mail {
    /** To the `clans` service: a treasury stands there. Not a request: the service would keep one that a crash of the zone has erased. */
    'clan.built': { entity: number; at: Pos; by: number };
    /** To the `clans` service: this treasury or this claim is no more. What it kept falls there, the land it held is free. */
    'clan.fallen': { entity: number; at: Pos };
  }
}

const STAND_MS = 12_000;
const TICK_MS = 1000;
const PAGE = 50;
/** The map goes to everybody: this often at most, whatever is marked on it. */
const MAP_MS = 3000;
/** What a whole clan reads or hears again: nobody does it over and over. Game time. */
const AGAIN_MS = 5000;
const pair = (x: number, y: number): [number, number] => (x < y ? [x, y] : [y, x]);
const pairKey = (x: number, y: number): string => pair(x, y).join(':');
const newKey = (): string => randomBytes(16).toString('hex');
const empty = (n: number): Slots => Array.from({ length: n });
const full = (slots: Slots): ItemStack[] => slots.filter((s) => s !== undefined);
/** `null` once it comes back from JSON. */
const back = (slots: readonly (ItemStack | null | undefined)[]): Slots => slots.map((s) => s ?? undefined);

/** Takes up to `qty` of an item, whatever its state. */
function draw(slots: Slots, item: number, qty: number): ItemStack[] {
  const out: ItemStack[] = [];
  let left = qty;
  for (let i = 0; i < slots.length && left > 0; i++) {
    const s = slots[i];
    if (s?.item !== item) continue;
    const taken = takeSlot(slots, i, Math.min(left, s.qty))!;
    left -= taken.qty;
    out.push(taken);
  }
  return out;
}
/** Puts stacks away, and returns those, or the part of those, that did not fit. */
const store = (slots: Slots, stacks: readonly ItemStack[]): ItemStack[] => stacks.flatMap((s) => {
  const { left } = addStack(slots, s, stackSize);
  return left ? [{ ...s, qty: left }] : [];
});

export function clansService(ctx: ServerContext): void {
  const rows = new Rows();
  const clans = new Map<number, Clan>();
  const memberOf = new Map<number, Clan>();
  const relations = new Map<string, Relation>();
  const proposals = new Map<number, Proposal>();
  const wars = new Map<number, War>();
  const invites = new Map<number, Map<number, Invite>>();
  /** Invitations in the air, by their number. Lost with the packet, or with this process. */
  const letters = new Map<number, { clan: number; by: string; player: number; until: number }>();
  const stands = new Map<number, Stand & { seen: number }>();
  /** Clans whose members have something new to read. */
  const stale = new Set<number>();
  /** Channels the radio does not know in their present state. */
  const channels = new Set<number>();
  /** What counts once in half an hour: the same victim, the same offer. */
  const lately = new Map<string, number>();
  const asked = new Map<string, number>();
  let handle: ServiceHandle;
  let tuning = false;
  let [next, retune, purge] = [0, 0, 0];
  let map = { dirty: false, next: 0 };
  /** Life of the radio service we last told everything to. */
  let heardBy: string | undefined;
  let running = false;
  const now = (): number => ctx.clock.now();

  // ---- Storage -----------------------------------------------------------------------------------------------------
  const saveClan = (c: Clan): void => rows.mark('clans', { id: c.id }, () => ({ name: c.name, name_key: clanKey(c.name), tag: c.tag, color: c.color, motto: c.motto, leader_id: c.leader, channel_id: c.channel, created_at: c.createdAt, disbanded_at: null, tax_percent: c.tax, data: c.kept }));
  const saveRole = (c: Clan, r: Role): void => rows.mark('clan_roles', { id: r.id }, () => ({ clan_id: c.id, name: r.name, permissions: r.permissions, rank: r.rank }));
  const saveMember = (c: Clan, m: Member): void => rows.mark('clan_members', { player_id: m.player }, () => ({ clan_id: c.id, role_id: m.role, joined_at: m.joinedAt, share: m.share }));
  const saveRelation = (r: Relation): void => rows.mark('clan_relations', { a: r.a, b: r.b }, () => ({ kind: r.kind, since: r.since, until: r.until ?? null, channel_id: r.channel ?? null, channel_key: r.key ?? null }));
  const saveWar = (w: War, outcome?: string): void => {
    const ended = outcome === undefined ? null : now();
    rows.mark('wars', { id: w.id }, () => ({ attacker: w.a, defender: w.b, goal: w.goal, tribute: w.tribute, declared_at: w.declaredAt, starts_at: w.startsAt, ends_at: w.endsAt, slot_start_minute: w.slot.startMinute, slot_minutes: w.slot.minutes, attacker_score: w.attackerScore, defender_score: w.defenderScore, target_score: w.target, ended_at: ended, outcome: outcome ?? null }));
  };
  function clear(): void {
    running = false;
    heardBy = undefined;
    rows.clear();
    for (const m of [clans, memberOf, relations, proposals, wars, invites, letters, stands, stale, channels, lately, asked]) m.clear();
  }
  async function start(h: ServiceHandle): Promise<void> {
    clear();
    handle = h;
    const all = async <T>(sql: string): Promise<T[]> => (await ctx.db.query(sql)).rows as T[];
    type Id = string | number;
    for (const r of await all<{ id: Id; name: string; tag: string; color: Id; motto: string; leader_id: Id; channel_id: Id; created_at: Id; tax_percent: number; data: Kept }>('SELECT * FROM clans WHERE disbanded_at IS NULL')) {
      const kept: Kept = { ...r.data, stock: back(r.data.stock), owed: Object.fromEntries(Object.entries(r.data.owed).map(([p, s]) => [p, back(s)])), dues: r.data.dues.map((d) => ({ ...d, slots: back(d.slots) })) };
      clans.set(Number(r.id), { id: Number(r.id), name: r.name, tag: r.tag, color: Number(r.color), motto: r.motto, leader: Number(r.leader_id), channel: Number(r.channel_id), createdAt: Number(r.created_at), tax: r.tax_percent, kept, roles: new Map(), members: new Map(), land: new Map() });
    }
    for (const r of await all<{ id: Id; clan_id: Id; name: string; permissions: Id; rank: number }>('SELECT * FROM clan_roles')) clans.get(Number(r.clan_id))?.roles.set(Number(r.id), { id: Number(r.id), name: r.name, permissions: Number(r.permissions), rank: r.rank });
    for (const r of await all<{ player_id: Id; clan_id: Id; role_id: Id; joined_at: Id; share: number; name: string | null }>('SELECT m.*, p.name FROM clan_members m LEFT JOIN players p ON p.id = m.player_id')) {
      const c = clans.get(Number(r.clan_id));
      if (!c) continue;
      c.members.set(Number(r.player_id), { player: Number(r.player_id), name: r.name ?? '?', role: Number(r.role_id), joinedAt: Number(r.joined_at), share: r.share });
      memberOf.set(Number(r.player_id), c);
    }
    for (const r of await all<{ clan_id: Id; player_id: Id; expires_at: Id; name: string | null }>('SELECT i.*, p.name FROM clan_invites i LEFT JOIN players p ON p.id = i.invited_by')) invitesOf(Number(r.player_id)).set(Number(r.clan_id), { by: r.name ?? '?', until: Number(r.expires_at) });
    for (const r of await all<{ zone_id: Id; clan_id: Id; claim_id: Id; owner_id: Id }>('SELECT * FROM clan_territories')) clans.get(Number(r.clan_id))?.land.set(Number(r.zone_id), { claim: Number(r.claim_id), owner: Number(r.owner_id) });
    for (const r of await all<{ a: Id; b: Id; kind: Relation['kind']; since: Id; until: Id | null; channel_id: Id | null; channel_key: string | null }>('SELECT * FROM clan_relations')) relations.set(pairKey(Number(r.a), Number(r.b)), { a: Number(r.a), b: Number(r.b), kind: r.kind, since: Number(r.since), ...(r.until !== null && { until: Number(r.until) }), ...(r.channel_id !== null && { channel: Number(r.channel_id), key: r.channel_key! }) });
    for (const r of await all<{ id: Id; from_clan: Id; to_clan: Id; kind: Proposal['kind']; days: number; created_at: Id; refused: boolean }>('SELECT * FROM clan_proposals')) proposals.set(Number(r.id), { id: Number(r.id), from: Number(r.from_clan), to: Number(r.to_clan), kind: r.kind, days: r.days, at: Number(r.created_at), refused: r.refused });
    type WarRow = Record<'id' | 'attacker' | 'defender' | 'declared_at' | 'starts_at' | 'ends_at', Id> & { goal: WarGoal; tribute: Goods[]; slot_start_minute: number; slot_minutes: number; attacker_score: number; defender_score: number; target_score: number; x: string; y: string };
    for (const r of await all<WarRow>('SELECT w.*, a.name AS x, b.name AS y FROM wars w JOIN clans a ON a.id = w.attacker JOIN clans b ON b.id = w.defender WHERE w.ended_at IS NULL')) {
      wars.set(Number(r.id), { id: Number(r.id), a: Number(r.attacker), b: Number(r.defender), goal: r.goal, tribute: r.tribute, declaredAt: Number(r.declared_at), startsAt: Number(r.starts_at), endsAt: Number(r.ends_at), slot: { startMinute: r.slot_start_minute, minutes: r.slot_minutes }, attackerScore: r.attacker_score, defenderScore: r.defender_score, target: r.target_score, begun: now() >= Number(r.starts_at), people: new Map(), names: [r.x, r.y] });
    }
    for (const r of await all<{ war_id: Id; player_id: Id; clan_id: Id }>('SELECT p.* FROM war_participants p JOIN wars w ON w.id = p.war_id WHERE w.ended_at IS NULL')) wars.get(Number(r.war_id))?.people.set(Number(r.player_id), Number(r.clan_id));
    h.reset('clan', [...clans.values()].map((c) => [c.id, shown(c)] as const));
    h.reset('member', [...memberOf].map(([p, c]) => [p, standing(c, c.members.get(p)!)] as const));
    h.reset('pact', [...relations].map(([k, { a, b, kind, until }]) => [k, { a, b, kind, ...(until !== undefined && { until }) }] as const));
    h.reset('war', [...wars.values()].map((w) => [w.id, front(w)] as const));
    h.reset('warSide', [...new Set([...wars.values()].flatMap((w) => [...w.people.keys()]))].map((p) => [p, sidesOf(p)] as const));
    for (const c of clans.keys()) stale.add(c);
    running = true;
  }

  // ---- What the other processes read ---------------------------------------------------------------------------------
  const bare = (c: Clan): boolean => ![c.kept.stock, ...Object.values(c.kept.owed), ...c.kept.dues.map((d) => d.slots)].some((s) => full(s).length);
  const shown = (c: Clan): Replicas['clan'] => ({ id: c.id, name: c.name, tag: c.tag, color: c.color, leader: c.leader, ...(c.kept.treasury && { treasury: { entity: c.kept.treasury.entity, empty: bare(c) } }), cells: [...c.land.keys()], tax: c.tax });
  const standing = (c: Clan, m: Member): Replicas['member'] => {
    const { permissions, rank } = c.roles.get(m.role)!;
    return { clan: c.id, role: m.role, permissions, rank };
  };
  const front = (w: War): Replicas['war'] => ({ id: w.id, a: w.a, b: w.b, startsAt: w.startsAt, endsAt: w.endsAt, slot: w.slot, goal: w.goal, ...(w.tribute.length && { tribute: w.tribute }) });
  const sidesOf = (player: number): Replicas['warSide'] => [...wars.values()].flatMap((w) => (w.people.has(player) ? [{ war: w.id, clan: w.people.get(player)! }] : []));
  /** Everything that changed in a clan: saved, published, and told to its members at the next tick. */
  function touch(c: Clan): void {
    saveClan(c);
    handle.publish('clan', c.id, shown(c));
    stale.add(c.id);
  }
  const publishMember = (c: Clan, m: Member): void => handle.publish('member', m.player, standing(c, m));
  const publishSides = (player: number): void => {
    const sides = sidesOf(player);
    handle.publish('warSide', player, sides.length ? sides : undefined);
  };

  // ---- Words -------------------------------------------------------------------------------------------------------
  const say = (player: number, key: string, params?: TextParams, level: ServerMessages['toast']['level'] = 'info'): void => ctx.toast(player, level, key, params);
  const no = (player: number, key: string, params?: TextParams): void => say(player, key, params, 'warning');
  const things = (stacks: readonly { item: number; qty: number }[]): TextParams => {
    const sum = new Map<number, number>();
    for (const s of stacks) sum.set(s.item, (sum.get(s.item) ?? 0) + s.qty);
    const [[item, qty] = [0, 0]] = [...sum].toSorted((a, b) => b[1] - a[1]);
    return { item: { t: 'item', v: item }, qty, others: sum.size - 1 };
  };
  const many = (key: string, stacks: readonly { item: number }[]): string => (new Set(stacks.map((s) => s.item)).size > 1 ? `${key}.more` : key);
  /** In the ledger of the clan. Who did what stays there: it is read at the treasury, or by radio. */
  function write(c: Clan, key: string, params: TextParams): void {
    const [at, text] = [now(), textOf(key, params)];
    rows.mark('clan_log', { id: ctx.newId() }, () => ({ at, clan_id: c.id, text }));
    // An open ledger is read again when the state comes.
    stale.add(c.id);
  }
  /** In the ledgers of both. Several ways to tell the same fact, so that a year of it can be read. */
  function chronicle(a: number, b: number, key: string, params: TextParams, ways = 2): void {
    const [at, text] = [now(), textOf(`${key}.${ctx.rng.int(1, ways)}`, params)];
    rows.mark('diplomatic_log', { id: ctx.newId() }, () => ({ at, a, b, text }));
    stale.add(a).add(b);
  }
  const fresh = (key: string, ms = SAME_VICTIM_MS): boolean => {
    if (now() - (lately.get(key) ?? -Infinity) < ms) return false;
    lately.set(key, now());
    return true;
  };
  /** Something the whole clan will notice, or a refusal. */
  const calm = (c: Clan, what: string, player: number): boolean => {
    if (fresh(`${what}:${c.id}`, AGAIN_MS)) return true;
    no(player, 'clan.no.soon');
    return false;
  };
  const both = (w: War): Clan[] => [w.a, w.b].flatMap((id) => clans.get(id) ?? []);

  // ---- Who is who --------------------------------------------------------------------------------------------------
  const invitesOf = (player: number): Map<number, Invite> => {
    if (!invites.has(player)) invites.set(player, new Map());
    return invites.get(player)!;
  };
  const roleOf = (c: Clan, player: number): Role | undefined => c.roles.get(c.members.get(player)?.role ?? -1);
  /** The clan of a player who may do that, or a refusal he reads. */
  function mandate(player: number, what?: ClanPermission): { c: Clan; m: Member; role: Role } | undefined {
    const c = memberOf.get(player);
    const [m, role] = [c?.members.get(player), c && roleOf(c, player)];
    if (!c || !m || !role) return void no(player, 'clan.no.clan');
    return what && !can(role.permissions, what) ? void no(player, 'clan.no.right') : { c, m, role };
  }
  /** He was in it when it was declared, and has gone since: no side tells him how it goes. */
  const outside = (w: War, player: number): boolean => ![w.a, w.b].includes(memberOf.get(player)?.id ?? -1);
  const openWars = (clan: number): War[] => [...wars.values()].filter((w) => w.a === clan || w.b === clan);
  const warWith = (x: number, y: number): War | undefined => openWars(x).find((w) => w.a === y || w.b === y);

  // ---- Channels ----------------------------------------------------------------------------------------------------
  const listeners = (c: Clan): number[] => [...c.members.values()].filter((m) => can(c.roles.get(m.role)!.permissions, 'channelTalk')).map((m) => m.player);
  /** The same people with the same key, or a new key: somebody who had it must not have it any more. */
  function tune(c: Clan, rotate: boolean): void {
    if (rotate) c.kept.key = newKey();
    channels.add(c.channel);
    saveClan(c);
    for (const r of relations.values()) {
      if (r.channel === undefined || (r.a !== c.id && r.b !== c.id)) continue;
      if (rotate) r.key = newKey();
      channels.add(r.channel);
      saveRelation(r);
    }
  }
  function channel(id: number): { id: number; name: string; kind: 'clan' | 'alliance'; key: string; members: number[] } | undefined {
    for (const c of clans.values()) if (c.channel === id) return { id, name: c.name, kind: 'clan', key: c.kept.key, members: listeners(c) };
    const r = [...relations.values()].find((x) => x.channel === id);
    const [a, b] = [clans.get(r?.a ?? -1), clans.get(r?.b ?? -1)];
    return r && a && b && { id, name: [a.tag, b.tag].toSorted().join(' + '), kind: 'alliance', key: r.key!, members: [...listeners(a), ...listeners(b)] };
  }
  /** One at a time and until the radio has it: an older list must never come last. */
  async function tuneRadio(): Promise<void> {
    if (tuning) return;
    tuning = true;
    try {
      for (const id of channels) {
        channels.delete(id);
        const c = channel(id);
        try {
          await (c ? ctx.service('radio').call('channel.set', c) : ctx.service('radio').call('channel.remove', { id }));
        } catch {
          if (running) channels.add(id);
          retune = performance.now() + TICK_MS;
          return;
        }
      }
    } finally {
      tuning = false;
    }
  }

  /**
   * The radio answers before it has saved: if it dies then, or changes process, it comes back with the key and the listeners of before. So a
   * new life of it is told everything again, and what it still has of clans and alliances that are no more.
   * shortcut: every channel each time; only those that changed when there are thousands of clans.
   */
  async function watchRadio(): Promise<void> {
    const life = (await ctx.db.query<{ epoch: string }>("SELECT epoch FROM services WHERE name = 'radio'")).rows[0]?.epoch;
    if (life === undefined || String(life) === heardBy) return;
    const { rows: known } = await ctx.db.query<{ id: string }>("SELECT id FROM radio_channels WHERE kind IN ('clan', 'alliance')");
    if (!running) return;
    heardBy = String(life);
    for (const { id } of known) channels.add(Number(id));
    for (const c of clans.values()) channels.add(c.channel);
    for (const r of relations.values()) if (r.channel !== undefined) channels.add(r.channel);
  }

  // ---- What each one sees --------------------------------------------------------------------------------------------
  /** Somewhere else, the content is nobody's business: goods are where they are. */
  function treasuryFor(player: number, c: Clan): { treasury: ItemStack[]; owed: ItemStack[] } {
    const at = stands.get(player)?.at;
    if (at === undefined) return { treasury: [], owed: [] };
    if (at === c.kept.treasury?.entity) return { treasury: full(c.kept.stock), owed: full(c.kept.owed[player] ?? []) };
    const due = [...clans.values()].find((x) => x.kept.treasury?.entity === at)?.kept.dues.find((d) => d.to === c.id);
    return { treasury: [], owed: full(due?.slots ?? []).slice(0, 32) };
  }
  /** What is owed for a lost war is known to both; what is already set aside, only in front of it. */
  function duesFor(player: number, c: Clan): ServerMessages['diplomacy.state']['dues'] {
    const sum = (goods: Goods[]): Goods[] => [...goods.reduce((m, g) => m.set(g.item, (m.get(g.item) ?? 0) + g.qty), new Map<number, number>())].map(([item, qty]) => ({ item, qty }));
    const at = stands.get(player)?.at;
    return [...clans.values()].flatMap((x) => x.kept.dues.filter((d) => x === c || d.to === c.id).flatMap((d) => {
      const other = clans.get(x === c ? d.to : x.id);
      const ready = full(d.slots).map(({ item, qty }) => ({ item, qty }));
      return other ? [{ ...badge(other), ours: x === c, goods: sum([...ready, ...d.missing]), ready: at !== undefined && at === x.kept.treasury?.entity ? sum(ready) : [], until: d.until }] : [];
    })).slice(0, 32);
  }
  const badge = (c: Clan): { clan: { id: number; tag: string; color: number }; name: string } => ({ clan: { id: c.id, tag: c.tag, color: c.color }, name: c.name });
  function tell(player: number): void {
    const c = memberOf.get(player);
    const m = c?.members.get(player);
    const side = (w: War): number | undefined => (c && (w.a === c.id || w.b === c.id) ? c.id : w.people.get(player));
    ctx.send(player, 'clan.state', {
      ...(c && m && {
        clan: {
          id: c.id, name: c.name, tag: c.tag, color: c.color, motto: c.motto, leader: c.leader, role: m.role, permissions: c.roles.get(m.role)!.permissions, roles: [...c.roles.values()].toSorted((a, b) => a.rank - b.rank),
          members: [...c.members.values()].toSorted((a, b) => c.roles.get(a.role)!.rank - c.roles.get(b.role)!.rank || a.joinedAt - b.joinedAt).map(({ player: id, name, role, share }) => ({ id, name, role, share })), ...treasuryFor(player, c), tax: c.tax, territory: [...c.land.keys()], atTreasury: c.kept.treasury !== undefined && stands.get(player)?.at === c.kept.treasury.entity,
        },
      }),
    });
    ctx.send(player, 'diplomacy.state', {
      relations: !c ? [] : [...relations.values()].flatMap((r) => {
        const other = clans.get(r.a === c.id ? r.b : r.b === c.id ? r.a : -1);
        return other ? [{ ...badge(other), kind: r.kind, ...(r.until !== undefined && { until: r.until }) }] : [];
      }).slice(0, 64),
      // Only for who may answer: the others will read how it ended.
      proposals: !c || !can(c.roles.get(m!.role)!.permissions, 'diplomacy') ? [] : [...proposals.values()].flatMap((p) => {
        const other = clans.get(p.from === c.id ? p.to : p.to === c.id ? p.from : -1);
        return other && (!p.refused || p.from === c.id) ? [{ id: p.id, ...badge(other), kind: p.kind, mine: p.from === c.id, days: p.days, refused: p.refused }] : [];
      }).slice(0, 64),
      wars: [...wars.values()].flatMap((w) => {
        const us = side(w);
        const other = us === undefined ? undefined : clans.get(us === w.a ? w.b : w.a);
        const attacker = us === w.a;
        return other ? [{ id: w.id, ...badge(other), attacker, goal: w.goal, ...(w.tribute.length && { tribute: w.tribute }), startsAt: w.startsAt, endsAt: w.endsAt, slot: w.slot, ourScore: attacker ? w.attackerScore : w.defenderScore, theirScore: attacker ? w.defenderScore : w.attackerScore, target: w.target, ...(us !== c?.id && { under: us === w.a ? w.names[0] : w.names[1] }) }] : [];
      }).slice(0, 16),
      dues: c ? duesFor(player, c) : [],
    });
  }
  const tellInvite = (player: number, c: Clan, { by }: Invite): void => void ctx.send(player, 'clan.invited', { clan: c.id, name: c.name, tag: c.tag, by });
  const territories = (): ServerMessages['clan.territories'] => ({ list: [...clans.values()].filter((c) => c.land.size).slice(0, 512).map((c) => ({ ...badge(c), cells: [...c.land.keys()].slice(0, 256) })) });
  /** The land of a clan is public, like its flag. */
  const redraw = (): void => void (map.dirty = true);

  // ---- Coming and going ----------------------------------------------------------------------------------------------
  function enlist(c: Clan, player: number, name: string, role: Role): void {
    const m: Member = { player, name, role: role.id, joinedAt: now(), share: 1 };
    c.members.set(player, m);
    memberOf.set(player, c);
    saveMember(c, m);
    publishMember(c, m);
    for (const w of openWars(c.id)) side(w, player, c.id);
    for (const [id] of invites.get(player) ?? []) uninvite(player, id);
    tune(c, false);
    touch(c);
  }
  function side(w: War, player: number, clan: number): void {
    w.people.set(player, clan);
    rows.mark('war_participants', { war_id: w.id, player_id: player }, () => ({ clan_id: clan }));
    publishSides(player);
  }
  function uninvite(player: number, clan: number): void {
    const mine = invites.get(player);
    mine?.delete(clan);
    if (!mine?.size) invites.delete(player);
    rows.mark('clan_invites', { clan_id: clan, player_id: player });
  }
  /** Out, whatever the reason. The war he was in goes on without the flag over his head. */
  function part(c: Clan, player: number): void {
    c.members.delete(player);
    memberOf.delete(player);
    rows.mark('clan_members', { player_id: player });
    handle.publish('member', player, undefined);
    const wages = full(c.kept.owed[player] ?? []);
    delete c.kept.owed[player];
    shelve(c, wages);
    let lost = false;
    for (const [zone, { owner }] of c.land) if (owner === player) lost = unland(c, zone) || lost;
    tune(c, true);
    touch(c);
    if (lost) redraw();
    tell(player);
  }
  function unland(c: Clan, zone: number): true {
    c.land.delete(zone);
    rows.mark('clan_territories', { zone_id: zone });
    return true;
  }
  function heir(c: Clan, except: number): Member | undefined {
    return [...c.members.values()].filter((m) => m.player !== except).toSorted((a, b) => c.roles.get(a.role)!.rank - c.roles.get(b.role)!.rank || a.joinedAt - b.joinedAt)[0];
  }
  function crown(c: Clan, player: number): void {
    const [old, m] = [c.members.get(c.leader), c.members.get(player)!];
    const ranks = [...c.roles.values()].toSorted((a, b) => a.rank - b.rank);
    if (old) Object.assign(old, { role: (ranks[1] ?? ranks[0]!).id });
    m.role = ranks[0]!.id;
    c.leader = player;
    for (const x of [old, m]) if (x) {
      saveMember(c, x);
      publishMember(c, x);
    }
    tune(c, false);
    touch(c);
  }
  /** `forced`: its only member deletes his account. What was kept falls where it was. */
  function disband(c: Clan, forced = false): void {
    for (const w of openWars(c.id)) finish(w, w.a === c.id ? 'defender' : 'attacker', 'gone');
    for (const [key, r] of relations) if (r.a === c.id || r.b === c.id) {
      const other = clans.get(r.a === c.id ? r.b : r.a);
      chronicle(c.id, other?.id ?? c.id, 'diplo.gone', { clan: c.name });
      sever(key, r);
      if (other) touch(other);
    }
    for (const p of proposals.values()) if (p.from === c.id || p.to === c.id) withdrawProposal(p);
    if (forced) spill(c, c.kept.treasury?.at);
    for (const x of clans.values()) for (const d of x.kept.dues) if (d.to === c.id) d.until = 0;
    for (const zone of c.land.keys()) unland(c, zone);
    const people = [...c.members.keys()];
    for (const p of people) {
      memberOf.delete(p);
      rows.mark('clan_members', { player_id: p });
      handle.publish('member', p, undefined);
    }
    for (const [player, mine] of invites) if (mine.has(c.id)) uninvite(player, c.id);
    clans.delete(c.id);
    stale.delete(c.id);
    channels.add(c.channel);
    // Kept for the wars and ledgers that name it. Its name and its tag are free again.
    const at = now();
    rows.mark('clans', { id: c.id }, () => ({ name: c.name, name_key: `#${c.id}`, tag: `#${c.id}`, color: c.color, motto: '', leader_id: c.leader, channel_id: null, created_at: c.createdAt, disbanded_at: at, tax_percent: 0, data: {} }));
    for (const r of c.roles.values()) rows.mark('clan_roles', { id: r.id });
    handle.publish('clan', c.id, undefined);
    redraw();
    for (const p of people) tell(p);
  }

  // ---- Treasury ------------------------------------------------------------------------------------------------------
  /** Back in the chest. What no longer fits falls at its foot: nothing is ever lost. */
  function shelve(c: Clan, stacks: ItemStack[]): void {
    const over = store(c.kept.stock, stacks);
    const at = c.kept.treasury?.at;
    // Without a treasury the stock is empty, for it fell with it: everything fits.
    if (over.length && at) ctx.mail({ zone: zoneIdAt(at.x, at.y) }, 'spill', { at, stacks: over });
  }
  /** What was kept falls there, whoever is around. What is still owed for a war stays owed. */
  function spill(c: Clan, at: Pos | undefined): void {
    const stacks = [...full(c.kept.stock), ...Object.values(c.kept.owed).flatMap(full), ...c.kept.dues.flatMap((d) => full(d.slots))];
    Object.assign(c.kept, { stock: empty(TREASURY_SLOTS), owed: {}, dues: c.kept.dues.flatMap((d) => (d.missing.length ? [{ ...d, slots: empty(32) }] : [])) });
    if (stacks.length && at) ctx.mail({ zone: zoneIdAt(at.x, at.y) }, 'spill', { at, stacks });
  }
  const hand = (player: number, stacks: ItemStack[], key: string): void => {
    if (stacks.length) ctx.mail({ player }, 'items', { stacks, reason: textOf(many(key, stacks), things(stacks)) });
  };
  /** The winner is served first, from what is there and from what comes. */
  function settle(c: Clan): void {
    for (const d of c.kept.dues) {
      const aside: Goods[] = [];
      d.missing = d.missing.flatMap(({ item, qty }) => {
        const got = draw(c.kept.stock, item, qty);
        const over = store(d.slots, got);
        shelve(c, over);
        const left = qty - got.reduce((n, s) => n + s.qty, 0) + over.reduce((n, s) => n + s.qty, 0);
        if (left < qty) aside.push({ item, qty: qty - left });
        return left ? [{ item, qty: left }] : [];
      });
      // Their own goods leave the shelf: they have to read where they went.
      if (aside.length) write(c, many('clan.log.aside', aside), { clan: d.name, ...things(aside) });
    }
  }
  /** It stands where he stands, and it is theirs. */
  function atTreasury(c: Clan, { player, at }: Stand): boolean {
    if (c.kept.treasury && at === c.kept.treasury.entity) return true;
    no(player, c.kept.treasury ? 'clan.no.treasury' : 'clan.no.treasuryYet');
    return false;
  }

  // ---- Diplomacy -----------------------------------------------------------------------------------------------------
  function sever(key: string, r: Relation): void {
    relations.delete(key);
    rows.mark('clan_relations', { a: r.a, b: r.b });
    handle.publish('pact', key, undefined);
    if (r.channel !== undefined) channels.add(r.channel);
  }
  function bind(x: number, y: number, kind: Relation['kind'], until?: number): void {
    const key = pairKey(x, y);
    const before = relations.get(key);
    const [a, b] = pair(x, y);
    const r: Relation = { a, b, kind, since: now(), ...(until !== undefined && { until }), ...(kind === 'alliance' && { channel: before?.channel ?? ctx.newId(), key: before?.key ?? newKey() }) };
    if (before?.channel !== undefined && r.channel === undefined) channels.add(before.channel);
    if (r.channel !== undefined) channels.add(r.channel);
    relations.set(key, r);
    saveRelation(r);
    handle.publish('pact', key, { a, b, kind, ...(until !== undefined && { until }) });
    stale.add(x).add(y);
  }
  const truceOf = (c: Clan, other: number): number => c.kept.truces?.[other] ?? 0;
  const saveProposal = (p: Proposal): void => rows.mark('clan_proposals', { id: p.id }, () => ({ from_clan: p.from, to_clan: p.to, kind: p.kind, days: p.days, created_at: p.at, refused: p.refused }));
  /** What was offered between these two and no longer has an object. */
  const settled = (x: number, y: number, kinds: readonly Proposal['kind'][]): void => {
    for (const p of proposals.values()) if (kinds.includes(p.kind) && pairKey(p.from, p.to) === pairKey(x, y)) withdrawProposal(p);
  };
  function withdrawProposal(p: Proposal): void {
    proposals.delete(p.id);
    rows.mark('clan_proposals', { id: p.id });
    stale.add(p.from).add(p.to);
  }
  /**
   * A word between clans is carried: to somebody of theirs who is there, to their land, or to one of their stations by a radio path. Nobody
   * negotiates with a name on a list.
   */
  async function reached(stand: Stand, other: number): Promise<boolean> {
    if (stand.near.includes(other)) return true;
    const nodes = async (sql: string, id: number): Promise<number[]> => (await ctx.db.query<{ id: string }>(sql, [id])).rows.map((r) => Number(r.id));
    const [from, to] = await Promise.all([nodes('SELECT id FROM radio_nodes WHERE entity_id = $1', stand.player), nodes('SELECT id FROM radio_nodes WHERE clan_id = $1 AND entity_id IS DISTINCT FROM owner_id', other)]);
    return from.length > 0 && to.length > 0 && ctx.service('radio').call('linked', { from, to });
  }
  function begin(w: War): void {
    w.begun = true;
    chronicle(w.a, w.b, 'diplo.war.begins', { a: w.names[0], b: w.names[1] });
    for (const p of w.people.keys()) say(p, 'war.begins', { a: w.names[0], b: w.names[1] }, 'warning');
    stale.add(w.a).add(w.b);
  }
  function finish(w: War, outcome: Outcome | 'peace' | 'calledOff', how: 'score' | 'white' | 'time' | 'peace' | 'gone' | 'calledOff'): void {
    wars.delete(w.id);
    saveWar(w, outcome);
    handle.publish('war', w.id, undefined);
    const people = [...w.people.keys()];
    for (const p of people) publishSides(p);
    const [a, b] = [clans.get(w.a), clans.get(w.b)];
    const won = outcome === 'attacker' || outcome === 'defender';
    const [winner, loser] = outcome === 'defender' ? [w.names[1], w.names[0]] : w.names;
    const points = outcome === 'defender' ? { won: w.defenderScore, lost: w.attackerScore } : { won: w.attackerScore, lost: w.defenderScore };
    chronicle(w.a, w.b, won ? `diplo.war.${how === 'score' ? 'won' : how}` : `diplo.war.${how}`, { winner, loser, a: w.names[0], b: w.names[1], ...points });
    for (const p of people) say(p, outcome === 'attacker' && w.goal === 'tribute' && how !== 'gone' ? 'war.over.tribute' : won ? 'war.over.won' : `war.over.${outcome}`, { winner, loser, a: w.names[0], b: w.names[1] });
    settled(w.a, w.b, ['peace']);
    // There was no war: nobody is bound by its end, and the one who called for it does not call again at once.
    if (a && b && outcome === 'calledOff') a.kept.calledOff = { ...a.kept.calledOff, [b.id]: now() + TRUCE_MS };
    else if (a && b) {
      const until = now() + TRUCE_MS;
      bind(a.id, b.id, 'pact', until);
      for (const [x, y] of [[a, b], [b, a]] as const) x.kept.truces = { ...x.kept.truces, [y.id]: until };
      if (outcome === 'attacker' && w.goal === 'territory') {
        for (const zone of b.land.keys()) unland(b, zone);
        b.kept.landless = now() + TRUCE_MS;
        chronicle(a.id, b.id, 'diplo.land.lost', { winner, loser });
        redraw();
      }
      if (outcome === 'attacker' && w.goal === 'tribute') {
        b.kept.dues.push({ to: a.id, name: a.name, slots: empty(32), missing: structuredClone(w.tribute), until: now() + TRUCE_MS });
        settle(b);
      }
    }
    for (const c of [a, b]) if (c) touch(c);
    // Those who had left are told too: nobody is after them any more.
    for (const p of people) if (outside(w, p)) tell(p);
  }
  function score(w: War, by: number, points: number): void {
    if (by === w.a) w.attackerScore = Math.min(w.attackerScore + points, 65_535);
    else w.defenderScore = Math.min(w.defenderScore + points, 65_535);
    saveWar(w);
    stale.add(w.a).add(w.b);
    const outcome = warOutcome(w, now());
    if (outcome && outcome !== 'spent') finish(w, outcome, 'score');
  }

  // ---- Intents -------------------------------------------------------------------------------------------------------
  async function act(stand: Stand & { act: Act }): Promise<void> {
    const { player, name, act: a } = stand;
    const mine = memberOf.get(player)?.members.get(player);
    if (mine) mine.name = name;
    switch (a.name) {
      case 'clan.create': {
        const [label, tag] = [ctx.cleanText(a.data.name).trim(), cleanTag(ctx.cleanText(a.data.tag))];
        if (memberOf.has(player)) return no(player, 'clan.no.already');
        if (!validName(label)) return no(player, 'clan.no.name');
        if (!tag) return no(player, 'clan.no.tag');
        if (!validColor(a.data.color)) return no(player, 'clan.no.color');
        if ([...clans.values()].some((c) => clanKey(c.name) === clanKey(label))) return no(player, 'clan.no.nameTaken');
        if ([...clans.values()].some((c) => c.tag === tag)) return no(player, 'clan.no.tagTaken');
        const c: Clan = { id: ctx.newId(), name: label, tag, color: a.data.color, motto: '', leader: player, channel: ctx.newId(), createdAt: now(), tax: 0, kept: { key: newKey(), stock: empty(TREASURY_SLOTS), owed: {}, dues: [], fallen: [] }, roles: new Map(), members: new Map(), land: new Map() };
        clans.set(c.id, c);
        saveClan(c);
        for (const r of FIRST_ROLES) {
          const role = { id: ctx.newId(), ...r };
          c.roles.set(role.id, role);
          saveRole(c, role);
        }
        enlist(c, player, name, [...c.roles.values()][0]!);
        write(c, 'clan.log.founded', { who: name, clan: label });
        return say(player, 'clan.founded', { clan: label }, 'success');
      }
      case 'clan.settings': {
        const own = mandate(player, 'settings');
        if (!own) return;
        if (!validColor(a.data.color)) return no(player, 'clan.no.color');
        const motto = ctx.cleanText(a.data.motto);
        if (motto === own.c.motto && a.data.color === own.c.color) return;
        if (!calm(own.c, 'settings', player)) return;
        if (motto !== own.c.motto) write(own.c, motto ? 'clan.log.motto' : 'clan.log.noMotto', { who: name, motto });
        const repaint = own.c.color !== a.data.color;
        Object.assign(own.c, { color: a.data.color, motto });
        touch(own.c);
        if (repaint && own.c.land.size) redraw();
        return say(player, 'clan.saved', {}, 'success');
      }
      case 'clan.disband': {
        const own = mandate(player);
        if (!own) return;
        if (own.c.leader !== player) return no(player, 'clan.no.leader');
        if (openWars(own.c.id).length) return no(player, 'clan.no.war');
        if (!bare(own.c)) return no(player, 'clan.no.full');
        disband(own.c);
        return say(player, 'clan.disbanded', { clan: own.c.name });
      }
      case 'clan.answer': {
        const c = clans.get(a.data.clan);
        const invite = invites.get(player)?.get(a.data.clan);
        if (!c || !invite || invite.until < now()) return no(player, 'clan.no.invite');
        if (!a.data.accept) return uninvite(player, c.id);
        if (memberOf.has(player)) return no(player, 'clan.no.already');
        if (c.members.size >= MAX_MEMBERS) return no(player, 'clan.no.room');
        // He fights them under another flag, which he cannot take off.
        if (openWars(c.id).some((w) => w.people.has(player) && w.people.get(player) !== c.id)) return no(player, 'clan.no.enemy');
        enlist(c, player, name, [...c.roles.values()].toSorted((x, y) => y.rank - x.rank)[0]!);
        write(c, 'clan.log.joined', { who: name, by: invite.by });
        return say(player, 'clan.joined', { clan: c.name }, 'success');
      }
      case 'clan.leave': {
        const own = mandate(player);
        if (!own) return;
        if (own.c.leader === player) return no(player, own.c.members.size > 1 ? 'clan.no.heir' : 'clan.no.last');
        write(own.c, 'clan.log.left', { who: name });
        part(own.c, player);
        return say(player, openWars(own.c.id).length ? 'clan.left.war' : 'clan.left', { clan: own.c.name });
      }
      case 'clan.kick': {
        const own = mandate(player, 'kick');
        const target = own?.c.members.get(a.data.player);
        if (!own || !target) return;
        if (!canManage(own.role, own.c.roles.get(target.role)!, 'kick')) return no(player, 'clan.no.rank');
        write(own.c, 'clan.log.kicked', { who: target.name, by: name });
        part(own.c, target.player);
        // His doors, his land, his friends: what he may do has just changed.
        say(target.player, 'clan.kicked', { clan: own.c.name }, 'warning');
        return say(player, 'clan.kick.done', { who: target.name }, 'success');
      }
      case 'clan.role.save': {
        const own = mandate(player, 'roles');
        if (!own) return;
        const { c } = own;
        const before = a.data.role === undefined ? undefined : c.roles.get(a.data.role);
        const label = ctx.cleanText(a.data.name).trim();
        const role: Role = { id: before?.id ?? ctx.newId(), name: label, permissions: (a.data.permissions & ALL_CLAN_PERMISSIONS) >>> 0, rank: a.data.rank };
        if (a.data.role !== undefined && !before) return;
        if (!label) return no(player, 'clan.no.roleName');
        if (role.rank === 0 || (before && !canGrant(own.role, before)) || !canGrant(own.role, role)) return no(player, 'clan.no.rank');
        if (!before && c.roles.size >= MAX_ROLES) return no(player, 'clan.no.roles');
        const heard = listeners(c);
        c.roles.set(role.id, role);
        saveRole(c, role);
        for (const m of c.members.values()) if (m.role === role.id) publishMember(c, m);
        const after = new Set(listeners(c));
        tune(c, heard.some((p) => !after.has(p)));
        touch(c);
        return say(player, 'clan.saved', {}, 'success');
      }
      case 'clan.role.delete': {
        const own = mandate(player, 'roles');
        const role = own?.c.roles.get(a.data.role);
        if (!own || !role) return;
        if (role.rank === 0 || !canGrant(own.role, role)) return no(player, 'clan.no.rank');
        if ([...own.c.members.values()].some((m) => m.role === role.id)) return no(player, 'clan.no.roleUsed');
        if (own.c.roles.size <= 2) return no(player, 'clan.no.lastRole');
        own.c.roles.delete(role.id);
        rows.mark('clan_roles', { id: role.id });
        return touch(own.c);
      }
      case 'clan.role.assign': {
        const own = mandate(player, 'roles');
        const [target, role] = [own?.c.members.get(a.data.player), own?.c.roles.get(a.data.role)];
        if (!own || !target || !role || target.role === role.id) return;
        if (!canManage(own.role, own.c.roles.get(target.role)!, 'roles') || !canGrant(own.role, role)) return no(player, 'clan.no.rank');
        const heard = listeners(own.c).includes(target.player);
        target.role = role.id;
        saveMember(own.c, target);
        publishMember(own.c, target);
        tune(own.c, heard && !listeners(own.c).includes(target.player));
        write(own.c, 'clan.log.role', { who: target.name, by: name, role: role.name.startsWith('clan.role.') ? { t: 'key', v: role.name } : role.name });
        return touch(own.c);
      }
      case 'clan.leader': {
        const own = mandate(player);
        if (!own) return;
        const target = own.c.members.get(a.data.player);
        if (own.c.leader !== player) return no(player, 'clan.no.leader');
        if (!target || target.player === player) return;
        crown(own.c, target.player);
        write(own.c, 'clan.log.leader', { who: target.name, by: name });
        return say(target.player, 'clan.leader.you', { clan: own.c.name });
      }
      case 'clan.withdraw': {
        const own = mandate(player, 'treasuryWithdraw');
        if (!own || !atTreasury(own.c, stand)) return;
        const { stock } = own.c.kept;
        if (!a.data.qty || countItem(stock, a.data.item) < a.data.qty) return no(player, 'clan.no.goods');
        const stacks = draw(stock, a.data.item, a.data.qty);
        hand(player, stacks, 'clan.withdrawn');
        ctx.events.emit('goods.moved', { how: 'withdrawal', from: { clan: own.c.id }, to: { player }, stacks });
        write(own.c, 'clan.log.withdraw', { who: name, ...things(stacks) });
        return touch(own.c);
      }
      case 'clan.tax': {
        const own = mandate(player, 'economy');
        if (!own || own.c.tax === a.data.percent) return;
        if (a.data.percent > MAX_TAX) return no(player, 'clan.no.tax', { max: MAX_TAX });
        if (!calm(own.c, 'tax', player)) return;
        own.c.tax = a.data.percent;
        write(own.c, a.data.percent ? 'clan.log.tax' : 'clan.log.noTax', { who: name, percent: a.data.percent });
        touch(own.c);
        return say(player, 'clan.saved', {}, 'success');
      }
      case 'clan.share': {
        const own = mandate(player, 'economy');
        const target = own?.c.members.get(a.data.player);
        if (!own || !target) return;
        target.share = a.data.weight;
        saveMember(own.c, target);
        return void stale.add(own.c.id);
      }
      case 'clan.payout': {
        const own = mandate(player, 'economy');
        if (!own || !atTreasury(own.c, stand)) return;
        const { c } = own;
        const people = [...c.members.values()];
        const wanted = new Map<number, number>();
        for (const { item, qty } of a.data.goods) wanted.set(item, (wanted.get(item) ?? 0) + qty);
        if (![...wanted.values()].some((q) => q) || [...wanted].some(([item, qty]) => countItem(c.kept.stock, item) < qty)) return no(player, 'clan.no.goods');
        const shared: ItemStack[] = [];
        for (const [item, qty] of wanted) {
          const { parts } = shareOut(qty, people.map((m) => m.share));
          for (const [i, m] of people.entries()) {
            if (!parts[i]) continue;
            const stacks = draw(c.kept.stock, item, parts[i]);
            const over = store((c.kept.owed[m.player] ??= empty(32)), stacks);
            store(c.kept.stock, over);
            shared.push({ item, qty: parts[i] - over.reduce((n, s) => n + s.qty, 0) });
          }
        }
        if (!shared.some((s) => s.qty)) return no(player, 'clan.no.share');
        write(c, many('clan.log.payout', shared), { who: name, n: people.filter((m) => m.share).length, ...things(shared) });
        touch(c);
        return say(player, 'clan.paid', {}, 'success');
      }
      case 'clan.collect': {
        const own = mandate(player);
        if (!own) return;
        const host = [...clans.values()].find((c) => stand.at !== undefined && c.kept.treasury?.entity === stand.at);
        if (!host) return no(player, 'clan.no.treasury');
        const due = host === own.c ? undefined : host.kept.dues.find((d) => d.to === own.c.id);
        if (due && !can(own.role.permissions, 'treasuryWithdraw')) return no(player, 'clan.no.right');
        const stacks = due ? full(due.slots) : host === own.c ? full(own.c.kept.owed[player] ?? []) : [];
        if (!stacks.length) return no(player, 'clan.no.owed');
        hand(player, stacks, 'clan.withdrawn');
        ctx.events.emit('goods.moved', { how: 'payout', from: { clan: host.id }, to: { player }, stacks });
        if (due) {
          due.slots = empty(32);
          chronicle(own.c.id, host.id, due.missing.length ? 'diplo.tribute.part' : 'diplo.tribute.paid', { winner: own.c.name, loser: host.name, who: name });
          if (!due.missing.length) host.kept.dues = host.kept.dues.filter((d) => d !== due);
          stale.add(own.c.id);
        } else {
          delete own.c.kept.owed[player];
          write(own.c, many('clan.log.collect', stacks), { who: name, ...things(stacks) });
        }
        return touch(host);
      }
      case 'clan.key.rotate': {
        const own = mandate(player, 'channelKey');
        if (!own) return;
        if (!calm(own.c, 'key', player)) return;
        tune(own.c, true);
        write(own.c, 'clan.log.key', { who: name });
        return say(player, 'clan.key.changed', {}, 'success');
      }
      case 'clan.log':
      case 'diplomacy.log': {
        const own = mandate(player);
        if (!own) return;
        const { c } = own;
        const here = c.kept.treasury !== undefined && (stand.at === c.kept.treasury.entity || (await reached({ ...stand, near: [] }, c.id)));
        const ours = a.name === 'clan.log';
        if (!here) return void ctx.send(player, a.name, { entries: [], more: false });
        // What was written since the last save is not there yet.
        await ctx.flush();
        const table = ours ? 'clan_log' : 'diplomatic_log';
        const { rows: found } = await ctx.db.query<{ id: string; at: string; text: I18nText }>(
          `SELECT id, at, text FROM ${table} WHERE ${ours ? 'clan_id = $1' : '(a = $1 OR b = $1)'} AND ($2::bigint IS NULL OR (at, id) < (SELECT at, id FROM ${table} WHERE id = $2)) ORDER BY at DESC, id DESC LIMIT ${PAGE + 1}`, [c.id, a.data.before ?? null]);
        return void ctx.send(player, a.name, { entries: found.slice(0, PAGE).map((r) => ({ id: Number(r.id), at: Number(r.at), text: r.text })), more: found.length > PAGE });
      }
      case 'diplomacy.propose': {
        if (!mandate(player, 'diplomacy')) return;
        if (!(await reached(stand, a.data.clan))) return no(player, 'diplo.no.reach');
        // Time has passed: a role may have been lost meanwhile.
        const own = mandate(player, 'diplomacy');
        const other = clans.get(a.data.clan);
        if (!own || !other || other === own.c) return;
        const { kind } = a.data;
        const [war, tie] = [warWith(own.c.id, other.id), relations.get(pairKey(own.c.id, other.id))];
        if (kind === 'peace' ? !war : war) return no(player, kind === 'peace' ? 'diplo.no.atPeace' : 'diplo.no.atWar');
        if (kind !== 'peace' && tie?.kind === 'alliance') return no(player, 'diplo.no.already');
        const days = kind === 'alliance' ? 0 : Math.min(Math.max(a.data.days, PACT_DAYS.min), PACT_DAYS.max);
        if (kind === 'pact' && (tie?.until ?? 0) >= now() + days * DAY) return no(player, 'diplo.no.shorter');
        for (const p of proposals.values()) if (p.from === own.c.id && p.to === other.id && p.kind === kind) withdrawProposal(p);
        const p: Proposal = { id: ctx.newId(), from: own.c.id, to: other.id, kind, days, at: now(), refused: false };
        proposals.set(p.id, p);
        saveProposal(p);
        stale.add(p.from).add(p.to);
        // Offered, taken back, offered again: their ledger is not a wall to write on.
        if (fresh(`${p.from}:${p.to}:${kind}`)) chronicle(p.from, p.to, `diplo.${kind}.offered`, { a: own.c.name, b: other.name, who: name, days });
        return say(player, 'diplo.sent', { clan: other.name }, 'success');
      }
      case 'diplomacy.answer': {
        const offer = proposals.get(a.data.proposal);
        if (!mandate(player, 'diplomacy') || !offer) return;
        const mineToo = offer.from === memberOf.get(player)?.id;
        if (!mineToo && !(await reached(stand, offer.from))) return no(player, 'diplo.no.reach');
        const own = mandate(player, 'diplomacy');
        const p = proposals.get(a.data.proposal);
        const other = clans.get(p?.from === own?.c.id ? p?.to ?? -1 : p?.from ?? -1);
        if (!own || !p || !other || (p.to !== own.c.id && p.from !== own.c.id)) return;
        const names = { a: other.name, b: own.c.name, who: name, days: p.days };
        // The one who made it takes it back: a proposal is accepted by the other side alone.
        if (p.from === own.c.id) return withdrawProposal(p);
        if (p.refused) return;
        if (!a.data.accept) {
          // The line stays with those who asked, until they put it away: an answer is not a silence.
          p.refused = true;
          saveProposal(p);
          return chronicle(other.id, own.c.id, `diplo.${p.kind}.refused`, names);
        }
        withdrawProposal(p);
        const war = warWith(own.c.id, other.id);
        if (p.kind === 'peace') return war && finish(war, 'peace', 'peace');
        if (war) return no(player, 'diplo.no.atWar');
        // Time has passed since it was offered: a word already given is never made shorter by a new one.
        const tie = relations.get(pairKey(own.c.id, other.id));
        const until = now() + p.days * DAY;
        if (tie?.kind === 'alliance') return no(player, 'diplo.no.already');
        if (p.kind === 'pact' && (tie?.until ?? 0) >= until) return no(player, 'diplo.no.shorter');
        bind(own.c.id, other.id, p.kind, p.kind === 'pact' ? until : undefined);
        settled(own.c.id, other.id, ['alliance', 'pact']);
        return chronicle(other.id, own.c.id, `diplo.${p.kind}.signed`, names, p.kind === 'alliance' ? 3 : 2);
      }
      case 'diplomacy.break': {
        const own = mandate(player, 'diplomacy');
        const other = clans.get(a.data.clan);
        const tie = own && other && relations.get(pairKey(own.c.id, other.id));
        if (!own || !other || !tie) return;
        const truce = truceOf(own.c, other.id);
        // An alliance made during a truce may be broken; the truce is still there under it.
        const until = Math.max(now() + BREAK_NOTICE_MS, truce);
        if (tie.kind === 'pact' && truce > now()) return no(player, 'diplo.no.truce');
        if (tie.kind === 'pact' && (tie.until ?? Infinity) <= until) return no(player, 'diplo.no.lapsing');
        const days = Math.floor((now() - tie.since) / DAY);
        // The doors close at once; the blades wait a day.
        bind(own.c.id, other.id, 'pact', until);
        return chronicle(own.c.id, other.id, `diplo.${tie.kind}.broken`, { a: own.c.name, b: other.name, who: name, days });
      }
      case 'war.declare': {
        if (!mandate(player, 'war')) return;
        if (!(await reached(stand, a.data.clan))) return no(player, 'diplo.no.reach');
        const own = mandate(player, 'war');
        const other = clans.get(a.data.clan);
        if (!own || !other || other === own.c) return;
        const tribute = a.data.goal === 'tribute' ? (a.data.tribute ?? []).filter((g) => g.qty && content.items.byId(g.item)) : [];
        if (!validSlot(a.data.slot)) return no(player, 'war.no.slot');
        if (a.data.goal === 'tribute' && !tribute.length) return no(player, 'war.no.tribute');
        if (a.data.goal === 'territory' && !other.land.size) return no(player, 'war.no.land');
        if (warWith(own.c.id, other.id)) return no(player, 'war.no.already');
        if (bound(relations.get(pairKey(own.c.id, other.id)), now())) return no(player, 'war.no.word');
        if ((own.c.kept.calledOff?.[other.id] ?? 0) > now()) return no(player, 'war.no.calledOff');
        if (openWars(own.c.id).length >= MAX_WARS) return no(player, 'war.no.fronts');
        if (openWars(other.id).length >= MAX_WARS) return no(player, 'war.no.theirFronts');
        const w: War = { id: ctx.newId(), a: own.c.id, b: other.id, goal: a.data.goal, tribute, declaredAt: now(), startsAt: now() + WAR_NOTICE_MS, endsAt: now() + WAR_NOTICE_MS + WAR_MS, slot: a.data.slot, attackerScore: 0, defenderScore: 0, target: WAR_TARGET, begun: false, people: new Map(), names: [own.c.name, other.name] };
        wars.set(w.id, w);
        saveWar(w);
        handle.publish('war', w.id, front(w));
        for (const c of both(w)) for (const p of c.members.keys()) side(w, p, c.id);
        settled(w.a, w.b, ['alliance', 'pact']);
        chronicle(w.a, w.b, many(`diplo.war.${w.goal}`, tribute), { a: w.names[0], b: w.names[1], who: name, ...(tribute.length && things(tribute)) });
        // A matter of safety: who may strike you is never hidden behind a radio.
        for (const p of w.people.keys()) say(p, 'war.declared', { a: w.names[0], b: w.names[1] }, 'warning');
        return void stale.add(w.a).add(w.b);
      }
      case 'war.surrender': {
        const own = mandate(player, 'war');
        const w = wars.get(a.data.war);
        if (!own) return;
        if (!w || (w.a !== own.c.id && w.b !== own.c.id)) return no(player, 'diplo.no.atPeace');
        // Nobody has fought yet: the one who declared it takes it back, and wins nothing by it, not even a truce.
        if (w.a === own.c.id && now() < w.startsAt) return finish(w, 'calledOff', 'calledOff');
        return finish(w, w.a === own.c.id ? 'defender' : 'attacker', 'white');
      }
    }
  }

  // ---- Time ----------------------------------------------------------------------------------------------------------
  function tick(): void {
    for (const id of stale) for (const p of clans.get(id)?.members.keys() ?? []) tell(p);
    for (const w of wars.values()) if (stale.has(w.a) || stale.has(w.b)) for (const p of w.people.keys()) if (outside(w, p)) tell(p);
    stale.clear();
    const t = performance.now();
    if (map.dirty && t >= map.next) {
      map = { dirty: false, next: t + MAP_MS };
      ctx.sendAll('clan.territories', territories());
    }
    // At once: who has just been excluded still has the key.
    if (channels.size && t >= retune) void tuneRadio();
    if (t < next) return;
    next = t + TICK_MS;
    const at = now();
    watchRadio().catch(() => undefined);
    if (at >= purge) {
      purge = at + DAY;
      trim().catch(() => undefined);
    }
    for (const [p, s] of stands) if (t - s.seen > STAND_MS) leaveStand(p);
    for (const [id, l] of letters) if (l.until < at) letters.delete(id);
    for (const [player, mine] of invites) for (const [clan, i] of mine) if (i.until < at) uninvite(player, clan);
    for (const p of proposals.values()) if (p.at + PROPOSAL_MS < at) withdrawProposal(p);
    for (const [key, r] of relations) if (r.until !== undefined && r.until <= at) {
      sever(key, r);
      chronicle(r.a, r.b, 'diplo.lapsed', { a: clans.get(r.a)?.name ?? '?', b: clans.get(r.b)?.name ?? '?' });
      stale.add(r.a).add(r.b);
    }
    for (const w of wars.values()) {
      if (!w.begun && at >= w.startsAt) begin(w);
      if (warOutcome(w, at) === 'spent') finish(w, 'spent', 'time');
    }
    for (const c of clans.values()) for (const d of c.kept.dues) if (d.until <= at) {
      c.kept.dues = c.kept.dues.filter((x) => x !== d);
      shelve(c, full(d.slots));
      if (d.missing.length || full(d.slots).length) chronicle(c.id, d.to, d.missing.length ? 'diplo.tribute.unpaid' : 'diplo.tribute.left', { loser: c.name, winner: d.name });
      touch(c);
    }
    for (const [key, when] of asked) if (t - when > TICK_MS) asked.delete(key);
    for (const [key, when] of lately) if (at - when > SAME_VICTIM_MS) lately.delete(key);
  }
  /** A ledger keeps its last pages, and the first line: who founded the clan. shortcut: reads the whole table, once a day; by clan when it is large. */
  async function trim(): Promise<void> {
    await ctx.db.query(`DELETE FROM clan_log l USING (SELECT id, row_number() OVER (PARTITION BY clan_id ORDER BY at DESC, id DESC) AS n FROM clan_log) x WHERE x.id = l.id AND x.n > ${LEDGER_LINES} AND l.text->>'key' <> 'clan.log.founded'`);
  }
  function greet(player: number): void {
    tell(player);
    ctx.send(player, 'clan.territories', territories());
    for (const [id, i] of invites.get(player) ?? []) if (clans.has(id)) tellInvite(player, clans.get(id)!, i);
  }
  function leaveStand(player: number): void {
    stands.delete(player);
    if (memberOf.has(player)) tell(player);
  }

  ctx.onMail('treasury', (_to, { clan, stacks, player, entity }) => {
    const c = clans.get(clan);
    const fallen = [...clans.values()].flatMap((x) => x.kept.fallen).find((f) => f.entity === entity);
    // It fell while the deposit was under way: so does the deposit.
    if (fallen) return ctx.mail({ zone: zoneIdAt(fallen.at.x, fallen.at.y) }, 'spill', { at: fallen.at, stacks });
    const over = c && (entity === undefined || entity === c.kept.treasury?.entity) ? store(c.kept.stock, stacks) : stacks;
    hand(player, over, 'clan.returned');
    if (over.length) ctx.events.emit('goods.moved', { how: 'withdrawal', from: { clan }, to: { player }, stacks: over });
    if (!c) return;
    if (over.length === stacks.length && over.every((s, i) => s.qty === stacks[i]!.qty)) return;
    write(c, 'clan.log.deposit', { who: c.members.get(player)?.name ?? '?', ...things(stacks) });
    settle(c);
    touch(c);
  });
  ctx.onMail('clan.built', (_to, { entity, at, by }) => {
    const c = memberOf.get(by);
    if (!c || c.kept.treasury || [...clans.values()].some((x) => x.kept.treasury?.entity === entity)) return;
    c.kept.treasury = { entity, at };
    write(c, 'clan.log.treasury', { who: c.members.get(by)!.name });
    touch(c);
    say(by, 'clan.treasury.open', { clan: c.name }, 'success');
  });
  function claimLost(claim: number): void {
    for (const c of clans.values()) for (const [zone, l] of c.land) if (l.claim === claim) {
      unland(c, zone);
      write(c, 'clan.log.landLost', {});
      touch(c);
      redraw();
    }
  }
  ctx.onMail('clan.fallen', (_to, { entity, at }) => {
    claimLost(entity);
    const c = [...clans.values()].find((x) => x.kept.treasury?.entity === entity);
    if (!c) return;
    delete c.kept.treasury;
    c.kept.fallen = [...c.kept.fallen, { entity, at }].slice(-8);
    if (!bare(c)) write(c, 'clan.log.fallen', {});
    spill(c, at);
    touch(c);
  });

  ctx.gauge('clans', () => clans.size);
  ctx.gauge('clan_wars', () => wars.size);
  ctx.defineService('clans', {
    start,
    stop: clear,
    tick,
    persist: rows,
    methods: {
      act: async (a) => {
        // Reading a ledger saves everything first: that costs more than it does to ask.
        if (a.act.name === 'clan.log' || a.act.name === 'diplomacy.log') {
          const t = performance.now();
          if (t - (asked.get(`${a.player}:${a.act.name}`) ?? -Infinity) < 100) return;
          asked.set(`${a.player}:${a.act.name}`, t);
        }
        await act(a);
      },
      stand({ greet: hello, ...s }) {
        const before = stands.get(s.player);
        if (s.at === undefined) stands.delete(s.player);
        else stands.set(s.player, { ...s, seen: performance.now() });
        const m = memberOf.get(s.player)?.members.get(s.player);
        if (m) m.name = s.name;
        if (hello) return greet(s.player);
        if (before?.at !== s.at && m) tell(s.player);
      },
      async invite({ player, name, ...to }) {
        const own = mandate(player, 'invite');
        if (!own) return;
        if (own.c.members.size >= MAX_MEMBERS) return no(player, 'clan.no.room');
        if ('callsign' in to) {
          const letter = ctx.newId();
          letters.set(letter, { clan: own.c.id, by: name, player, until: now() + INVITE_MS });
          const known = await ctx.service('radio').call('person', { by: player, callsign: to.callsign });
          if (known === undefined) return no(player, 'clan.no.callsign');
          ctx.service('radio').cast('payload.send', { player, to: to.callsign, payload: { clanInvite: letter }, bytes: 24 });
          // Nothing more: whether it arrived, only an answer will tell.
          return say(player, 'clan.invite.sent', { who: to.callsign });
        }
        if (memberOf.has(to.who)) return no(player, 'clan.no.taken');
        ask(own.c, to.who, name);
        return say(player, 'clan.invite.said', {}, 'success');
      },
      'invite.heard'({ letter, player }) {
        const l = letters.get(letter);
        const c = l && clans.get(l.clan);
        letters.delete(letter);
        if (c && !memberOf.has(player) && !ctx.allowed('hear', player, l.player)) ask(c, player, l.by);
      },
      land({ player, claim, on, zone, owner }) {
        const own = mandate(player, 'territory');
        if (!own) return;
        const { c } = own;
        if (!on) {
          const cell = [...c.land].find(([, l]) => l.claim === claim)?.[0];
          if (cell === undefined || !calm(c, 'land', player)) return;
          unland(c, cell);
          write(c, 'clan.log.landLeft', { who: c.members.get(player)!.name });
        } else {
          if (zone === undefined || owner === undefined || memberOf.get(owner) !== c) return no(player, 'clan.no.claim');
          if ((c.kept.landless ?? 0) > now()) return no(player, 'clan.no.landless');
          const holder = [...clans.values()].find((x) => x.land.has(zone));
          if (holder) return no(player, holder === c ? 'clan.no.landOurs' : 'clan.no.landTaken', { clan: holder.name });
          if (c.land.size >= territoryLimit(c.members.size)) return no(player, 'clan.no.landMax', { n: territoryLimit(c.members.size) });
          if (!calm(c, 'land', player)) return;
          c.land.set(zone, { claim, owner });
          rows.mark('clan_territories', { zone_id: zone }, () => ({ clan_id: c.id, claim_id: claim, owner_id: owner }));
          write(c, 'clan.log.land', { who: c.members.get(player)!.name });
          say(player, 'clan.land.ours', { clan: c.name }, 'success');
        }
        touch(c);
        redraw();
      },
      'war.fact'(fact) {
        const us = sidesOf(fact.by);
        for (const victim of 'victim' in fact ? [fact.victim] : fact.owners) {
          const w = opposed(wars.values(), us, sidesOf(victim), now()) as War | undefined;
          if (!w) continue;
          const by = w.people.get(fact.by)!;
          if ('victim' in fact) {
            const key = `${w.id}:${victim}`;
            if (!fresh(key)) return;
            return score(w, by, KILL_POINTS);
          }
          const def = content.structures.get(fact.structure);
          if (def?.category === 'treasury') chronicle(w.a, w.b, 'diplo.war.treasury', { a: by === w.a ? w.names[0] : w.names[1], b: by === w.a ? w.names[1] : w.names[0] });
          return score(w, by, razePoints(def?.category ?? ''));
        }
      },
      'war.score'({ by, against, points, reason }) {
        // Counted from the events, which know the victim and the structure.
        if (reason === 'kill' || reason === 'structure') return;
        const w = warWith(by, against);
        if (w && warActive(w, now()) && points > 0) score(w, by, Math.floor(points));
      },
      'claim.removed': ({ claim }) => claimLost(claim),
      async forget({ player }) {
        const c = memberOf.get(player);
        const name = c?.members.get(player)?.name;
        if (c && c.members.size === 1) disband(c, true);
        else if (c) {
          if (c.leader === player) crown(c, heir(c, player)!.player);
          part(c, player);
        }
        for (const w of wars.values()) if (w.people.delete(player)) {
          rows.mark('war_participants', { war_id: w.id, player_id: player });
          publishSides(player);
        }
        for (const [clan] of invites.get(player) ?? []) uninvite(player, clan);
        stands.delete(player);
        await ctx.flush();
        await ctx.db.query('DELETE FROM war_participants WHERE player_id = $1', [player]);
        // The ledgers keep the fact and lose the name. Names are unique: nobody else is erased.
        const said = JSON.stringify(name ?? (await ctx.db.query<{ name: string }>('SELECT name FROM players WHERE id = $1', [player])).rows[0]?.name ?? '');
        if (said !== '""') for (const table of ['clan_log', 'diplomatic_log']) await ctx.db.query(`UPDATE ${table} SET text = replace(text::text, $1, '"v": "…"')::jsonb WHERE position($1 in text::text) > 0`, [`"v": ${said}`]);
      },
    },
  });
  function ask(c: Clan, player: number, by: string): void {
    const invite = { by, until: now() + INVITE_MS };
    invitesOf(player).set(c.id, invite);
    const inviter = [...c.members.values()].find((m) => m.name === by)?.player ?? c.leader;
    rows.mark('clan_invites', { clan_id: c.id, player_id: player }, () => ({ invited_by: inviter, expires_at: invite.until }));
    tellInvite(player, c, invite);
  }
}
