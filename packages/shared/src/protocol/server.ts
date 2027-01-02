import * as c from './common.ts';
import { snapshot } from './entity.ts';
import { type Infer, type Message, array, bool, bytes, f32, i8, messageTable, oneOf, optional, spot, str, struct, u16, u32, u8, varint } from './schema.ts';

const craftJob = struct({ recipe: c.def, times: u8, startedAt: c.time, endsAt: c.time });
const contract = struct({
  id: c.id,
  terms: c.contractTerms,
  pay: array(c.goods, 4),
  deposit: array(c.goods, 4),
  /** Where the stall that holds pay and deposit stands. */
  at: c.place,
  by: c.name,
  signedBy: optional(c.name),
  state: oneOf(c.CONTRACT_STATES),
  /** What the reader is in it. */
  role: oneOf(['author', 'signer', 'reader']),
  until: c.time,
  /** Once signed, as far as the reader knows it: what was brought, and at the stall alone the game hours a relay has answered. */
  progress: optional(struct({ done: array(c.goods, 8), wh: u32, started: bool, hours: optional(u16) })),
  /** At the stall: something waits there for the reader. */
  due: optional(bool),
});
const notice = struct({ id: c.id, from: c.name, kind: oneOf(['buy', 'sell']), goods: c.goods, price: array(c.goods, 4), place: c.place, heardAt: c.time, until: c.time, mine: bool });
const choice = struct({ key: str(48), text: c.i18nText });
const note = struct({ id: c.id, at: c.time, story: optional(c.def), text: c.i18nText });
const logEntry = struct({ id: c.id, at: c.time, text: c.i18nText });
const permissionRole = struct({ id: c.id, name: c.name, permissions: u32, rank: u8 });

export const radioNode = struct({
  id: c.id,
  role: oneOf(c.NODE_ROLES),
  callsign: c.name,
  band: oneOf(c.RADIO_BANDS),
  freq: u32,
  on: bool,
  relay: bool,
  txPower: u8,
  azimuth: u8,
  height: u8,
  battery: u8,
  /** Hundredths of a percent of the hour already used on the air. */
  duty: u16,
  listening: bool,
  jamming: bool,
});
export type RadioNodeView = Infer<typeof radioNode>;

