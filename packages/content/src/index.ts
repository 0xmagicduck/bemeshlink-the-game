import type { BiomeDef, BiomeMobs, LotContent } from '@bml/shared';
import type { Lot } from '@bml/shared/lots';
import { content as a } from './a-world/index.ts';
import { content as b } from './b-zones/index.ts';
import { content as c } from './c-render/index.ts';
import { content as d } from './d-radio/index.ts';
import { content as e } from './e-content/index.ts';
import { content as f } from './f-art/index.ts';
import { content as g } from './g-survival/index.ts';
import { content as h } from './h-combat/index.ts';
import { content as i } from './i-clans/index.ts';
import { content as j } from './j-director/index.ts';
import { content as k } from './k-interface/index.ts';
import { content as l } from './l-accounts/index.ts';
import { content as m } from './m-audio/index.ts';
import { content as n } from './n-economy/index.ts';
import { content as o } from './o-story/index.ts';
import { content as p } from './p-mines/index.ts';
import { content as q } from './q-homes/index.ts';
import { content as r } from './r-animals/index.ts';
export * from './ids.ts';

/** Static, so that Vite and Node both see it. Complete from phase 1: nobody has to edit this list. */
export const LOT_CONTENT: Record<Lot, LotContent> = {
  'a-world': a, 'b-zones': b, 'c-render': c, 'd-radio': d, 'e-content': e, 'f-art': f, 'g-survival': g,
  'h-combat': h, 'i-clans': i, 'j-director': j, 'k-interface': k, 'l-accounts': l, 'm-audio': m, 'n-economy': n, 'o-story': o, 'p-mines': p, 'q-homes': q, 'r-animals': r,
};

type Collections = Omit<Required<LotContent>, 'biomeMobs'>;
type Entry<K extends keyof Collections> = Collections[K][number];
export type Collection<T> = {
  list: readonly T[];
  get(key: string): T | undefined;
  byId(id: number): T | undefined;
  /** For keys written in code: a typo fails at once. */
  need(key: string): T;
};

function collect<K extends keyof Collections>(kind: K): Collection<Entry<K>> {
  const list = Object.values(LOT_CONTENT).flatMap((lot) => (lot[kind] ?? []) as Entry<K>[]);
  const byKey = new Map(list.map((d) => [d.key, d]));
  const byId = new Map(list.map((d) => [d.id, d]));
  return {
    list,
    get: (key) => byKey.get(key),
    byId: (id) => byId.get(id),
    need(key) {
      const found = byKey.get(key);
      if (!found) throw new Error(`no ${kind} named ${key}`);
      return found;
    },
  };
}

export const content = {
  grounds: collect('grounds'),
  objects: collect('objects'),
  biomes: collect('biomes'),
  items: collect('items'),
  recipes: collect('recipes'),
  tiers: collect('tiers'),
  structures: collect('structures'),
  vehicles: collect('vehicles'),
  armorSets: collect('armorSets'),
  mobs: collect('mobs'),
  animals: collect('animals'),
  bosses: collect('bosses'),
  loot: collect('loot'),
  merchants: collect('merchants'),
  skills: collect('skills'),
  events: collect('events'),
  stories: collect('stories'),
  characters: collect('characters'),
  dialogues: collect('dialogues'),
  factions: collect('factions'),
  fragments: collect('fragments'),
  chapters: collect('chapters'),
};

/** Puts in each biome what the lots say lives there. An unknown biome fails at once. */
export function populate(biomes: readonly BiomeDef[], tables: readonly BiomeMobs[]): void {
  for (const { biome, day, night } of tables) {
    const def = biomes.find((b) => b.key === biome);
    if (!def) throw new Error(`no biome named ${biome}`);
    def.day = { ...def.day, ...day };
    def.night = { ...def.night, ...night };
  }
}
populate(content.biomes.list, Object.values(LOT_CONTENT).flatMap((lot) => lot.biomeMobs ?? []));

/** Largest pile of an item, for the inventory functions. Unknown items do not stack. */
export const stackSize = (item: number): number => content.items.byId(item)?.stack ?? 1;

const solidGround = new Uint8Array(256).fill(1);
for (const d of content.grounds.list) solidGround[d.id] = d.solid ? 1 : 0;
const solidObject = new Uint8Array(65_536);
for (const d of content.objects.list) solidObject[d.id] = d.solid ? 1 : 0;
/** Collision of a tile, structures aside. Flat tables: it runs for every step of every mob. */
export const tileSolid = (ground: number, object: number): boolean => solidGround[ground]! + solidObject[object]! > 0;
const WIDE = new Set(['car-wreck', 'electric-car'].map((key) => content.objects.get(key)?.id));
/** Drawn three tiles wide: whoever places it puts the object `car-end` on its left and on its right, and they go with it. */
export const isWide = (object: number): boolean => WIDE.has(object);
