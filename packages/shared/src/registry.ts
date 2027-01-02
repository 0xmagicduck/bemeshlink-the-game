import type { RadioDef } from './content.ts';
import type { Pos, Vec } from './coords.ts';
import type { CONTAINER_KINDS, DamageKind, Goods, I18nText, ItemStack, Weather } from './protocol/common.ts';
import type { PowerLoad } from './rules/power.ts';
import type { RaidSlot } from './rules/protection.ts';
import type { RoomComfort } from './rules/q-homes/index.ts';
import type { ChapterState } from './story.ts';
import type { Poi } from './world.ts';

/**
 * Names and payloads shared between server modules. Each map is an interface so that a lot can add its own entries
 * from its folder, without editing this file:
 *
 *   declare module '@bml/shared/registry' { interface ServerEvents { 'lot.thing': { id: number } } }
 *
 * What is listed here crosses lots: its shape is a promise. A lot named beside an entry is the only one that emits it,
 * handles it or answers it; the others may listen.
 */

/** Events inside one process, in the same tick, where the fact happens (`ctx.events`). */
export interface ServerEvents {
  /**
   * Loaded from PostgreSQL: once per visit, in the process where he appears. He may then change process without a
   * disconnection: `player.departed` in the one he leaves, `player.arrived` in the next. What a module keeps in memory for a
   * player is loaded on `entered` and on `arrived`, and dropped on `left` and on `departed`; `ctx.data` follows him alone.
   */
  'player.entered': { player: number; firstTime: boolean };
  'player.arrived': { player: number };
  /** Before he crosses and before the copy that follows him: what is undone here (an open trade) is undone in the copy, what is dropped falls on this side. Do not move him. */
  'player.departed': { player: number };
  /** A client has just (re)connected to this avatar and knows nothing: send it the private state of your lot. */
  'player.connected': { player: number };
  'player.left': { player: number };
  /** Lot H, when `damage` brings a player to 0. Lot G does the rest: flag, bag on the ground, respawn. */
  'player.died': { player: number; killer?: number; cause: I18nText };
  /** Lot G. */
  'player.respawned': { player: number };
  /** Lot H, who also removes the mob and drops its loot. */
  'mob.killed': { mob: string; boss: boolean; killer?: number; at: Pos };
  /**
   * Lot H, when `damage` brings them to 0. The entity is still there, with its containers: lot G for a structure or a vehicle,
   * lot R for an animal, drops what it held, removes it and emits `structure.removed` or `animal.lost`.
   */
  'structure.destroyed': { entity: number; structure: string; by?: number };
  'vehicle.destroyed': { entity: number; vehicle: string; by?: number };
  'animal.killed': { entity: number; animal: string; killer?: number };
  'attack.made': { attacker: number; target: number };
  'item.gained': { player: number; item: string; qty: number; how: 'pickup' | 'gather' | 'craft' | 'loot' | 'shop' | 'trade' };
  /**
   * Core, after a player has moved a stack by hand between two containers, or to the ground (no `to`). Silent inside his own
   * bag, heard for his gear. It is not a gain: lot H (corpses) and lot G (crates of the map) tell with `item.gained` what was
   * taken from there for the first time.
   */
  'item.moved': { player: number; from: Holder; to?: Holder; item: string; qty: number };
  /** By the lot whose `ctx.use` handler took the use. */
  'item.used': { player: number; item: string };
  'object.gathered': { player: number; object: string; at: Pos };
  'tile.dug': { player?: number; ground: string; at: Pos };
  'roof.collapsed': { at: Pos; radius: number; /** Who dug too far */ player?: number };
  /** By a stair, a ladder, a shaft or a lift. */
  'level.changed': { player: number; level: number };
  'recipe.crafted': { player: number; recipe: string; times: number };
  /** Lot G, like the next two. */
  'structure.built': { entity: number; structure: string; by?: number };
  /**
   * Whatever the cause: by hand, destroyed, decayed. The entity may already be gone. What a service kept there (treasury, escrow)
   * falls at `at`: its lot tells the service by mail, and the service answers with the mail `spill`.
   */
  'structure.removed': { entity: number; structure: string; by?: number; destroyed: boolean; at: Pos };
  /** Access, power, mast, position in a claim: whoever mirrors a structure reads it again. */
  'structure.changed': { entity: number };
  'trade.done': { a: number; b: number };
  /**
   * Items changed hands. Emitted by whoever moves them (trade, stall, contract, tax, payout, merchant), in the same
   * tick: lot N writes the journal in the same transaction as the move.
   */
  'goods.moved': { how: 'trade' | 'stall' | 'contract' | 'tax' | 'payout' | 'merchant' | 'deposit' | 'withdrawal'; from: Party; to: Party; stacks: ItemStack[]; /** Trade, stall, contract... */ ref?: number };
  /** First two-way contact with this person, or one more. */
  'radio.contact': { player: number; first: boolean };
  /** Something was understood on the air. `beacon`: key of an NPC beacon or character. Emitted where the player is. */
  'radio.received': { player: number; kind: 'voice' | 'packet' | 'advert' | 'beacon'; freq: number; beacon?: string };
  /** A message of this player arrived. */
  'radio.delivered': { player: number; hops: number; /** NPC beacon or character who received it */ beacon?: string };
  /** An administration command was run, test ones aside: for the journal of lot L. Emitted at the gateway. */
  'command.run': { account: number; command: string; args: string[] };
  /** A player came into a place or a biome. */
  'place.entered': { player: number; kind: Poi['kind'] | 'biome'; /** Name of the place, key of the biome */ key: string };
  /** A city joined the network: emitted in every process, by lot J. */
  'city.linked': { city: number; total: number };
  'chapter.opened': { chapter: string };
  /** An animal now has a keeper, by taming or by birth. */
  'animal.gained': { player: number; animal: string; entity: number; how: 'tamed' | 'born' };
  'animal.lost': { player: number; animal: string; entity: number; how: 'died' | 'left' | 'stolen' | 'slaughtered' };
  'standing.changed': { player: number; faction: string; standing: number };
}