/** What the server tells. Everything is either about the player himself, inside his area of interest, or earned by radio. */
export const SERVER_MESSAGES = {
  hello: struct({ version: u16, test: bool }),
  /** `code`: an i18n key under `error.`. Sent before the server closes the socket, or in answer to a gateway message. */
  error: struct({ code: str(64), reload: bool }),
  pong: struct({ t: varint }),
  'session.ok': struct({ account: c.id, name: c.name, guest: bool, role: oneOf(c.ROLES), /** Only when it was just created */ token: optional(str(64)), /** False: the location screen comes next */ spawned: bool }),
  /** Shown once: it replaces the password when it is lost. */
  'session.recovery': struct({ code: str(64) }),
  'session.ended': struct({ reason: oneOf(['logout', 'replaced', 'kicked', 'banned', 'deleted', 'shutdown']) }),
  /** The export as UTF-8 JSON, in parts. This is a file handed to the player, not a message the client interprets. */
  'account.export': struct({ part: u16, last: bool, data: bytes(32_768) }),
  /** Before the refusal `error.banned`: real time in ms, and what the moderator wrote. */
  'session.suspended': struct({ name: c.name, guest: bool, until: c.time, why: str(200) }),

  welcome: struct({ player: c.id, name: c.name, pos: spot, now: c.time, /** Game ms per real ms, 1 outside test mode */ scale: f32 }),
  clock: struct({ now: c.time, scale: f32 }),
  weather: c.weather,
  snapshot,
  chunk: struct({ chunk: varint, biome: u8, ground: c.groundLayer, objects: c.objectLayer }),
  /** Tiles changed since the chunk was sent. `at` = y * CHUNK_TILES + x inside the chunk. */
  tiles: struct({ chunk: varint, changes: array(struct({ at: u16, ground: u8, object: u16 }), 1024) }),
  /** Outside this set, the client frees the chunk. */
  'chunk.drop': struct({ chunks: array(varint, 256) }),

  talk: struct({ from: c.id, name: c.name, text: str(200) }),
  toast: struct({ level: oneOf(['info', 'success', 'warning', 'error']), text: c.i18nText }),
  /** Something to play once at a place in view: impact, explosion, blast of a door. The key is a sound cue and an effect name. */
  effect: struct({ key: str(32), pos: spot, dir: u8, power: u8 }),

  /** The player's own containers at spawn, then any container he opens. */
  'inv.container': struct({ container: c.container, /** Entity it belongs to, if it is not the player */ entity: optional(c.id) }),
  'inv.slots': struct({ container: c.id, slots: array(struct({ slot: c.slot, stack: optional(c.itemStack) }), 128) }),
  'inv.close': struct({ container: c.id }),
  hold: struct({ slot: c.slot }),

  /** 0..100. `warmth` 50 is comfortable. */
  vitals: struct({ hunger: u8, thirst: u8, fatigue: u8, warmth: u8, wetness: u8 }),
  buffs: struct({ list: array(c.buff, 32) }),
  skills: struct({ list: array(struct({ skill: c.def, level: u8, /** Progress to the next level, percent */ progress: u8 }), 64) }),
  recipes: struct({ known: array(c.def, 2048) }),
  'gather.state': struct({ active: bool, x: varint, y: varint, startedAt: c.time, endsAt: c.time }),
  /** Without `station`: the queue made by hand. */
  'craft.state': struct({ station: optional(c.id), jobs: array(craftJob, 16), /** Finished, waiting to be collected */ done: array(c.itemStack, 16) }),

  'claim.info': struct({ entity: c.id, owner: c.name, radius: u8, upkeepUntil: c.time, shared: array(struct({ id: c.id, name: c.name }), 32), shielded: bool, mine: bool, /** He may build there: his own, his clan's, or shared with him */ builds: bool }),
  'power.info': struct({ entity: c.id, supplyW: f32, drawW: f32, chargeWh: f32, capacityWh: f32, /** Seconds before it is empty at this rate */ autonomy: optional(u32), links: array(c.id, 32) }),
  'home.state': struct({ bases: array(struct({ id: c.id, label: c.name }), 16), chosen: optional(c.id) }),
  'travel.list': struct({ bases: array(struct({ id: c.id, label: c.name, owner: c.name, linked: bool, cost: array(c.goods, 4) }), 64) }),
  'travel.state': struct({ to: optional(c.id), arrivesAt: c.time }),

  /** Damage dealt or received by the player, for the floating numbers. */
  'combat.hit': struct({ target: c.id, amount: u16, kind: oneOf(c.DAMAGE_KINDS), critical: bool, lethal: bool }),
  /** Why an attack did nothing: protection, shield, truce. */
  'combat.refused': struct({ target: optional(c.id), text: c.i18nText }),
  'combat.ammo': struct({ loaded: u16, capacity: u16, reserve: u16, reloadUntil: c.time }),
  death: struct({ cause: c.i18nText, pos: spot, respawnAt: c.time, bases: array(struct({ id: c.id, label: c.name }), 16), /** A bag fell there: with empty hands, none does */ bag: bool }),
  /** Active protections, for the HUD. */
  protection: struct({ beginnerUntil: c.time, invulnerableUntil: c.time, combatUntil: c.time }),

  'shop.open': struct({ npc: c.id, merchant: c.def, /** Changes with the prices and the stock */ revision: u16, offers: array(struct({ offer: u16, give: c.itemStack, price: c.goods, stock: u16 }), 64), buys: array(struct({ item: c.def, price: c.goods, /** Thousandths of it for one: what piles up is paid by the handful */ each: varint }), 64) }),
  'trade.asked': struct({ player: c.id, name: c.name }),
  'trade.state': struct({ player: c.id, name: c.name, revision: u16, mine: array(c.itemStack, 16), theirs: array(c.itemStack, 16), myLock: bool, theirLock: bool }),
  'trade.end': struct({ done: bool, text: optional(c.i18nText) }),
  /** To everyone who has it open, after each change. */
  'stall.state': struct({ entity: c.id, owner: c.name, mine: bool, access: oneOf(c.STALL_ACCESS), revision: u16, offers: array(struct({ id: c.id, give: c.goods, price: array(c.goods, 4), /** How many times the stock allows it */ left: u16 }), 32) }),
  /** For its owner only. */
  'stall.log': struct({ entity: c.id, sales: array(struct({ id: c.id, at: c.time, buyer: c.name, give: c.goods, price: array(c.goods, 4), tax: array(c.goods, 4) }), 50), more: bool }),
  /** Notices this player heard on the air, and his own. */
  'notice.list': struct({ list: array(notice, 128) }),
  'notice.heard': struct({ notice, signal: c.signal }),
  'notice.end': struct({ notice: c.id }),
  'contract.list': struct({ list: array(contract, 64) }),
  'contract.state': contract,

  /** Radios the player can operate here. */
  'radio.nodes': struct({ nodes: array(radioNode, 32) }),
  'radio.channels': struct({ list: array(struct({ id: c.id, name: c.name, kind: oneOf(['public', 'private', 'clan', 'alliance']), /** So that it can be shared; absent for a clan channel */ key: optional(str(32)) }), 64) }),
  'radio.contacts': struct({
    list: array(struct({ id: c.id, callsign: c.name, role: oneOf(c.NODE_ROLES), lastHeard: c.time, signal: c.signal, /** Learned route, in hops; absent = the next message is flooded */ hops: optional(u8), unread: u8 }), 256),
  }),
  'radio.message': struct({ id: c.id, at: c.time, node: c.id, from: c.name, contact: optional(c.id), to: c.radioTarget, /** A mesh packet arrives whole; a voice may have gaps */ text: c.spoken, signal: c.signal, hops: u8 }),
  /**
   * One hop of a message the player sent: 0 is his own set. `of` is the length of the route when it is known. `cell` is
   * given only for repeaters, which are public at that precision.
   */
  'radio.progress': struct({ ref: varint, hop: u8, of: optional(u8), at: c.time, result: oneOf(c.HOP_RESULTS), why: optional(oneOf(c.HOP_FAILURES)), callsign: optional(c.name), cell: optional(c.zoneCell), signal: optional(c.signal) }),
  /** Something was heard: enough to tune, to take a bearing, to know the air is busy. Never says who or where. */
  'radio.heard': struct({ id: c.id, at: c.time, band: oneOf(c.RADIO_BANDS), freq: u32, signal: c.signal, kind: oneOf(['voice', 'packet', 'advert', 'beacon', 'noise', 'jam']), text: optional(c.spoken) }),
  /** Approximate direction: `spread` is the half angle of the uncertainty. */
  'radio.bearing': struct({ heard: c.id, from: spot, dir: u8, spread: u8 }),
  /** Live quality of what the player is tuned to, for the meter and the hiss. */
  'radio.signal': struct({ node: c.id, noise: c.decibels, signal: optional(c.signal), jammed: bool }),
  'radio.room': struct({ room: c.id, name: c.name, messages: array(struct({ id: c.id, at: c.time, from: c.name, text: str(160) }), 64) }),
  /** Repeaters earned by an advert or a relayed message, at zoom 14 precision, and the links seen between them. */
  'radio.map': struct({ repeaters: array(struct({ id: c.id, callsign: c.name, cell: c.zoneCell, lastHeard: c.time }), 1024), links: array(struct({ a: c.id, b: c.id, kind: oneOf(c.LINK_KINDS), snr: c.decibels }), 2048) }),
  /** The logbook: one card per person heard and answered. */
  'radio.cards': struct({ cards: array(c.contactCard, 50), more: bool }),
  'radio.card': c.contactCard,
  /** Space weather, as heard on the air: 0 calm, 255 blackout. */
  'radio.weather': struct({ storm: u8, until: c.time }),

  'clan.state': struct({
    clan: optional(
      struct({
        id: c.id,
        name: c.name,
        tag: str(5),
        color: u32,
        motto: str(140),
        leader: c.id,
        role: c.id,
        permissions: u32,
        roles: array(permissionRole, 16),
        /** No presence and no position: knowing where a member is takes a radio. */
        members: array(struct({ id: c.id, name: c.name, role: c.id, /** Weight in a payout */ share: u8 }), 256),
        /** Only for who stands at it: empty elsewhere. */
        treasury: array(c.itemStack, 128),
        /** Waiting for the reader there, see `clan.collect`. */
        owed: array(c.itemStack, 32),
        /** Percent of the sales in the territory. */
        tax: u8,
        territory: array(c.zoneCell, 256),
        /** He stands at their treasury: an empty one shows nothing else. */
        atTreasury: bool,
      }),
    ),
  }),
  'clan.invited': struct({ clan: c.id, name: c.name, tag: str(5), by: c.name }),
  /** Deposits, withdrawals, taxes, payouts, roles. */
  'clan.log': struct({ entries: array(logEntry, 50), more: bool }),
  /** Clan territories are public. */
  'clan.territories': struct({ list: array(struct({ clan: c.clanBadge, name: c.name, cells: array(c.zoneCell, 256) }), 512) }),
  'diplomacy.state': struct({
    relations: array(struct({ clan: c.clanBadge, name: c.name, kind: oneOf(['alliance', 'pact']), until: optional(c.time) }), 64),
    proposals: array(struct({ id: c.id, clan: c.clanBadge, name: c.name, kind: oneOf(['alliance', 'pact', 'peace']), mine: bool, /** Of a pact */ days: u8, /** They said no. Only its authors see it, until they withdraw it */ refused: bool }), 64),
    wars: array(
      struct({ id: c.id, clan: c.clanBadge, name: c.name, attacker: bool, goal: oneOf(c.WAR_GOALS), tribute: optional(array(c.goods, 4)), startsAt: c.time, endsAt: c.time, slot: c.raidSlot, ourScore: u16, theirScore: u16, target: u16, /** Clan he fights for, when it is not his own any more: only its people may end it */ under: optional(c.name) }),
      16,
    ),
    /** Tributes of lost wars. `ours`: his clan owes it. `ready`: set aside, told only to who stands at that treasury */
    dues: array(struct({ clan: c.clanBadge, name: c.name, ours: bool, goods: array(c.goods, 4), ready: array(c.goods, 4), until: c.time }), 32),
  }),
  'diplomacy.log': struct({ entries: array(logEntry, 50), more: bool }),

  chronicle: struct({ entries: array(logEntry, 50), more: bool }),
  'world.event': struct({ id: c.id, event: c.def, startsAt: c.time, endsAt: c.time, /** 0..255 */ power: u8, /** Region shown at zoom 14; absent = everywhere */ cell: optional(c.zoneCell), radius: u16 }),
  'world.event.end': struct({ id: c.id }),
  'city.list': struct({
    cities: array(struct({ id: c.id, name: str(48), cell: c.zoneCell, connected: bool, progress: u8, needs: array(struct({ item: c.def, done: u16, total: u16 }), 16) }), 256),
  }),
  /** A line of a character and the possible answers. */
  'dialogue.line': struct({ npc: c.id, character: c.def, line: str(48), text: c.i18nText, choices: array(choice, 8) }),
  'dialogue.end': struct({ npc: c.id }),
  /** Stories under way that wait for a choice. Everything else is told by the notebook: there is no marker. */
  'story.choices': struct({ list: array(struct({ story: c.def, step: str(48), choices: array(choice, 8) }), 32) }),
  /** What the character wrote: heard, found, asked. Newest first. */
  notebook: struct({ entries: array(note, 50), more: bool }),
  'notebook.entry': note,
  /** Standing with the factions the player has met, -100..100. */
  'faction.standing': struct({ list: array(struct({ faction: c.def, standing: i8 }), 32) }),
  'fragment.list': struct({ list: array(struct({ fragment: c.def, readable: bool }), 256) }),
  'fragment.asked': struct({ player: c.id, name: c.name, mine: c.def, theirs: c.def }),
  /** Where the world stands. `vote` while a choice is open, or its result; shares in percent of the stations. */
  'chapter.state': struct({
    chapters: array(
      struct({
        chapter: c.def,
        state: oneOf(['closed', 'open', 'done']),
        progress: u8,
        vote: optional(struct({ until: c.time, stations: u32, shares: array(struct({ option: str(48), percent: u8 }), 8), mine: optional(str(48)) })),
      }),
      16,
    ),
  }),
  // Animals. For the keeper, near the animal.
  'animal.info': struct({
    entity: c.id,
    trust: u8,
    needs: c.animalNeeds,
    /** 0..100, inherited. */
    traits: struct({ hardiness: u8, yield: u8, temper: u8 }),
    bornAt: c.time,
    parents: array(c.name, 2),
    dueAt: optional(c.time),
    /** When each product is ready again. */
    harvest: array(struct({ item: c.def, readyAt: c.time }), 4),
    /** Name of the loft a pigeon flies to. */
    loft: optional(c.name),
  }),
  'letter.list': struct({ letters: array(struct({ id: c.id, at: c.time, from: c.name, loft: c.name, mine: bool, text: str(280), outcome: oneOf(c.LETTER_OUTCOMES) }), 50), more: bool }),

  // Homes.
  /** The room where the player stands; absent outside. */
  'home.room': struct({ room: optional(struct({ tiles: u16, comfort: u8, shelter: u8, celsius: i8 })), /** What he may do on this land, bits of HOME_RIGHT */ rights: u8 }),
  'home.edit': struct({ on: bool, /** Steps that can be undone */ undo: u8 }),
  'home.rights': struct({ claim: c.id, list: array(struct({ who: c.grantee, name: c.name, rights: u8 }), 64) }),
  'home.plans': struct({ list: array(struct({ id: c.id, name: c.name, w: u8, h: u8, cost: array(c.goods, 64) }), 32) }),
  'home.notes': struct({ entity: c.id, notes: array(struct({ id: c.id, at: c.time, from: c.name, text: str(140) }), 50) }),
  /** What this player may hang on his walls: bosses he brought down, sheets he walked. */
  'home.memories': struct({ bosses: array(c.def, 64), sheets: array(c.zoneCell, 200) }),
  /** A plan of this player, piece by piece, from its top left tile. */
  'home.plan': struct({
    plan: c.id,
    pieces: array(struct({ def: c.def, x: u8, y: u8, level: u8, rot: c.rotation }), 4096),
    floors: array(struct({ x: u8, y: u8, level: u8, item: c.def }), 4096),
  }),

  // Underground. What the player feels where he stands, and what his tools tell.
  /** Never a map: a direction, its uncertainty, a richness. Empty: nothing around. */
  'prospect.result': struct({ at: c.time, readings: array(struct({ ore: c.def, dir: u8, /** Half angle */ spread: u8, depth: oneOf(['above', 'here', 'below']), /** 1 trace .. 5 rich */ richness: u8 }), 8) }),
  /** Percent, where he stands. Sent when it changes. */
  'mine.air': struct({ oxygen: u8, gas: u8, water: u8, ventilated: bool }),
  /** Always comes before a collapse, to everyone on the level who can see or hear it. */
  'mine.warning': struct({ pos: spot, radius: u8, sign: oneOf(c.ROOF_SIGNS) }),
  /** The roof has come down: the tiles follow in `tiles`. */
  'mine.collapse': struct({ pos: spot, radius: u8 }),
  'mine.drill': struct({ entity: c.id, state: oneOf(c.DRILL_STATES), ore: optional(c.def), startedAt: c.time, /** When the next ore is out */ nextAt: optional(c.time), stored: u16, capacity: u16, wear: u8 }),
  'lift.state': struct({ entity: c.id, level: i8, to: optional(i8), arrivesAt: c.time }),
  /** Each one as the player named him: blocking a voice does not tell who it is. */
  'block.list': struct({ list: array(struct({ who: c.person, name: c.name }), 256) }),
  'admin.result': struct({ ok: bool, lines: array(str(400), 64) }),
  'guide.state': struct({ done: array(str(32), 64) }),
};

export type ServerMessages = { [K in keyof typeof SERVER_MESSAGES]: Infer<(typeof SERVER_MESSAGES)[K]> };
export type ServerMessageName = keyof ServerMessages;
export type ServerMessage = Message<typeof SERVER_MESSAGES>;
export const serverProtocol = messageTable(SERVER_MESSAGES);
