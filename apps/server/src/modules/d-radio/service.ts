import { content } from '@bml/content';
import { CARRIER } from '@bml/content/d-radio/beacons';
import {
  type ClientMessages, DAY_MS, DISTANCE_BANDS, type HopFailure, type I18nText, type NodeRole, type RadioBand, type RadioPayload, type ServerMessages, type ItemStack, type Pos, type Spoken, type Vec, type Weather, ZONE_TILES,
  deltaX, hash, weatherAt, zoneIdAt, zoneOrigin,
} from '@bml/shared';
import { callsignError, callsignKey, drawCallsign } from '@bml/shared/rules/d-radio/callsign';
import { hearVoice } from '@bml/shared/rules/d-radio/index';
import { ADVERT_BYTES, LORA_KHZ, OVERHEAD_BYTES } from '@bml/shared/rules/d-radio/lora';
import { middleOf } from '@bml/shared/rules/d-radio/site';
import { solarStorm, strikes } from '@bml/shared/rules/d-radio/sky';
import { metresBetween } from '@bml/shared/rules/d-radio/waves';
import { createHash, randomBytes } from 'node:crypto';
import type { ServerContext } from '../../core/api.ts';
import { Air, type Hop, type Node, type Packet, type Saved, type Signal, type Station, type Verdict } from './air.ts';
import { type Beacon, beaconLine, beaconSignal, beaconsAround, isBeaconName, turn } from './beacons.ts';
import { mayUse } from './rights.ts';
import { Rows, persistRows } from './rows.ts';

/** Intents that the zone only checks and passes on. */
export const FORWARDED = [
  'radio.send', 'radio.advert', 'radio.channel.create', 'radio.channel.join', 'radio.channel.leave', 'radio.contact.forget', 'radio.route.reset', 'radio.room.login', 'radio.room.history',
  'radio.room.configure', 'radio.bearing', 'radio.map', 'radio.cards',
] as const;
type Forwarded = (typeof FORWARDED)[number];
export type Act = { [K in Forwarded]: { name: K; data: ClientMessages[K] } }[Forwarded] | { name: 'callsign'; data: { node: number; callsign: string } };

declare module '@bml/shared/registry' {
  interface RadioMethods {
    /** What a player can operate now. Repeated while he is there: without news for a while, nobody is at the set. */
    attend: [{ player: number; /** Those he carries */ sets: Station[]; at: number[] }, void];
    /** An intent the zone has checked: the node is one he can operate. */
    act: [{ player: number; act: Act }, void];
  }
  interface Mail {
    /** To the radio service: a cable drawn from one station to another, with the rolls it took. They come back if it cannot be joined. */
    'radio.cable': { a: number; b: number; player: number; stacks: ItemStack[] };
  }
  interface Effects {
    /** From the radio service to the process of the player, who emits the event of the same name. */
    'radio.contact': { first: boolean };
  }
}

const PUBLIC = 1;
/** Real time. */
const GONE_MS = 15_000;
const KEPT = { contacts: 256, channels: 64, posts: 200, edges: 20_000, senders: 5000, heard: 200 };
const HEARD_MS = 10 * 60_000;
const ADVERT_MS = DAY_MS / 4;
const LISTEN_MS = 2000;
const PAGE = 12;
/** Members a room writes to at once. The others wait their turn: one message must not fill the air. */
const AT_ONCE = 3;
/** One who does not answer is tried again twice, later and later, then once for what is said after that, until he gives a sign: each try floods the region. */
const WAIT_MS = 5 * 60_000;
const CALLS = 3;

type Person = { id: number; seen: number; /** He was told what he has */ greeted: boolean; nodes: Set<number>; shown: string; signals: Map<number, string>; listened: number; stale: boolean; storm: number };
type Contact = { node: number; callsign: string; role: NodeRole; band: RadioBand; route?: number[]; at: number; signal: Signal; cell?: number; who?: number };
type Channel = { id: number; name: string; kind: 'private' | 'clan' | 'alliance'; key: string; members: Set<number> };
type Post = { id: number; /** Order of arrival in this room */ seq: number; at: number; from: string; player?: number; text: string };
type Member = { node: number; last: number; /** Way that worked last time */ route?: number[]; /** Calls without an answer */ failed?: number; /** Not before */ wait?: number; /** Order of the last message of the room at the last call */ tried?: number };
type Room = { hash?: string; guests: boolean; /** `last`: order of the last one they have */ members: Record<number, Member>; notices: { notice: number; until: number; /** Who wrote it: a room only passes it on */ from?: string }[]; posts: Post[] };
type Heard = { player: number; at: number; band: RadioBand; /** Where he was when he heard it */ here: Pos; /** Cell it came from. Absent: from everywhere */ from?: number };
type Reply = { posts: Post[]; refused?: true; /** Member whose turn it is */ turn?: number };
type Way = { shown: number[]; taken: Map<number, { at: number; signal?: Signal }> };

