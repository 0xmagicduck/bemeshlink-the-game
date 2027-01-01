import { CHUNK_TILES } from '../coords.ts';
import { type Infer, type Codec, array, bool, f32, i8, oneOf, optional, runs, str, struct, u16, u32, u8, union, varint } from './schema.ts';

/** Bump on any change of a message, a component or the order of a table: old clients are asked to reload. */
export const PROTOCOL_VERSION = 2;

/** Entities, players, containers, radio nodes, clans, channels: every id comes from one sequence and is never reused. */
export const id = varint;
/** Numeric id of a content definition. */
export const def = u16;
/** Milliseconds of the game clock (`ctx.clock`), never of the machine. */
export const time = varint;
export const name = str(24);
/** Quarter turns. */
export const rotation = u8;

export const CHUNK_AREA = CHUNK_TILES * CHUNK_TILES;
export const groundLayer = runs((n): Uint8Array => new Uint8Array(n), CHUNK_AREA);
export const objectLayer = runs((n): Uint16Array => new Uint16Array(n), CHUNK_AREA);

/** One stack of items. `ref` links the item to something with an id: a radio node, a claim key, a blueprint. */
export const itemStack = struct({
  item: def,
  qty: u16,
  /** Remaining durability; absent on items that do not wear. */
  wear: optional(u16),
  /** Ammunition loaded, or charge in tenths of Wh. */
  load: optional(u16),
  /** Index in the palette of lot F, which lives in `rules/f-art`. */
  tint: optional(u8),
  ref: optional(id),
});
export type ItemStack = Infer<typeof itemStack>;

/**
 * `treasury` (of a clan) and `escrow` (of a contract) are kept by their service and reached at one place only: the treasury
 * structure, the stall of the contract. `tax`: what sales leave to the clan of the territory, in the stall until a member
 * comes for it.
 */
export const CONTAINER_KINDS = ['bag', 'hotbar', 'gear', 'chest', 'corpse', 'station', 'vehicle', 'clan', 'treasury', 'stall', 'takings', 'escrow', 'tax'] as const;
export const slot = u8;
export const container = struct({ id, kind: oneOf(CONTAINER_KINDS), slots: array(optional(itemStack), 128) });
/** Slots of the `gear` container, in order. The first five are the armour slots. */
export const GEAR_SLOTS = ['head', 'body', 'hands', 'legs', 'feet', 'back', 'radio'] as const;
export type GearSlot = (typeof GEAR_SLOTS)[number];

/** So many of an item, whatever their state: prices, orders, needs. Money is the item `charged-cell`; there is no balance. */
export const goods = struct({ item: def, qty: u16 });
export type Goods = Infer<typeof goods>;

