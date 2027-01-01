import type { Localized } from '../../content.ts';
import type { look } from '../../protocol/common.ts';
import type { Infer } from '../../protocol/schema.ts';

/** Pure rules of this lot needed by both the client and the server. Import it as '@bml/shared/rules/f-art/index'. */
export type Look = Infer<typeof look>;

/**
 * The palette of the whole game: ramps of six tones, from the outline to the glint. Shadows lean to the teal of the map, lights to
 * the lamp. Everything in the atlas is made of these colours; a dye replaces one ramp by another, tone for tone.
 */
export const RAMPS = {
  stone: [0x14242c, 0x263b44, 0x3f5861, 0x5f7a80, 0x8ba3a3, 0xc3d4cd],
  steel: [0x121e29, 0x263744, 0x435a69, 0x6b8494, 0xa1b6bf, 0xe0ecea],
  coal: [0x060c10, 0x111a20, 0x1e2a31, 0x33434b, 0x54686e, 0x8a9c9c],
  bone: [0x2d2d2c, 0x57554d, 0x8b8674, 0xbab398, 0xded8bd, 0xf7f3e0],
  wood: [0x1f1615, 0x3d2821, 0x5f3f2d, 0x87593c, 0xb37f53, 0xddb07c],
  rust: [0x26131a, 0x4a2226, 0x74382e, 0xa0563f, 0xc98058, 0xecb285],
  straw: [0x2c2319, 0x54422a, 0x836839, 0xb3924e, 0xd8bd72, 0xf3e3a8],
  lamp: [0x4a2417, 0x8a4a1f, 0xc57a2c, 0xe89f42, 0xf2b65c, 0xfde6a8],
  flesh: [0x2e1419, 0x5c2a2a, 0x934739, 0xc76d50, 0xe9a07a, 0xf8cfae],
  pine: [0x08201f, 0x0f3431, 0x174c42, 0x246955, 0x3f8a68, 0x74b286],
  leaf: [0x14261f, 0x234031, 0x385f3c, 0x578146, 0x86a656, 0xbfcf7c],
  verdi: [0x0c2526, 0x174240, 0x27665e, 0x43907f, 0x78bba2, 0xb8e0c8],
  woad: [0x0f1a30, 0x1b2f50, 0x2c4d78, 0x4575a0, 0x76a5bf, 0xb4d5da],
  plum: [0x1d1429, 0x372846, 0x5a4069, 0x836092, 0xb08ebb, 0xdcc3df],
  skin: [0x3a1f1c, 0x6b3d30, 0xa5694d, 0xd39a73, 0xecbd94, 0xf9dcb8],
  hair: [0x160f10, 0x281b19, 0x422c24, 0x634230, 0x8a6246, 0xb58f68],
} as const satisfies Record<string, readonly number[]>;
export type Ramp = keyof typeof RAMPS;
export const TONES = 6;
/** For waves, links and messages. Nothing else in the atlas comes near it. */
export const RADIO_RED = 0xe11d48;

export type Tint = { key: string; name: Localized; /** Absent: the colour the thing was made in */ ramp?: Ramp; /** Dye that gives it */ item?: string };
/** `ItemStack.tint`, and `paint.tint`. The index is stored: append only. */
export const TINTS: readonly Tint[] = [
  { key: 'plain', name: { fr: 'Sans teinture', en: 'Undyed' } },
  { key: 'madder', name: { fr: 'Garance', en: 'Madder' }, ramp: 'rust', item: 'madder-dye' },
  { key: 'woad', name: { fr: 'Guède', en: 'Woad' }, ramp: 'woad', item: 'woad-dye' },
  { key: 'weld', name: { fr: 'Réséda', en: 'Weld' }, ramp: 'lamp', item: 'weld-dye' },
  { key: 'bark', name: { fr: 'Brou', en: 'Bark' }, ramp: 'wood', item: 'bark-dye' },
  { key: 'iron-black', name: { fr: 'Noir de fer', en: 'Iron black' }, ramp: 'coal', item: 'iron-black-dye' },
  { key: 'lime-white', name: { fr: 'Blanc de chaux', en: 'Lime white' }, ramp: 'bone', item: 'lime-white-dye' },
  { key: 'verdigris', name: { fr: 'Vert-de-gris', en: 'Verdigris' }, ramp: 'verdi', item: 'verdigris-dye' },
  { key: 'ochre', name: { fr: 'Ocre', en: 'Ochre' }, ramp: 'straw', item: 'ochre-dye' },
];
export const tintOfDye = (item: string): number | undefined => {
  const at = TINTS.findIndex((t) => t.item === item);
  return at > 0 ? at : undefined;
};
/** `paint.pattern`, on a wall. Append only. */
export const PATTERNS: readonly { key: string; name: Localized }[] = [
  { key: 'plain', name: { fr: 'Uni', en: 'Plain' } },
  { key: 'dado', name: { fr: 'Soubassement', en: 'Dado' } },
  { key: 'stripes', name: { fr: 'Rayures', en: 'Stripes' } },
  { key: 'chevrons', name: { fr: 'Chevrons', en: 'Chevrons' } },
];

/** What a set is made of: the ramp a dye replaces. Belts, buckles and plates keep their own. */
export const SET_CLOTH: Record<string, Ramp> = { reed: 'straw', hide: 'wood', linen: 'bone', wool: 'verdi', leather: 'rust', scrap: 'steel', lineman: 'lamp', oilskin: 'lamp', patrol: 'leaf', polar: 'woad', composite: 'stone', watcher: 'coal' };

