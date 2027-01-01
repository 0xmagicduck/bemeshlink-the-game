import * as c from './common.ts';
import { type Infer, type Message, array, bool, i8, messageTable, oneOf, optional, position, str, struct, u16, u32, u8, varint } from './schema.ts';

const none = struct({});
const slotRef = { container: c.id, slot: c.slot };
const password = str(128);
const tile = { x: varint, y: varint };

/**
 * Intents. The server checks everything: range, cooldown, ownership, quantity. Unless noted "gateway", an intent is
 * handled in the process that owns the player (`ctx.intent`). Append only within a release.
 */
export const CLIENT_MESSAGES = {
  // Session, handled at the gateway (`ctx.session`): there may be no player yet.
  hello: struct({ version: u16, lang: oneOf(['fr', 'en']) }),
  ping: struct({ t: varint }),
  'session.guest': struct({ name: optional(c.name) }),
  'session.login': struct({ name: c.name, password }),
  'session.resume': struct({ token: str(64) }),
  'session.convert': struct({ name: c.name, password }),
  'session.recover': struct({ name: c.name, code: str(64), password }),
  'session.password': struct({ old: password, password }),
  /** `everywhere` revokes every resume token. */
  'session.logout': struct({ everywhere: bool }),
  'account.export': none,
  /** `confirm` is the player name typed again; the password is needed once the account has one. */
  'account.delete': struct({ confirm: c.name, password: optional(password) }),
  /** A position already blurred in the browser (`blurPosition`). */
  'spawn.choose': struct({ pos: position }),
  'block.set': struct({ player: c.id, on: bool }),
  'report.send': struct({ player: c.id, reason: oneOf(['insult', 'harassment', 'cheating', 'privacy', 'other']), text: str(500), message: optional(c.id) }),
  /** Admin tools, and test commands when the server runs in test mode. */
  'admin.command': struct({ name: str(32), args: array(str(200), 8) }),

  // Movement: one intent per fixed step of MOVE_STEP_MS while a direction is held, then one with a null direction.
  move: struct({ seq: varint, dx: i8, dy: i8, run: bool }),
  /** Facing without moving, to aim. */
  face: struct({ dir: u8 }),
  sneak: struct({ on: bool }),
  'look.set': struct({ look: c.look }),

  /** Voice range only: there is no other chat without a radio. */
  talk: struct({ text: str(200) }),

  // Inventory. A split is a move of part of a stack to an empty slot; equipping is a move to the `gear` container.
  'inv.move': struct({ from: struct(slotRef), to: struct(slotRef), qty: u16 }),
  'inv.drop': struct({ ...slotRef, qty: u16 }),
  'inv.pickup': struct({ entity: c.id }),
  /** Eat, drink, bandage, read. */
  'inv.use': struct(slotRef),
  /** Plant, fill a bottle, prospect. */
  'inv.useAt': struct({ ...slotRef, ...tile }),
  /** Refuel, repair, heal someone, load a machine, pair a radio. */
  'inv.useOn': struct({ ...slotRef, entity: c.id }),
  'container.open': struct({ entity: c.id }),
  'container.close': struct({ container: c.id }),
  /** Hotbar slot held in hand. */
  hold: struct({ slot: c.slot }),

  // Gathering repeats until it is stopped, the object is exhausted or the player moves.
  'gather.start': struct(tile),
  'gather.stop': none,

  // Crafting. Without a station: by hand.
  'craft.queue': struct({ recipe: c.def, times: u8, station: optional(c.id) }),
  'craft.cancel': struct({ index: u8, station: optional(c.id) }),
  'craft.collect': struct({ station: c.id }),

  // Building, claims, power.
  'build.place': struct({ structure: c.def, ...tile, rot: c.rotation }),
  'build.remove': struct({ entity: c.id }),
  'build.repair': struct({ entity: c.id }),
  'build.upgrade': struct({ entity: c.id }),
  /** Door, switch, trap, lamp, machine. */
  'build.toggle': struct({ entity: c.id, on: bool }),
  'build.access': struct({ entity: c.id, access: c.structureAccess }),
  'build.label': struct({ entity: c.id, label: c.name }),
  /** A claim is laid down with `build.place`, refused until the warning about real addresses is acknowledged. */
  'claim.acknowledge': none,
  'claim.info': struct({ entity: c.id }),
  'claim.share': struct({ entity: c.id, player: c.id, on: bool }),
  'power.link': struct({ from: c.id, to: c.id, on: bool }),
  'power.info': struct({ entity: c.id }),
  /** Turn a dynamo by hand; repeated like gathering. */
  'power.crank': struct({ entity: c.id, on: bool }),
  /** Bed or base used for the next respawn. */
  'home.set': struct({ entity: c.id }),
  rest: struct({ on: bool, entity: optional(c.id) }),

  'vehicle.mount': struct({ entity: c.id }),
  'vehicle.dismount': none,
  'travel.list': none,
  'travel.go': struct({ base: c.id }),

  // Combat. The server computes the hits; the client only gives a direction.
  'attack.melee': struct({ dir: u8 }),
  'attack.ranged': struct({ dir: u8 }),
  'attack.block': struct({ on: bool }),
  reload: none,
  respawn: struct({ at: oneOf(['base', 'here']), base: optional(c.id) }),

  'shop.open': struct({ npc: c.id }),
  'shop.buy': struct({ npc: c.id, offer: u16, times: u8 }),
  'shop.sell': struct({ npc: c.id, ...slotRef, qty: u16 }),

  // Trade between two players side by side. Changing an offer unlocks both sides.
  'trade.ask': struct({ player: c.id }),
  'trade.answer': struct({ player: c.id, accept: bool }),
  'trade.offer': struct({ items: array(struct({ ...slotRef, qty: u16 }), 16) }),
  /** `revision` is the one the player saw: accepting an offer that has just changed fails. */
  'trade.lock': struct({ revision: u16 }),
  'trade.cancel': none,

  // Radio. `node` is a radio node the player owns, wears or stands next to.
  'radio.power': struct({ node: c.id, on: bool }),
  'radio.tune': struct({ node: c.id, band: oneOf(c.RADIO_BANDS), /** kHz */ freq: u32 }),
  'radio.configure': struct({ node: c.id, callsign: c.name, txPower: u8, /** Aim of a directional antenna */ azimuth: u8, relay: bool }),
  /** `ref` is chosen by the client and comes back in `radio.progress`. */
  'radio.send': struct({ node: c.id, ref: varint, to: c.radioTarget, text: str(160) }),
  /** Flooded adverts travel through repeaters, the others reach direct neighbours. */
  'radio.advert': struct({ node: c.id, flood: bool }),
  'radio.channel.create': struct({ name: c.name }),
  /** The key is 32 hexadecimal characters, given in voice range, written on an item or by a trusted contact. */
  'radio.channel.join': struct({ name: c.name, key: str(32) }),
  'radio.channel.leave': struct({ channel: c.id }),
  'radio.contact.forget': struct({ contact: c.id }),
  'radio.route.reset': struct({ contact: c.id }),
  'radio.room.login': struct({ node: c.id, room: c.id, password: str(32) }),
  'radio.room.history': struct({ node: c.id, room: c.id, after: c.time }),
  'radio.room.configure': struct({ room: c.id, password: str(32), guests: bool }),
  /** Listen to everything heard in clear on the tuned frequency. */
  'radio.listen': struct({ node: c.id, on: bool }),
  'radio.jam': struct({ node: c.id, on: bool }),
  'radio.bearing': struct({ node: c.id, /** A signal received recently, see `radio.heard` */ heard: c.id }),
  'radio.map': none,

  'clan.create': struct({ name: c.name, tag: str(5), color: u32 }),
  'clan.settings': struct({ color: u32, motto: str(140) }),
  'clan.disband': none,
  /** The invited player must be in voice range or a radio contact. */
  'clan.invite': struct({ player: c.id }),
  'clan.answer': struct({ clan: c.id, accept: bool }),
  'clan.leave': none,
  'clan.kick': struct({ player: c.id }),
  'clan.role.save': struct({ role: optional(c.id), name: c.name, permissions: u32, rank: u8 }),
  'clan.role.delete': struct({ role: c.id }),
  'clan.role.assign': struct({ player: c.id, role: c.id }),
  'clan.leader': struct({ player: c.id }),
  'clan.deposit': struct({ ...slotRef, qty: u16 }),
  'clan.withdraw': struct({ item: c.def, qty: u16 }),
  'clan.territory': struct({ claim: c.id, on: bool }),
  'clan.key.rotate': none,

  'diplomacy.propose': struct({ clan: c.id, kind: oneOf(['alliance', 'pact', 'peace']), days: u8 }),
  'diplomacy.answer': struct({ proposal: c.id, accept: bool }),
  'diplomacy.break': struct({ clan: c.id }),
  'diplomacy.log': struct({ before: optional(c.id) }),
  'war.declare': struct({ clan: c.id, slot: c.raidSlot, goal: oneOf(['raids', 'territory', 'tribute']) }),
  'war.surrender': struct({ war: c.id }),

  'chronicle.read': struct({ before: optional(c.id) }),
  'city.list': none,
  'city.contribute': struct({ city: c.id, ...slotRef, qty: u16 }),
  /** A step of the onboarding was done; the server only stores it. */
  'guide.done': struct({ step: str(32) }),
};

export type ClientMessages = { [K in keyof typeof CLIENT_MESSAGES]: Infer<(typeof CLIENT_MESSAGES)[K]> };
export type ClientMessageName = keyof ClientMessages;
export type ClientMessage = Message<typeof CLIENT_MESSAGES>;
export const clientProtocol = messageTable(CLIENT_MESSAGES);
/** A client frame holds one message and never more bytes than this. */
export const MAX_CLIENT_FRAME = 4096;
