import type { RadioDef } from './content.ts';
import type { Pos, Vec } from './coords.ts';
import type { DamageKind, Goods, I18nText, ItemStack, Weather } from './protocol/common.ts';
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
 * What is listed here crosses lots: its shape is a promise.
 */

/** Events inside one process, in the same tick, where the fact happens (`ctx.events`). */
export interface ServerEvents {
  'player.entered': { player: number; firstTime: boolean };
  /** A client has just (re)connected to this avatar and knows nothing: send it the private state of your lot. */
  'player.connected': { player: number };
  'player.left': { player: number };
  'player.died': { player: number; killer?: number; cause: I18nText };
  'player.respawned': { player: number };
  'mob.killed': { mob: string; boss: boolean; killer?: number; at: Pos };
  'attack.made': { attacker: number; target: number };
  'item.gained': { player: number; item: string; qty: number; how: 'pickup' | 'gather' | 'craft' | 'loot' | 'shop' | 'trade' };
  'item.used': { player: number; item: string };
  'object.gathered': { player: number; object: string; at: Pos };
  'tile.dug': { player?: number; ground: string; at: Pos };
  'roof.collapsed': { at: Pos; radius: number; /** Who dug too far */ player?: number };
  /** By a stair, a ladder, a shaft or a lift. */
  'level.changed': { player: number; level: number };
  'recipe.crafted': { player: number; recipe: string; times: number };
  'structure.built': { entity: number; structure: string; by?: number };
  'structure.removed': { entity: number; structure: string; by?: number; destroyed: boolean };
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
  'radio.delivered': { player: number; hops: number };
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

/** Who holds goods: a player, a stall or a chest, a clan treasury, the escrow of a contract. */
export type Party = { player: number } | { entity: number } | { clan: number } | { contract: number };

/**
 * Effects on an entity, applied by the process that owns it (`ctx.effect`): the same call works on a ghost. The
 * receiver applies its own rules (protection, armour) and may answer with `attack.result`.
 */
export interface Effects {
  damage: { amount: number; kind: DamageKind; /** Entity responsible */ source?: number; /** Player behind it, for the rules between players */ player?: number; critical?: boolean; direct?: boolean };
  knockback: Vec;
  heal: { amount: number; cures?: string[] };
  buff: { key: string; seconds: number; level: number };
  vitals: { hunger?: number; thirst?: number; fatigue?: number; warmth?: number };
  xp: { skill: string; amount: number };
  /** What the radio service tells the process of a player, who then emits `radio.received` or `radio.delivered`. */
  'radio.fact': { received: Omit<ServerEvents['radio.received'], 'player'> } | { delivered: { hops: number } };
  /** Fire, gunshot, predator: what scares an animal, and from where. */
  fright: { from: Vec; strength: number };
  'attack.result': { target: number; amount: number; kind: DamageKind; critical: boolean; lethal: boolean; refused?: I18nText };
}

/** Radio node as zones declare it. The service keeps everything else: contacts, routes, queue, duty cycle. */
export type RadioNodeSpec = {
  id: number;
  /** Structure or player that carries it. Absent: NPC beacon. */
  entity?: number;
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
  power: { chargeWh: number; capacityWh: number; load: PowerLoad; at: number };
};

/** Requests to the global services (`ctx.service(name).call`). One method = one line: [payload, result]. */
export interface RadioMethods {
  'node.set': [RadioNodeSpec, void];
  'node.remove': [{ id: number }, void];
  /** A cable between two nodes: a link of the graph that ignores distance, relief and rock. */
  'cable.set': [{ id: number; a: number; b: number }, void];
  'cable.remove': [{ id: number }, void];
  /** New load or battery of the installation that feeds the node. */
  'node.power': [{ id: number; power: RadioNodeSpec['power'] }, void];
  /** For fast travel: is there a radio path now between any node of these two lists of structures? */
  linked: [{ from: number[]; to: number[] }, boolean];
  /** Channels owned by a clan or an alliance: replaces the key and the list of listeners. */
  'channel.set': [{ id: number; name: string; kind: 'clan' | 'alliance'; key: string; members: number[] }, void];
  'channel.remove': [{ id: number }, void];
  /** Sends a notice of lot N from a node, like a message of `bytes` bytes. Each player who receives it: `economy.notice.heard`. */
  'notice.send': [{ notice: number; node: number; player: number; to: { channel: number } | { room: number }; bytes: number; until: number }, void];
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
  /** What happened in a zone since the last report: counts by key ("killed:wolf", "gathered:oak"). */
  report: [{ zone: number; counts: Record<string, number> }, void];
  forget: [{ player: number }, void];
}
/** Notices, contracts and their escrow: they outlive the presence of both parties. */
export interface EconomyMethods {
  /** `snr` and `rssi` as given by `shownSignal`, never raw. */
  'notice.heard': [{ notice: number; player: number; snr: number; rssi: number }, void];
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
  clan: { id: number; name: string; tag: string; color: number; leader: number; /** Zone ids */ cells: number[]; /** Percent taken on the sales there */ tax: number };
  /** Key: player id. */
  member: { clan: number; role: number; permissions: number; rank: number };
  war: { id: number; a: number; b: number; startsAt: number; endsAt: number; slot: RaidSlot; goal: string };
  /** Key: player id. Wars he was in when they were declared: leaving the clan does not leave the war. */
  warSide: { war: number; clan: number }[];
  /** Key: `<lower clan id>:<higher clan id>` */
  pact: { a: number; b: number; kind: 'alliance' | 'pact'; until?: number };
  worldEvent: { id: number; event: string; startsAt: number; endsAt: number; power: number; zone?: number; radius: number };
  /** Key: zone id divided in regions by lot J. Levels are multipliers around 1. */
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
  /** Items for a player, delivered when he is in the world; what does not fit falls at his feet. */
  items: { stacks: ItemStack[]; reason: I18nText };
  /** To the `clans` service: into the treasury of a clan. */
  treasury: { clan: number; stacks: ItemStack[]; how: 'deposit' | 'tax'; player?: number };
  /** To the zone of a loft: a pigeon that got there. Written by lot R with the departure, read only at `dueAt`. */
  letter: { letter: number; loft: number; dueAt: number };
  /** To the `economy` service: into the escrow of a contract. */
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
