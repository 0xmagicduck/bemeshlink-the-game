import { content } from '@bml/content';
import { hash } from '@bml/shared';
import { LOOKS, TINTS } from '@bml/shared/rules/f-art/index';
import type { Dress } from './compose.ts';

/** Who wears what, for the people the server only names. `gear`: a piece, then its dye after a colon; in the order of GEAR_SLOTS, `-` for nothing. */
type Role = { look: readonly [body: number, skin: number, hair: number, hairTint: number, top: number, bottom: number]; gear?: string; held?: string };
const CAST: Record<string, Role> = {
  'merchants.baker': { look: [0, 1, 3, 3, 2, 3], gear: 'linen-scarf:6 - - - canvas-shoes', held: 'bread' },
  'merchants.tinker': { look: [0, 2, 8, 4, 4, 2], gear: 'leather-cap leather-vest:4 leather-gloves - leather-boots frame-pack', held: 'iron-wrench' },
  'merchants.tuner': { look: [1, 4, 5, 1, 5, 0], gear: '- - - - - satchel vhf-handheld', held: 'vhf-manpack' },
  'merchants.gleaner': { look: [0, 3, 4, 5, 3, 1], gear: 'reed-hat hide-jacket:1 - - hide-boots expedition-pack', held: 'old-cable' },
  'merchants.herbalist': { look: [0, 5, 8, 5, 3, 3], gear: 'reed-hat:8 - - - reed-sandals satchel', held: 'healing-herbs' },
  'merchants.outfitter': { look: [1, 0, 2, 3, 1, 3], gear: '- wool-coat:3 - - leather-boots', held: 'thread' },
  'merchants.gunsmith': { look: [0, 1, 7, 0, 4, 0], gear: '- patrol-vest:5 leather-gloves - patrol-boots', held: 'shotgun' },
  'merchants.fuel-seller': { look: [0, 2, 0, 4, 4, 1], gear: 'lineman-helmet:1 - - lineman-trousers:1 rubber-boots:5', held: 'stale-petrol' },
  'mobs.prowler': { look: [1, 1, 1, 0, 4, 1], gear: 'hide-hood:5 - linen-wraps', held: 'club' },
  'mobs.toll-keeper': { look: [0, 0, 8, 3, 2, 1], gear: 'scrap-helm scrap-plate leather-gloves - scrap-boots', held: 'sledgehammer' },
  'mobs.road-archer': { look: [1, 3, 5, 1, 3, 1], gear: 'hide-hood:6 leather-vest:8 leather-gloves - leather-boots', held: 'hunting-bow' },
  'mobs.mast-cutter': { look: [0, 2, 7, 0, 4, 0], gear: 'linen-scarf:5 oilskin-coat:5 lineman-gloves:5 lineman-trousers:5 lineman-boots:5', held: 'electric-chainsaw' },
  'mobs.wave-hunter': { look: [0, 1, 1, 1, 4, 0], gear: 'watcher-hood watcher-coat:7 watcher-gloves watcher-trousers watcher-boots - vhf-handheld', held: 'crossbow' },
};
const dress = ({ look: [body, skin, hair, hairTint, top, bottom], gear = '', held }: Role): Dress => ({
  look: { body, skin, hair, hairTint, top, bottom },
  gear: gear.split(' ').map((piece) => {
    const [key = '', tint] = piece.split(':');
    const item = content.items.get(key)?.id;
    return item ? { item, tint: Number(tint ?? 0) } : undefined;
  }),
  held: (held && content.items.get(held)?.id) || 0,
});
/** Anybody else is dressed by his name: always the same, never the hero. */
export function who(key: string): Dress {
  if (CAST[key]) return dress(CAST[key]);
  const seed = hash(...Array.from(key, (c) => c.charCodeAt(0)));
  const pick = (of: number, n: number): number => hash(seed, n) % of;
  return dress({ look: [pick(2, 1), pick(LOOKS.skin.length, 2), 1 + pick(LOOKS.hair.length - 1, 3), pick(LOOKS.hairTint.length, 4), pick(LOOKS.top.length, 5), pick(LOOKS.bottom.length, 6)], gear: pick(3, 7) ? `- ${['wool-coat', 'hide-jacket', 'leather-vest', 'linen-shirt'][pick(4, 8)]}:${pick(TINTS.length, 9)}` : '' });
}
export const isPerson = (key: string): boolean => key in CAST || key.startsWith('merchants.') || key.startsWith('characters.');
