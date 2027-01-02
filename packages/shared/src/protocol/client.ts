import * as c from './common.ts';
import { type Infer, type Message, array, bool, i8, messageTable, oneOf, optional, position, str, struct, tileIndex, u16, u32, u8, union, varint } from './schema.ts';

const none = struct({});
const slotRef = { container: c.id, slot: c.slot };
const password = str(128);
/** What a treaty or a war asks for. */
const tribute = optional(array(c.goods, 4));
const tile = { x: tileIndex, y: tileIndex };

/**
 * Intents. The server checks everything: range, cooldown, ownership, quantity. Unless noted "gateway", an intent is
 * handled in the process that owns the player (`ctx.intent`). Append only within a release.
 *
 * "Lot X" is the only lot that registers the handlers of a section. Those marked "shared" take one handler per lot
 * (`ctx.use`): each answers true when the use is its own.
 */
export const CLIENT_MESSAGES = {
  // Session, lot L, handled at the gateway (`ctx.session`): there may be no player yet.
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
  /** `who` comes back as it was given, in `block.list`. */
  'block.set': struct({ who: c.person, on: bool }),
  /** With `message`, a radio message he received, its author is the one reported, whatever `who` says. */
  'report.send': struct({ who: c.person, reason: oneOf(['insult', 'harassment', 'cheating', 'privacy', 'other']), text: str(500), message: optional(c.id) }),
  /** Admin tools, and test commands when the server runs in test mode. */
  'admin.command': struct({ name: str(32), args: array(str(200), 8) }),

  // Movement, core: one intent per fixed step of MOVE_STEP_MS while a direction is held, then one with a null direction.
  move: struct({ seq: varint, dx: i8, dy: i8, run: bool }),
  /** Facing without moving, to aim. */
  face: struct({ dir: u8 }),
  /** Takes the stair, ladder or shaft on a tile within reach. Tiles in intents are always on the level of the player. */
  climb: struct(tile),
  /** Opens or closes a door that belongs to the map. Those players built: `build.toggle`. */
  'door.toggle': struct(tile),
  /** Lot H. */
  sneak: struct({ on: bool }),
  /** Lot F: indexes into its tables. */
  'look.set': struct({ look: c.look }),

  /** Voice range only: there is no other chat without a radio. */
  talk: struct({ text: str(200) }),

  // Inventory, core. A split is a move of part of a stack to an empty slot; equipping is a move to the `gear` container.
  'inv.move': struct({ from: struct(slotRef), to: struct(slotRef), qty: u16 }),
  'inv.drop': struct({ ...slotRef, qty: u16 }),
  'inv.pickup': struct({ entity: c.id }),
  /** Shared. Eat, drink, bandage (G), read (O). The three `inv.use*` only reach a handler with a slot the player can handle. */
  'inv.use': struct(slotRef),
  /** Shared. Plant, fill a bottle (G), sample the rock (P). */
  'inv.useAt': struct({ ...slotRef, ...tile }),
  /**
   * Shared. Refuel, repair, heal someone (G), load a machine (P), pair a radio (D), feed a trough (R). A radio cable (D)
   * is laid by using it on one node, then on the other.
   */
  'inv.useOn': struct({ ...slotRef, entity: c.id }),
  'container.open': struct({ entity: c.id }),
  'container.close': struct({ container: c.id }),
  /** Hotbar slot held in hand. */
  hold: struct({ slot: c.slot }),

  // Gathering, lot G, repeats until it is stopped, the object is exhausted or the player moves.
  'gather.start': struct(tile),
  'gather.stop': none,

  // Homes, lot Q. Furniture is made of structures: `build.place` and `build.remove`, which gives the piece back.
  /** In editing mode, each change can be undone until it is left. */
  'home.edit': struct({ on: bool }),
  /** Moves a piece with what it holds, in one step. */
  'home.move': struct({ entity: c.id, ...tile, rot: c.rotation }),
  'home.undo': none,
  /** Dye or paint, taken from the bag. */
  'home.paint': struct({ entity: c.id, paint: c.paint }),
  /** Floor or wall covering, taken from the bag. */
  'home.cover': struct({ item: c.def, tiles: array(struct(tile), 64) }),
  /** What a frame shows. The text goes through the filters of moderation. */
  'home.display': struct({ entity: c.id, display: optional(c.display) }),
  'home.plan.save': struct({ name: c.name, ...tile, w: u8, h: u8 }),
  /** Places what the bag allows; nothing when a tile is refused. */
  'home.plan.apply': struct({ plan: c.id, ...tile, rot: c.rotation }),
  'home.plan.delete': struct({ plan: c.id }),
  /** `rights`: bits of HOME_RIGHT, 0 takes them back. */
  'home.rights': struct({ claim: c.id, who: c.grantee, rights: u8 }),
  'home.note': struct({ entity: c.id, text: str(140) }),
  'home.notes': struct({ entity: c.id }),
  /** A row of walls or a stretch of roof, in one step: what stands already is left, and it stops where the bag does. */
  'home.build': struct({ structure: c.def, rot: c.rotation, tiles: array(struct(tile), 64) }),
  /** Asks for the drawing of a plan, to show it before it is built: `home.plan`. */
  'home.plan.look': struct({ plan: c.id }),

  // Mines, lot P. Props, ladders, rails, lifts, pumps and drills are structures: `build.place`, then `build.toggle`.
  /** Repeated like gathering. `down` and `up` open a shaft. */
  'dig.start': struct({ ...tile, way: oneOf(['side', 'down', 'up']) }),
  'dig.stop': none,
  /** With the tool in hand: hammer, sampler, detector. */
  prospect: none,
  'cart.push': struct({ entity: c.id, dir: u8 }),
  'rail.switch': struct({ entity: c.id, dir: u8 }),
  'lift.go': struct({ entity: c.id, level: i8 }),

  // Crafting, lot G. Without a station: by hand.
  'craft.queue': struct({ recipe: c.def, times: u8, station: optional(c.id) }),
  'craft.cancel': struct({ index: u8, station: optional(c.id) }),
  'craft.collect': struct({ station: c.id }),

  // Building, claims, power: lot G.
  'build.place': struct({ structure: c.def, ...tile, rot: c.rotation }),
  'build.remove': struct({ entity: c.id }),
  'build.repair': struct({ entity: c.id }),
  'build.upgrade': struct({ entity: c.id }),
  /** Shared. Door, switch, trap, lamp (G), lift, pump, drill (P). */
  'build.toggle': struct({ entity: c.id, on: bool }),
  'build.access': struct({ entity: c.id, access: c.structureAccess }),
  'build.label': struct({ entity: c.id, label: c.name }),
  /** A claim is laid down with `build.place`, refused until the warning about real addresses is acknowledged. */
  'claim.acknowledge': none,
  'claim.info': struct({ entity: c.id }),
  /** Somebody in voice range, or already in the list. */
  'claim.share': struct({ entity: c.id, player: c.id, on: bool }),
  'power.link': struct({ from: c.id, to: c.id, on: bool }),
  'power.info': struct({ entity: c.id }),
  /** Turn a dynamo by hand; repeated like gathering. */
  'power.crank': struct({ entity: c.id, on: bool }),
  /** Bed or base used for the next respawn. */
  'home.set': struct({ entity: c.id }),
  rest: struct({ on: bool, entity: optional(c.id) }),

  /** Core. One mechanism for vehicles and mounts. The first seat free is taken; `move` then drives, from seat 0. */
  'ride.mount': struct({ entity: c.id }),
  'ride.dismount': none,
  /** Hitches a cart behind a carrier, or lets it go. */
  'ride.hitch': struct({ carrier: c.id, cart: optional(c.id) }),

  // Animals, lot R.
  'animal.info': struct({ entity: c.id }),
  /** With the item held. Feeding a wild one is how it is tamed. */
  'animal.feed': struct({ entity: c.id }),
  'animal.breed': struct({ a: c.id, b: c.id }),
  'animal.harvest': struct({ entity: c.id }),
  'animal.slaughter': struct({ entity: c.id }),
  'animal.name': struct({ entity: c.id, name: c.name }),
  /** `steal`: against the will of its keeper. Without it, somebody else only asks for the rope. */
  'animal.lead': struct({ entity: c.id, on: bool, steal: optional(bool) }),
  /** Saddle, harness or bags held are put on; `on: false` takes them back. Loaded bags are a container like another. */
  'animal.gear': struct({ entity: c.id, gear: oneOf(c.ANIMAL_GEAR), on: bool }),
  /** Calls one's animals within voice range. */
  'animal.whistle': none,
  /** Lets a pigeon go, with a letter for the loft where it was raised. Not a radio message: no node, no signal, no trace. */
  'letter.send': struct({ pigeon: c.id, text: str(280) }),
  'letter.list': struct({ before: optional(c.id) }),
  // Fast travel, lot G.
  'travel.list': none,
  'travel.go': struct({ base: c.id }),

  // Combat, lot H. The server computes the hits; the client only gives a direction.
  'attack.melee': struct({ dir: u8 }),
  'attack.ranged': struct({ dir: u8 }),
  'attack.block': struct({ on: bool }),
  reload: none,
  /** Lot G, like everything after `player.died`. */
  respawn: struct({ at: oneOf(['base', 'here']), base: optional(c.id) }),

  // Merchants, lot H. Lot N moves the prices by answering `price`.
  'shop.open': struct({ npc: c.id }),
  /** `revision` is the one the player saw: a price changed at the last moment makes it fail. */
  'shop.buy': struct({ npc: c.id, offer: u16, times: u8, revision: u16 }),
  'shop.sell': struct({ npc: c.id, ...slotRef, qty: u16, revision: u16 }),

  // Economy, lot N. Goods never travel by themselves: what is sold, owed or locked waits in a stall, within reach of who
  // comes for it.
  // Trade between two players side by side, in the same process. Any change of an offer raises the revision and unlocks both sides.
  'trade.ask': struct({ player: c.id }),
  'trade.answer': struct({ player: c.id, accept: bool }),
  'trade.offer': struct({ items: array(struct({ ...slotRef, qty: u16 }), 16) }),
  /** `revision` is the one the player saw: accepting an offer that has just changed fails. */
  'trade.lock': struct({ revision: u16 }),
  'trade.cancel': none,

  // Stalls. The owner fills the stock and empties the takings like any container; the buyer pays at the stall.
  'stall.open': struct({ entity: c.id }),
  /** Without `offer`: a new one. Without `sale`: it is removed. */
  'stall.offer': struct({ entity: c.id, offer: optional(c.id), sale: optional(struct({ give: c.goods, price: array(c.goods, 4) })) }),
  'stall.access': struct({ entity: c.id, access: oneOf(c.STALL_ACCESS) }),
  /** `revision` is the one the buyer saw: a price changed at the last moment makes it fail. */
  'stall.buy': struct({ entity: c.id, offer: c.id, times: u8, revision: u16 }),
  'stall.log': struct({ entity: c.id, before: optional(c.id) }),

  /** A notice travels like any message: airtime, energy, range. `place` is chosen by the seller. */
  'notice.publish': struct({ node: c.id, to: c.radioTarget, kind: oneOf(['buy', 'sell']), goods: c.goods, price: array(c.goods, 4), place: c.place, hours: u8 }),
  'notice.withdraw': struct({ notice: c.id }),
  'notice.list': none,

  /**
   * Within reach of the stall `entity`: the pay goes to escrow at once, and is reached nowhere else. Lot N refuses
   * `structure.remove` while the stall keeps an escrow; if it falls anyway, the contract ends and the escrow falls there (`spill`).
   * `to`: offered to one player only.
   */
  'contract.offer': struct({ entity: c.id, terms: c.contractTerms, pay: array(c.goods, 4), deposit: array(c.goods, 4), hours: u16, to: optional(c.person) }),
  /** At the stall of the contract: the deposit is locked there. */
  'contract.sign': struct({ contract: c.id }),
  /** Asks the server to check what was done, at the place where it can be seen. */
  'contract.prove': struct({ contract: c.id, entity: optional(c.id) }),
  /** At the stall of the contract, once it is over: takes what it owes to the player. */
  'contract.collect': struct({ contract: c.id }),
  'contract.cancel': struct({ contract: c.id }),
  'contract.list': none,

  // Radio, lot D. `node` is a radio node the player owns, wears or stands next to.
  'radio.power': struct({ node: c.id, on: bool }),
  'radio.tune': struct({ node: c.id, band: oneOf(c.RADIO_BANDS), /** kHz */ freq: u32 }),
  /** A callsign belongs to one player: refused when a node of somebody else carries it. */
  'radio.configure': struct({ node: c.id, callsign: c.name, txPower: u8, /** Aim of a directional antenna, 256 per turn. Absent: as it was */ azimuth: optional(u8), relay: bool }),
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
  'radio.cards': struct({ before: optional(c.id) }),

  // Clans, lot I.
  'clan.create': struct({ name: c.name, tag: str(5), color: u32 }),
  'clan.settings': struct({ color: u32, motto: str(140) }),
  'clan.disband': none,
  /** In voice range, or by radio: the invitation is then a message that may be lost (`payload.send`). */
  'clan.invite': struct({ who: c.person }),
  'clan.answer': struct({ clan: c.id, accept: bool }),
  'clan.leave': none,
  'clan.kick': struct({ player: c.id }),
  'clan.role.save': struct({ role: optional(c.id), name: c.name, permissions: u32, rank: u8 }),
  'clan.role.delete': struct({ role: c.id }),
  'clan.role.assign': struct({ player: c.id, role: c.id }),
  'clan.leader': struct({ player: c.id }),
  /**
   * A clan has one treasury structure (`StructureDef.category` `treasury`). Deposit, withdrawal, payout and collection are
   * refused out of its reach: goods are where they are, and two members far apart exchange nothing through it. Moving it moves
   * nothing: lot I refuses `structure.remove` while it is not empty, and if it falls anyway its content falls there (`spill`).
   */
  'clan.deposit': struct({ ...slotRef, qty: u16 }),
  'clan.withdraw': struct({ item: c.def, qty: u16 }),
  /**
   * Share of each sale made at a stall inside the territory, rounded down, paid in the goods of the sale. It waits in the
   * `tax` container of the stall until a member with the right carries it to the treasury.
   */
  'clan.tax': struct({ percent: u8 }),
  /** Weight of a member when the treasury is shared out; 0 = nothing. */
  'clan.share': struct({ player: c.id, weight: u8 }),
  /** Shares goods of the treasury out between the members, by weight. What does not divide stays; each comes for his. */
  'clan.payout': struct({ goods: array(c.goods, 8) }),
  /** Takes one's shares, kept in the treasury until then. */
  'clan.collect': none,
  'clan.log': struct({ before: optional(c.id) }),
  'clan.territory': struct({ claim: c.id, on: bool }),
  'clan.key.rotate': none,

  'diplomacy.propose': struct({ clan: c.id, kind: oneOf(['alliance', 'pact', 'peace']), days: u8 }),
  'diplomacy.answer': struct({ proposal: c.id, accept: bool }),
  'diplomacy.break': struct({ clan: c.id }),
  'diplomacy.log': struct({ before: optional(c.id) }),
  'war.declare': struct({ clan: c.id, slot: c.raidSlot, goal: oneOf(c.WAR_GOALS), /** With the goal `tribute` */ tribute }),
  'war.surrender': struct({ war: c.id }),

  // Director, lot J.
  'chronicle.read': struct({ before: optional(c.id) }),
  'city.list': none,
  'city.contribute': struct({ city: c.id, ...slotRef, qty: u16 }),
  // Stories, lot O. Progress is never sent by the client: only what the player says, shares or decides.
  'dialogue.open': struct({ npc: c.id }),
  /** `line` is the one on screen: answering one that has just changed fails. */
  'dialogue.choose': struct({ npc: c.id, line: str(48), choice: str(48) }),
  'dialogue.close': none,
  'story.choose': struct({ story: c.def, step: str(48), choice: str(48) }),
  'notebook.read': struct({ before: optional(c.id) }),
  /** Shows a fragment to someone in voice range, or sends it with a radio node. Both keep a copy. */
  'fragment.share': struct({ fragment: c.def, to: union({ hand: { player: c.id }, radio: { node: c.id, callsign: c.name } }) }),
  /** Puts one's own fragment beside the one of a player side by side. He has to agree. */
  'fragment.combine': struct({ player: c.id, mine: c.def, theirs: c.def }),
  'fragment.answer': struct({ player: c.id, accept: bool }),
  /** The voice of a station the player holds, in a collective choice. */
  'chapter.vote': struct({ chapter: c.def, option: str(48), node: c.id }),
  /** Lot K. A step of the onboarding was done; the server only stores it. */
  'guide.done': struct({ step: str(32) }),
};

export type ClientMessages = { [K in keyof typeof CLIENT_MESSAGES]: Infer<(typeof CLIENT_MESSAGES)[K]> };
export type ClientMessageName = keyof ClientMessages;
export type ClientMessage = Message<typeof CLIENT_MESSAGES>;
export const clientProtocol = messageTable(CLIENT_MESSAGES);
/** A client frame holds one message and never more bytes than this. */
export const MAX_CLIENT_FRAME = 4096;
