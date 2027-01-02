import type { DamageKind, GearSlot, NodeRole, RadioBand } from './protocol/common.ts';
import type { ChapterDef, CharacterDef, DialogueDef, FactionDef, FragmentDef, StoryDef } from './story.ts';

/**
 * Shapes of the game data. The data itself is in `packages/content/src/<lot>`.
 *
 * `id` travels on the wire and is stored in the database: never change or reuse one that was released. `key` is what
 * code and other definitions refer to. Each lot numbers inside its own range (`lotIds`), and an id is used once whatever
 * the collection: the wire often says "item or structure", "mob or boss". Grounds and biomes are the exception: they are
 * bytes, and each lot that adds some has its range (`BYTE_RANGES` in packages/content). Tests check all of it.
 */
export type Localized = { fr: string; en: string };
export type Def = { id: number; key: string; name: Localized; desc?: Localized; /** Key given to `sprites.get`; `<collection>.<key>` by default */ sprite?: string };
/** Fixed before the lots start, so that they can name each other's work. Lot A defines the biomes, lot E the skills. Append only. */
export const BIOME_KEYS = ['plain', 'forest', 'upland', 'farmland', 'heath', 'wetland', 'coast', 'town', 'industrial', 'desert', 'snowfield', 'underground'] as const;
export type BiomeKey = (typeof BIOME_KEYS)[number];
export const SKILL_KEYS = ['foraging', 'woodcutting', 'mining', 'farming', 'cooking', 'crafting', 'building', 'electronics', 'radio', 'melee', 'ranged', 'husbandry'] as const;
export type SkillKey = (typeof SKILL_KEYS)[number];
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
  /** Rock that can be dug: minimum tier of the tool, seconds by hand, tiles its roof bears without a prop. */
  rock?: { tier: Tier; seconds: number; span: number; /** Ground left once dug */ leaves: string };
  /** Floor of a building: a roof is above it. Underground, every tile is covered. */
  cover?: boolean;
  /** Item that lays it as a floor covering. */
  covering?: string;
  /** Nothing can be built on it. */
  unbuildable?: boolean;
  /** Material for the sound of steps. */
  step?: string;
  /** Colour in the placeholder rendering and on overview maps, 0xrrggbb. */
  color: number;
};

export type Way = 'down' | 'up';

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
    /** Loot table. Same key as the object: lot E writes the tables of the objects of every lot. */
    loot: string;
    skill: SkillKey;
    /** Object left behind; absent = bare ground. */
    leaves?: string;
    /**
     * Game minutes before it grows back where it stood: lot G brings it back, later where `region.resources` is low. Absent: the
     * director does, elsewhere or with the season.
     */
    regrowMinutes?: number;
  };
  /** Natural or decorative light, in tiles. */
  light?: number;
  /** Wall, window or door, open or not: a room stops there. */
  encloses?: boolean;
  /** Door of the map: object that replaces it when it is opened or closed. */
  toggles?: string;
  /** Stair of the generator: `climb` takes it to the level next to this one, at the same x, y. */
  leads?: Way;
  /** A slope rather than rungs: carriers and animals can take it too. */
  ramp?: boolean;
};

export type BiomeDef = Def & {
  key: BiomeKey;
  /** Average temperature offset, in degrees. */
  celsius: number;
  /** Ground and object keys with their weight, used by generation. */
  ground: Record<string, number>;
  objects: Record<string, number>;
  /** Mob keys and their weight, by day and by night. Filled from `BiomeMobs`. */
  day?: Record<string, number>;
  night?: Record<string, number>;
  /** Extra path loss of the vegetation or buildings, dB per km at 145 MHz. */
  radioLoss?: number;
  color: number;
  ambience?: string;
};

/** What lives in a biome, added to its definition by key: lot E for the mobs, any other lot for its own. */
export type BiomeMobs = { biome: BiomeKey; day?: Record<string, number>; night?: Record<string, number> };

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
  /** Half angle of a directional antenna, 256 per turn: it is aimed with `azimuth`. */
  beam?: number;
};

export type RecipeDef = Def & {
  output: Count[];
  input: Count[];
  /** Kept, but worn. */
  tool?: ToolKind;
  /** Structure key; absent = by hand. */
  station?: string;
  seconds: number;
  skill?: { key: SkillKey; level: number; xp: number };
  /** Known from the start; otherwise it has to be learned (item, skill level, tier). */
  known?: boolean;
  tier?: Tier;
};

export type TierDef = Def & { tier: Tier; color: number };

