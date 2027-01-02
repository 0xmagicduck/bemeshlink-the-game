import type { LootDef } from '@bml/shared';

type Draw = readonly [item: string, min: number, max: number, weight: number];
/** What was left inside the buildings of the map: `packages/shared/src/rules/q-homes/programs.ts` says which room holds what. `none`: weight of an empty search. */
type Row = readonly [key: string, fr: string, en: string, color: number, seconds: number, hits: number, none: number, draws: readonly Draw[]];

/** Append, never insert: the rank is the number. Now and then a piece is whole, and can be carried home. */
export const RUINS: readonly Row[] = [
  // Houses
  ['gutted-sofa', 'Canapé éventré', 'Gutted sofa', 0x7a4a4a, 3, 2, 2, [['rag', 1, 3, 5], ['spring', 1, 1, 2], ['feather', 1, 2, 2], ['button-sofa', 1, 1, 0.06]]],
  ['dead-television', 'Téléviseur mort', 'Dead television', 0x3a4448, 4, 2, 2, [['broken-glass', 1, 2, 4], ['dead-board', 1, 1, 3], ['old-cable', 1, 2, 3], ['speaker', 1, 1, 0.4]]],
  ['fallen-bookcase', 'Bibliothèque renversée', 'Fallen bookcase', 0x6a4e38, 3, 2, 2, [['paper', 1, 4, 6], ['plank', 1, 1, 2], ['glazed-bookcase', 1, 1, 0.05], ['oil-portrait', 1, 1, 0.08]]],
  ['laid-table', 'Table encore mise', 'Table still laid', 0x8a6a4a, 2, 2, 2, [['candle', 1, 2, 3], ['salt', 1, 1, 2], ['clay', 1, 2, 2], ['tea-set', 1, 1, 0.15], ['tin-of-food', 1, 1, 2]]],
  ['cold-range', 'Cuisinière froide', 'Cold range', 0x3c4446, 4, 2, 3, [['scrap-iron', 1, 2, 5], ['coal', 1, 2, 2], ['galley-stove', 1, 1, 0.05]]],
  ['stone-sink', 'Évier de pierre', 'Stone sink', 0x8a9a9a, 3, 1, 4, [['rag', 1, 1, 3], ['old-cable', 1, 1, 1], ['glass', 1, 1, 1], ['water-flask', 1, 1, 1]]],
  ['cracked-dresser', 'Buffet fendu', 'Cracked dresser', 0x8a6242, 3, 2, 2, [['plank', 1, 1, 3], ['candle', 1, 2, 2], ['tin-of-food', 1, 1, 3], ['plate-dresser', 1, 1, 0.05], ['paraffin-lamp', 1, 1, 0.1]]],
  ['dry-bathtub', 'Baignoire à sec', 'Dry bathtub', 0xaab8b4, 3, 1, 5, [['rag', 1, 2, 3], ['bandage', 1, 1, 1]]],
  ['stripped-bed', 'Lit défait', 'Stripped bed', 0x7c6a5a, 3, 2, 2, [['rag', 1, 3, 5], ['spring', 1, 2, 2], ['scrap-iron', 1, 1, 2], ['bunk-bed', 1, 1, 0.04]]],
  ['gaping-wardrobe', 'Armoire béante', 'Gaping wardrobe', 0x6e4c34, 3, 2, 2, [['rag', 1, 3, 5], ['thread', 1, 2, 3], ['leather', 1, 1, 1], ['peg-rail', 1, 1, 0.1]]],
  // Who passed by since
  ['left-note', 'Mot laissé', 'Note left behind', 0xd8cfae, 1, 1, 2, [['paper', 1, 1, 4], ['pencil', 1, 1, 2], ['candle', 1, 1, 1]]],
  ['last-camp', 'Dernier campement', 'Last camp', 0x5a5248, 2, 2, 2, [['tin-of-food', 1, 1, 3], ['charcoal', 1, 2, 3], ['candle', 1, 1, 2], ['bottle-lamp', 1, 1, 0.3], ['bandage', 1, 1, 1]]],
  ['silent-station', 'Poste muet', 'Silent radio set', 0x46605a, 4, 2, 2, [['vacuum-tube', 1, 1, 3], ['handset', 1, 1, 2], ['old-cable', 1, 2, 3], ['valve-lamp', 1, 1, 0.1], ['horn-gramophone', 1, 1, 0.04]]],
  ['rifled-cabinet', 'Classeur fouillé', 'Rifled cabinet', 0x66787c, 2, 2, 3, [['paper', 1, 4, 6], ['pencil', 1, 1, 2], ['scrap-iron', 1, 1, 2], ['component-drawers', 1, 1, 0.05]]],
  ['overturned-desk', 'Bureau renversé', 'Overturned desk', 0x806044, 2, 2, 3, [['paper', 1, 3, 5], ['pencil', 1, 2, 3], ['dead-phone', 1, 1, 1], ['bankers-lamp', 1, 1, 0.08]]],
  // Cellars
  ['coal-heap', 'Tas de charbon', 'Coal heap', 0x22282c, 3, 4, 0, [['coal', 1, 3, 1]]],
  ['bottle-rack', 'Casier à bouteilles', 'Bottle rack', 0x4a5a44, 2, 2, 2, [['broken-glass', 1, 3, 4], ['small-beer', 1, 1, 2], ['empty-flask', 1, 1, 2], ['ship-in-bottle', 1, 1, 0.05]]],
  ['dead-boiler', 'Chaudière éteinte', 'Dead boiler', 0x5c5450, 5, 3, 2, [['scrap-iron', 1, 3, 5], ['coal', 1, 1, 2], ['cast-radiator', 1, 1, 0.05]]],
  ['jar-shelf', 'Étagère à bocaux', 'Shelf of jars', 0x8a7450, 2, 2, 2, [['berry-jam', 1, 1, 2], ['glass', 1, 2, 2], ['tin-of-food', 1, 1, 3], ['glow-jars', 1, 1, 0.05]]],
  ['pallet-stack', 'Palettes', 'Stacked pallets', 0x96744a, 3, 3, 1, [['plank', 1, 1, 4], ['nails', 1, 4, 3], ['wood', 1, 2, 3], ['pallet-bed', 1, 1, 0.1]]],
  // Hospital
  ['ward-bed', 'Lit d’hôpital', 'Ward bed', 0x9fb0b0, 3, 2, 3, [['rag', 1, 2, 4], ['scrap-iron', 1, 1, 3], ['bandage', 1, 1, 2]]],
  ['medicine-trolley', 'Chariot de soins', 'Medicine trolley', 0xb0bcb8, 3, 2, 3, [['bandage', 1, 2, 4], ['antiseptic', 1, 1, 1], ['alcohol', 1, 1, 1], ['glass', 1, 1, 2]]],
  // Shop
  ['shop-counter', 'Comptoir et sa caisse', 'Counter and till', 0x84644a, 3, 2, 3, [['paper', 1, 3, 4], ['small-parts', 1, 1, 1], ['candle', 1, 2, 2], ['dead-phone', 1, 1, 1]]],
  ['shop-shelf', 'Rayon pillé', 'Looted shelf', 0x8a8f86, 2, 1, 6, [['tin-of-food', 1, 1, 2], ['plastic-scrap', 1, 2, 3], ['biscuit', 1, 1, 1], ['battery-garden', 1, 1, 0.01]]],
  ['shop-window-display', 'Vitrine et son mannequin', 'Window dummy', 0xb8a890, 2, 2, 3, [['rag', 1, 3, 4], ['thread', 1, 2, 2], ['curio-cabinet', 1, 1, 0.05], ['paper-lantern', 1, 1, 0.15]]],
  // School
  ['school-desk', 'Pupitre', 'School desk', 0xa07c50, 2, 1, 5, [['paper', 1, 2, 4], ['pencil', 1, 1, 4], ['plank', 1, 1, 1]]],
  ['blackboard', 'Tableau noir', 'Blackboard', 0x26403a, 2, 1, 3, [['limestone', 1, 1, 3], ['plank', 1, 1, 2]]],
  ['class-skeleton', 'Squelette de classe', 'Classroom skeleton', 0xd6cfb4, 2, 2, 2, [['bone', 1, 3, 5], ['steel-tube', 1, 1, 0.5]]],
  ['globe-stand', 'Mappemonde', 'Old globe', 0x4a7088, 2, 1, 3, [['paper', 1, 2, 4], ['lit-globe', 1, 1, 0.1]]],
  // Church
  ['church-pew', 'Banc d’église', 'Church pew', 0x70503a, 3, 2, 4, [['plank', 1, 1, 4], ['nails', 1, 2, 3], ['candle', 1, 1, 1]]],
  ['stripped-altar', 'Autel dépouillé', 'Stripped altar', 0xb6b2a2, 3, 2, 2, [['candle', 1, 3, 5], ['linen-cloth', 1, 1, 2], ['candelabra', 1, 1, 0.15]]],
  ['choir-organ', 'Petit orgue', 'Choir organ', 0x7c5a3c, 5, 3, 2, [['tin-ore', 1, 2, 2], ['leather', 1, 1, 2], ['plank', 1, 1, 3], ['upright-piano', 1, 1, 0.03]]],
  ['dry-font', 'Bénitier à sec', 'Dry font', 0x9ca6a2, 2, 1, 4, [['stone', 1, 2, 3], ['silver', 1, 1, 0.3]]],
  ['votive-stand', 'Porte-cierges', 'Votive stand', 0x8a6a3a, 1, 2, 1, [['candle', 1, 2, 5], ['scrap-iron', 1, 1, 2]]],
  ['crypt-slab', 'Gisant', 'Tomb effigy', 0x7c8888, 4, 1, 6, [['stone', 1, 2, 3], ['bone', 1, 1, 2]]],
  // Station
  ['departures-board', 'Tableau des départs', 'Departures board', 0x2c3a44, 4, 2, 2, [['small-parts', 1, 1, 2], ['dead-board', 1, 1, 2], ['plastic-scrap', 1, 3, 4], ['longcase-clock', 1, 1, 0.04]]],
  ['ticket-window', 'Guichet', 'Ticket window', 0x6a5a48, 3, 2, 3, [['paper', 1, 4, 5], ['glass', 1, 1, 2], ['handset', 1, 1, 1]]],
  ['waiting-bench', 'Banc d’attente', 'Waiting bench', 0x7c6a50, 3, 1, 4, [['plank', 1, 1, 3], ['scrap-iron', 1, 1, 3]]],
  ['luggage-lockers', 'Casiers forcés', 'Forced lockers', 0x5a7480, 3, 3, 3, [['rag', 1, 2, 3], ['leather', 1, 1, 1], ['aluminium-scrap', 1, 1, 2], ['tin-of-food', 1, 1, 2], ['locker-bench', 1, 1, 0.05]]],
  // Town hall, police, firemen, workshop
  ['council-bench', 'Estrade du conseil', 'Council bench', 0x6c4636, 3, 2, 3, [['plank', 1, 1, 3], ['wool-cloth', 1, 1, 1], ['paper', 1, 3, 4], ['roll-top-desk', 1, 1, 0.04]]],
  ['cell-bunk', 'Couchette de cellule', 'Cell bunk', 0x54666c, 3, 1, 4, [['rag', 1, 1, 3], ['scrap-iron', 1, 2, 3]]],
  ['hose-reel', 'Dévidoir', 'Hose reel', 0x9a4a3c, 3, 2, 2, [['rubber-sheet', 1, 1, 2], ['linen-cloth', 1, 1, 2], ['scrap-iron', 1, 1, 3]]],
  ['tool-wall', 'Panneau d’outils vide', 'Empty tool board', 0x7a6a54, 3, 2, 3, [['nails', 1, 5, 4], ['screws', 1, 3, 3], ['scrap-iron', 1, 1, 3], ['cage-lamp', 1, 1, 0.1]]],
  ['seized-lathe', 'Tour grippé', 'Seized lathe', 0x4c6460, 5, 4, 1, [['bearing', 1, 1, 2], ['scrap-iron', 1, 3, 4], ['gear', 1, 1, 1], ['alternator', 1, 1, 0.5], ['gear-plinth', 1, 1, 0.05]]],
];