export function radioService(ctx: ServerContext): void {
  const rows = new Rows();
  let air!: Air;
  let people = new Map<number, Person>();
  let ears = new Map<number, Set<number>>();
  let contacts = new Map<number, Map<number, Contact>>();
  let channels = new Map<number, Channel>();
  let rooms = new Map<number, Room>();
  let callsigns = new Map<string, { callsign: string; player?: number; node?: number }>();
  let named = { player: new Map<number, string>(), node: new Map<number, string>() };
  let met = new Map<string, number>();
  let edges = new Map<string, { a: number; b: number; snr: number }>();
  let cables = new Map<number, { a: number; b: number }>();
  let senders = new Map<number, number>();
  let heard = new Map<number, Heard>();
  let quiet = new Map<string, number>();
  let ways = new Map<number, Way>();
  let turns = new Map<number, Set<number>>();
  let salt = 0;
  let next = 0;
  const now = (): number => ctx.clock.now();
  const weather = (zone: number): Weather => {
    const o = zoneOrigin(zone);
    return ctx.weather.at({ x: o.x + ZONE_TILES / 2, y: o.y + ZONE_TILES / 2, level: 0 });
  };
  /** Events of the world that touch the waves, there or everywhere: dB of noise, and 0 to 1 of blackout, at their full power. */
  const events = (effect: 'radioNoise' | 'hfBlackout', zone?: number): { level: number; until: number } => {
    let worst = { level: 0, until: 0 };
    for (const e of ctx.replica('worldEvent').values()) {
      if (now() < e.startsAt || now() >= e.endsAt) continue;
      if (e.zone !== undefined && (zone === undefined || Math.hypot(deltaX(zoneOrigin(zone).x, zoneOrigin(e.zone).x), zoneOrigin(zone).y - zoneOrigin(e.zone).y) > e.radius)) continue;
      const level = ((content.events.get(e.event)?.effects[effect] ?? 0) * e.power) / 255;
      if (level > worst.level) worst = { level, until: e.endsAt };
    }
    return worst;
  };
  const sun = (): { storm: number; until: number } => {
    const [own, event] = [solarStorm(now()), events('hfBlackout')];
    return event.level * 255 > own.storm ? { storm: Math.min(Math.round(event.level * 255), 255), until: event.until } : own;
  };
  const storm = (): number => sun().storm / 255;
  /** Keeps the newest entries of a map that only grows. */
  const trim = (map: Map<unknown, unknown>, max: number): void => {
    for (const key of map.keys()) {
      if (map.size <= max) return;
      map.delete(key);
    }
  };
  const reset = (): void => {
    rows.clear();
    for (const m of [people, ears, contacts, channels, rooms, callsigns, named.player, named.node, met, edges, cables, senders, heard, quiet, ways, turns]) m.clear();
    air = new Air({
      now, rng: ctx.rng, newId: ctx.newId, weather, storm, extra: (zone) => events('radioNoise', zone).level,
      attended: (id) => (ears.get(id)?.size ?? 0) > 0 || air.nodes.get(id)?.beacon !== undefined,
      progress, arrived, ended, overheard,
      edge(a, b, snr) {
        const key = a < b ? `${a}:${b}` : `${b}:${a}`;
        edges.delete(key);
        edges.set(key, { a, b, snr });
        trim(edges, KEPT.edges);
      },
      dirty(id) {
        if (air.nodes.has(id)) saveNode(id);
        else rows.later('radio_flights', id, () => {
          const flight = air.save(id);
          return flight && { flight };
        });
      },
    });
  };

  // ---- Storage -----------------------------------------------------------------------------------------------------
  function saveNode(id: number): void {
    rows.later('radio_nodes', id, () => {
      const n = air.nodes.get(id);
      if (!n) return undefined;
      const { duty, paths: _p, cables: _c, spentWh: _s, place: _l, ...spec } = n;
      const bank = air.banks.get(n.power.installation);
      if (bank) spec.power = { ...spec.power, chargeWh: bank.chargeWh, at: bank.at };
      const room = rooms.get(id);
      return { entity_id: n.entity ?? null, owner_id: n.owner ?? null, clan_id: n.clan ?? null, zone_id: zoneIdAt(n.pos.x, n.pos.y), callsign: n.callsign, spec, state: { duty, ...(room && { room: { ...room, posts: undefined } }) }, updated_at: now() };
    });
  }
  const saveContact = (player: number, c: Contact): void =>
    rows.set('radio_contacts', { player_id: player, node_id: c.node }, { callsign: c.callsign, route: c.route ?? null, last_heard_at: c.at, snr: c.signal.snr, rssi: c.signal.rssi, role: c.role, band: c.band, cell: c.cell ?? null, who: c.who ?? null });

  async function load(): Promise<void> {
    reset();
    const all = async <T>(sql: string): Promise<T[]> => (await ctx.db.query(sql)).rows as T[];
    type Id = string | number;
    for (const r of await all<{ key: string; callsign: string; player_id: Id | null; node_id: Id | null }>('SELECT * FROM radio_callsigns')) name(r.callsign, r.player_id ? { player: Number(r.player_id) } : { node: Number(r.node_id) }, false);
    for (const { spec, state } of await all<{ spec: Station; state: { duty?: Node['duty']; room?: Omit<Room, 'posts'> } }>('SELECT spec, state FROM radio_nodes')) {
      const n = air.set(spec, state.duty);
      if (state.room) rooms.set(n.id, { ...state.room, posts: [] });
      // Whoever carries it has a moment to say he is still there.
      if (n.entity !== undefined && n.entity === n.owner) attend({ player: n.owner, sets: [], at: [...(people.get(n.owner)?.nodes ?? []), n.id] }, true);
    }
    for (const r of await all<{ id: Id; a: Id; b: Id }>('SELECT * FROM radio_cables')) cable(Number(r.id), Number(r.a), Number(r.b));
    for (const r of await all<{ id: Id; name: string; kind: Channel['kind']; key_hex: string }>('SELECT * FROM radio_channels')) channels.set(Number(r.id), { id: Number(r.id), name: r.name, kind: r.kind, key: r.key_hex, members: new Set() });
    for (const r of await all<{ channel_id: Id; player_id: Id }>('SELECT * FROM radio_channel_members')) channels.get(Number(r.channel_id))?.members.add(Number(r.player_id));
    for (const r of await all<{ player_id: Id; node_id: Id; callsign: string; route: Id[] | null; last_heard_at: Id; snr: number; rssi: number; role: NodeRole; band: RadioBand; cell: Id | null; who: Id | null }>('SELECT * FROM radio_contacts ORDER BY last_heard_at')) {
      known(Number(r.player_id)).set(Number(r.node_id), { node: Number(r.node_id), callsign: r.callsign, role: r.role, band: r.band, at: Number(r.last_heard_at), signal: { snr: r.snr, rssi: r.rssi }, ...(r.route && { route: r.route.map(Number) }), ...(r.cell !== null && { cell: Number(r.cell) }), ...(r.who !== null && { who: Number(r.who) }) });
    }
    for (const r of await all<{ id: Id; sent_at: Id; from_player: Id | null; from_callsign: string; target_id: Id; body: string; seq: Id }>("SELECT * FROM radio_messages WHERE target_kind = 'room' ORDER BY seq")) {
      rooms.get(Number(r.target_id))?.posts.push({ id: Number(r.id), seq: Number(r.seq), at: Number(r.sent_at), from: r.from_callsign, ...(r.from_player !== null && { player: Number(r.from_player) }), text: r.body });
    }
    for (const r of await all<{ player_id: Id; other_id: Id }>('SELECT player_id, other_id FROM contact_cards')) met.set(`${r.player_id}:${r.other_id}`, 0);
    await ctx.db.query('INSERT INTO radio_state (salt) VALUES ($1) ON CONFLICT DO NOTHING', [ctx.rng.int(1, 2 ** 31)]);
    salt = Number((await all<{ salt: Id }>('SELECT salt FROM radio_state'))[0]!.salt);
    for (const r of await all<{ flight: Saved }>('SELECT flight FROM radio_flights ORDER BY id')) air.resume(r.flight);
  }

  // ---- Callsigns ---------------------------------------------------------------------------------------------------
  type Owner = { player: number } | { node: number };
  function name(callsign: string, owner: Owner, save = true): string {
    const [names, id] = 'player' in owner ? [named.player, owner.player] : [named.node, owner.node];
    const before = names.get(id);
    if (before !== undefined) {
      callsigns.delete(callsignKey(before));
      if (save) rows.set('radio_callsigns', { key: callsignKey(before) });
    }
    names.set(id, callsign);
    callsigns.set(callsignKey(callsign), { callsign, ...owner });
    if (save) rows.set('radio_callsigns', { key: callsignKey(callsign) }, { callsign, player_id: 'player' in owner ? owner.player : null, node_id: 'node' in owner ? owner.node : null });
    return callsign;
  }
  const nameOf = (owner: Owner): string => {
    const had = 'player' in owner ? named.player.get(owner.player) : named.node.get(owner.node);
    if (had) return had;
    let drawn = drawCallsign(ctx.rng);
    while (callsigns.has(callsignKey(drawn))) drawn = drawCallsign(ctx.rng);
    return name(drawn, owner);
  };
  function rename(player: number, { node, callsign }: { node: number; callsign: string }): void {
    const n = air.nodes.get(node);
    if (!n) return;
    const clean = callsign.trim();
    const owner: Owner = n.entity === player ? { player } : { node };
    if (clean === n.callsign || !clean) return;
    const taken = callsigns.get(callsignKey(clean));
    const mine = taken && ('player' in owner ? taken.player === player : taken.node === node);
    const wrong = callsignError(clean) ?? (isBeaconName(clean) || (taken && !mine) ? 'taken' : undefined);
    if (wrong) return ctx.toast(player, 'warning', `radio.callsign.${wrong}`);
    name(clean, owner);
    for (const other of air.nodes.values()) if (other.id === node || ('player' in owner && other.entity === player)) declare({ ...other, callsign: clean });
  }

  // ---- Sets --------------------------------------------------------------------------------------------------------
  function declare(spec: Station): void {
    const before = air.nodes.get(spec.id);
    // Taken from its builder: another name, and nobody keeps the key of the room.
    const captured = before && before.entity !== undefined && before.owner !== spec.owner;
    if (captured) {
      const old = named.node.get(spec.id);
      if (old) {
        callsigns.delete(callsignKey(old));
        named.node.delete(spec.id);
        rows.set('radio_callsigns', { key: callsignKey(old) });
      }
      emptyRoom(spec.id);
    }
    const callsign = spec.beacon !== undefined ? spec.callsign : spec.entity !== undefined && spec.entity === spec.owner ? nameOf({ player: spec.owner }) : nameOf({ node: spec.id });
    air.set({ ...spec, callsign });
    if (spec.radio.role === 'room' && !rooms.has(spec.id)) rooms.set(spec.id, { guests: false, members: {}, notices: [], posts: [] });
    saveNode(spec.id);
    // Switched on again: the rooms that had given up on it hear nothing of that, and owe it what was said.
    if (before && !before.on && spec.on) for (const room of rooms.values()) for (const m of Object.values(room.members)) if (m.node === spec.id) sign(m);
  }
  /** In the database too: after a restart, whoever took the station would read it all. */
  function emptyRoom(id: number): void {
    for (const post of rooms.get(id)?.posts ?? []) rows.set('radio_messages', { id: post.id });
    rooms.delete(id);
    turns.delete(id);
  }
  function remove(id: number): void {
    const old = named.node.get(id);
    if (old) {
      callsigns.delete(callsignKey(old));
      named.node.delete(id);
      rows.set('radio_callsigns', { key: callsignKey(old) });
    }
    for (const p of ears.get(id) ?? []) people.get(p)?.nodes.delete(id);
    ears.delete(id);
    emptyRoom(id);
    // A cable hangs from nothing. It is lost, and if it was just laid, it must not be written after its end is gone.
    for (const [key, c] of cables) if (c.a === id || c.b === id) {
      cables.delete(key);
      rows.set('radio_cables', { id: key });
    }
    air.remove(id);
    saveNode(id);
  }
  function cable(id: number, a: number, b: number): void {
    if (!air.nodes.has(a) || !air.nodes.has(b)) return;
    cables.set(id, { a, b });
    air.cable(a, b, true);
  }
  function attend({ player, sets, at }: { player: number; sets: Station[]; at: number[] }, silent = false): void {
    let p = people.get(player);
    const fresh = !p || p.seen === 0;
    if (!p) people.set(player, (p = { id: player, seen: 0, greeted: false, nodes: new Set(), shown: '', signals: new Map(), listened: 0, stale: true, storm: -1 }));
    for (const set of sets) declare(set);
    if (!silent && !at.length) {
      const had = p.nodes.size;
      leave(p);
      p.nodes.clear();
      if (had) show(p);
      return;
    }
    const nodes = new Set(at.filter((id) => air.nodes.has(id)));
    for (const id of p.nodes) if (!nodes.has(id)) ears.get(id)?.delete(player);
    for (const id of nodes) ears.set(id, (ears.get(id) ?? new Set()).add(player));
    p.nodes = nodes;
    if (silent) return void (silentSince.set(player, performance.now()));
    silentSince.delete(player);
    p.seen = performance.now();
    if (fresh) [p.greeted, p.shown] = [false, ''];
    if (p.greeted) show(p);
    else greet(p);
  }
  /** All he has to know when he arrives. On a busy machine, his presence may come after him: it is tried again each second. */
  function greet(p: Person): void {
    const player = p.id;
    if (!show(p)) return;
    p.greeted = true;
    tellChannels(player);
    p.stale = true;
    // Back after an absence: the rooms kept what was said.
    for (const [id, room] of rooms) {
      const member = room.members[player];
      const c = contacts.get(player)?.get(id);
      if (member && p.nodes.has(member.node) && c) packet(air.nodes.get(member.node)!, { kind: 'history', player, to: { node: id }, bytes: OVERHEAD_BYTES + 8, body: {} }, c.route);
    }
  }
  const silentSince = new Map<number, number>();
  function leave(p: Person): void {
    people.delete(p.id);
    silentSince.delete(p.id);
    for (const id of p.nodes) {
      ears.get(id)?.delete(p.id);
      const n = air.nodes.get(id);
      if (n && n.entity === p.id) declare({ ...n, on: false, jamming: false });
    }
  }
  /** False if it could not be told. */
  function show(p: Person): boolean {
    const nodes: ServerMessages['radio.nodes']['nodes'] = [...p.nodes].flatMap((id) => air.nodes.get(id) ?? []).slice(0, 32).map((n) => ({
      id: n.id, role: n.radio.role, callsign: n.callsign, band: n.radio.band, freq: n.freq, on: n.on, relay: n.relay, txPower: n.radio.canTransmit ? (n.txPower ?? n.radio.txPower) : 0, azimuth: n.azimuth ?? 0,
      height: Math.min(Math.round(n.height), 255), battery: air.charge(n), duty: Math.min(Math.round(air.dutyOf(n) / 360), 10_000), listening: n.listening ?? true, jamming: n.jamming ?? false,
    }));
    const key = JSON.stringify(nodes);
    if (key !== p.shown && ctx.send(p.id, 'radio.nodes', { nodes })) p.shown = key;
    return key === p.shown;
  }

  // ---- Who one knows -----------------------------------------------------------------------------------------------
  function known(player: number): Map<number, Contact> {
    let map = contacts.get(player);
    if (!map) contacts.set(player, (map = new Map()));
    return map;
  }
  function meetNode(player: number, n: Node, signal: Signal, more: { route?: number[]; who?: number; cell?: number } = {}): void {
    const map = known(player);
    const before = map.get(n.id);
    const c: Contact = { ...before, node: n.id, callsign: n.callsign, role: n.radio.role, band: n.radio.band, at: now(), signal, ...more, ...(n.radio.role === 'repeater' && { cell: zoneIdAt(n.pos.x, n.pos.y) }) };
    map.delete(n.id);
    map.set(n.id, c);
    saveContact(player, c);
    for (const id of map.keys()) {
      if (map.size <= KEPT.contacts) break;
      map.delete(id);
      rows.set('radio_contacts', { player_id: player, node_id: id });
    }
    const p = people.get(player);
    if (p) p.stale = true;
  }
  function tellContacts(p: Person): void {
    const list = [...(contacts.get(p.id)?.values() ?? [])].toReversed();
    p.stale = !ctx.send(p.id, 'radio.contacts', { list: list.map((c) => ({ id: c.node, callsign: c.callsign, role: c.role, lastHeard: c.at, signal: c.signal, unread: 0, ...(c.route && { hops: c.route.length + 1 }) })) });
  }
  /** `a` has just heard `b`. Once `b` has heard `a` too, they have met: a card for each. */
  function meet(a: number, na: Node, b: number, nb: Node, signal: Signal): void {
    const back = [...(contacts.get(b)?.values() ?? [])].find((c) => c.who === a);
    if (!back) return;
    const first = !met.has(`${a}:${b}`);
    if (!first && now() - met.get(`${a}:${b}`)! < 10 * 60_000) return;
    for (const [me, other, his, got] of [[a, b, nb, signal], [b, a, na, back.signal]] as const) {
      const pair = `${me}:${other}`;
      if (!met.has(pair)) {
        const metres = metresBetween(middleOf(na.pos), middleOf(nb.pos));
        const distance = DISTANCE_BANDS[[1, 10, 50, 300, 3000].findIndex((km) => metres < km * 1000)] ?? 'world';
        const card = { id: ctx.newId(), callsign: his.callsign, at: now(), distance, band: his.radio.band, signal: got, equipment: his.equipment ?? 0 };
        rows.set('contact_cards', { id: card.id }, { player_id: me, other_id: other, callsign: card.callsign, at: card.at, distance, band: card.band, snr: got.snr, rssi: got.rssi, equipment: card.equipment });
        ctx.send(me, 'radio.card', card);
      }
      met.set(pair, now());
      ctx.effect(me, 'radio.contact', { first });
    }
  }
  const channelsOf = (player: number): Channel[] => [...channels.values()].filter((c) => c.members.has(player));
  function tellChannels(player: number): void {
    if (people.has(player)) ctx.send(player, 'radio.channels', { list: [{ id: PUBLIC, name: 'Public', kind: 'public' as const }, ...channelsOf(player).slice(0, KEPT.channels - 1).map(({ id, name: n, kind, key }) => ({ id, name: n, kind, ...(kind === 'private' && { key }) }))] });
  }
  const inChannel = (player: number, channel: number): boolean => channel === PUBLIC || (channels.get(channel)?.members.has(player) ?? false);

  // ---- What is heard -----------------------------------------------------------------------------------------------
  function hears(player: number, at: Node, from: number | undefined, freq: number, band: RadioBand, signal: Signal, kind: ServerMessages['radio.heard']['kind'], text?: Spoken): void {
    const id = ctx.newId();
    heard.set(id, { player, at: now(), band, here: { ...at.pos }, ...(from !== undefined && { from }) });
    trim(heard, KEPT.heard * Math.max(people.size, 1));
    ctx.send(player, 'radio.heard', { id, at: now(), band, freq, signal, kind, ...(text && { text }) });
  }
  const cellOf = (n: { pos: Vec }): number => zoneIdAt(n.pos.x, n.pos.y);
  /** Not more often than that, for what repeats itself. */
  const rarely = (key: string, ms: number): boolean => {
    if (now() - (quiet.get(key) ?? -Infinity) < ms) return false;
    quiet.delete(key);
    quiet.set(key, now());
    trim(quiet, 20_000);
    return true;
  };
  function overheard(node: Node, by: Node, kind: 'packet' | 'advert', freq: number, signal: Signal): void {
    if (node.listening === false) return;
    for (const player of ears.get(node.id) ?? []) if (by.owner !== player && rarely(`${player}:${by.id}`, 4000)) hears(player, node, cellOf(by), freq, by.radio.band, signal, kind);
  }
  function deliver(player: number, node: Node, p: Packet, by: Node | undefined, to: ServerMessages['radio.message']['to'], text: Spoken, signal: Signal, path: number[], voice: boolean): void {
    senders.set(p.id, p.player ?? by?.entity ?? p.origin);
    trim(senders, KEPT.senders);
    // Only what was sent to him teaches a way: an advert or a channel shows who can be heard, not who hears.
    if (by) meetNode(player, by, signal, { ...(to.t === 'contact' && { route: path.toReversed() }), ...(p.player !== undefined && { who: p.player }) });
    ctx.send(player, 'radio.message', { id: p.id, at: now(), node: node.id, from: p.from, contact: p.origin, to, text, signal, hops: path.length });
    ctx.effect(player, 'radio.fact', { received: { kind: by?.beacon ? 'beacon' : voice ? 'voice' : 'packet', freq: node.freq, ...(by?.beacon && { beacon: by.beacon }) } });
    if (by && p.player !== undefined) meet(player, node, p.player, by, signal);
  }
  /** Speaks in clear. `payload`: for one person, whoever else may hear. */
  function voice(by: Node, text: string | I18nText, player?: number, ref?: number, payload?: { to: number; payload: RadioPayload }): void {
    const say = typeof text === 'string' ? text : undefined;
    const p: Packet = { id: ctx.newId(), kind: say === undefined ? 'line' : 'text', origin: by.id, from: by.callsign, to: 'all', bytes: 0, body: text, ...(player !== undefined && { player }), ...(ref !== undefined && { ref }) };
    progress(p, { hop: 0, result: 'sent' });
    const said = air.voice(by, say?.split(' ').length ?? 12);
    if ('why' in said) return progress(p, { hop: 0, result: 'failed', why: said.why });
    let got = false;
    for (const { node, signal, tuned } of said.heard) {
      if (node.listening === false) continue;
      if (node.beacon && tuned && player !== undefined) {
        got = true;
        ctx.effect(player, 'radio.fact', { delivered: { hops: 1, beacon: node.beacon } });
      }
      for (const listener of ears.get(node.id) ?? []) {
        if (listener === player || (player !== undefined && ctx.allowed('hear', listener, player))) continue;
        if (!tuned) {
          hears(listener, node, cellOf(by), by.freq, by.radio.band, signal, 'voice');
          continue;
        }
        got = true;
        hears(listener, node, cellOf(by), by.freq, by.radio.band, signal, 'voice');
        if (payload) {
          if (payload.to === listener) ctx.effect(listener, 'radio.payload', { from: by.callsign, payload: payload.payload });
          continue;
        }
        deliver(listener, node, p, by, { t: 'clear' }, say === undefined ? [{ t: 'line', text: text as I18nText, whole: false }] : hearVoice(say, signal.snr, () => ctx.rng.next()), signal, [], true);
      }
    }
    progress(p, { hop: 1, result: got ? 'delivered' : 'failed', ...(!got && { why: 'nobody' }) });
    if (got && player !== undefined) ctx.effect(player, 'radio.fact', { delivered: { hops: 1 } });
  }

  // ---- Packets -----------------------------------------------------------------------------------------------------
  function packet(from: Node, p: Omit<Packet, 'id' | 'origin' | 'from'>, route?: number[]): void {
    air.send({ ...p, id: ctx.newId(), origin: from.id, from: from.callsign }, route);
  }
  function progress(p: Packet, hop: Hop): void {
    if (p.player === undefined || p.kind === 'ack') return;
    if (hop.result === 'relayed' && hop.signal) {
      const at = air.nodes.get(hop.node!);
      if (at?.radio.role === 'repeater') meetNode(p.player, at, hop.signal);
    }
    if (p.ref === undefined) return;
    if (hop.result === 'sent') ways.delete(p.id);
    if (hop.path) {
      if (!ways.has(p.id)) ways.set(p.id, { shown: [], taken: new Map() });
      trim(ways, 5000);
      const way = ways.get(p.id)!;
      if (hop.result === 'relayed') way.taken.set(hop.node!, { at: now(), ...(hop.signal && { signal: hop.signal }) });
      // A flood goes everywhere. The sender follows one way, the longest so far or the one that made it: each step he is shown was made.
      if (hop.result !== 'relayed' || hop.path.length > way.shown.length) {
        for (const [i, node] of hop.path.entries()) if (way.shown[i] !== node) step(p, { hop: i + 1, result: 'relayed', node, ...(hop.of !== undefined && { of: hop.of }), ...way.taken.get(node) });
        way.shown = hop.path;
      }
    }
    if (hop.result === 'relayed') return;
    ways.delete(p.id);
    step(p, hop);
  }
  function step(p: Packet, hop: Hop & { at?: number }): void {
    const at = hop.node === undefined ? undefined : air.nodes.get(hop.node);
    const found = hop.result === 'failed' && hop.why === 'nobody' && hop.hop === 1 && hop.of === undefined ? nearestRepeater(p) : undefined;
    const shown = at ?? found?.node;
    const m: ServerMessages['radio.progress'] = {
      ref: p.ref!, hop: hop.hop, at: hop.at ?? now(), result: hop.result, ...(hop.of !== undefined && { of: hop.of }), ...(hop.why && { why: found?.why ?? hop.why }), ...(hop.signal && { signal: hop.signal }),
      ...(shown?.radio.role === 'repeater' && { callsign: shown.callsign, cell: cellOf(shown) }),
      // The name of the room itself, without a place.
      ...(hop.why === 'refused' && at && { callsign: at.callsign }),
    };
    ctx.send(p.player!, 'radio.progress', m);
  }
  /** Nothing took the message up: why not the repeater he knows best? It is public, so he may be told. */
  function nearestRepeater(p: Packet): { node: Node; why: HopFailure } | undefined {
    const by = air.nodes.get(p.origin);
    if (!by || by.radio.band !== 'lora') return undefined;
    const close = [...(contacts.get(p.player!)?.values() ?? [])].filter((c) => c.role === 'repeater').flatMap((c) => air.nodes.get(c.node) ?? []).map((node) => ({ node, metres: metresBetween(middleOf(by.pos), middleOf(node.pos)) })).toSorted((a, b) => a.metres - b.metres)[0]?.node;
    if (!close) return undefined;
    if (!air.works(close)) return { node: close, why: 'power' };
    const got = air.hears(by, close);
    return { node: close, why: 'why' in got ? got.why : 'collision' };
  }
  function ended(p: Packet, done: boolean, path: number[], refused = false, silent = false): void {
    if (p.player !== undefined && typeof p.to === 'object' && 'node' in p.to) {
      const c = contacts.get(p.player)?.get(p.to.node);
      if (c) {
        if (done) c.route = path;
        else delete c.route;
        saveContact(p.player, c);
        const person = people.get(p.player);
        if (person) person.stale = true;
      }
      if (done && !refused && p.kind === 'text') ctx.effect(p.player, 'radio.fact', { delivered: { hops: path.length + 1, ...(air.nodes.get(p.to.node)?.beacon && { beacon: air.nodes.get(p.to.node)!.beacon! }) } });
    } else if (done && p.player !== undefined && p.kind === 'text') ctx.effect(p.player, 'radio.fact', { delivered: { hops: path.length + 1 } });
    const room = rooms.get(p.origin);
    const { posts, turn: who } = p.body as Reply;
    if (p.kind !== 'posts' || !room || who === undefined) return;
    turns.get(p.origin)?.delete(who);
    const member = room.members[who];
    if (member) {
      if (done) {
        [member.last, member.route] = [Math.max(member.last, posts.at(-1)!.seq), path];
        sign(member);
      } else if (silent) {
        // Nobody was called, and no region was flooded.
        member.wait = now() + WAIT_MS;
        delete member.tried;
      } else {
        delete member.route;
        member.failed = (member.failed ?? 0) + 1;
        member.wait = now() + WAIT_MS * 2 ** (Math.min(member.failed, CALLS) - 1);
      }
      saveNode(p.origin);
    }
    hand(p.origin);
  }
  function arrived(p: Packet, node: Node, signal: Signal, path: number[]): Verdict {
    const by = air.nodes.get(p.origin);
    const room = rooms.get(node.id);
    const listeners = [...(ears.get(node.id) ?? [])].filter((l) => l !== p.player && (p.player === undefined || !ctx.allowed('hear', l, p.player)));
    if (p.kind === 'advert') {
      if (!by) return 'got';
      for (const m of Object.values(room?.members ?? {})) if (m.node === p.origin) sign(m);
      for (const l of listeners) {
        meetNode(l, by, signal, { ...(by.entity !== undefined && by.entity === by.owner && { who: by.owner }) });
        ctx.effect(l, 'radio.fact', { received: { kind: 'advert', freq: node.freq, ...(by.beacon && { beacon: by.beacon }) } });
      }
      // Somebody looks for his neighbours: those who can help answer once.
      if (p.local && p.body === 'who' && (node.relay || room) && rarely(`who:${node.id}:${p.origin}`, 20_000)) advert(node, false);
      return 'got';
    }
    if (room && typeof p.to === 'object' && 'node' in p.to) return enterRoom(p, node, room, path.toReversed());
    const channel = typeof p.to === 'object' && 'channel' in p.to ? p.to.channel : undefined;
    // A muted set catches what is meant for it alone, and nothing of a channel.
    const concerned = channel === undefined ? listeners.filter((l) => node.owner === l) : node.listening === false ? [] : listeners.filter((l) => inChannel(l, channel));
    if (p.kind === 'text' || p.kind === 'line') {
      const beacon = node.beacon !== undefined && channel === PUBLIC;
      if (beacon && p.player !== undefined) ctx.effect(p.player, 'radio.fact', { delivered: { hops: path.length + 1, beacon: node.beacon! } });
      const text: Spoken = p.kind === 'line' ? [{ t: 'line', text: p.body as I18nText, whole: true }] : [{ t: 'said', v: p.body as string }];
      for (const l of concerned) {
        deliver(l, node, p, by, channel === undefined ? { t: 'contact', contact: p.origin } : { t: 'channel', channel }, text, signal, path, false);
      }
      return channel === undefined || beacon || concerned.length ? 'got' : 'deaf';
    }
    if (p.kind === 'payload' && node.owner !== undefined) ctx.effect(node.owner, 'radio.payload', { from: p.from, payload: p.body as RadioPayload });
    if (p.kind === 'notice') {
      const { notice, from } = p.body as Room['notices'][number];
      for (const l of concerned) ctx.service('economy').cast('notice.heard', { notice, player: l, from: from ?? p.from, ...signal });
      return channel === undefined || concerned.length ? 'got' : 'deaf';
    }
    if (p.kind === 'posts' && node.owner !== undefined && by) {
      const { posts, refused } = p.body as Reply;
      meetNode(node.owner, by, signal, { route: path.toReversed() });
      if (refused) {
        ctx.toast(node.owner, 'warning', 'radio.room.refused', { name: by.callsign });
        return 'got';
      }
      const mine = posts.filter((x) => x.player === undefined || !ctx.allowed('hear', node.owner!, x.player));
      ctx.send(node.owner, 'radio.room', { room: by.id, name: by.callsign, messages: mine.map(({ id, at, from, text }) => ({ id, at, from, text })) });
      if (mine.length) ctx.effect(node.owner, 'radio.fact', { received: { kind: 'packet', freq: node.freq } });
    }
    return 'got';
  }
  function advert(from: Node, flood: boolean, player?: number, ref?: number): void {
    packet(from, { kind: 'advert', to: 'all', bytes: ADVERT_BYTES, body: player === undefined ? 'here' : 'who', ...(!flood && { local: true }), ...(player !== undefined && { player }), ...(ref !== undefined && { ref }) });
  }

  // ---- Rooms -------------------------------------------------------------------------------------------------------
  const secret = (room: number, password: string): string => createHash('sha256').update(`${salt}:${room}:${password}`).digest('hex');
  /** What each member has not had yet, in the order it was said: a few members at a time, each by his own way. */
  function hand(id: number): void {
    const [node, room] = [air.nodes.get(id), rooms.get(id)];
    if (!node || !room) return;
    const busy = turns.get(id) ?? new Set();
    const latest = room.posts.at(-1)?.seq ?? 0;
    for (const [key, m] of Object.entries(room.members)) {
      const player = Number(key);
      if ((turns.get(id)?.size ?? 0) >= AT_ONCE) return;
      // Whoever is away will ask when he comes back.
      if (!busy.has(player) && ((m.failed ?? 0) < CALLS || latest > (m.tried ?? 0)) && (m.wait ?? 0) <= now() && people.has(player) && missed(room, player)) serve(node, room, player);
    }
  }
  function serve(node: Node, room: Room, player: number): void {
    const member = room.members[player]!;
    const { node: to, last: after, route } = member;
    member.tried = room.posts.at(-1)!.seq;
    if (!turns.has(node.id)) turns.set(node.id, new Set());
    turns.get(node.id)!.add(player);
    sendPosts(node, to, room, after, route, player);
  }
  /** He can be reached again. */
  const sign = (m: Member): void => {
    delete m.failed;
    delete m.wait;
  };
  const missed = (room: Room, player: number): boolean => room.posts.some((x) => x.seq > room.members[player]!.last && x.player !== player);
  function sendPosts(from: Node, to: number, room: Room, after: number, route?: number[], turn?: number): void {
    const posts = room.posts.filter((x) => x.seq > after).slice(0, PAGE);
    const bytes = OVERHEAD_BYTES + posts.reduce((n, x) => n + x.text.length + 12, 0);
    packet(from, { kind: 'posts', to: { node: to }, bytes, body: { posts, ...(turn !== undefined && { turn }) } satisfies Reply }, route);
  }
  /** `route`: the way back, which the packet has just shown. */
  function enterRoom(p: Packet, node: Node, room: Room, route: number[]): Verdict {
    const { player } = p;
    if (player === undefined) return 'refused';
    const refuse = (): Verdict => {
      packet(node, { kind: 'posts', to: { node: p.origin }, bytes: OVERHEAD_BYTES, body: { posts: [], refused: true } satisfies Reply }, route);
      return 'got';
    };
    /** An empty page says that he is in, and up to date. */
    const answer = (quiet = false): Verdict => {
      if (missed(room, player)) {
        if (!turns.get(node.id)?.has(player)) serve(node, room, player);
      } else if (!quiet) sendPosts(node, p.origin, room, Infinity, route);
      return 'got';
    };
    /** Who only reads: the last page, then what came after. */
    const show = (after = room.posts.at(-PAGE - 1)?.seq ?? 0): Verdict => {
      sendPosts(node, p.origin, room, after, route);
      return 'got';
    };
    let member = room.members[player];
    if (p.kind === 'login') {
      if (room.hash === undefined || (p.body as { hash: string }).hash === room.hash) member = room.members[player] = { node: p.origin, last: member?.last ?? 0, route };
      else if (room.guests) return show();
      else return refuse();
      saveNode(node.id);
      for (const n of room.notices.filter((x) => x.until > now())) packet(node, { kind: 'notice', to: { node: p.origin }, bytes: 60, body: n }, route);
      return answer();
    }
    const { after } = p.body as { after?: number };
    /** He names the last message he has. One that is no longer kept says nothing. */
    const had = after ? room.posts.find((x) => x.id === after)?.seq : after;
    if (!member) return p.kind !== 'history' ? 'refused' : room.guests ? show(had || undefined) : refuse();
    Object.assign(member, { node: p.origin, route });
    sign(member);
    if (p.kind === 'history') {
      // His set may have forgotten: he says what he still has.
      if (had !== undefined) member.last = Math.min(member.last, had);
      return answer(after === undefined);
    }
    if (p.kind === 'notice') {
      const notice = p.body as Room['notices'][number];
      room.notices = [...room.notices.filter((x) => x.until > now() && x.notice !== notice.notice), notice].slice(-50);
      saveNode(node.id);
      for (const [id, m] of Object.entries(room.members)) if (Number(id) !== player) packet(node, { kind: 'notice', to: { node: m.node }, bytes: p.bytes, body: notice }, m.route);
      return 'got';
    }
    if (p.kind !== 'text') return 'refused';
    // Members too: the last post may have been erased with its author.
    const before = Math.max(room.posts.at(-1)?.seq ?? 0, ...Object.values(room.members).flatMap((m) => [m.last, m.tried ?? 0]));
    const post: Post = { id: p.id, seq: before + 1, at: now(), from: p.from, player, text: p.body as string };
    if (!missed(room, player)) member.last = post.seq;
    room.posts.push(post);
    rows.set('radio_messages', { id: post.id }, { sent_at: post.at, from_node: p.origin, from_player: player, from_callsign: p.from, target_kind: 'room', target_id: node.id, body: post.text, seq: post.seq });
    for (const old of room.posts.splice(0, Math.max(room.posts.length - KEPT.posts, 0))) rows.set('radio_messages', { id: old.id });
    saveNode(node.id);
    hand(node.id);
    return 'got';
  }

  // ---- What players do ---------------------------------------------------------------------------------------------
  const warn = (player: number, key: string): void => ctx.toast(player, 'warning', key);
  function act({ player, act: { name: what, data } }: { player: number; act: Act }): void | Promise<void> {
    const mine = known(player);
    const at = 'node' in data ? air.nodes.get(data.node) : undefined;
    if ('node' in data && (!at || !people.get(player)?.nodes.has(data.node))) return warn(player, 'radio.notHere');
    switch (what) {
      case 'callsign': return rename(player, data);
      case 'radio.send': {
        const { to, text, ref } = data;
        if (!at!.radio.canTransmit) return warn(player, 'radio.noTransmitter');
        const clear = to.t === 'clear' || (to.t === 'channel' && to.channel === PUBLIC);
        if (at!.radio.band !== 'lora') return clear ? voice(at!, text, player, ref) : warn(player, 'radio.voiceOnly');
        const bytes = OVERHEAD_BYTES + Buffer.byteLength(text);
        const common = { kind: 'text' as const, player, ref, bytes, body: text };
        if (to.t === 'clear' || to.t === 'channel') {
          const channel = to.t === 'clear' ? PUBLIC : to.channel;
          return inChannel(player, channel) ? packet(at!, { ...common, to: { channel } }) : warn(player, 'radio.unknownChannel');
        }
        const id = to.t === 'contact' ? to.contact : to.room;
        const c = mine.get(id);
        if (!c || c.band !== 'lora') return warn(player, 'radio.unknownContact');
        return packet(at!, { ...common, to: { node: id } }, c.route);
      }
      case 'radio.advert': return at!.radio.band === 'lora' && at!.radio.canTransmit ? advert(at!, data.flood, at!.entity === player ? player : undefined) : warn(player, 'radio.voiceOnly');
      case 'radio.channel.create':
      case 'radio.channel.join': {
        const label = ctx.cleanText(data.name).trim();
        const key = 'key' in data ? data.key.toLowerCase() : randomBytes(16).toString('hex');
        if (!label) return warn(player, 'radio.channel.name');
        if (!/^[0-9a-f]{32}$/.test(key)) return warn(player, 'radio.channel.key');
        // The same name again is a new key: the old one is dropped, and everybody has to be given the new one.
        const before = channelsOf(player).find((c) => c.kind === 'private' && c.name === label);
        if (!before && channelsOf(player).length >= KEPT.channels - 1) return warn(player, 'radio.channel.full');
        if (before) quitChannel(player, before);
        let c = [...channels.values()].find((x) => x.key === key && x.name === label);
        if (c && c.kind !== 'private') return warn(player, 'radio.channel.key');
        if (!c) {
          channels.set((c = { id: ctx.newId(), name: label, kind: 'private', key, members: new Set() }).id, c);
          rows.set('radio_channels', { id: c.id }, { name: label, kind: 'private', key_hex: key });
        }
        c.members.add(player);
        rows.set('radio_channel_members', { channel_id: c.id, player_id: player }, {});
        return tellChannels(player);
      }
      case 'radio.channel.leave': {
        const c = channels.get(data.channel);
        if (c?.kind === 'private') quitChannel(player, c);
        return tellChannels(player);
      }
      case 'radio.contact.forget':
        if (!mine.delete(data.contact)) return;
        rows.set('radio_contacts', { player_id: player, node_id: data.contact });
        return tellContacts(people.get(player)!);
      case 'radio.route.reset': {
        const c = mine.get(data.contact);
        if (!c) return;
        delete c.route;
        saveContact(player, c);
        return tellContacts(people.get(player)!);
      }
      case 'radio.room.login':
      case 'radio.room.history': {
        const c = mine.get(data.room);
        if (c?.role !== 'room' || at!.radio.band !== 'lora') return warn(player, 'radio.unknownContact');
        const body = 'password' in data ? { hash: secret(data.room, data.password) } : { after: data.after };
        return packet(at!, { kind: 'password' in data ? 'login' : 'history', player, to: { node: data.room }, bytes: OVERHEAD_BYTES + 24, body }, c.route);
      }
      case 'radio.room.configure': {
        const room = rooms.get(data.room);
        if (!room || !people.get(player)?.nodes.has(data.room) || air.nodes.get(data.room)?.owner !== player) return warn(player, 'radio.notYours');
        if (data.password) room.hash = secret(data.room, data.password);
        else delete room.hash;
        Object.assign(room, { guests: data.guests, members: {} });
        saveNode(data.room);
        return ctx.toast(player, 'success', 'radio.room.set');
      }
      case 'radio.bearing': {
        const h = heard.get(data.heard);
        if (h?.player !== player || now() - h.at > HEARD_MS) return warn(player, 'radio.tooLate');
        // The one he listens with may not be the one that turns, but it has to hear that band.
        const finder = [...people.get(player)!.nodes].flatMap((id) => air.nodes.get(id) ?? []).find((n) => n.radio.beam && n.on && n.radio.band === h.band);
        if (!finder) return warn(player, 'radio.noLoop');
        // From where he heard it: one transmission gives one cone, and walking on does not give another.
        return void ctx.send(player, 'radio.bearing', { heard: data.heard, from: h.here, ...bearing(finder.radio.beam!, h.here, h.from) });
      }
      case 'radio.map': return map(player);
      case 'radio.cards': return cards(player, data.before);
    }
  }
  function quitChannel(player: number, c: Channel): void {
    c.members.delete(player);
    rows.set('radio_channel_members', { channel_id: c.id, player_id: player });
    if (c.members.size) return;
    channels.delete(c.id);
    rows.set('radio_channels', { id: c.id });
  }
  /** From cell to cell, like all the rest. The error belongs to this pair of places: a hundred readings from there give the same one. */
  function bearing(beam: number, at: Pos, from: number | undefined): { dir: number; spread: number } {
    const here = zoneIdAt(at.x, at.y);
    if (from === undefined) return { dir: ctx.rng.int(0, 255), spread: 128 };
    if (from === here) return { dir: 0, spread: 128 };
    const spread = Math.round(beam * 1.25);
    const [a, b] = [middleOf(at), middleOf(zoneOrigin(from))];
    const dir = (Math.atan2(b.y - a.y, deltaX(a.x, b.x)) / Math.PI) * 128;
    const error = ((hash(salt, here, from) / 2 ** 32) * 2 - 1) * spread * 0.9;
    return { dir: ((Math.round(dir + error) % 256) + 256) % 256, spread };
  }
  function map(player: number): void {
    const mine = [...(contacts.get(player)?.values() ?? [])].filter((c) => c.cell !== undefined);
    const ids = new Set(mine.map((c) => c.node));
    const links: ServerMessages['radio.map']['links'] = [
      ...[...cables.values()].filter((c) => ids.has(c.a) && ids.has(c.b)).map((c) => ({ a: c.a, b: c.b, kind: 'cable' as const, snr: 30 })),
      ...[...edges.values()].filter((e) => ids.has(e.a) && ids.has(e.b)).map((e) => ({ a: e.a, b: e.b, kind: 'air' as const, snr: e.snr })),
    ];
    ctx.send(player, 'radio.map', { repeaters: mine.map((c) => ({ id: c.node, callsign: c.callsign, cell: c.cell!, lastHeard: c.at })), links: links.slice(0, 2048) });
  }
  async function cards(player: number, before?: number): Promise<void> {
    const { rows: found } = await ctx.db.query<{ id: string; callsign: string; at: string; distance: 'near'; band: RadioBand; snr: number; rssi: number; equipment: number }>('SELECT * FROM contact_cards WHERE player_id = $1 AND ($2::bigint IS NULL OR id < $2) ORDER BY id DESC LIMIT 51', [player, before ?? null]);
    ctx.send(player, 'radio.cards', { more: found.length > 50, cards: found.slice(0, 50).map((c) => ({ id: Number(c.id), callsign: c.callsign, at: Number(c.at), distance: c.distance, band: c.band, signal: { snr: c.snr, rssi: c.rssi }, equipment: c.equipment })) });
  }

  // ---- Listening ---------------------------------------------------------------------------------------------------
  /** What the sets of this person catch while nobody speaks to him: beacons, the breath of the band, a jammer. */
  function listen(p: Person): void {
    const [since, t] = [p.listened, now()];
    p.listened = t;
    const sky = sun();
    for (const id of p.nodes) {
      const n = air.nodes.get(id);
      if (!n || n.listening === false || !air.works(n)) continue;
      const jam = air.jam(n);
      const noise = Math.max(air.noiseAt(n), jam?.db ?? -Infinity);
      let best: Signal | undefined;
      const carrier = n.radio.band !== 'lora' && n.freq - n.radio.freq[0] < 10;
      if (carrier) best = { rssi: -60, snr: 30 };
      for (const b of beaconsAround(n.radio.band, n.pos)) {
        if (b.freq < n.radio.freq[0] || b.freq > n.radio.freq[1]) continue;
        const tuned = Math.abs(b.freq - n.freq) <= 8;
        const speaks = since > 0 && turn(b, t) !== turn(b, since);
        if (!tuned && !speaks) continue;
        const signal = beaconSignal(b, n, t, sky.storm / 255, tuned ? noise : air.noiseAt(n), weather(cellOf(n)).kind);
        if (!signal) continue;
        if (tuned && (!best || signal.snr > best.snr)) best = signal;
        if (speaks) beacon(p, n, b, signal, tuned, t, sky.storm);
      }
      if (carrier && rarely(`carrier:${p.id}:${id}`, 60_000)) {
        hears(p.id, n, undefined, n.radio.freq[0], n.radio.band, { rssi: -60, snr: 30 }, 'beacon');
        ctx.effect(p.id, 'radio.fact', { received: { kind: 'beacon', freq: n.radio.freq[0], beacon: CARRIER } });
      }
      if (jam && jam.by.owner !== p.id && rarely(`jam:${p.id}:${jam.by.id}`, 15_000)) hears(p.id, n, cellOf(jam.by), jam.by.freq, n.radio.band, { rssi: Math.round(jam.db / 6) * 6, snr: 6 }, 'jam');
      const view: ServerMessages['radio.signal'] = { node: id, noise: Math.round(noise / 6) * 6, jammed: jam !== undefined, ...(best && { signal: best }) };
      const key = JSON.stringify(view);
      if (p.signals.get(id) === key) continue;
      if (ctx.send(p.id, 'radio.signal', view)) p.signals.set(id, key);
    }
    const shown = Math.round(sky.storm / 32) * 32;
    if (shown !== p.storm && [...p.nodes].some((id) => air.nodes.get(id)?.radio.band === 'hf')) {
      if (ctx.send(p.id, 'radio.weather', { storm: Math.min(shown, 255), until: Math.round(sky.until) })) p.storm = shown;
    }
  }
  function beacon(p: Person, n: Node, b: Beacon, signal: Signal, tuned: boolean, t: number, level: number): void {
    const text: Spoken | undefined = tuned ? [{ t: 'line', text: beaconLine(b, t, level, (at, { x, y }) => weatherAt(at, x, y)), whole: false }] : undefined;
    hears(p.id, n, zoneIdAt(b.pos.x, b.pos.y), b.freq, b.network.band, signal, 'beacon', text);
    if (tuned) ctx.effect(p.id, 'radio.fact', { received: { kind: 'beacon', freq: b.freq, beacon: b.network.key } });
  }

  let cold: Iterator<Node> | undefined;
  /** Whether the turn of this set came since the last look: they do not all speak at once. */
  const due = (id: number, period: number, t: number, before: number): boolean => Math.floor((t + (id * 7919) % period) / period) !== Math.floor((before + (id * 7919) % period) / period);
  let last = 0;
  function tick(t: number): void {
    air.tick(t);
    // One set at a time learns its neighbours before it has to speak.
    const step = (cold ??= air.nodes.values()).next();
    if (step.done) cold = undefined;
    else if (step.value.radio.band === 'lora' && step.value.relay && !step.value.paths) air.warm(step.value);
    if (performance.now() < next) return;
    next = performance.now() + 1000;
    for (const p of people.values()) {
      if (performance.now() - Math.max(p.seen, silentSince.get(p.id) ?? 0) > GONE_MS) leave(p);
      else if (p.seen) {
        if (p.greeted) show(p);
        else greet(p);
        if (!p.greeted) continue;
        if (p.stale) tellContacts(p);
        if (t - p.listened >= LISTEN_MS || t < p.listened) listen(p);
      }
    }
    for (const id of rooms.keys()) hand(id);
    for (const n of air.nodes.values()) {
      // The zone of a station finds the same strike when it wakes up, and then burns what there is to burn.
      if (last && n.on && !n.arrester && n.entity !== undefined && n.entity !== n.owner && strikes(n.id, n.height, n.pos, last, t)) declare({ ...n, on: false });
      if (n.relay && n.on && n.radio.band === 'lora' && last && due(n.id, ADVERT_MS, t, last)) advert(n, true);
      if (n.radio.role === 'beacon' && n.on && n.beacon === undefined && last && due(n.id, 60_000, t, last)) voice(n, { key: 'radio.builtBeacon', params: [{ key: 'name', value: { t: 'text', v: n.callsign } }] });
    }
    last = t;
  }

  ctx.onMail('radio.cable', (_to, { a, b, player, stacks }) => {
    // The first end may have been destroyed, or taken, since he fixed it.
    const mine = [a, b].every((id) => {
      const n = air.nodes.get(id);
      return n && mayUse(ctx, player, n.owner, n.access ?? 'owner');
    });
    if (!mine) return ctx.mail({ player }, 'items', { stacks, reason: { key: 'radio.cable.lost', params: [] } });
    const id = ctx.newId();
    cable(id, a, b);
    rows.set('radio_cables', { id }, { a, b });
    ctx.toast(player, 'success', 'radio.cable.laid', { n: stacks.reduce((n, s) => n + s.qty, 0) });
  });
  reset();
  ctx.gauge('radio_nodes', () => air.nodes.size);
  ctx.gauge('radio_packets', () => air.flights.size);
  ctx.gauge('radio_transmissions', () => air.sent);
  ctx.defineService('radio', {
    start: load,
    stop: reset,
    tick,
    persist: persistRows(rows),
    methods: {
      attend: (a) => attend(a),
      act,
      'node.set'(spec) {
        const fresh = !air.nodes.has(spec.id);
        declare(spec);
        const n = air.nodes.get(spec.id)!;
        // Those around learn that it exists.
        if (fresh && n.relay && n.on && n.radio.band === 'lora') advert(n, true);
      },
      'node.remove': ({ id }) => remove(id),
      'node.power': (power) => ({ spentWh: air.power(power) }),
      'cable.set'({ id, a, b }) {
        cable(id, a, b);
        if (cables.has(id)) rows.set('radio_cables', { id }, { a, b });
      },
      'cable.remove'({ id }) {
        const c = cables.get(id);
        if (!c) return;
        cables.delete(id);
        air.cable(c.a, c.b, false);
        rows.set('radio_cables', { id });
      },
      person({ by, callsign, message }) {
        if (message !== undefined) return senders.get(message);
        const c = [...(contacts.get(by)?.values() ?? [])].find((x) => callsignKey(x.callsign) === callsignKey(callsign));
        return c && (c.who ?? air.nodes.get(c.node)?.entity ?? c.node);
      },
      'beacon.say'({ node, text }) {
        const n = air.nodes.get(node);
        if (!n) return;
        if (n.radio.band === 'lora') packet(n, { kind: 'line', to: { channel: PUBLIC }, bytes: OVERHEAD_BYTES + 60, body: text });
        else voice(n, text);
      },
      'payload.send'({ node, player, to, payload, bytes }) {
        const c = [...(contacts.get(player)?.values() ?? [])].find((x) => callsignKey(x.callsign) === callsignKey(to));
        const sets = (node === undefined ? [...(people.get(player)?.nodes ?? [])] : [node]).flatMap((id) => air.nodes.get(id) ?? []).filter((n) => n.radio.canTransmit && n.radio.band === c?.band);
        const by = sets.find((n) => n.entity === player) ?? sets[0];
        if (!c || !by) return warn(player, c ? 'radio.noTransmitter' : 'radio.unknownContact');
        if (by.radio.band === 'lora') packet(by, { kind: 'payload', player, to: { node: c.node }, bytes: OVERHEAD_BYTES + bytes, body: payload }, c.route);
        else if (c.who !== undefined) voice(by, { key: 'radio.payload', params: [] }, player, undefined, { to: c.who, payload });
      },
      linked: ({ from, to }) => air.linked(from, to),
      'channel.set'({ id, name: label, kind, key, members }) {
        const before = channels.get(id);
        const list = new Set(members);
        channels.set(id, { id, name: label, kind, key, members: list });
        rows.set('radio_channels', { id }, { name: label, kind, key_hex: key });
        for (const m of before?.members ?? []) if (!list.has(m)) rows.set('radio_channel_members', { channel_id: id, player_id: m });
        for (const m of list) if (!before?.members.has(m)) rows.set('radio_channel_members', { channel_id: id, player_id: m }, {});
        for (const m of new Set([...(before?.members ?? []), ...list])) tellChannels(m);
      },
      'channel.remove'({ id }) {
        const c = channels.get(id);
        channels.delete(id);
        rows.set('radio_channels', { id });
        for (const m of c?.members ?? []) {
          rows.set('radio_channel_members', { channel_id: id, player_id: m });
          tellChannels(m);
        }
      },
      'notice.send'({ notice, node, player, to, bytes, until }) {
        const n = air.nodes.get(node);
        const no = (key: string): false => (warn(player, key), false);
        // Lot N forwards what the client asked: who is at this set, and what he may speak to, is known here.
        if (!n || !people.get(player)?.nodes.has(node) || !air.works(n)) return no('radio.notHere');
        if (n.radio.band !== 'lora' || !n.radio.canTransmit) return no('radio.voiceOnly');
        if ('room' in to ? !contacts.get(player)?.has(to.room) : !inChannel(player, to.channel)) return no('room' in to ? 'radio.unknownContact' : 'radio.unknownChannel');
        const route = 'room' in to ? contacts.get(player)?.get(to.room)?.route : undefined;
        packet(n, { kind: 'notice', player, to: 'room' in to ? { node: to.room } : { channel: to.channel }, bytes: OVERHEAD_BYTES + bytes, body: { notice, until, from: n.callsign } }, route);
        return true;
      },
      forget({ player }) {
        const p = people.get(player);
        if (p) leave(p);
        for (const n of air.nodes.values()) if (n.owner === player && n.entity === player) remove(n.id);
        for (const c of contacts.get(player)?.values() ?? []) rows.set('radio_contacts', { player_id: player, node_id: c.node });
        contacts.delete(player);
        for (const [other, map2] of contacts) for (const c of map2.values()) if (c.who === player) {
          map2.delete(c.node);
          rows.set('radio_contacts', { player_id: other, node_id: c.node });
        }
        for (const c of channelsOf(player)) quitChannel(player, c);
        for (const [id, room] of rooms) {
          if (room.members[player]) saveNode(id);
          delete room.members[player];
          for (const x of room.posts.filter((y) => y.player === player)) rows.set('radio_messages', { id: x.id });
          room.posts = room.posts.filter((y) => y.player !== player);
        }
        for (const f of air.flights.values()) if (f.p.player === player) {
          air.flights.delete(f.p.id);
          rows.set('radio_flights', { id: f.p.id });
        }
        const own = named.player.get(player);
        if (own) {
          named.player.delete(player);
          callsigns.delete(callsignKey(own));
          rows.set('radio_callsigns', { key: callsignKey(own) });
        }
        for (const pair of met.keys()) if (pair.split(':').includes(String(player))) met.delete(pair);
        return Promise.all([
          ctx.db.query('DELETE FROM contact_cards WHERE player_id = $1 OR other_id = $1', [player]),
          ctx.db.query("DELETE FROM radio_flights WHERE flight->'p'->>'player' = $1", [String(player)]),
        ]).then(() => undefined);
      },
    },
  });
}
export const DEFAULT_FREQ: Record<RadioBand, number> = { crystal: 0, vhf: 145_000, lora: LORA_KHZ, hf: 7100 };
