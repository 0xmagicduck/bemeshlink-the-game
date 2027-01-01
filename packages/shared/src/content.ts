import type { DamageKind, GearSlot, NodeRole, RadioBand } from './protocol/common.ts';
import type { ChapterDef, CharacterDef, DialogueDef, FactionDef, FragmentDef, StoryDef } from './story.ts';

/**
 * Shapes of the game data. The data itself is in `packages/content/src/<lot>`.
 *
 * `id` travels on the wire and is stored in the database: never change or reuse one that was released. `key` is what
 * code and other definitions refer to. Each lot numbers inside its own range (`lotIds`), so two lots adding content
 * at the same time cannot collide; a test checks it. Grounds and biomes are the exception: they are bytes, 0 to 255, and
 * only lot A defines them.
 */
export type Localized = { fr: string; en: string };
export type Def = { id: number; key: string; name: Localized; desc?: Localized; /** Key given to `sprites.get`; `<collection>.<key>` by default */ sprite?: string };
export type Count = { item: string; qty: number };
/** 1 = primitive ... 5 = end game. */
export type Tier = 1 | 2 | 3 | 4 | 5;
export type Range = readonly [min: number, max: number];

export type GroundDef = Def & {
  /** Nobody walks there. */
  solid?: boolean;
  /** Blocks shots and sight as well as steps. */
  opaque?: boolean;
  /** Speed multiplier, 1 by default. */
  speed?: number;
  water?: 'fresh' | 'salt';
  /** Cave or interior: dark, dry, sheltered. */
  cover?: boolean;
  /** Nothing can be built on it. */
  unbuildable?: boolean;
  /** Material for the sound of steps. */
  step?: string;
  /** Colour in the placeholder rendering and on overview maps, 0xrrggbb. */
  color: number;
};

/** What stands on a tile: tree, ore, plant, rubble, ruined wall, loot crate. */
export type ObjectDef = Def & {
  solid?: boolean;
  opaque?: boolean;
  color: number;
  /** Absent: it cannot be gathered. */
  gather?: {
    tool?: ToolKind;
    /** Minimum tier of the tool. */
    tier?: Tier;
    /** Seconds with the minimum tool. */
    seconds: number;
    /** How many times before it is exhausted. */
    hits: number;
    loot: string;
    skill: string;
    /** Object left behind; absent = bare ground. */
    leaves?: string;
    /** Game minutes before it grows back where it stood; absent = never, the director moves it instead. */
    regrowMinutes?: number;
  };
  /** Natural or decorative light, in tiles. */
  light?: number;
};

export type BiomeDef = Def & {
  /** Average temperature offset, in degrees. */
  celsius: number;
  /** Ground and object keys with their weight, used by generation. */
  ground: Record<string, number>;
  objects: Record<string, number>;
  /** Mob keys and their weight, by day and by night. */
  day: Record<string, number>;
  night: Record<string, number>;
  /** Extra path loss of the vegetation or buildings, dB per km at 145 MHz. */
  radioLoss?: number;
  color: number;
  ambience?: string;
};

export const TOOL_KINDS = ['axe', 'pickaxe', 'shovel', 'sickle', 'knife', 'hammer', 'wrench', 'rod', 'bucket', 'torch'] as const;
export type ToolKind = (typeof TOOL_KINDS)[number];

/** The interface is earned: each of these appears with the object that gives it. Vital signs are never among them. */
export const READOUTS = ['clock', 'temperature', 'forecast', 'direction', 'sheets', 'dial', 'contacts'] as const;
export type Readout = (typeof READOUTS)[number];

/** One item has one or several uses; each block is read by the lot that implements it. */
export type ItemDef = Def & {
  tier?: Tier;
  /** Largest pile in a slot. 1 when the item wears or carries a charge. */
  stack: number;
  /** What a merchant thinks it is worth, in charged cells. A hint for his offers: what changes hands is always items. */
  value?: number;
  /** What the interface shows because the player carries it (`docs/DESIGN.md`). */
  readouts?: Readout[];
  tags?: string[];
  tool?: { kind: ToolKind; speed: number; durability: number };
  weapon?: WeaponDef;
  ammo?: { type: string; damage: number };
  armor?: { slot: GearSlot; set?: string; durability: number; /** Share of the damage absorbed, 0..1 */ resist: Partial<Record<DamageKind, number>>; warmth?: number; speed?: number };
  /** Worn in the `back` slot: more slots in the bag. */
  bagSlots?: number;
  consume?: { seconds: number; hunger?: number; thirst?: number; fatigue?: number; health?: number; warmth?: number; cures?: string[]; buff?: { key: string; seconds: number; level: number }; leaves?: string };
  /** Planting it starts this structure (a crop is a structure with stages). */
  plants?: string;
  /** Burns or runs an engine, Wh per unit. */
  fuelWh?: number;
  battery?: { capacityWh: number };
  radio?: RadioDef;
  /** Places this structure or vehicle and is consumed. */
  places?: string;
  /** Teaches recipes. */
  teaches?: string[];
};

export type WeaponDef = {
  damage: number;
  kind: DamageKind;
  /** Milliseconds between two attacks. */
  cooldownMs: number;
  /** Tiles. */
  range: number;
  /** Melee only: half angle, 256 per turn. */
  arc?: number;
  knockback?: number;
  durability: number;
  ranged?: { ammo: string; magazine: number; reloadMs: number; /** Tiles per second */ speed: number; /** Half angle of the scatter, 256 per turn */ spread: number; pellets?: number };
};