/** A container, by what it is rather than by its id. */
export type Holder = { entity: number; kind: (typeof CONTAINER_KINDS)[number] };

/** Who holds goods: a player, a stall or a chest, a clan treasury, the escrow of a contract. */
export type Party = { player: number } | { entity: number } | { clan: number } | { contract: number };

/**
 * Effects on an entity, applied by the process that owns it (`ctx.effect`): the same call works on a ghost. The
 * receiver applies its own rules (protection, armour) and may answer with `attack.result`.
 */
export interface Effects {
  /**
   * Lot H alone, for every kind of entity: players, mobs, structures, vehicles, animals. It asks the `attack` guard, applies
   * armour and resistances, lowers `hp`, then emits `player.died`, `mob.killed`, `structure.destroyed`... Nobody else
   * lowers `hp`: hunger, cold, falls (G), a collapse (P), a neglected animal (R) send `damage` as well.
   */
  damage: { amount: number; kind: DamageKind; /** Entity responsible */ source?: number; /** Player behind it, for the rules between players */ player?: number; critical?: boolean; direct?: boolean };
  /** Lot H. */
  knockback: Vec;
  /** Lot G, like the next three: it alone raises `hp`. */
  heal: { amount: number; cures?: string[] };
  buff: { key: string; seconds: number; level: number };
  vitals: { hunger?: number; thirst?: number; fatigue?: number; warmth?: number };
  xp: { skill: string; amount: number };
  /** What the radio service tells the process of a player, who then emits `radio.received` or `radio.delivered`. */
  'radio.fact': { received: Omit<ServerEvents['radio.received'], 'player'> } | { delivered: { hops: number; beacon?: string } };
  /** Something other than a text reached this player by radio (`payload.send`). Each lot keeps to its own kind. */
  'radio.payload': { /** Callsign of the sender */ from: string; payload: RadioPayload };
  /** Lot H for the mobs, lot R for the animals. Fire, gunshot, predator: what scares an animal, and from where. */
  fright: { from: Vec; strength: number };
  /** Lot H. */
  'attack.result': { target: number; amount: number; kind: DamageKind; critical: boolean; lethal: boolean; refused?: I18nText };
}

/** What travels like a message of text and is not one. */
export type RadioPayload = { fragment: number } | { clanInvite: number } | { contract: number };

/**
 * Radio node. Lot D declares those of structures, on `structure.built` and `structure.changed`, the sets players carry and its own
 * beacons. Lot O declares those of its characters and lot J those of its cities, from their service at each start: an id from
 * `ctx.newId()`, kept in their tables, which they then give to `beacon.say` and `linked`. The radio service keeps everything
 * else: contacts, routes, queue, duty cycle.
 */
export type RadioNodeSpec = {
  id: number;
  /** Structure or player that carries it. Absent: NPC node. */
  entity?: number;
  /** NPC node only: key of the beacon or of the character, `city:<id>` for a city. Told by `radio.received` and `radio.delivered`. */
  beacon?: string;
  owner?: number;
  clan?: number;
  pos: Pos;
  /** Antenna above the ground, in metres, and its gain in dBi. */
  height: number;
  gain: number;
  radio: RadioDef;
  callsign: string;
  freq: number;
  on: boolean;
  relay: boolean;
  /** dBm, below what the radio allows. */
  txPower?: number;
  /** Aim of a directional antenna (`beam`), 256 per turn. */
  azimuth?: number;
  /** Nodes of one installation drain one battery: the service keeps one charge for each `installation`. For a carried set or an NPC, its own. */
  power: { /** Id of any lasting member: its battery, its claim. NPC: the id of the node */ installation: number; chargeWh: number; capacityWh: number; load: PowerLoad; at: number };
};