export const ROLES = ['player', 'moderator', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** Character options, all indexes into tables of lot F. */
export const look = struct({ body: u8, skin: u8, hair: u8, hairTint: u8, top: u8, bottom: u8 });

/** Parameters of a translated text. The client turns an id into a name in its own language. */
export const textParam = struct({
  key: str(24),
  value: union({
    text: { v: str(200) },
    number: { v: f32 },
    item: { v: def },
    recipe: { v: def },
    structure: { v: def },
    /** Mob or boss. */
    mob: { v: def },
    skill: { v: def },
    event: { v: def },
    animal: { v: def },
    vehicle: { v: def },
    character: { v: def },
    faction: { v: def },
    fragment: { v: def },
    /** Another i18n key, itself without parameters. */
    key: { v: str(64) },
    time: { v: time },
  }),
});
/** A text the server never translates: an i18n key and its parameters. */
export const i18nText = struct({ key: str(64), params: array(textParam, 8) });
export type I18nText = Infer<typeof i18nText>;

export const WEATHERS = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog'] as const;
export const weather = struct({ kind: oneOf(WEATHERS), /** 0..255 */ intensity: u8, /** m/s */ wind: u8, /** Quarter turns / 64 */ windDir: u8, celsius: i8 });
export type Weather = Infer<typeof weather>;

export const DAMAGE_KINDS = ['blunt', 'blade', 'pierce', 'fire', 'explosion', 'shock', 'poison', 'cold', 'heat', 'hunger', 'thirst', 'bleed', 'fall', 'crush', 'suffocation'] as const;
export type DamageKind = (typeof DAMAGE_KINDS)[number];

/** Position of a zoom 14 cell: the only precision at which something far away may be shown. */
export const zoneCell = varint;

/** Daily raid window, in minutes of the real UTC day. */
export const raidSlot = struct({ startMinute: u16, minutes: u16 });

export const RADIO_BANDS = ['crystal', 'vhf', 'lora', 'hf'] as const;
export type RadioBand = (typeof RADIO_BANDS)[number];
export const NODE_ROLES = ['handheld', 'companion', 'repeater', 'room', 'station', 'beacon'] as const;
export type NodeRole = (typeof NODE_ROLES)[number];

/** dB between two strengths a client can tell apart: finer, a few readings would locate whoever transmits. */
export const SIGNAL_STEP = 6;
export const coarse = (db: number): number => Math.round(db / SIGNAL_STEP) * SIGNAL_STEP;
/** Every strength on the wire, whoever sends it: the step is part of the encoding. */
export const decibels: Codec<number> = { write: (w, v) => i8.write(w, Math.round(v / SIGNAL_STEP)), read: (r) => i8.read(r) * SIGNAL_STEP };
/** Quality of one reception, as given by `shownSignal` of the radio rules. Never the raw result of `linkBudget`. */
export const signal = struct({ snr: decibels, rssi: decibels });

export const radioTarget = union({
  /** Voice or text in clear on the tuned frequency. */
  clear: {},
  channel: { channel: id },
  contact: { contact: id },
  room: { room: id },
});

/** Result of one step of a transmission, in order. */
export const HOP_RESULTS = ['sent', 'relayed', 'delivered', 'failed'] as const;
/** Why a step failed. `nobody` is all a broadcast may say: a better reason would tell that someone is there. */
export const HOP_FAILURES = ['nobody', 'distance', 'relief', 'rock', 'noise', 'jammed', 'collision', 'power', 'airtime', 'noRoute', 'refused'] as const;
export type HopFailure = (typeof HOP_FAILURES)[number];

/**
 * What is left of a voice: the words that went through, and how many are missing. The lost ones never leave the server.
 * `line`: a character speaks, in the language of who listens. The server says `whole` for a packet, which arrives or does not.
 * For a voice, the client makes the gaps itself, with `hearVoice` and the signal of the message: the text is in its dictionary
 * anyway.
 */
export const spoken = array(union({ said: { v: str(160) }, lost: { words: u8 }, line: { text: i18nText, whole: bool } }), 64);
export type Spoken = Infer<typeof spoken>;
/** The same once the lines of characters are translated. */
export type Heard = Exclude<Spoken[number], { t: 'line' }>[];

/** All a contact card may say about where someone was. Upper bounds: 1, 10, 50, 300, 3000 km. */
export const DISTANCE_BANDS = ['near', 'local', 'regional', 'national', 'continental', 'world'] as const;
/** Given to both after their first two-way contact. Never a position, never a player id. */
export const contactCard = struct({ id, callsign: name, at: time, distance: oneOf(DISTANCE_BANDS), band: oneOf(RADIO_BANDS), signal, /** Item or structure he was using, for the drawing */ equipment: def });

/**
 * Somebody an intent is about: in view, by his entity; otherwise by the callsign heard on the air. The server resolves
 * the callsign among those this player has received (radio method `person`) and never answers with an id or a position.
 */
export const person = union({ near: { player: id }, radio: { callsign: name } });
export type Person = Infer<typeof person>;

/** Where an offer or a contract takes place: a town or the territory of a clan, never a position. */
export const place = union({ city: { city: id, name: str(48) }, territory: { clan: id, name } });

/** A cable carries what rock stops: it joins two nodes whatever lies between them. */
export const LINK_KINDS = ['air', 'cable'] as const;

/** Signs of a roof about to give way, in the order they come. */
export const ROOF_SIGNS = ['dust', 'creak', 'cracks'] as const;
export const DRILL_STATES = ['running', 'off', 'noPower', 'full', 'worn', 'exhausted'] as const;

export const WAR_GOALS = ['raids', 'territory', 'tribute'] as const;
export const clanBadge = struct({ id, tag: str(5), color: u32 });

export const STALL_ACCESS = ['everyone', 'allies', 'clan'] as const;
export const structureAccess = oneOf(['owner', 'clan', 'allies', 'everyone']);

/** Dye of a piece of furniture or a wall: a colour of the palette of lot F, and a pattern. */
export const paint = struct({ tint: u8, pattern: u8 });
/** What a frame, a shelf or a stand shows. A contact card is copied by its owner: it holds no position. */
export const display = union({ text: { v: str(140) }, card: { card: contactCard }, trophy: { boss: def }, sheet: { cell: zoneCell }, fragment: { fragment: def } });
/** Who receives a right on a home. A player: in voice range, or already in the list. */
export const grantee = union({ player: { id }, clan: { id }, allies: {}, everyone: {} });

/** What an animal wears, drawn on it. */
export const ANIMAL_GEAR = ['saddle', 'harness', 'bags'] as const;
/** Trust 0..100: what an animal needs, as its keeper reads it. */
export const animalNeeds = struct({ food: u8, water: u8, warmth: u8, health: u8 });
/** How a letter ended. `lost` is all anyone learns of a bird that did not arrive. */
export const LETTER_OUTCOMES = ['flying', 'arrived', 'lost'] as const;

export const buff = struct({ key: str(32), until: time, level: u8 });

export const CONTRACT_KINDS = ['delivery', 'energy', 'relay', 'escort'] as const;
/** What has to be done. The server alone checks the proof. */
export const contractTerms = union({
  /** Put these goods in a container of the other party, at that place. */
  delivery: { goods: array(goods, 8), to: place },
  /** Wh fed into an installation of the other party. */
  energy: { wh: u32, to: place },
  /** Keep a repeater on the air there for so many game hours. */
  relay: { cell: zoneCell, hours: u16 },
  /** Bring the other party alive from one place to another. */
  escort: { from: place, to: place },
});
export const CONTRACT_STATES = ['open', 'signed', 'kept', 'broken', 'expired', 'cancelled'] as const;
