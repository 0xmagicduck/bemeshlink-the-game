import * as c from './common.ts';
import { type Codec, type Infer, type Reader, type Writer, ProtocolError, array, bool, f32, oneOf, optional, spot, struct, u16, u8, varint } from './schema.ts';

/** Structures cover everything built, claims and radio masts included; items lying on the ground are `item`. */
export const ENTITY_KINDS = ['player', 'mob', 'npc', 'structure', 'item', 'corpse', 'projectile', 'vehicle', 'animal'] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

/** Bits of the `flags` component. */
export const FLAG = {
  dead: 1,
  invulnerable: 2,
  /** Beginner protection. */
  protected: 4,
  /** The avatar is still there but nobody is behind it. */
  offline: 8,
  sleeping: 16,
  stunned: 32,
  /** Entered combat recently: no fast travel, avatar kept after a disconnection. */
  inCombat: 64,
  transmitting: 128,
  sneaking: 256,
  /** What he holds is raised across him. */
  guarding: 512,
} as const;

/**
 * What a client may know about an entity. A component is absent until set; one that can go away is itself optional
 * inside. The order is the bit in the field mask: append only, 31 at most. Anything private stays in `entity.data`
 * on the server and never enters this table.
 */
export const COMPONENTS = {
  pos: spot,
  /** Facing angle, 256 steps, 0 = east, clockwise. */
  dir: u8,
  flags: u16,
  name: c.name,
  clan: optional(c.clanBadge),
  look: c.look,
  hp: struct({ now: u16, max: u16 }),
  /** Visible equipment, in the order of GEAR_SLOTS, 0 = nothing. */
  gear: array(struct({ item: u16, tint: u8 }), 8),
  /** Item held, 0 = nothing. */
  held: u16,
  /** An animation to play once: `seq` changes each time. */
  act: struct({ kind: oneOf(['swing', 'shoot', 'reload', 'hurt', 'gather', 'craft', 'use', 'eat', 'build', 'cast', 'roar', 'charge', 'emote', 'transmit']), seq: u8, dir: u8 }),
  stack: struct({ item: u16, qty: u16, /** Absent when undyed */ tint: optional(u8) }),
  /** Structures: footprint rotation, tier, wear in percent, owner. */
  build: struct({ rot: u8, tier: u8, decay: u8, owner: optional(c.id), access: c.structureAccess }),
  /** Doors, gates, traps, switches: open or armed. */
  open: bool,
  /** Machines, lamps, radios. */
  power: struct({ on: bool, supplied: bool, /** Battery, percent */ charge: optional(u8) }),
  /** Workshops: what is being made, for the animation. */
  work: optional(struct({ recipe: u16, until: c.time })),
  /** Crops, fires, anything with visible stages. */
  stage: u8,
  /** Radio node carried by this structure. */
  node: optional(struct({ id: c.id, role: oneOf(c.NODE_ROLES), height: u8 })),
  /** On a player: what he sits on. Seat 0 drives. */
  ride: optional(struct({ carrier: c.id, seat: u8 })),
  /**
   * On a vehicle or a mount. Riders and whatever is towed share its `pos`: the client draws them in their place. They
   * change level and process together.
   */
  carrier: struct({ /** By seat, 0 = free */ riders: array(c.id, 8), /** Fuel or stamina, percent */ energy: u8, tows: optional(c.id), towedBy: optional(c.id) }),
  /** What is seen of an animal. Its needs are for its keeper: `animal.info`. */
  animal: struct({ name: optional(c.name), coat: u8, age: oneOf(['young', 'adult', 'old']), gear: array(oneOf(c.ANIMAL_GEAR), 3), keeper: optional(c.id), /** Who leads it by the rope */ led: optional(c.id) }),
  /** Projectiles, tiles per second. */
  velocity: struct({ x: f32, y: f32 }),
  mood: oneOf(['calm', 'alert', 'chasing', 'fleeing', 'attacking', 'winding', 'enraged', 'sleeping']),
  /** Boss phase or mob level. */
  level: u8,
  /** Text shown above: sign, shop name. */
  label: c.name,
  paint: c.paint,
  display: optional(c.display),
};

export type Components = { [K in keyof typeof COMPONENTS]: Infer<(typeof COMPONENTS)[K]> };
export type ComponentName = keyof Components;
export type PartialComponents = Partial<Components>;

const names = Object.keys(COMPONENTS) as ComponentName[];
const codecs = Object.values(COMPONENTS) as Codec<unknown>[];
export const COMPONENT_BIT = Object.fromEntries(names.map((n, i) => [n, 2 ** i])) as Record<ComponentName, number>;
const ALL = 2 ** names.length - 1;

/** `mask` limits the components written. Without it, everything present. */
export function writeComponents(w: Writer, comps: PartialComponents, mask = ALL): void {
  let present = 0;
  for (let i = 0; i < names.length; i++) if (mask & (1 << i) && (names[i] as string) in comps) present |= 1 << i;
  w.varint(present);
  for (let i = 0; i < names.length; i++) if (present & (1 << i)) codecs[i]!.write(w, comps[names[i]!]);
}
export function readComponents(r: Reader): PartialComponents {
  const mask = r.varint();
  if (mask > ALL) throw new ProtocolError('unknown component');
  const out: Record<string, unknown> = {};
  // A component read as undefined stays in the object: it means "removed", not "unchanged".
  for (let i = 0; i < names.length; i++) if (mask & (1 << i)) out[names[i]!] = codecs[i]!.read(r);
  return out;
}
const components: Codec<PartialComponents> = { write: writeComponents, read: readComponents };

/** An entity entering the area of interest. `def` is the content definition, 0 for players. */
export const entityFull = struct({ id: c.id, kind: oneOf(ENTITY_KINDS), def: c.def, comps: components });
export type EntityFull = Infer<typeof entityFull>;
export const entityDelta = struct({ id: c.id, comps: components });

/**
 * One tick as seen by one viewer. The three lists hold elements that do not depend on the viewer, so the server
 * encodes each once per tick (see core/interest.ts) and writes this layout by hand.
 */
export const snapshot = struct({
  tick: varint,
  /** True when the client must forget entities it is not told about: spawn, teleport, change of zone host. */
  reset: bool,
  /** Last movement sequence applied, and the state it led to. */
  self: optional(struct({ seq: varint, pos: spot, /** Tiles per second when walking, all bonuses applied. */ speed: f32 })),
  enter: array(entityFull, 4096),
  change: array(entityDelta, 4096),
  leave: array(c.id, 4096),
});
export type Snapshot = Infer<typeof snapshot>;