/** Requests to the global services (`ctx.service(name).call`). One method = one line: [payload, result]. */
export interface RadioMethods {
  'node.set': [RadioNodeSpec, void];
  'node.remove': [{ id: number }, void];
  /** A cable between two nodes: a link of the graph that ignores distance, relief and rock. */
  'cable.set': [{ id: number; a: number; b: number }, void];
  'cable.remove': [{ id: number }, void];
  /**
   * Lot G: new load or battery of an installation. Two copies of one charge, so each side tells the other what it took:
   * the answer is what transmissions drew since the last call. The service takes it off the charge it receives, and the
   * zone off its own. Called at each change, when the zone loads, and every minute at most while it is there. Between two
   * calls the service advances its copy alone, as long as the zone sleeps: hence `fuel` for what burns some.
   */
  'node.power': [RadioNodeSpec['power'], { spentWh: number }];
  /** A player or a structure by radio: who carries this callsign, among those `by` has received, or who sent this message. Never tell it to a client. */
  person: [{ by: number; callsign: string; message?: number }, number | undefined];
  /**
   * An NPC beacon or a character speaks on the air, from the node its lot declared. Each listener reads it in his language: with the
   * gaps of his reception for a voice, `whole` for a packet.
   */
  'beacon.say': [{ node: number; text: I18nText }, void];
  /** Sends something else than a text to a contact, like a message of `bytes` bytes. If it gets there, effect `radio.payload`. */
  'payload.send': [{ /** Absent: the set he carries */ node?: number; player: number; to: string; payload: RadioPayload; bytes: number }, void];
  /**
   * Is there a radio path now between any two of these lists? Ids of nodes, or of the structures that carry them: a base for
   * fast travel (G), a city and its NPC beacon for the director (J), which asks from time to time.
   */
  linked: [{ from: number[]; to: number[] }, boolean];
  /** Channels owned by a clan or an alliance: replaces the key and the list of listeners. */
  'channel.set': [{ id: number; name: string; kind: 'clan' | 'alliance'; key: string; members: number[] }, void];
  'channel.remove': [{ id: number }, void];
  /** Sends a notice of lot N from a node, like a message of `bytes` bytes. Each player who receives it: `economy.notice.heard`. False when it cannot leave; he has then been told why. */
  'notice.send': [{ notice: number; node: number; player: number; to: { channel: number } | { room: number }; bytes: number; until: number }, boolean];
  /** The account is being deleted. */
  forget: [{ player: number }, void];
}
export interface ClansMethods {
  /** Points scored in the war between these two clans; ignored when there is none. */
  'war.score': [{ by: number; against: number; points: number; reason: string }, void];
  'claim.removed': [{ claim: number }, void];
  forget: [{ player: number }, void];
}
export interface DirectorMethods {
  /** Public chronicle. Never a position, never a message body. */
  note: [{ text: I18nText }, void];
  /**
   * What happened in a zone since the last report: counts by key ("killed:wolf", "gathered:oak"). Deaths of creatures are reported
   * by lot H, and only that way: the director does not count `mob.killed` too. What is gathered, it counts itself.
   */
  report: [{ zone: number; counts: Record<string, number> }, void];
  forget: [{ player: number }, void];
}
/** Notices, contracts and their escrow: they outlive the presence of both parties. */
export interface EconomyMethods {
  /** `snr` and `rssi` as given by `shownSignal`, never raw. `from`: callsign of the set it left from. */
  'notice.heard': [{ notice: number; player: number; snr: number; rssi: number; from?: string }, void];
  /** A fact that may keep a contract: the service knows which one it concerns. */
  fact: [{ kind: 'delivered'; player: number; to: number; goods: Goods[] } | { kind: 'supplied'; player: number; to: number; wh: number } | { kind: 'relaying'; node: number; hours: number } | { kind: 'arrived'; player: number; with: number[]; zone: number }, void];
  forget: [{ player: number }, void];
}
/** State of the chapters. Fed by `city.linked`, it outlives every player. */
export interface StoryMethods {
  /** One voice per station: a node that votes again replaces its voice. Refused when the player does not hold it. */
  vote: [{ chapter: string; option: string; node: number; player: number }, boolean];
  forget: [{ player: number }, void];
}
export interface ServiceMethods {
  radio: RadioMethods;
  clans: ClansMethods;
  director: DirectorMethods;
  economy: EconomyMethods;
  story: StoryMethods;
}
export type ServiceName = keyof ServiceMethods;

