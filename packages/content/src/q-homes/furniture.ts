import { VHF_KHZ } from '../e-content/radio.ts';
import type { Localized, StructureDef, Tier } from '@bml/shared';

export type Use = NonNullable<NonNullable<StructureDef['furniture']>['use']>;
/** Where a piece stands, and with what it shares its tile: a rug lies under the rest, a frame hangs on the wall itself. */
export type Extra = {
  use: Use;
  /** Two tiles long. */
  long?: true;
  rug?: true;
  wall?: true;
  /** People eat and talk around it. */
  table?: true;
  slots?: number;
  light?: number;
  warmth?: number;
  /** Given again every so many game hours. */
  yields?: readonly [item: string, qty: number, hours: number];
  drawW?: number;
  /** A station of its own: what it hears goes out through the mast near the house. */
  radio?: NonNullable<StructureDef['radio']>;
  /** Structure where it is made; the workbench by default, `hand` for none. */
  at?: string;
};
/** The same set as the VHF station of lot E: with the whip of the manpack, not its beam. */
const SET: NonNullable<StructureDef['radio']> = { role: 'station', band: 'vhf', freq: VHF_KHZ, txPower: 47, canTransmit: true, gain: 2, sensitivity: -121, idleW: 6, txW: 110 };
type Row = readonly [key: string, fr: string, en: string, descFr: string, descEn: string, tier: Tier, made: Record<string, number>, extra: Extra];

/** Eight ways of living, sixteen pieces each. The rank of a row is its number: append, never insert. */
export const STYLES = {
  farm: { fr: 'Ferme', en: 'Farmhouse' },
  salvage: { fr: 'Récupération', en: 'Salvage' },
  works: { fr: 'Atelier', en: 'Works' },
  parlour: { fr: 'Salon d’avant', en: 'Parlour' },
  shore: { fr: 'Bord de mer', en: 'Shore' },
  lodge: { fr: 'Refuge', en: 'Lodge' },
  signals: { fr: 'Transmissions', en: 'Signals' },
  glasshouse: { fr: 'Serre', en: 'Glasshouse' },
} as const satisfies Record<string, Localized>;
export type Style = keyof typeof STYLES;

