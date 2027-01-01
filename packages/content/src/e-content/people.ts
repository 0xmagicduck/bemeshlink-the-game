import type { Localized, SkillKey, Tier } from '@bml/shared';

/** [item, how many, price in charged cells, stock, hours]. Prices are never under `merchantAsks`; a test holds them. */
type Offer = readonly [item: string, qty: number, price: number, stock: number, hours: number];
type MerchantRow = { n: number; key: string; name: Localized; desc: Localized; offers: Offer[]; buys: [tags: string[], rate: number]; frequency?: number };
/** They help out: the dearest way to get anything, and the worst price for what one sells. A good deal is made with a player. */
export const MERCHANTS: MerchantRow[] = [
  { n: 1, key: 'baker', name: { fr: 'Boulangère', en: 'Baker' }, desc: { fr: 'Elle commence à trois heures. Elle écoute la radio en pétrissant.', en: 'She starts at three. She listens to the radio while she kneads.' }, offers: [['bread', 2, 8, 10, 6], ['biscuit', 6, 9, 10, 6], ['apple-tart', 1, 6, 4, 12], ['flour', 6, 10, 8, 12], ['trail-ration', 1, 12, 5, 24]], buys: [['food'], 0.45] },
  { n: 2, key: 'tinker', name: { fr: 'Rétameur', en: 'Tinker' }, desc: { fr: 'Il répare ce que vous alliez jeter, et vous le revend.', en: 'He mends what you were about to throw away, and sells it back to you.' }, offers: [['nails', 20, 16, 10, 12], ['iron-knife', 1, 11, 3, 24], ['tin-bucket', 1, 18, 2, 24], ['repair-kit', 5, 9, 6, 12], ['iron-wrench', 1, 17, 2, 24], ['solder', 4, 18, 6, 24]], buys: [['salvage', 'metal', 'ingot', 'tool', 'instrument', 'repair'], 0.4] },
  { n: 3, key: 'tuner', name: { fr: 'Accordeur', en: 'Tuner' }, desc: { fr: 'Il ne demande pas ce que vous dites, seulement si l’on vous entend.', en: 'He never asks what you say, only whether you are heard.' }, offers: [['long-wire-antenna', 1, 12, 5, 12], ['feed-line-thin', 2, 8, 6, 24], ['coax-connector', 4, 22, 6, 24], ['quartz-oscillator', 1, 14, 3, 24], ['small-parts', 4, 16, 4, 24], ['plan-repeater', 1, 90, 1, 96]], buys: [['electronics', 'radio', 'antenna', 'feed-line', 'filter', 'amplifier', 'arrester', 'cable', 'crystal'], 0.5], frequency: 145_250 },
  { n: 4, key: 'gleaner', name: { fr: 'Glaneuse', en: 'Gleaner' }, desc: { fr: 'Tout est à vendre, y compris l’histoire de chaque objet.', en: 'Everything is for sale, including the story of each thing.' }, offers: [['dead-board', 2, 14, 5, 24], ['vacuum-tube', 1, 26, 2, 48], ['lens', 1, 9, 3, 24], ['lithium-cell', 2, 28, 3, 48], ['ferrite-core', 2, 20, 4, 24], ['handset', 1, 7, 4, 12]], buys: [['salvage', 'plan', 'rare'], 0.45] },
  { n: 5, key: 'herbalist', name: { fr: 'Herboriste', en: 'Herbalist' }, desc: { fr: 'Il regarde votre langue avant de dire bonjour.', en: 'He looks at your tongue before he says hello.' }, offers: [['bandage', 3, 8, 8, 12], ['antiseptic', 2, 7, 4, 24], ['antivenom', 1, 11, 3, 24], ['herb-poultice', 2, 8, 6, 12], ['flax-seed', 6, 8, 8, 24], ['rehydration-salts', 2, 7, 5, 24]], buys: [['herb', 'medicine', 'chemical', 'dye', 'seed'], 0.45] },
  { n: 6, key: 'outfitter', name: { fr: 'Couturière', en: 'Outfitter' }, desc: { fr: 'Elle devine votre taille, et d’où vous venez.', en: 'She can guess your size, and where you come from.' }, offers: [['wool-cap', 1, 28, 2, 48], ['wool-gloves', 1, 20, 2, 48], ['linen-scarf', 1, 20, 2, 48], ['rucksack', 1, 52, 1, 96], ['linen-cloth', 2, 16, 6, 24], ['leather', 2, 16, 6, 24]], buys: [['cloth', 'hide', 'fibre', 'clothing', 'armour', 'module'], 0.45] },
  { n: 7, key: 'gunsmith', name: { fr: 'Armurier', en: 'Gunsmith' }, desc: { fr: 'Il pose deux questions avant de vendre. La seconde est : sur qui ?', en: 'He asks two questions before he sells. The second one is: at whom?' }, offers: [['iron-arrow', 12, 14, 6, 24], ['crossbow-bolt', 12, 14, 6, 24], ['lead-pellet', 20, 8, 6, 24], ['shotgun-shell', 4, 18, 5, 48], ['crossbow', 1, 50, 1, 96], ['flare', 2, 18, 3, 48]], buys: [['ammo', 'ore', 'weapon', 'armour'], 0.4] },
  { n: 8, key: 'fuel-seller', name: { fr: 'Pompiste', en: 'Pump attendant' }, desc: { fr: 'La station est vide depuis longtemps. Lui n’a jamais quitté son poste.', en: 'The station has been empty for years. He never left it.' }, offers: [['stale-petrol', 2, 18, 8, 24], ['charcoal', 10, 26, 8, 12], ['rapeseed-fuel', 2, 34, 4, 24], ['lead-battery', 1, 80, 1, 96], ['rubber-sheet', 2, 14, 4, 24], ['machine-kit', 2, 24, 2, 48]], buys: [['fuel', 'battery', 'wood'], 0.4] },
];