export type StructureDef = Def & {
  category: 'claim' | 'wall' | 'door' | 'floor' | 'storage' | 'workshop' | 'power' | 'radio' | 'trap' | 'bed' | 'light' | 'farm' | 'decor' | 'gate' | 'monument' | 'stall' | 'mine' | 'roof' | 'window' | 'stair' | 'furniture' | 'animal' | /** One per clan: see `clan.deposit` */ 'treasury';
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
  mast?: { height: number; gain: number; /** See `RadioDef.beam` */ beam?: number };
  light?: number;
  warmth?: number;
  /** See `ObjectDef.encloses`. */
  encloses?: boolean;
  /** Covers its tiles without standing on them. */
  roof?: boolean;
  /** Filled by hand, emptied by the animals around it; shelter and loft count heads. */
  animals?: { trough?: 'food' | 'water'; radius?: number; shelter?: number; loft?: number };
  /** Piece of furniture: what it is for, and what it brings to its room. */
  furniture?: { style: string; use?: 'sit' | 'sleep' | 'light' | 'store' | 'heat' | 'grow' | 'play' | 'display' | 'write' | 'radio'; comfort: number; celsius?: number };
  /** Ladder or shaft, see `ObjectDef.leads`. */
  leads?: Way;
  /** A slope rather than rungs: carriers and animals can take it too. */
  ramp?: boolean;
  /** Holds the roof of a gallery: tiles added to the span of the rock. */
  prop?: { span: number };
  rail?: boolean;
  lift?: { /** Levels served under it */ depth: number; seconds: number; drawW: number };
  /** Renews the air, or removes water, around it. */
  vent?: { radius: number };
  pump?: { litresPerMinute: number };
  /** Works by timestamps, also when nobody is there; stops when `slots` are full. */
  drill?: { secondsPerOre: number; radius: number; wearPerOre: number };
  trap?: { damage: number; kind: DamageKind; rearmSeconds: number };
  crop?: { stages: number; minutesPerStage: number; loot: string; seasons?: number[] };
  /** Next level, for `build.upgrade`. */
  upgrade?: string;
  /** Game days before it starts to fall apart without upkeep. */
  decayDays?: number;
  color: number;
};

/** What can be ridden or driven, whatever moves it. `rules/riding.ts` gives the speed. */
export type CarrierDef = {
  /** Tiles per second on its best ground. */
  speed: number;
  /** Share of that speed by material (`GroundDef.step`), and everywhere else. */
  terrain: Record<string, number>;
  elsewhere: number;
  /** The first one leads. */
  seats: number;
  /** Its bags, trunk or tank wagon. */
  slots: number;
  /** Can pull a cart. */
  tows?: boolean;
};
export type VehicleDef = Def & CarrierDef & { /** Absent: a cart, which only moves when towed or pushed */ engine?: { whPerTile: number; tankWh: number }; hp: number; /** Has no seat: lot P moves it along its rails with `entities.move` */ rail?: boolean; /** Pulled on foot: its one seat is between the shafts, and one walks there */ hands?: boolean; cost: Count[]; color: number };

export type AnimalDef = Def & {
  hp: number;
  speed: number;
  /** Game days to grow up, and to live. */
  grownDays: number;
  lifeDays: number;
  /** What it accepts, by item tag, and what it eats and drinks in a game day. */
  eats: string[];
  foodPerDay: number;
  waterPerDay: number;
  /** Tamed by feeding: trust gained each time, and the least time between two. Never at once, never by a draw alone. */
  taming: { trust: number; everyMinutes: number };
  breeding?: { days: number; litter: Range; perClaim: number };
  /** Taken without harm, by tool or by hand. */
  harvest?: { item: string; qty: Range; everyHours: number; tool?: ToolKind }[];
  /** Loot table of its slaughter. */
  slaughter?: string;
  /** Can be ridden or harnessed once it trusts its keeper that much. */
  carrier?: CarrierDef & { trust: number; stamina: number };
  /** Work it does beside its keeper. */
  talent?: 'guard' | 'track' | 'herd' | 'ratter' | 'pigeon';
  /** Mob it is before it is tamed. */
  wild?: string;
  /** Number of coats drawn by lot F. */
  coats: number;
  color: number;
};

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

export type SkillDef = Def & { key: SkillKey; maxLevel: number; /** XP for level n is base * n * n */ base: number; /** What each level gives, read by lot G */ perLevel: Record<string, number>; unlocks?: Record<number, string[]> };

export type WorldEventDef = Def & { scope: 'world' | 'region'; hours: Range; /** Names read by the lots concerned */ effects: { /** dB added to the noise, at full power (255) */ radioNoise?: number; /** Share of short waves that is lost, 0 to 1, at full power */ hfBlackout?: number; powerLoss?: number; mobs?: string; celsius?: number } };

/** What a lot contributes. Everything is optional. */
export type LotContent = Partial<{
  grounds: GroundDef[];
  objects: ObjectDef[];
  biomes: BiomeDef[];
  biomeMobs: BiomeMobs[];
  items: ItemDef[];
  recipes: RecipeDef[];
  tiers: TierDef[];
  structures: StructureDef[];
  vehicles: VehicleDef[];
  armorSets: ArmorSetDef[];
  mobs: MobDef[];
  animals: AnimalDef[];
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