export const FURNITURE: Record<Style, readonly Row[]> = {
  farm: [
    ['box-bed', 'Lit clos', 'Box bed', 'Deux portes à tirer sur la nuit. L’hiver reste de l’autre côté.', 'Two doors to pull across the night. Winter stays on the other side.', 2, { plank: 12, 'linen-cloth': 2, hay: 8, nails: 8 }, { use: 'sleep', long: true }],
    ['milking-stool', 'Tabouret de traite', 'Milking stool', 'Trois pieds : il ne boite jamais, même sur la terre battue.', 'Three legs: it never rocks, even on a dirt floor.', 1, { plank: 2, stick: 3 }, { use: 'sit' }],
    ['farm-settle', 'Banc-coffre', 'Settle', 'On s’assied sur les couvertures d’hiver. C’est un bon secret.', 'You are sitting on the winter blankets. It is a good secret.', 1, { plank: 8, nails: 6 }, { use: 'sit', long: true, slots: 8 }],
    ['trestle-table', 'Table de ferme', 'Farm table', 'Huit entailles sur le bord, une par moisson.', 'Eight notches on the edge, one for each harvest.', 1, { plank: 10, cord: 2 }, { use: 'store', long: true, table: true, slots: 6 }],
    ['writing-slope', 'Écritoire', 'Writing slope', 'L’encre a gelé une fois. La lettre commence deux fois.', 'The ink froze once. The letter begins twice.', 1, { plank: 5, paper: 2, leather: 1 }, { use: 'write' }],
    ['paraffin-lamp', 'Lampe à pétrole', 'Paraffin lamp', 'Montez la mèche : on voit la table. Encore : on voit les visages.', 'Turn up the wick and you see the table. A little more, and you see faces.', 2, { glass: 2, 'copper-wire': 2, tallow: 3 }, { use: 'light', light: 6 }],
    ['candle-wheel', 'Roue à bougies', 'Candle wheel', 'Une roue de charrette qui a fini de voyager.', 'A cart wheel that is done travelling.', 1, { wood: 4, candle: 4, cord: 2 }, { use: 'light', light: 7 }],
    ['plate-dresser', 'Vaisselier', 'Plate dresser', 'Six assiettes, aucune pareille. On se dispute la bleue.', 'Six plates, no two alike. Everyone wants the blue one.', 2, { plank: 12, nails: 8, clay: 4 }, { use: 'store', long: true, slots: 20 }],
    ['flour-hutch', 'Huche à pain', 'Dough trough', 'Ça sent la levure même vide.', 'It smells of yeast even when empty.', 1, { plank: 6, cord: 1 }, { use: 'store', slots: 12 }],
    ['masonry-stove', 'Poêle de masse', 'Masonry stove', 'Une flambée le matin, douze heures de dos au chaud.', 'One blaze in the morning, twelve hours of warm back.', 3, { brick: 14, mortar: 6, 'iron-ingot': 2 }, { use: 'heat', warmth: 20, light: 2, at: 'kiln' }],
    ['herb-rack', 'Séchoir à herbes', 'Herb rack', 'La tête en bas, le thym oublie qu’il est coupé.', 'Hung upside down, thyme forgets it was cut.', 1, { stick: 6, cord: 3, 'healing-herbs': 2 }, { use: 'grow', yields: ['healing-herbs', 2, 20], at: 'hand' }],
    ['hurdy-gurdy', 'Vielle à roue', 'Hurdy-gurdy', 'Elle râle, puis elle chante. Comme les voisins.', 'It grumbles, then it sings. Much like the neighbours.', 2, { plank: 4, 'small-parts': 2, sinew: 3, resin: 1 }, { use: 'play' }],
    ['longcase-clock', 'Horloge comtoise', 'Longcase clock', 'Elle retarde de quatre minutes. Toute la maison aussi.', 'It runs four minutes slow. So does the whole house.', 3, { plank: 8, gear: 4, glass: 1, 'lead-ingot': 1 }, { use: 'play' }],
    ['peg-rail', 'Patère', 'Peg rail', 'Un clou par personne. Il y en a un de trop, exprès.', 'One peg each. There is one too many, on purpose.', 1, { plank: 2, stick: 4 }, { use: 'store', wall: true, slots: 4, at: 'hand' }],
    ['stitched-sampler', 'Abécédaire brodé', 'Stitched sampler', 'Le Q est à l’envers. Personne ne l’a jamais repris.', 'The Q is back to front. Nobody ever put it right.', 1, { 'linen-cloth': 1, thread: 3, stick: 2 }, { use: 'display', wall: true, at: 'sewing-table' }],
    ['rag-rug', 'Tapis de lirette', 'Rag rug', 'Trois chemises, un rideau, la robe de quelqu’un.', 'Three shirts, a curtain, somebody’s dress.', 1, { rag: 10, thread: 2 }, { use: 'display', long: true, rug: true, at: 'sewing-table' }],
  ],
  salvage: [
    ['pallet-bed', 'Lit de palettes', 'Pallet bed', 'FRAGILE, dit le côté. HAUT, dit l’autre.', 'FRAGILE, says one side. THIS WAY UP, says the other.', 1, { plank: 6, rag: 6 }, { use: 'sleep', long: true, at: 'hand' }],
    ['tyre-pouf', 'Pouf en pneu', 'Tyre pouf', 'Quarante mille kilomètres, puis ici.', 'Forty thousand kilometres, then here.', 1, { 'old-tyre': 1, rag: 2, cord: 2 }, { use: 'sit', at: 'hand' }],
    ['back-seat', 'Banquette arrière', 'Back seat', 'Les ceintures marchent encore. Les enfants s’attachent pour jouer.', 'The belts still work. Children buckle up to play.', 2, { 'scrap-iron': 4, rag: 6, spring: 4 }, { use: 'sit', long: true }],
    ['cable-drum-table', 'Table touret', 'Cable drum table', 'Le câble est parti faire une antenne. Le touret est resté manger.', 'The cable left to become an antenna. The drum stayed for supper.', 1, { plank: 5, nails: 4, 'old-cable': 2 }, { use: 'store', table: true, slots: 4 }],
    ['door-desk', 'Bureau-porte', 'Door desk', 'La poignée sert à accrocher le casque. Chambre 12.', 'The handle holds the headphones. Room 12.', 1, { plank: 6, 'steel-tube': 2, paper: 1 }, { use: 'write', long: true }],
    ['bottle-lamp', 'Lampe bouteille', 'Bottle lamp', 'Un grand cru, paraît-il. Il éclaire mieux qu’il ne vieillissait.', 'A great vintage, they say. It gives better light than it aged.', 1, { 'broken-glass': 2, candle: 1, rag: 1 }, { use: 'light', light: 5, at: 'hand' }],
    ['headlight-lamp', 'Phare sur pied', 'Headlight lamp', 'Il cherche toujours la route.', 'It is still looking for the road.', 2, { 'scrap-iron': 2, lens: 1, 'old-cable': 2 }, { use: 'light', light: 8 }],
    ['crate-shelves', 'Étagère de caisses', 'Crate shelves', 'Oranges, oranges, citrons, pièces détachées.', 'Oranges, oranges, lemons, spare parts.', 1, { plank: 7, nails: 6 }, { use: 'store', slots: 18, at: 'hand' }],
    ['drum-cupboard', 'Bidon-armoire', 'Oil drum cupboard', 'Deux cents litres de ce que vous voulez, sauf de l’huile.', 'Two hundred litres of anything you like, except oil.', 2, { 'scrap-iron': 6, screws: 4 }, { use: 'store', slots: 14 }],
    ['drum-stove', 'Poêle bidon', 'Drum stove', 'Ne touchez pas l’étiquette. Ne touchez rien.', 'Do not touch the label. Do not touch any of it.', 1, { 'scrap-iron': 8, stone: 4 }, { use: 'heat', warmth: 14, light: 3, at: 'hand' }],
    ['boot-planter', 'Bottes plantées', 'Planted boots', 'Pointure 44. Les fraises aiment le 44.', 'Size ten. Berries like a size ten.', 1, { leather: 2, 'bone-glue': 1, berries: 2 }, { use: 'grow', yields: ['berries', 3, 24], at: 'hand' }],
    ['tin-guitar', 'Guitare bidon', 'Tin guitar', 'Trois cordes de frein. La quatrième freine encore.', 'Three brake cables for strings. The fourth is still a brake.', 1, { 'scrap-iron': 2, plank: 1, 'copper-wire': 3 }, { use: 'play' }],
    ['bottle-cap-draughts', 'Dames en capsules', 'Bottle-cap draughts', 'Les blondes contre les brunes.', 'Lagers against stouts.', 1, { plank: 2, 'plastic-scrap': 6 }, { use: 'play', at: 'hand' }],
    ['number-plates', 'Mur de plaques', 'Number plates', 'Neuf pays. Aucune n’est rentrée chez elle.', 'Nine countries. Not one of them got home.', 1, { 'scrap-iron': 3, nails: 4 }, { use: 'display', wall: true, at: 'hand' }],
    ['road-sign-shelf', 'Étagère « Cédez »', 'Give-way shelf', 'On y pose ce à quoi on tient. Les autres cèdent le passage.', 'You put what you care for on it. Everything else gives way.', 1, { 'scrap-iron': 3, 'steel-tube': 1 }, { use: 'display' }],
    ['tarp-rug', 'Tapis de bâche', 'Tarpaulin rug', 'On lit encore la moitié d’un nom de transporteur.', 'You can still read half the name of a haulier.', 1, { 'plastic-scrap': 8, cord: 3 }, { use: 'display', long: true, rug: true, at: 'hand' }],
  ],
  works: [
    ['bunk-bed', 'Lits superposés', 'Bunk bed', 'Celui du haut connaît le plafond par cœur.', 'Whoever sleeps on top knows the ceiling by heart.', 3, { 'steel-tube': 6, 'wool-cloth': 4, spring: 6, screws: 8 }, { use: 'sleep', long: true }],
    ['lab-stool', 'Tabouret à vis', 'Screw stool', 'Trois tours pour être à hauteur, un de plus pour rire.', 'Three turns to the right height, one more for fun.', 2, { 'steel-tube': 2, plank: 1, screws: 4 }, { use: 'sit' }],
    ['locker-bench', 'Banc de vestiaire', 'Changing bench', 'On y laisse ses bottes et la journée.', 'Where you leave your boots, and the day.', 2, { plank: 5, 'steel-tube': 2, screws: 4 }, { use: 'sit', long: true }],
    ['canteen-table', 'Table de cantine', 'Canteen table', 'Inoxydable. Les conversations aussi.', 'Stainless. So is the talk.', 2, { 'iron-ingot': 4, 'steel-tube': 3, screws: 6 }, { use: 'store', long: true, table: true, slots: 8 }],
    ['drafting-table', 'Table à dessin', 'Drafting table', 'Le pont est dessiné. Il ne manque que la rivière.', 'The bridge is drawn. All it lacks is the river.', 2, { plank: 6, 'steel-tube': 2, screws: 4, paper: 3 }, { use: 'write', long: true }],
    ['cage-lamp', 'Baladeuse', 'Cage lamp', 'Elle a vu le dessous de tout.', 'It has seen the underside of everything.', 2, { 'iron-ingot': 1, glass: 1, 'copper-wire': 3 }, { use: 'light', light: 6 }],
    ['tripod-lamp', 'Lampe trépied', 'Tripod lamp', 'Conçue pour les chantiers de nuit. Douce, si on la tourne vers le mur.', 'Made for night shifts. Gentle, once you turn it to the wall.', 3, { 'steel-tube': 3, lens: 1, 'copper-wire': 4, 'aluminium-ingot': 1 }, { use: 'light', light: 9 }],
    ['roller-cabinet', 'Servante d’atelier', 'Tool trolley', 'Chaque clé a son ombre peinte. La dix est en voyage.', 'Every spanner has its painted outline. The ten is travelling.', 3, { 'steel-ingot': 3, bearing: 2, screws: 8 }, { use: 'store', slots: 24 }],
    ['bolt-pigeonholes', 'Casier à boulons', 'Bolt pigeonholes', 'Quarante cases, quarante et une sortes de boulons.', 'Forty holes, forty-one kinds of bolt.', 2, { plank: 6, 'iron-ingot': 2, nails: 8 }, { use: 'store', slots: 20 }],
    ['cast-radiator', 'Radiateur de fonte', 'Cast radiator', 'Il claque deux fois avant de chauffer. Ne répondez pas.', 'It knocks twice before it warms. Do not answer.', 3, { 'iron-ingot': 10, 'copper-ingot': 1 }, { use: 'heat', warmth: 16, at: 'forge' }],
    ['pipe-garden', 'Jardin de tuyaux', 'Pipe garden', 'Des poireaux dans du PVC. Ils ne se plaignent pas.', 'Leeks in drainpipes. They have not complained.', 3, { 'plastic-scrap': 12, 'electric-motor': 1, leek: 2 }, { use: 'grow', yields: ['leek', 2, 24] }],
    ['coin-jukebox', 'Juke-box', 'Jukebox', 'B7 joue D4. C’est mieux que D4.', 'B7 plays D4. It is better than D4.', 4, { speaker: 2, 'small-parts': 6, glass: 4, plank: 8, 'copper-wire': 8 }, { use: 'play', light: 3, at: 'electronics-bench' }],
    ['table-football', 'Baby-foot', 'Table football', 'Le gardien rouge n’a plus de tête, et prend moins de buts.', 'The red keeper lost his head and lets in fewer goals.', 3, { plank: 8, 'steel-tube': 4, bearing: 2 }, { use: 'play', long: true }],
    ['framed-blueprint', 'Plan encadré', 'Framed blueprint', 'La centrale, telle qu’elle devait être.', 'The power station, as it was meant to be.', 1, { paper: 4, glass: 1, 'woad-dye': 1, plank: 1 }, { use: 'display', wall: true }],
    ['gear-plinth', 'Socle d’engrenage', 'Gear plinth', 'Une roue de quatre-vingts dents. Il en reste soixante-dix-neuf.', 'An eighty-tooth wheel. Seventy-nine are left.', 2, { gear: 2, 'iron-ingot': 2 }, { use: 'display', at: 'forge' }],
    ['rubber-mat', 'Tapis de caoutchouc', 'Rubber mat', 'Les pieds au sec, et la foudre ailleurs.', 'Dry feet, and lightning somewhere else.', 2, { 'rubber-sheet': 3 }, { use: 'display', long: true, rug: true }],
  ],
  parlour: [
    ['canopy-bed', 'Lit à baldaquin', 'Canopy bed', 'On a gardé les rideaux pour les courants d’air et les secrets.', 'The curtains stayed, for draughts and for secrets.', 4, { plank: 16, 'wool-cloth': 8, 'linen-cloth': 6, 'madder-dye': 2 }, { use: 'sleep', long: true }],
    ['wing-chair', 'Fauteuil à oreilles', 'Wing chair', 'Il coupe le vent et les conversations de gauche.', 'It keeps off the wind, and any talk from the left.', 3, { plank: 6, leather: 4, 'wool-cloth': 2, spring: 2 }, { use: 'sit' }],
    ['button-sofa', 'Canapé capitonné', 'Buttoned sofa', 'Il manque un bouton. Il est sûrement dedans.', 'One button is missing. It is surely inside.', 4, { plank: 8, leather: 8, 'wool-cloth': 4, spring: 6 }, { use: 'sit', long: true }],
    ['dining-table', 'Table à rallonges', 'Extending table', 'La rallonge est sous l’escalier. On l’a sortie deux fois.', 'The extra leaf is under the stairs. It came out twice.', 3, { plank: 14, 'bone-glue': 2, 'linen-cloth': 2 }, { use: 'store', long: true, table: true, slots: 8 }],
    ['roll-top-desk', 'Secrétaire à rideau', 'Roll-top desk', 'Un tiroir secret. Dedans, la clé d’un autre meuble.', 'One secret drawer. In it, the key to some other desk.', 4, { plank: 14, 'small-parts': 2, 'bone-glue': 2, paper: 4 }, { use: 'write', long: true, slots: 6 }],
    ['bankers-lamp', 'Lampe de banquier', 'Banker’s lamp', 'L’abat-jour vert repose les yeux et les comptes.', 'The green shade rests the eyes, and the accounts.', 3, { 'copper-ingot': 2, glass: 2, 'verdigris-dye': 1, 'copper-wire': 2 }, { use: 'light', light: 6 }],
    ['candelabra', 'Chandelier', 'Candelabra', 'Cinq branches. On en allume trois, cinq les jours de visite.', 'Five arms. Three lit as a rule, five when there are guests.', 3, { 'bronze-ingot': 2, candle: 5 }, { use: 'light', light: 8, at: 'forge' }],
    ['glazed-bookcase', 'Bibliothèque vitrée', 'Glazed bookcase', 'Volumes un à onze. Le douze explique tout.', 'Volumes one to eleven. Twelve explains everything.', 3, { plank: 12, glass: 4, paper: 8 }, { use: 'store', long: true, slots: 30 }],
    ['linen-chest', 'Commode', 'Chest of drawers', 'Le deuxième tiroir sent la lavande, le troisième refuse.', 'The second drawer smells of lavender; the third refuses.', 2, { plank: 10, nails: 6, 'copper-ingot': 1 }, { use: 'store', slots: 22 }],
    ['marble-hearth', 'Cheminée de marbre', 'Marble hearth', 'Le manteau porte trois photos tournées vers le mur.', 'On the mantel, three photographs face the wall.', 4, { limestone: 20, mortar: 8, brick: 8, 'steel-ingot': 1 }, { use: 'heat', long: true, warmth: 22, light: 5 }],
    ['potted-apple', 'Pommier en pot', 'Potted apple tree', 'Six pommes l’an, un mètre vingt, beaucoup d’orgueil.', 'Six apples a year, four feet tall, and very proud.', 3, { clay: 6, apple: 2, plank: 4 }, { use: 'grow', yields: ['apple', 2, 36] }],
    ['upright-piano', 'Piano droit', 'Upright piano', 'Le la grave est un fantôme : on l’entend le lendemain.', 'The low A is a ghost: you hear it the day after.', 4, { plank: 16, 'steel-ingot': 3, 'wool-cloth': 2, 'copper-wire': 10, bone: 8 }, { use: 'play', long: true }],
    ['chess-table', 'Table d’échecs', 'Chess table', 'La partie en cours a dix-neuf ans. Aux blancs de jouer.', 'The game on it is nineteen years old. White to move.', 2, { plank: 5, bone: 6, 'iron-black-dye': 1 }, { use: 'play' }],
    ['oil-portrait', 'Portrait à l’huile', 'Oil portrait', 'Personne ne sait qui c’est. Il a l’air de vous connaître.', 'Nobody knows who it is. He seems to know you.', 2, { 'linen-cloth': 1, 'madder-dye': 1, 'ochre-dye': 1, plank: 2 }, { use: 'display', wall: true }],
    ['curio-cabinet', 'Vitrine', 'Curio cabinet', 'Derrière la vitre, tout devient une preuve.', 'Behind glass, anything becomes evidence.', 3, { plank: 6, glass: 5, 'copper-ingot': 1 }, { use: 'display', light: 2 }],
    ['knotted-carpet', 'Tapis noué', 'Knotted carpet', 'Un nœud est faux, exprès : rien n’est parfait.', 'One knot is wrong on purpose: nothing should be perfect.', 4, { 'wool-cloth': 8, thread: 6, 'madder-dye': 2, 'woad-dye': 2 }, { use: 'display', long: true, rug: true, at: 'sewing-table' }],
  ],
  shore: [
    ['net-hammock', 'Hamac de filet', 'Net hammock', 'On dort en forme de poisson.', 'You sleep in the shape of a fish.', 1, { rope: 3, cord: 6, wood: 4 }, { use: 'sleep', long: true, at: 'hand' }],
    ['deck-chair', 'Chaise longue', 'Deck chair', 'Il n’existe pas de bonne façon de l’ouvrir.', 'There is no right way to open it.', 1, { plank: 3, 'linen-cloth': 2, nails: 4 }, { use: 'sit' }],
    ['rowboat-bench', 'Banc barque', 'Rowboat bench', 'L’Hirondelle, 1974. Elle ne prend plus l’eau, ni la mer.', 'The Swallow, 1974. She takes on no water now, nor puts to sea.', 2, { plank: 9, resin: 3, nails: 6 }, { use: 'sit', long: true }],
    ['driftwood-table', 'Table de bois flotté', 'Driftwood table', 'Chaque planche vient d’un autre naufrage.', 'Every board is from a different wreck.', 1, { wood: 8, cord: 4 }, { use: 'store', long: true, table: true, slots: 6 }],
    ['chart-table', 'Table à cartes', 'Chart table', 'Le crayon a roulé vers le nord. On le remonte.', 'The pencil has rolled north again.', 2, { plank: 8, paper: 4, glass: 1 }, { use: 'write', long: true, slots: 4 }],
    ['storm-lantern', 'Lampe tempête', 'Storm lantern', 'Faite pour le pont. Le salon la repose.', 'Made for a deck. It finds the parlour restful.', 2, { 'iron-ingot': 1, glass: 2, tallow: 2 }, { use: 'light', light: 6 }],
    ['fresnel-lamp', 'Petite lentille de phare', 'Little lighthouse lens', 'Elle tourne lentement le mur de la chambre.', 'It turns the bedroom wall, slowly.', 4, { lens: 4, glass: 4, bearing: 1, 'copper-ingot': 2 }, { use: 'light', light: 10 }],
    ['creel-shelves', 'Étagère de casiers', 'Lobster pot shelves', 'Ça sent la marée basse les jours de pluie.', 'On wet days it smells of low tide.', 1, { stick: 10, cord: 6, plank: 2 }, { use: 'store', slots: 14, at: 'hand' }],
    ['sea-chest', 'Coffre de marin', 'Sea chest', 'Les poignées de corde sont des nœuds de quelqu’un de patient.', 'The rope handles were knotted by someone patient.', 2, { plank: 8, 'iron-ingot': 2, rope: 1 }, { use: 'store', slots: 26 }],
    ['galley-stove', 'Poêle de bord', 'Galley stove', 'Une rambarde, pour que la soupe ne parte pas en mer.', 'With a rail, so that the soup does not go to sea.', 2, { 'iron-ingot': 6, 'copper-ingot': 1, brick: 2 }, { use: 'heat', warmth: 15, light: 2, at: 'forge' }],
    ['kelp-tank', 'Bac à algues', 'Kelp tank', 'Le crabe n’était pas prévu. Il s’appelle Gérard.', 'The crab was not planned. His name is Gerald.', 2, { glass: 6, plank: 3, seaweed: 3, salt: 2 }, { use: 'grow', yields: ['seaweed', 3, 20] }],
    ['squeeze-box', 'Accordéon', 'Squeezebox', 'Il respire tout seul quand la porte claque.', 'It breathes by itself when the door slams.', 3, { leather: 3, 'small-parts': 3, bone: 4, plank: 2 }, { use: 'play' }],
    ['rope-quoits', 'Jeu d’anneaux', 'Rope quoits', 'Le record est gravé. Il est contesté.', 'The record is carved in the base. It is disputed.', 1, { rope: 2, plank: 2, stick: 2 }, { use: 'play', at: 'hand' }],
    ['knot-board', 'Tableau de nœuds', 'Knot board', 'Douze nœuds, onze noms. Le dernier tient quand même.', 'Twelve knots, eleven names. The last one holds all the same.', 1, { rope: 2, cord: 3, plank: 2 }, { use: 'display', wall: true, at: 'hand' }],
    ['ship-in-bottle', 'Bateau en bouteille', 'Ship in a bottle', 'Le seul trois-mâts en état de naviguer.', 'The only three-master still seaworthy.', 2, { glass: 2, stick: 2, 'linen-cloth': 1, 'bone-glue': 1 }, { use: 'display' }],
    ['sailcloth-rug', 'Tapis de voile', 'Sailcloth rug', 'Un grand numéro dessus : elle a couru.', 'There is a big number on it: it used to race.', 1, { 'linen-cloth': 4, 'woad-dye': 1, thread: 3 }, { use: 'display', long: true, rug: true, at: 'sewing-table' }],
  ],
  lodge: [
    ['log-bed', 'Lit de rondins', 'Log bed', 'L’écorce est restée. Les rêves ont des branches.', 'The bark was left on. Dreams there have branches.', 1, { wood: 12, hay: 6, feather: 6 }, { use: 'sleep', long: true }],
    ['stump-stool', 'Billot', 'Stump stool', 'Cent douze cernes. On a arrêté de compter à sa naissance.', 'A hundred and twelve rings. We stopped at the year she was born.', 1, { wood: 4 }, { use: 'sit', at: 'hand' }],
    ['fur-bench', 'Banquette de peaux', 'Fur bench', 'Le chien pense qu’elle est à lui. Il a raison.', 'The dog thinks it is his. He is right.', 2, { wood: 6, leather: 3, 'raw-wool': 4 }, { use: 'sit', long: true }],
    ['slab-table', 'Table d’une seule planche', 'Slab table', 'Un orme entier moins la moitié.', 'A whole elm, less half.', 2, { wood: 14, resin: 2 }, { use: 'store', long: true, table: true, slots: 8 }],
    ['birch-desk', 'Pupitre de bouleau', 'Birch desk', 'On écrit aussi sur l’écorce, quand le papier manque.', 'You can write on the bark too, when there is no paper.', 1, { wood: 6, paper: 1, 'bone-glue': 1 }, { use: 'write' }],
    ['antler-lamp', 'Lampe de bois de cerf', 'Antler lamp', 'Ramassés au printemps, tombés tout seuls.', 'Gathered in spring, shed in their own time.', 2, { bone: 6, candle: 3, cord: 1 }, { use: 'light', light: 7 }],
    ['bark-lantern', 'Lanterne d’écorce', 'Bark lantern', 'La lumière a la couleur du miel et l’odeur du goudron.', 'Its light is the colour of honey and smells of tar.', 1, { wood: 2, resin: 2, candle: 1 }, { use: 'light', light: 5, at: 'hand' }],
    ['log-store', 'Bûcher', 'Log store', 'Trois hivers de haut. On se sent riche.', 'Three winters high. It makes you feel rich.', 1, { wood: 6, stick: 4 }, { use: 'store', slots: 16, at: 'hand' }],
    ['snowshoe-rack', 'Râtelier à raquettes', 'Snowshoe rack', 'Quatre paires, et l’empreinte d’une cinquième.', 'Four pairs, and the outline of a fifth.', 2, { wood: 6, leather: 2, cord: 3 }, { use: 'store', slots: 18 }],
    ['stone-fireplace', 'Âtre de pierre', 'Stone fireplace', 'On s’y est tenu à onze, un soir de neige.', 'Eleven of us stood in front of it once, one snowy night.', 2, { stone: 24, mortar: 4, 'iron-ingot': 2 }, { use: 'heat', long: true, warmth: 20, light: 6, at: 'hand' }],
    ['mushroom-log', 'Bûche à champignons', 'Mushroom log', 'Gardez-la à l’ombre et dites-lui bonjour.', 'Keep it in the dark, and say good morning.', 1, { wood: 3, mushroom: 3 }, { use: 'grow', yields: ['mushroom', 3, 22], at: 'hand' }],
    ['box-zither', 'Épinette', 'Box zither', 'Une vallée, une corde. Il y a cinq vallées.', 'One string for each valley. There are five valleys.', 2, { plank: 4, 'copper-wire': 5, resin: 1 }, { use: 'play' }],
    ['skittles', 'Quilles', 'Skittles', 'La neuvième penche. Elle gagne souvent.', 'The ninth one leans. It often wins.', 1, { wood: 5 }, { use: 'play', at: 'hand' }],
    ['trophy-shield', 'Écusson de chasse', 'Trophy shield', 'Il attend quelque chose d’assez gros pour mentir.', 'It is waiting for something big enough to lie about.', 2, { plank: 3, 'iron-ingot': 1, leather: 1 }, { use: 'display', wall: true }],
    ['carved-bear', 'Ours sculpté', 'Carved bear', 'À la tronçonneuse, d’après un souvenir pressé.', 'Done with a chainsaw, from a hurried memory.', 2, { wood: 10, resin: 1 }, { use: 'display' }],
    ['hide-rug', 'Peau de bête', 'Hide rug', 'Les pieds nus la trouvent toujours dans le noir.', 'Bare feet always find it in the dark.', 1, { leather: 4, 'raw-wool': 4 }, { use: 'display', long: true, rug: true, at: 'hand' }],
  ],
  signals: [
    ['camp-cot', 'Lit de camp', 'Camp cot', 'À trois pas du récepteur. Réglementaire.', 'Three steps from the receiver. Regulation distance.', 2, { 'steel-tube': 3, 'linen-cloth': 3, 'wool-cloth': 1 }, { use: 'sleep', long: true }],
    ['operator-chair', 'Fauteuil d’opérateur', 'Operator’s chair', 'Il roule jusqu’au deuxième poste sans qu’on se lève.', 'It rolls to the second set without your getting up.', 3, { 'steel-tube': 2, leather: 3, bearing: 4 }, { use: 'sit' }],
    ['switchboard-bench', 'Banquette du standard', 'Switchboard bench', 'Elles étaient quatre, et connaissaient tout le monde.', 'There were four of them, and they knew everybody.', 2, { plank: 6, leather: 3, nails: 8 }, { use: 'sit', long: true }],
    ['plotting-table', 'Table des relèvements', 'Plotting table', 'Deux ficelles se croisent : quelqu’un est là.', 'Two threads cross: somebody is there.', 3, { plank: 8, glass: 3, 'steel-tube': 2, paper: 4 }, { use: 'store', long: true, table: true, slots: 6 }],
    ['radio-desk', 'Bureau radio', 'Radio desk', 'Le cœur de la maison : le poste, le carnet, et la chaise tournée vers la porte.', 'The heart of the house: the set, the log, and a chair turned to the door.', 3, { 'vhf-manpack': 1, plank: 10, 'steel-tube': 2, 'copper-wire': 6, paper: 4 }, { use: 'radio', long: true, slots: 8, light: 2, drawW: 6, radio: SET, at: 'electronics-bench' }],
    ['valve-lamp', 'Lampe à lampes', 'Valve lamp', 'Trois tubes morts pour la musique, vivants pour la lumière.', 'Three valves, dead to music, still good for light.', 3, { 'vacuum-tube': 3, 'copper-wire': 3, plank: 1 }, { use: 'light', light: 5, at: 'electronics-bench' }],
    ['aldis-lamp', 'Lampe de signaux', 'Signal lamp', 'Un volet, un point, un trait. Le voisin d’en face répond.', 'A shutter, a dot, a dash. Across the way, someone answers.', 3, { 'steel-tube': 2, lens: 2, 'iron-ingot': 2, 'copper-wire': 2 }, { use: 'light', light: 9 }],
    ['component-drawers', 'Tiroirs à composants', 'Component drawers', '« Résistances », « condensateurs », « ne sait pas ».', '“Resistors”, “capacitors”, “no idea”.', 2, { plank: 6, 'small-parts': 2, paper: 2 }, { use: 'store', slots: 24 }],
    ['logbook-shelves', 'Étagère des carnets', 'Logbook shelves', 'Trente ans d’appels, classés par qualité de silence.', 'Thirty years of calls, filed by quality of silence.', 2, { plank: 8, paper: 10, nails: 4 }, { use: 'store', slots: 20 }],
    ['valve-heater', 'Radiateur à résistances', 'Coil heater', 'Il brouille les ondes moyennes et réchauffe les pieds.', 'It ruins medium wave, and warms your feet.', 3, { 'copper-wire': 10, 'aluminium-ingot': 2, 'power-cable': 1 }, { use: 'heat', warmth: 14, drawW: 300, at: 'electronics-bench' }],
    ['battery-garden', 'Jardin en bacs d’accu', 'Battery-box garden', 'Douze éléments, douze pieds de menthe.', 'Twelve cells, twelve sprigs of mint.', 2, { 'dead-car-battery': 1, 'healing-herbs': 2, 'plastic-scrap': 2 }, { use: 'grow', yields: ['healing-herbs', 2, 20], at: 'hand' }],
    ['horn-gramophone', 'Gramophone', 'Horn gramophone', 'Une seule face, et personne ne retourne le disque.', 'One side only, and nobody turns the record over.', 3, { 'copper-ingot': 3, spring: 2, 'small-parts': 2, plank: 4 }, { use: 'play' }],
    ['morse-trainer', 'Manipulateur d’étude', 'Morse trainer', 'Taa-ti-taa-ti. Le chat répond.', 'Dah-dit-dah-dit. The cat answers.', 2, { 'copper-ingot': 1, spring: 1, plank: 2, 'copper-wire': 2 }, { use: 'play' }],
    ['contact-board', 'Tableau des contacts', 'Contact board', 'Une carte par voix entendue. Il reste de la place.', 'A card for every voice you heard. There is room left.', 1, { plank: 3, cord: 4, nails: 6 }, { use: 'display', wall: true }],
    ['lit-globe', 'Globe lumineux', 'Lit globe', 'Une épingle par réponse.', 'One pin for every reply.', 3, { glass: 3, 'copper-wire': 3, paper: 3, 'woad-dye': 1 }, { use: 'display', light: 4 }],
    ['cable-mat', 'Natte de câbles', 'Cable mat', 'Tressée un soir sans propagation.', 'Woven on a night with no propagation.', 1, { 'old-cable': 8 }, { use: 'display', long: true, rug: true, at: 'hand' }],
  ],
  glasshouse: [
    ['wicker-daybed', 'Lit de jour en osier', 'Wicker daybed', 'Il craque quand on rêve fort.', 'It creaks when you dream hard.', 2, { stick: 14, 'linen-cloth': 3, feather: 6 }, { use: 'sleep', long: true }],
    ['peacock-chair', 'Fauteuil paon', 'Peacock chair', 'On s’y assied comme si on régnait sur les tomates.', 'You sit in it as if you ruled the tomatoes.', 2, { stick: 12, cord: 3 }, { use: 'sit' }],
    ['iron-garden-bench', 'Banc de jardin', 'Garden bench', 'Deux initiales dans la fonte, et une troisième ajoutée au clou.', 'Two initials cast in the iron, and a third scratched with a nail.', 2, { 'iron-ingot': 4, plank: 4, screws: 4 }, { use: 'sit', long: true, at: 'forge' }],
    ['mosaic-table', 'Table de mosaïque', 'Mosaic table', 'Toute la vaisselle cassée de la rue.', 'All the broken crockery of the street.', 2, { clay: 4, mortar: 2, 'iron-ingot': 2, 'broken-glass': 3 }, { use: 'store', table: true, slots: 4 }],
    ['potting-bench', 'Table de rempotage', 'Potting bench', 'On y écrit les dates de semis, et le reste.', 'You write the sowing dates there, and everything else.', 1, { plank: 8, clay: 3, paper: 1 }, { use: 'write', long: true, slots: 8 }],
    ['paper-lantern', 'Lampion', 'Paper lantern', 'Le vent le lit de travers.', 'The wind reads it sideways.', 1, { paper: 4, stick: 2, candle: 1 }, { use: 'light', light: 5, at: 'hand' }],
    ['glow-jars', 'Bocaux luisants', 'Glow jars', 'Des champignons qui font la veilleuse, et qui le savent.', 'Mushrooms that serve as a night light, and know it.', 2, { glass: 3, mushroom: 4, 'copper-wire': 1 }, { use: 'light', light: 4 }],
    ['plant-steps', 'Gradin à plantes', 'Plant steps', 'Les petites devant, comme sur la photo de classe.', 'Small ones at the front, as in a class photograph.', 1, { plank: 6, clay: 4, nails: 4 }, { use: 'store', slots: 12 }],
    ['seed-drawers', 'Grainetier', 'Seed drawers', 'Soixante tiroirs. L’un d’eux germe.', 'Sixty drawers. One of them is sprouting.', 2, { plank: 8, 'small-parts': 1, paper: 3 }, { use: 'store', slots: 24 }],
    ['clay-heater', 'Chaufferette de terre', 'Clay heater', 'Deux pots, trois bougies, une nuit de gel en moins.', 'Two pots, three candles, one frost the less.', 1, { clay: 6, candle: 2 }, { use: 'heat', warmth: 10, light: 2, at: 'kiln' }],
    ['raised-bed', 'Carré potager', 'Raised bed', 'Un mètre carré de décisions.', 'One square metre of decisions.', 1, { plank: 5, hay: 2, potato: 2 }, { use: 'grow', yields: ['potato', 3, 26], at: 'hand' }],
    ['wind-chime', 'Carillon', 'Wind chime', 'Il annonce les visites et les orages, sans préciser.', 'It announces guests and storms, without saying which.', 1, { 'steel-tube': 1, cord: 2, stick: 1 }, { use: 'play', at: 'hand' }],
    ['tea-set', 'Service à thé', 'Tea set', 'La quatrième tasse est pour qui passera.', 'The fourth cup is for whoever comes by.', 2, { clay: 5, 'herbal-tea': 1, plank: 2 }, { use: 'play', at: 'kiln' }],
    ['pressed-flowers', 'Herbier encadré', 'Pressed flowers', 'Une fleur par endroit où l’on a eu peur.', 'One flower for each place where you were afraid.', 1, { paper: 2, 'dye-plants': 3, glass: 1 }, { use: 'display', wall: true, at: 'hand' }],
    ['terrarium', 'Terrarium', 'Terrarium', 'Il pleut dedans le mardi.', 'It rains in there on Tuesdays.', 2, { glass: 5, 'plant-fibre': 4, 'quartz-sand': 2 }, { use: 'display' }],
    ['rush-mat', 'Natte de jonc', 'Rush mat', 'Elle garde la forme des après-midi.', 'It keeps the shape of afternoons.', 1, { reed: 10, cord: 2 }, { use: 'display', long: true, rug: true, at: 'hand' }],
  ],
};