/** `perLevel` is read by lot G: `speed` is a share of the time saved, the others are named by what they change. */
export const SKILLS: Record<SkillKey, { fr: string; en: string; descFr: string; descEn: string; perLevel: Record<string, number> }> = {
  foraging: { fr: 'Cueillette', en: 'Foraging', descFr: 'Savoir ce qui se mange, et où cela repousse.', descEn: 'Knowing what can be eaten, and where it grows back.', perLevel: { speed: 0.02, extraYield: 0.02 } },
  woodcutting: { fr: 'Bûcheronnage', en: 'Woodcutting', descFr: 'Lire le fil du bois avant de frapper.', descEn: 'Reading the grain before you strike.', perLevel: { speed: 0.02, toolWear: -0.02 } },
  mining: { fr: 'Minage', en: 'Mining', descFr: 'Entendre la roche creuse, et celle qui va céder.', descEn: 'Hearing hollow rock, and rock about to give.', perLevel: { speed: 0.02, toolWear: -0.02 } },
  farming: { fr: 'Culture', en: 'Farming', descFr: 'Semer au bon moment, c’est-à-dire une semaine plus tôt.', descEn: 'Sowing at the right time, which was last week.', perLevel: { speed: 0.02, extraYield: 0.03 } },
  cooking: { fr: 'Cuisine', en: 'Cooking', descFr: 'Nourrir quatre personnes avec ce qui reste.', descEn: 'Feeding four people with what is left.', perLevel: { speed: 0.02, nourishing: 0.02 } },
  crafting: { fr: 'Artisanat', en: 'Crafting', descFr: 'Gâcher moins, recommencer moins.', descEn: 'Wasting less, starting again less.', perLevel: { speed: 0.02, durability: 0.02 } },
  building: { fr: 'Construction', en: 'Building', descFr: 'D’aplomb, d’équerre, et sec dedans.', descEn: 'Plumb, square, and dry inside.', perLevel: { speed: 0.02, durability: 0.02 } },
  electronics: { fr: 'Électronique', en: 'Electronics', descFr: 'Trouver la pièce morte parmi les vivantes.', descEn: 'Finding the dead part among the living.', perLevel: { speed: 0.02, durability: 0.02 } },
  radio: { fr: 'Radio', en: 'Radio', descFr: 'Une oreille d’abord, une voix ensuite.', descEn: 'An ear first, a voice second.', perLevel: { speed: 0.02, bearingError: -0.02 } },
  melee: { fr: 'Corps à corps', en: 'Melee', descFr: 'Savoir quand reculer.', descEn: 'Knowing when to step back.', perLevel: { damage: 0.01, toolWear: -0.02 } },
  ranged: { fr: 'Tir', en: 'Ranged', descFr: 'Respirer, puis ne plus respirer.', descEn: 'Breathing, then not.', perLevel: { damage: 0.01, spread: -0.02 } },
  husbandry: { fr: 'Élevage', en: 'Husbandry', descFr: 'Une bête sait qui revient tous les matins.', descEn: 'An animal knows who comes back every morning.', perLevel: { trust: 0.02, extraYield: 0.02 } },
};

/** Colours: none of them is the red of the radio. */
export const TIERS: readonly (readonly [tier: Tier, key: string, fr: string, en: string, descFr: string, descEn: string, color: number])[] = [
  [1, 'makeshift', 'Fortune', 'Makeshift', 'Ce que l’on fait de ses mains le premier jour.', 'What bare hands can do on the first day.', 0x9a8a6a],
  [2, 'hearth', 'Foyer', 'Hearth', 'Il y a un feu, une forge, et quelqu’un qui revient le soir.', 'There is a fire, a forge, and someone who comes home at night.', 0xb9824e],
  [3, 'workshop', 'Atelier', 'Workshop', 'L’acier, le courant, et les premières pièces qui parlent.', 'Steel, current, and the first parts that speak.', 0x8fa9ae],
  [4, 'network', 'Réseau', 'Network', 'On ne travaille plus seulement pour soi.', 'You no longer work only for yourself.', 0x6fa88a],
  [5, 'watch', 'Veille', 'Watch', 'Ce qui reste allumé quand tout le monde dort.', 'What stays lit when everybody sleeps.', 0xd8c27a],
];