/**
 * State published by a global service and readable, synchronously, in every process (`ctx.replica(topic).get(key)`).
 * It is a copy: a few milliseconds late, never to be written by a reader.
 */
export interface Replicas {
  clan: { id: number; name: string; tag: string; color: number; leader: number; /** Its treasury structure: removed by hand only when `empty` */ treasury?: { entity: number; empty: boolean }; /** Zone ids */ cells: number[]; /** Percent taken on the sales there */ tax: number };
  /** Key: player id. */
  member: { clan: number; role: number; permissions: number; rank: number };
  war: { id: number; a: number; b: number; startsAt: number; endsAt: number; slot: RaidSlot; goal: string; tribute?: Goods[] };
  /** Key: player id. Wars he was in when they were declared: leaving the clan does not leave the war. */
  warSide: { war: number; clan: number }[];
  /** Key: `<lower clan id>:<higher clan id>` */
  pact: { a: number; b: number; kind: 'alliance' | 'pact'; until?: number };
  worldEvent: { id: number; event: string; startsAt: number; endsAt: number; power: number; zone?: number; /** Tiles */ radius: number };
  /** Lot J. Key: `regionOf(zone)`. Levels are multipliers around 1. */
  region: { resources: number; wildlife: number; faction?: string; danger: number };
  city: { id: number; connected: boolean };
  /** Key: key of the chapter. */
  chapter: { key: string; state: ChapterState; openedAt?: number; /** Option that won */ outcome?: string };
}
export type ReplicaTopic = keyof Replicas;

/**
 * Durable messages (`ctx.mail`): written in the same transaction as the state that caused them, delivered at least
 * once to the owner of the target, and erased in the transaction that stores their effect. This is the only way to
 * move items between two processes, or to someone absent.
 */
export interface Mail {
  /**
   * Items for a player, delivered when he is in the world; what does not fit falls at his feet. Only for what he came to fetch
   * or already had in hand: goods never travel by mail from one place to another.
   */
  items: { stacks: ItemStack[]; reason: I18nText };
  /**
   * To the zone of `at`, by a service whose structure is no more: what it kept falls on the ground there. So does what reaches the
   * service too late, a deposit under way. Handled by the core.
   */
  spill: { at: Pos; stacks: ItemStack[] };
  /** To the `clans` service: into the treasury of a clan, from a player who stands at it. */
  treasury: { clan: number; stacks: ItemStack[]; player: number; /** Treasury structure he stood at: if it has fallen meanwhile, the deposit falls there */ entity?: number };
  /** To the zone of a loft, by lot R at the departure of the pigeon. It may be delivered before `dueAt`: the zone then keeps it in its data. */
  letter: { letter: number; loft: number; dueAt: number };
  /** To the `economy` service: into the escrow of a contract, from a player who stands at its stall. */
  escrow: { contract: number; player: number; part: 'pay' | 'deposit'; stacks: ItemStack[] };
}
export type MailTarget = { player: number } | { zone: number } | { service: ServiceName };

/**
 * What one lot knows and others need at once: `ctx.answer` by the owner, `ctx.ask` by the others, in the same process
 * and the same tick. Undefined while nobody answers.
 */
export interface Questions {
  /** Lot G. Level of a skill, by key. */
  skill: [{ player: number; skill: string }, number];
  /** Lot O. Standing with a faction, -100..100: prices, access, aggression. */
  standing: [{ player: number; faction: string }, number];
  /** Lot Q. Bits of `HOME_RIGHT` given to this player where that is. What they allow, `structureAccess` and `claim.share` cannot refuse. */
  homeRights: [{ player: number; at: Pos }, number];
  /** Lot G. What feeds this structure, for `node.set`. */
  power: [{ entity: number }, RadioNodeSpec['power'] | undefined];
  /** Lot N. Factor around 1 on a price of lot H, who asks it to show the price and again to sell. */
  price: [{ npc: number; player: number; item: string; qty: number; side: 'buy' | 'sell' }, number];
  /** Lot G. Who the ground belongs to. */
  claim: [Vec, { entity: number; owner: number; clan?: number } | undefined];
  /** Lot B. Each level has its own. */
  biome: [Pos, string];
  /** Lot Q. Comfort, shelter and warmth of the room around a place; undefined outside. */
  room: [Pos, RoomComfort | undefined];
  /** Lot R. May he ride, lead or harvest this animal? */
  animal: [{ player: number; entity: number }, { keeper?: number; trust: number }];
  /** Lot P. Percent; the surface always has air. */
  air: [Pos, { oxygen: number; gas: number; water: number }];
}

/** Messages between the instances of one module in different processes (`ctx.bus`). Lots add theirs by merging. */
export interface BusMessages {
  /** Test mode: forces the weather everywhere, or gives it back. */
  'core.weather': Weather | null;
}
