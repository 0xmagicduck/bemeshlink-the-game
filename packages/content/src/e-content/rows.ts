import type { ItemDef, SkillKey, Tier, ToolKind } from '@bml/shared';

/** How an item is usually made. Its recipe has the key and the name of the item. */
export type Craft = {
  in: Record<string, number>;
  /** Structure key; absent = by hand. */
  at?: string;
  tool?: ToolKind;
  /** Seconds. */
  s: number;
  skill?: SkillKey;
  /** Quantity made, 1 by default. */
  out?: number;
  /** Handed back once it is made: the vessel. */
  back?: Record<string, number>;
  /** Learned from a plan, and not by practice. The skill level is still needed. */
  plan?: true;
};
/**
 * One line per item. `n` is its id inside the lot: append, never renumber. `value` is written for what is gathered and
 * computed for what is made (`priced` in index.ts).
 */
export type Row = readonly [n: number, key: string, fr: string, en: string, descFr: string, descEn: string, rest: Omit<ItemDef, 'id' | 'key' | 'name' | 'desc' | 'stack'> & { stack?: number }, craft?: Craft];
/** Another way to make something, or to take it apart. */
export type AltRow = readonly [n: number, key: string, fr: string, en: string, tier: Tier, out: Record<string, number>, craft: Omit<Craft, 'out'>];