type Find = readonly [key: string, rolls: LootDef['rolls'], draws: readonly Draw[]];
/** What somebody hid in a trunk, where one goes last. */
export const FINDS: readonly Find[] = [
  ['find-home', [2, 4], [['tin-of-food', 1, 3, 4], ['wool-cloth', 1, 2, 2], ['candle', 1, 3, 3], ['printed-atlas', 1, 1, 0.5], ['watch', 1, 1, 0.3], ['lens', 1, 1, 1], ['stitched-sampler', 1, 1, 0.6], ['wing-chair', 1, 1, 0.2], ['knotted-carpet', 1, 1, 0.1], ['hurdy-gurdy', 1, 1, 0.1]]],
  ['find-shop', [2, 4], [['tin-of-food', 2, 4, 4], ['salt', 1, 3, 2], ['biscuit', 2, 5, 3], ['charged-cell', 1, 2, 1], ['thread', 2, 4, 2], ['curio-cabinet', 1, 1, 0.2], ['tea-set', 1, 1, 0.4]]],
  ['find-school', [2, 3], [['paper', 4, 10, 4], ['pencil', 2, 4, 3], ['lens', 1, 1, 1], ['magnet', 1, 2, 1], ['lit-globe', 1, 1, 0.3], ['chess-table', 1, 1, 0.2], ['plan-repeater', 1, 1, 0.05]]],
  ['find-church', [2, 3], [['candle', 3, 6, 4], ['silver', 1, 1, 0.6], ['linen-cloth', 1, 3, 2], ['small-beer', 1, 3, 2], ['candelabra', 1, 1, 0.4]]],
  ['find-station', [2, 4], [['handset', 1, 1, 2], ['vacuum-tube', 1, 3, 2], ['old-cable', 2, 5, 3], ['lead-battery', 1, 1, 0.3], ['charged-cell', 1, 3, 1], ['aldis-lamp', 1, 1, 0.2], ['plan-repeater', 1, 1, 0.08]]],
  ['find-hospital', [2, 4], [['bandage', 2, 5, 4], ['antiseptic', 1, 2, 2], ['old-antibiotic', 1, 1, 1], ['splint', 1, 2, 2], ['rehydration-salts', 1, 2, 2]]],
  ['find-office', [2, 3], [['paper', 4, 10, 4], ['hard-drive', 1, 1, 0.6], ['charged-cell', 1, 2, 1], ['bankers-lamp', 1, 1, 0.4], ['roll-top-desk', 1, 1, 0.1]]],
  ['find-guard', [2, 4], [['aramid-cloth', 1, 2, 1], ['bandage', 1, 3, 3], ['leather', 1, 2, 2], ['charged-cell', 1, 3, 1], ['flare', 1, 2, 1], ['camp-cot', 1, 1, 0.3]]],
  ['find-workshop', [2, 4], [['bearing', 1, 2, 2], ['steel-tube', 1, 3, 2], ['screws', 4, 10, 3], ['gear', 1, 2, 2], ['solder', 1, 3, 1], ['roller-cabinet', 1, 1, 0.15], ['machine-kit', 1, 1, 0.1]]],
];