/** Used by items (handheld, companion) and by structures (repeater, room server, station, beacon). */
export type RadioDef = {
  role: NodeRole;
  band: RadioBand;
  /** kHz */
  freq: Range;
  /** dBm. 0 and no transmitter for a receiver. */
  txPower: number;
  canTransmit: boolean;
  /** dBi of the antenna it comes with. */
  gain: number;
  /** dBm, the weakest signal it understands. */
  sensitivity: number;
  /** Power drawn, in watts. */
  idleW: number;
  txW: number;
  batteryWh?: number;
  /** Largest share of an hour on the air, in percent. */
  dutyCycle?: number;
};

export type RecipeDef = Def & {
  output: Count[];
  input: Count[];
  /** Kept, but worn. */
  tool?: ToolKind;
  /** Structure key; absent = by hand. */
  station?: string;
  seconds: number;
  skill?: { key: string; level: number; xp: number };
  /** Known from the start; otherwise it has to be learned (item, skill level, tier). */
  known?: boolean;
  tier?: Tier;
};

export type TierDef = Def & { tier: Tier; color: number };

export type StructureDef = Def & {
  category: 'claim' | 'wall' | 'door' | 'floor' | 'storage' | 'workshop' | 'power' | 'radio' | 'trap' | 'bed' | 'light' | 'farm' | 'decor' | 'gate' | 'monument' | 'stall';
  tier?: Tier;
  /** Tiles covered when `rot` is even; swapped when it is odd. `pos` is the centre of the top left tile. */
  size: { w: number; h: number };
  solid: boolean;
  opaque?: boolean;
  /** Not solid while `open`. */
  opens?: boolean;
  cost: Count[];
  hp: number;
  resist?: Partial<Record<DamageKind, number>>;
  /** Slots of its container. */
  slots?: number;
  /** A stall: `slots` is its stock, and it also keeps its takings. */
  stall?: { offers: number; takings: number };
  workshop?: { /** Jobs at once in the queue */ queue: number; speed: number; drawW?: number };
  /** Claim radius in tiles, and the cost of a game week. */
  claim?: { radius: number; upkeep: Count[] };
  power?: { supplyW?: number; source?: 'solar' | 'wind' | 'crank' | 'fuel' | 'water'; drawW?: number; capacityWh?: number };
  radio?: RadioDef;
  /** Antenna height above the ground, in metres. */
  mast?: { height: number; gain: number };
  light?: number;
  warmth?: number;
  trap?: { damage: number; kind: DamageKind; rearmSeconds: number };
  crop?: { stages: number; minutesPerStage: number; loot: string; seasons?: number[] };
  /** Next level, for `build.upgrade`. */
  upgrade?: string;
  /** Game days before it starts to fall apart without upkeep. */
  decayDays?: number;
  color: number;
};

export type VehicleDef = Def & { speed: number; offroad: number; fuelWhPerTile: number; tankWh: number; slots: number; seats: number; hp: number; water?: boolean; cost: Count[]; color: number };

export type ArmorSetDef = Def & { tier: Tier; /** Item keys of the five armour slots */ pieces: string[]; /** Bonus for the whole set */ bonus: { resist?: Partial<Record<DamageKind, number>>; speed?: number; warmth?: number; buff?: string } };

export type MobDef = Def & {
  /** Name of the behaviour lot H implements. */
  behavior: string;
  faction: string;
  level: number;
  hp: number;
  speed: number;
  attack: { damage: number; kind: DamageKind; range: number; cooldownMs: number; projectile?: string };
  resist?: Partial<Record<DamageKind, number>>;
  /** Tiles at which it notices a player. */
  sight: number;
  loot: string;
  xp: number;
  group?: Range;
  /** Farm or game animal: flees, can be hunted. */
  wildlife?: boolean;
  /** Radius of the body, in tiles. */
  radius?: number;
  color: number;
};
export type BossDef = Omit<MobDef, 'attack'> & {
  arena: { radius: number };
  phases: { /** Starts below this share of its health, 0..1 */ below: number; attacks: { key: string; damage: number; kind: DamageKind; range: number; windupMs: number; cooldownMs: number }[]; summons?: Count[] }[];
  /** Game hours before it comes back. */
  respawnHours: number;
};

/** Each roll draws one entry by weight; an entry without item means nothing. */
export type LootDef = { id: number; key: string; rolls: Range; entries: { item?: string; table?: string; qty: Range; weight: number }[] };

/** Prices are goods, usually charged cells. */
export type MerchantDef = Def & { offers: { give: Count; price: Count; stock: number; restockHours: number }[]; buys: { tags: string[]; /** Share of the value */ rate: number }; frequency?: number };

export type SkillDef = Def & { maxLevel: number; /** XP for level n is base * n * n */ base: number; /** What each level gives, read by lot G */ perLevel: Record<string, number>; unlocks?: Record<number, string[]> };

export type WorldEventDef = Def & { scope: 'world' | 'region'; hours: Range; /** Names read by the lots concerned */ effects: { radioNoise?: number; hfBlackout?: number; powerLoss?: number; mobs?: string; celsius?: number } };

/** What a lot contributes. Everything is optional. */
export type LotContent = Partial<{
  grounds: GroundDef[];
  objects: ObjectDef[];
  biomes: BiomeDef[];
  items: ItemDef[];
  recipes: RecipeDef[];
  tiers: TierDef[];
  structures: StructureDef[];
  vehicles: VehicleDef[];
  armorSets: ArmorSetDef[];
  mobs: MobDef[];
  bosses: BossDef[];
  loot: LootDef[];
  merchants: MerchantDef[];
  skills: SkillDef[];
  events: WorldEventDef[];
  stories: StoryDef[];
  characters: CharacterDef[];
  dialogues: DialogueDef[];
  factions: FactionDef[];
  fragments: FragmentDef[];
  chapters: ChapterDef[];
}>;
