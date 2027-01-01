import { CHUNK_TILES } from '../coords.ts';
import { array, f32, i16, i8, type Infer, oneOf, optional, runs, str, struct, u16, u32, u8, union, varint } from './schema.ts';

/** Bump on any change of a message, a component or the order of a table: old clients are asked to reload. */
export const PROTOCOL_VERSION = 1;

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
  tint: optional(u8),
  ref: optional(id),
});
export type ItemStack = Infer<typeof itemStack>;

export const CONTAINER_KINDS = ['bag', 'hotbar', 'gear', 'chest', 'corpse', 'station', 'vehicle', 'clan', 'treasury'] as const;
export const slot = u8;
export const container = struct({ id, kind: oneOf(CONTAINER_KINDS), slots: array(optional(itemStack), 128) });
/** Slots of the `gear` container, in order. The first five are the armour slots. */
export const GEAR_SLOTS = ['head', 'body', 'hands', 'legs', 'feet', 'back', 'radio'] as const;
export type GearSlot = (typeof GEAR_SLOTS)[number];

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
    mob: { v: def },
    skill: { v: def },
    event: { v: def },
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

export const DAMAGE_KINDS = ['blunt', 'blade', 'pierce', 'fire', 'explosion', 'shock', 'poison', 'cold', 'heat', 'hunger', 'thirst', 'bleed', 'fall'] as const;
export type DamageKind = (typeof DAMAGE_KINDS)[number];

/** Position of a zoom 14 cell: the only precision at which something far away may be shown. */
export const zoneCell = varint;

/** Daily raid window, in minutes of the real UTC day. */
export const raidSlot = struct({ startMinute: u16, minutes: u16 });

export const RADIO_BANDS = ['crystal', 'vhf', 'lora', 'hf'] as const;
export type RadioBand = (typeof RADIO_BANDS)[number];
export const NODE_ROLES = ['handheld', 'companion', 'repeater', 'room', 'station', 'beacon'] as const;
export type NodeRole = (typeof NODE_ROLES)[number];

/** Quality of one reception. SNR in dB, already fuzzed by the server when precision would betray a distance. */
export const signal = struct({ snr: i8, rssi: i16 });

export const radioTarget = union({
  /** Voice or text in clear on the tuned frequency. */
  clear: {},
  channel: { channel: id },
  contact: { contact: id },
  room: { room: id },
});

/** Result of one step of a transmission, in order. `node` is present only if the player already knows that node. */
export const HOP_RESULTS = ['sent', 'relayed', 'delivered', 'collision', 'tooWeak', 'noEnergy', 'dutyCycle', 'jammed', 'noRoute', 'unheard'] as const;

export const clanBadge = struct({ id, tag: str(5), color: u32 });

export const structureAccess = oneOf(['owner', 'clan', 'allies', 'everyone']);

export const buff = struct({ key: str(32), until: time, level: u8 });