const tones = (...list: number[]): readonly number[] => list;
type Option = { key: string; name: Localized };
/** Six tones, in the place of `skin` or `hair` in the drawings. */
type Coloured = Option & { tones: readonly number[] };
type Garment = Option & { /** Drawing in the atlas */ cut: string; ramp: Ramp };
/**
 * Character options, each an index of `look`. The index is stored: append only. Nothing here says who somebody is: two builds,
 * and everything goes with everything.
 */
export const LOOKS: { body: readonly Option[]; skin: readonly Coloured[]; hair: readonly Option[]; hairTint: readonly Coloured[]; top: readonly Garment[]; bottom: readonly Garment[] } = {
  body: [
    { key: 'broad', name: { fr: 'Carrure large', en: 'Broad build' } },
    { key: 'slight', name: { fr: 'Carrure fine', en: 'Slight build' } },
  ],
  skin: [
    { key: 'sand', name: { fr: 'Sable', en: 'Sand' }, tones: RAMPS.skin },
    { key: 'chalk', name: { fr: 'Craie', en: 'Chalk' }, tones: tones(0x4a2a28, 0x8a5548, 0xc08a74, 0xe8b99c, 0xf7d8bf, 0xffeedd) },
    { key: 'honey', name: { fr: 'Miel', en: 'Honey' }, tones: tones(0x35201a, 0x61402c, 0x946240, 0xc08a58, 0xdcad78, 0xf0cfa0) },
    { key: 'clay', name: { fr: 'Argile', en: 'Clay' }, tones: tones(0x2c1817, 0x4f2e26, 0x7c4a37, 0xa56a4c, 0xc68c68, 0xe2b48e) },
    { key: 'chestnut', name: { fr: 'Châtaigne', en: 'Chestnut' }, tones: tones(0x1f1214, 0x3b231f, 0x5e3a2e, 0x80523e, 0xa37355, 0xc79b78) },
    { key: 'ebony', name: { fr: 'Ébène', en: 'Ebony' }, tones: tones(0x140e12, 0x281a1c, 0x432c29, 0x5f4038, 0x825d4d, 0xa98570) },
  ],
  hair: [
    { key: 'cap', name: { fr: 'Bonnet court', en: 'Watch cap' } },
    { key: 'short', name: { fr: 'Courts', en: 'Short' } },
    { key: 'curly', name: { fr: 'Bouclés', en: 'Curly' } },
    { key: 'bun', name: { fr: 'Chignon', en: 'Bun' } },
    { key: 'long', name: { fr: 'Longs', en: 'Long' } },
    { key: 'braid', name: { fr: 'Tresse', en: 'Braid' } },
    { key: 'crop', name: { fr: 'Ras', en: 'Cropped' } },
    { key: 'bald', name: { fr: 'Crâne nu', en: 'Bald' } },
    { key: 'beard', name: { fr: 'Courts et barbe', en: 'Short, with a beard' } },
  ],
  hairTint: [
    { key: 'brown', name: { fr: 'Brun', en: 'Brown' }, tones: RAMPS.hair },
    { key: 'black', name: { fr: 'Noir', en: 'Black' }, tones: tones(0x0a0e14, 0x131a22, 0x202a34, 0x33414c, 0x50626c, 0x788c94) },
    { key: 'fair', name: { fr: 'Blond', en: 'Fair' }, tones: RAMPS.straw },
    { key: 'copper', name: { fr: 'Roux', en: 'Copper' }, tones: tones(0x33160f, 0x5c2a18, 0x8f4722, 0xbd6a32, 0xdd9450, 0xf5c488) },
    { key: 'grey', name: { fr: 'Gris', en: 'Grey' }, tones: RAMPS.steel },
    { key: 'white', name: { fr: 'Blanc', en: 'White' }, tones: RAMPS.bone },
  ],
  top: [
    { key: 'ochre-jacket', name: { fr: 'Veste ocre', en: 'Ochre jacket' }, cut: 'jacket', ramp: 'lamp' },
    { key: 'blue-jumper', name: { fr: 'Pull bleu', en: 'Blue jumper' }, cut: 'jumper', ramp: 'woad' },
    { key: 'check-shirt', name: { fr: 'Chemise à carreaux', en: 'Check shirt' }, cut: 'check', ramp: 'rust' },
    { key: 'green-waistcoat', name: { fr: 'Gilet vert', en: 'Green waistcoat' }, cut: 'waistcoat', ramp: 'leaf' },
    { key: 'grey-jacket', name: { fr: 'Veste grise', en: 'Grey jacket' }, cut: 'jacket', ramp: 'stone' },
    { key: 'plum-jumper', name: { fr: 'Pull prune', en: 'Plum jumper' }, cut: 'jumper', ramp: 'plum' },
  ],
  bottom: [
    { key: 'dark-trousers', name: { fr: 'Pantalon sombre', en: 'Dark trousers' }, cut: 'trousers', ramp: 'steel' },
    { key: 'brown-trousers', name: { fr: 'Pantalon brun', en: 'Brown trousers' }, cut: 'trousers', ramp: 'wood' },
    { key: 'work-dungarees', name: { fr: 'Salopette', en: 'Dungarees' }, cut: 'dungarees', ramp: 'woad' },
    { key: 'long-skirt', name: { fr: 'Jupe longue', en: 'Long skirt' }, cut: 'skirt', ramp: 'pine' },
  ],
};
/** Every index names something. */
export const validLook = (look: Look): boolean => (Object.keys(LOOKS) as (keyof Look)[]).every((part) => look[part] < LOOKS[part].length);
