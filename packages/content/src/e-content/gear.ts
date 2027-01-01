import type { ArmorSetDef, DamageKind, ItemDef, Tier, ToolKind, WeaponDef } from '@bml/shared';
import { TOOL_SPEED, TOOL_USES } from './balance.ts';
import type { Craft, Row } from './rows.ts';

const tool = (kind: ToolKind, tier: Tier): Pick<ItemDef, 'tier' | 'tool'> => ({ tier, tool: { kind, speed: TOOL_SPEED[tier - 1]!, durability: TOOL_USES[tier - 1]! } });

export const TOOLS: Row[] = [
  [200, 'stone-axe', 'Hache de pierre', 'Stone axe', 'Elle ne coupe pas, elle insiste.', 'It does not cut, it insists.', tool('axe', 1), { in: { stick: 2, flint: 1, cord: 1 }, s: 12, skill: 'crafting' }],
  [201, 'iron-axe', 'Hache de fer', 'Iron axe', 'Le manche se change, puis la tête. C’est toujours la même hache.', 'You change the handle, then the head. It is still the same axe.', tool('axe', 2), { in: { stick: 2, 'iron-ingot': 2 }, s: 25, at: 'forge', skill: 'crafting' }],
  [202, 'steel-axe', 'Hache d’acier', 'Steel axe', 'Une pour l’arbre, une pour le fendre, une pour la soupe.', 'One blow for the tree, one to split it, one for the soup.', tool('axe', 3), { in: { stick: 2, 'steel-ingot': 2, leather: 1 }, s: 40, at: 'forge', skill: 'crafting' }],
  [203, 'electric-chainsaw', 'Tronçonneuse électrique', 'Electric chainsaw', 'Le voisin sait qu’il y a quelqu’un à la maison.', 'Now the neighbour knows you are home.', { ...tool('axe', 4), battery: { capacityWh: 200 } }, { in: { 'electric-motor': 1, gear: 2, 'steel-ingot': 3, 'lithium-pack': 1 }, s: 90, at: 'machine-shop', skill: 'crafting' }],
  [204, 'stone-pickaxe', 'Pioche de pierre', 'Stone pickaxe', 'De la pierre contre de la pierre. La plus têtue gagne.', 'Stone against stone. The more stubborn wins.', tool('pickaxe', 1), { in: { stick: 2, stone: 3, cord: 1 }, s: 12, skill: 'crafting' }],
  [205, 'iron-pickaxe', 'Pioche de fer', 'Iron pickaxe', 'Elle entame le quartz, là où la pierre rebondit.', 'It bites into quartz, where stone bounces off.', tool('pickaxe', 2), { in: { stick: 2, 'iron-ingot': 3 }, s: 30, at: 'forge', skill: 'crafting' }],
  [206, 'steel-pickaxe', 'Pioche d’acier', 'Steel pickaxe', 'Le dos fatigue avant elle.', 'Your back gives out before it does.', tool('pickaxe', 3), { in: { stick: 2, 'steel-ingot': 3, leather: 1 }, s: 45, at: 'forge', skill: 'crafting' }],
  [207, 'rock-drill', 'Perforateur', 'Rock drill', 'Les dents vibrent encore au souper.', 'Your teeth are still humming at supper.', { ...tool('pickaxe', 4), battery: { capacityWh: 250 } }, { in: { 'electric-motor': 1, gear: 3, 'steel-ingot': 4, 'lithium-pack': 1 }, s: 100, at: 'machine-shop', skill: 'crafting' }],
  [208, 'titanium-pickaxe', 'Pioche de titane', 'Titanium pickaxe', 'Aucun bruit de moteur, et la roche cède quand même.', 'No engine noise, and the rock gives way all the same.', tool('pickaxe', 5), { in: { 'titanium-plate': 2, 'composite-sheet': 1, leather: 1 }, s: 120, at: 'machine-shop', skill: 'crafting' }],
  [209, 'wooden-shovel', 'Pelle de bois', 'Wooden shovel', 'Pour l’argile et le sable. Évitez les racines.', 'For clay and sand. Avoid roots.', tool('shovel', 1), { in: { plank: 2, cord: 1 }, s: 10, skill: 'crafting' }],
  [210, 'iron-shovel', 'Pelle de fer', 'Iron shovel', 'Un trou propre est déjà la moitié d’un mât.', 'A clean hole is half a mast already.', tool('shovel', 2), { in: { stick: 2, 'iron-ingot': 2 }, s: 25, at: 'forge', skill: 'crafting' }],
  [211, 'steel-spade', 'Bêche d’acier', 'Steel spade', 'Elle retourne un jardin avant la pluie.', 'It turns a garden over before the rain.', tool('shovel', 3), { in: { stick: 2, 'steel-ingot': 2 }, s: 35, at: 'forge', skill: 'crafting' }],
  [212, 'flint-sickle', 'Faucille de silex', 'Flint sickle', 'Des éclats collés en arc. On moissonnait ainsi il y a huit mille ans.', 'Flakes glued in an arc. People reaped like this eight thousand years ago.', tool('sickle', 1), { in: { stick: 1, flint: 2, resin: 1 }, s: 15, skill: 'crafting' }],
  [213, 'iron-sickle', 'Faucille de fer', 'Iron sickle', 'Le geste va vers soi. Le genou, non.', 'You pull it towards you. Mind your knee.', tool('sickle', 2), { in: { stick: 1, 'iron-ingot': 1 }, s: 20, at: 'forge', skill: 'crafting' }],
  [214, 'scythe', 'Faux', 'Scythe', 'On la bat, on l’aiguise, et le pré se couche.', 'Hammer it, hone it, and the meadow lies down.', tool('sickle', 3), { in: { plank: 2, 'steel-ingot': 2 }, s: 35, at: 'forge', skill: 'crafting' }],
  [215, 'flint-knife', 'Couteau de silex', 'Flint knife', 'Il ouvre un câble, une lettre, un lapin.', 'It opens a cable, a letter, a rabbit.', tool('knife', 1), { in: { flint: 1, stick: 1, cord: 1 }, s: 8, skill: 'crafting' }],
  [216, 'iron-knife', 'Couteau de fer', 'Iron knife', 'Dans la poche droite, toujours.', 'In the right-hand pocket, always.', tool('knife', 2), { in: { 'iron-ingot': 1, stick: 1 }, s: 18, at: 'forge', skill: 'crafting' }],
  [217, 'lineman-knife', 'Couteau d’électricien', 'Electrician’s knife', 'La lame courbe dénude sans entamer le cuivre.', 'The curved blade strips the sheath and spares the copper.', tool('knife', 3), { in: { 'steel-ingot': 1, 'rubber-sheet': 1 }, s: 28, at: 'forge', skill: 'crafting' }],
  [218, 'multitool', 'Outil multifonction', 'Multitool', 'Onze outils dont sept tire-bouchons, disait son ancien propriétaire.', 'Eleven tools, seven of them corkscrews, its last owner used to say.', tool('knife', 4), { in: { 'titanium-scrap': 1, spring: 2, screws: 4 }, s: 60, at: 'machine-shop', skill: 'crafting' }],
  [219, 'stone-hammer', 'Marteau de pierre', 'Stone hammer', 'Un caillou qui a pris de la hauteur.', 'A pebble that has gone up in the world.', tool('hammer', 1), { in: { stone: 2, stick: 1, cord: 1 }, s: 10, skill: 'crafting' }],
  [220, 'iron-hammer', 'Marteau de fer', 'Iron hammer', 'Il monte une maison, il la répare aussi.', 'It puts up a house, and mends it too.', tool('hammer', 2), { in: { stick: 1, 'iron-ingot': 2 }, s: 22, at: 'forge', skill: 'crafting' }],
  [221, 'sledgehammer', 'Masse', 'Sledgehammer', 'Pour ce qui ne se visse pas.', 'For things that have no screws.', tool('hammer', 3), { in: { stick: 2, 'steel-ingot': 4 }, s: 40, at: 'forge', skill: 'crafting' }],
  [222, 'iron-wrench', 'Clé de fer', 'Iron wrench', 'Une seule taille, et c’est rarement la bonne.', 'One size, and seldom the right one.', tool('wrench', 2), { in: { 'iron-ingot': 2 }, s: 25, at: 'forge', skill: 'crafting' }],
  [223, 'spanner-set', 'Jeu de clés', 'Spanner set', 'Il manque la dix. Il manque toujours la dix.', 'The ten is missing. The ten is always missing.', tool('wrench', 3), { in: { 'steel-ingot': 3, rag: 2 }, s: 40, at: 'machine-shop', skill: 'crafting' }],
  [224, 'torque-wrench', 'Clé dynamométrique', 'Torque wrench', 'Un déclic, et l’on s’arrête. Peu de gens savent faire cela.', 'One click, and you stop. Few people can.', tool('wrench', 4), { in: { 'steel-ingot': 2, spring: 2, 'titanium-scrap': 1 }, s: 60, at: 'machine-shop', skill: 'crafting' }],
  [225, 'hazel-rod', 'Canne en noisetier', 'Hazel rod', 'Un bouchon, un fil, du temps.', 'A float, a line, some time.', tool('rod', 1), { in: { stick: 2, cord: 2, bone: 1 }, s: 12, skill: 'crafting' }],
  [226, 'glass-fibre-rod', 'Canne en fibre de verre', 'Glass fibre rod', 'Télescopique. Elle dépanne aussi comme mât d’antenne.', 'Telescopic. It also does for an antenna mast at a pinch.', tool('rod', 3), { in: { 'glass-fibre': 2, resin: 1, thread: 4 }, s: 40, at: 'workbench', skill: 'crafting' }],
  [227, 'wooden-bucket', 'Seau de bois', 'Wooden bucket', 'Il fuit jusqu’à ce que le bois gonfle. Ensuite, il ne fuit presque plus.', 'It leaks until the wood swells. After that it hardly leaks.', { ...tool('bucket', 1), tags: ['vessel'] }, { in: { plank: 3, cord: 1 }, s: 15, skill: 'crafting' }],
  [228, 'tin-bucket', 'Seau étamé', 'Tinned bucket', 'Il chante quand la pluie tombe dedans.', 'It sings when the rain falls in.', { ...tool('bucket', 2), tags: ['vessel'] }, { in: { 'iron-ingot': 1, 'tin-ingot': 1 }, s: 25, at: 'forge', skill: 'crafting' }],
  [229, 'torch', 'Torche', 'Torch', 'Vingt minutes de courage.', 'Twenty minutes of courage.', { ...tool('torch', 1), stack: 1 }, { in: { stick: 1, resin: 1, rag: 1 }, s: 6, skill: 'crafting' }],
  [230, 'oil-lantern', 'Lanterne à huile', 'Oil lantern', 'Elle éclaire aussi celui qui la porte.', 'It also lights up whoever carries it.', tool('torch', 2), { in: { glass: 2, 'copper-ingot': 1, rag: 1, tallow: 2 }, s: 30, at: 'workbench', skill: 'crafting' }],
  [231, 'headlamp', 'Lampe frontale', 'Headlamp', 'Les deux mains libres. On s’en souvient en haut du pylône.', 'Both hands free. You remember why at the top of the pylon.', { ...tool('torch', 3), battery: { capacityWh: 12 } }, { in: { lens: 1, 'lithium-cell': 1, 'small-parts': 1, 'plastic-scrap': 1 }, s: 35, at: 'electronics-bench', skill: 'electronics' }],
  [232, 'repair-kit', 'Trousse de réparation', 'Repair kit', 'Du fil, de la colle, trois vis, et un peu d’honneur sauvé.', 'Thread, glue, three screws, and some dignity restored.', { tags: ['repair'], stack: 20 }, { in: { cord: 1, 'bone-glue': 1, 'scrap-iron': 1 }, out: 5, s: 12, skill: 'crafting' }],
  [233, 'machine-kit', 'Trousse de mécanicien', 'Mechanic’s kit', 'Pour tout ce qui a un moteur, une lame ou un avis.', 'For anything with an engine, a blade or an opinion.', { tier: 3, tags: ['repair'], stack: 20 }, { in: { screws: 6, tallow: 1, 'rubber-sheet': 1, solder: 1 }, out: 2, s: 25, at: 'workbench', skill: 'crafting' }],
];

const melee = (tier: Tier, damage: number, kind: DamageKind, cooldownMs: number, range: number, arc: number, knockback: number): Pick<ItemDef, 'tier' | 'weapon'> => ({ tier, weapon: { damage, kind, cooldownMs, range, arc, knockback, durability: TOOL_USES[tier - 1]! } });
const shoots = (tier: Tier, damage: number, cooldownMs: number, range: number, ranged: WeaponDef['ranged'], kind: DamageKind = 'pierce'): Pick<ItemDef, 'tier' | 'weapon'> => ({ tier, weapon: { damage, kind, cooldownMs, range, durability: TOOL_USES[tier - 1]!, ranged: ranged! } });
const round = (type: string, damage: number, tier: Tier): Pick<ItemDef, 'tier' | 'ammo' | 'tags' | 'stack'> => ({ tier, ammo: { type, damage }, tags: ['ammo'], stack: 60 });

/** A shot deals the damage of the weapon plus that of what it throws. */
export const WEAPONS: Row[] = [
  [240, 'club', 'Gourdin', 'Club', 'Le premier argument venu.', 'The first argument to hand.', melee(1, 11, 'blunt', 900, 1.5, 40, 1), { in: { wood: 2, cord: 1 }, s: 8, skill: 'melee' }],
  [241, 'flint-spear', 'Lance de silex', 'Flint spear', 'Elle garde le sanglier à une longueur de bras de plus.', 'It keeps the boar one more arm’s length away.', melee(1, 14, 'pierce', 1100, 2.5, 14, 0.5), { in: { stick: 3, flint: 1, cord: 1 }, s: 12, skill: 'melee' }],
  [242, 'machete', 'Machette', 'Machete', 'Pour les ronces, d’abord.', 'For the brambles, first of all.', melee(2, 14, 'blade', 750, 1.6, 44, 0.3), { in: { 'iron-ingot': 2, leather: 1 }, s: 30, at: 'forge', skill: 'melee' }],
  [243, 'boar-spear', 'Épieu', 'Boar spear', 'La garde n’est pas là pour faire joli : il remonte le long du bois.', 'The crossbar is not for show: they climb the shaft.', melee(2, 20, 'pierce', 1100, 2.6, 14, 1), { in: { stick: 3, 'iron-ingot': 2, rope: 1 }, s: 35, at: 'forge', skill: 'melee' }],
  [244, 'rebar-mace', 'Masse en fer à béton', 'Rebar mace', 'Un bout de pont, avec du béton encore au bout.', 'A piece of bridge with the concrete still on it.', melee(3, 30, 'blunt', 1150, 1.6, 40, 2), { in: { 'scrap-iron': 4, 'steel-ingot': 1, mortar: 1 }, s: 40, at: 'forge', skill: 'melee' }],
  [245, 'sabre', 'Sabre', 'Sabre', 'Décroché d’une cheminée. Il n’avait jamais servi.', 'Taken down from a mantelpiece. It had never been used.', melee(3, 22, 'blade', 800, 1.8, 48, 0.4), { in: { 'steel-ingot': 3, leather: 1, 'bronze-ingot': 1 }, s: 60, at: 'forge', skill: 'melee' }],
  [246, 'shock-pole', 'Perche électrique', 'Shock pole', 'Elle servait au bétail. Les machines la détestent.', 'Made for cattle. Machines hate it.', { ...melee(4, 38, 'shock', 950, 2.4, 18, 0.5), battery: { capacityWh: 50 } }, { in: { 'composite-sheet': 1, transformer: 1, 'lithium-pack': 1, 'copper-ingot': 1 }, s: 70, at: 'electronics-bench', skill: 'melee' }],
  [247, 'titanium-halberd', 'Hallebarde de titane', 'Titanium halberd', 'Une forme très ancienne dans un métal très récent.', 'A very old shape in a very recent metal.', melee(5, 62, 'blade', 1050, 2.6, 40, 1.2), { in: { 'titanium-plate': 2, 'composite-sheet': 2 }, s: 120, at: 'machine-shop', skill: 'melee' }],
  [250, 'sling', 'Fronde', 'Sling', 'Les cailloux sont gratuits. L’adresse, non.', 'Pebbles are free. Aim is not.', shoots(1, 6, 1200, 12, { ammo: 'pebble', magazine: 1, reloadMs: 600, speed: 18, spread: 6 }, 'blunt'), { in: { 'plant-fibre': 2, cord: 2 }, s: 10, skill: 'ranged' }],
  [251, 'hunting-bow', 'Arc de chasse', 'Hunting bow', 'Il ne fait pas de bruit. C’est presque tout son mérite.', 'It makes no noise. That is most of its merit.', shoots(1, 9, 1400, 18, { ammo: 'arrow', magazine: 1, reloadMs: 300, speed: 24, spread: 4 }), { in: { stick: 2, sinew: 2, cord: 1 }, s: 25, skill: 'ranged' }],
  [252, 'crossbow', 'Arbalète', 'Crossbow', 'Lente à tendre. Ensuite, elle attend aussi longtemps que vous.', 'Slow to span. After that it waits as long as you do.', shoots(2, 24, 1800, 22, { ammo: 'bolt', magazine: 1, reloadMs: 800, speed: 30, spread: 3 }), { in: { plank: 2, spring: 2, 'iron-ingot': 2, sinew: 2 }, s: 45, at: 'workbench', skill: 'ranged' }],
  [253, 'air-rifle', 'Carabine à air', 'Air rifle', 'Vingt coups de pompe, un souffle, un lapin.', 'Twenty strokes of the pump, a breath, a rabbit.', shoots(3, 20, 1100, 24, { ammo: 'pellet', magazine: 5, reloadMs: 3000, speed: 36, spread: 2 }), { in: { 'steel-tube': 2, 'rubber-sheet': 1, spring: 1, plank: 1 }, s: 60, at: 'machine-shop', skill: 'ranged' }],
  [254, 'shotgun', 'Fusil de chasse', 'Shotgun', 'Tout le village l’entend. Réfléchissez avant.', 'The whole village hears it. Think first.', shoots(3, 6, 1400, 11, { ammo: 'shell', magazine: 2, reloadMs: 3200, speed: 32, spread: 12, pellets: 6 }), { in: { 'steel-tube': 2, spring: 2, plank: 2, screws: 4 }, s: 75, at: 'machine-shop', skill: 'ranged' }],
  [255, 'flare-pistol', 'Pistolet de détresse', 'Flare pistol', 'Il met le feu à ce qu’il touche, et prévient tout l’horizon.', 'It sets fire to what it hits, and tells the whole horizon.', shoots(3, 10, 1800, 16, { ammo: 'flare', magazine: 1, reloadMs: 1500, speed: 16, spread: 5 }, 'fire'), { in: { 'steel-tube': 1, spring: 1, 'plastic-scrap': 2 }, s: 40, at: 'machine-shop', skill: 'ranged' }],
  [256, 'bolt-rifle', 'Carabine à verrou', 'Bolt rifle', 'Un coup, une respiration, un coup.', 'One shot, one breath, one shot.', shoots(4, 46, 1700, 32, { ammo: 'rifle-round', magazine: 5, reloadMs: 3500, speed: 48, spread: 1 }), { in: { 'steel-tube': 2, gear: 2, spring: 2, lens: 1, 'composite-sheet': 1 }, s: 120, at: 'machine-shop', skill: 'ranged' }],
  [257, 'coil-gun', 'Lanceur à bobines', 'Coil gun', 'Ni poudre ni fumée : un claquement, et la batterie descend.', 'No powder, no smoke: a snap, and the battery drops.', { ...shoots(5, 62, 1500, 32, { ammo: 'slug', magazine: 8, reloadMs: 3000, speed: 60, spread: 1 }), battery: { capacityWh: 120 } }, { in: { 'enamelled-wire': 12, 'power-transistor': 2, 'lithium-pack': 2, 'titanium-plate': 1 }, s: 180, at: 'clean-hood', skill: 'ranged', plan: true }],
  [260, 'pebble', 'Galet rond', 'Round pebble', 'Choisi un par un au bord de l’eau.', 'Picked one by one at the water’s edge.', round('pebble', 5, 1), { in: { stone: 1 }, out: 6, s: 4, skill: 'ranged' }],
  [261, 'flint-arrow', 'Flèche de silex', 'Flint arrow', 'Une sur deux se retrouve. L’autre était la bonne.', 'You find every other one. The lost one was the good one.', round('arrow', 7, 1), { in: { stick: 1, flint: 1, fletching: 1 }, out: 6, s: 10, skill: 'ranged' }],
  [262, 'iron-arrow', 'Flèche de fer', 'Iron arrow', 'La pointe ressort droite, le plus souvent.', 'The head comes out straight, most of the time.', round('arrow', 13, 2), { in: { stick: 2, 'iron-ingot': 1, fletching: 2 }, out: 12, s: 20, at: 'forge', skill: 'ranged' }],
  [263, 'crossbow-bolt', 'Carreau', 'Crossbow bolt', 'Court, lourd, peu bavard.', 'Short, heavy, not talkative.', round('bolt', 14, 2), { in: { stick: 2, 'iron-ingot': 1, feather: 2 }, out: 12, s: 20, at: 'forge', skill: 'ranged' }],
  [264, 'lead-pellet', 'Plomb', 'Lead pellet', 'Ne les gardez pas entre les dents.', 'Do not hold them between your teeth.', round('pellet', 9, 3), { in: { 'lead-ingot': 1 }, out: 40, s: 15, at: 'loading-bench', skill: 'ranged' }],
  [265, 'shotgun-shell', 'Cartouche', 'Shotgun shell', 'Poudre, bourre de papier, grenaille. Dans cet ordre.', 'Powder, paper wad, shot. In that order.', round('shell', 2, 3), { in: { gunpowder: 2, paper: 1, 'lead-ingot': 1, 'plastic-scrap': 1 }, out: 8, s: 20, at: 'loading-bench', skill: 'ranged' }],
  [266, 'flare', 'Fusée de détresse', 'Flare', 'Huit secondes de plein jour, dans la couleur d’une braise.', 'Eight seconds of daylight, the colour of an ember.', round('flare', 45, 3), { in: { gunpowder: 2, paper: 1, 'aluminium-scrap': 1 }, out: 3, s: 20, at: 'loading-bench', skill: 'ranged' }],
  [267, 'rifle-round', 'Balle de carabine', 'Rifle round', 'L’étui se ramasse et se recharge.', 'Pick up the case and load it again.', round('rifle-round', 14, 4), { in: { gunpowder: 3, 'bronze-ingot': 1, 'lead-ingot': 1 }, out: 10, s: 30, at: 'loading-bench', skill: 'ranged' }],
  [268, 'steel-slug', 'Noyau d’acier', 'Steel slug', 'Un boulon bien tourné. Il part plus vite que le bruit.', 'A well turned bolt. It leaves faster than its noise.', round('slug', 22, 5), { in: { 'steel-ingot': 1 }, out: 12, s: 20, at: 'machine-shop', skill: 'ranged' }],
];

export const BAGS: Row[] = [
  [270, 'satchel', 'Besace', 'Satchel', 'Une poche de plus que les mains.', 'One more pocket than you have hands.', { bagSlots: 8 }, { in: { 'plant-fibre': 6, cord: 2 }, s: 20, skill: 'crafting' }],
  [271, 'rucksack', 'Sac à dos', 'Rucksack', 'Les choses lourdes en bas, le pain en haut.', 'Heavy things at the bottom, bread on top.', { tier: 2, bagSlots: 16 }, { in: { 'linen-cloth': 3, leather: 2, thread: 3 }, s: 45, at: 'sewing-table', skill: 'crafting' }],
  [272, 'frame-pack', 'Claie de portage', 'Frame pack', 'On y attache un mât, un veau, une armoire.', 'Strap a mast to it, a calf, a wardrobe.', { tier: 3, bagSlots: 24 }, { in: { 'aluminium-ingot': 2, oilcloth: 3, leather: 2, rope: 1 }, s: 60, at: 'sewing-table', skill: 'crafting' }],
  [273, 'expedition-pack', 'Sac d’expédition', 'Expedition pack', 'Trente kilos, et la sangle qu’il faut au bon endroit.', 'Thirty kilos, and the one strap that matters in the right place.', { tier: 4, bagSlots: 32 }, { in: { 'composite-sheet': 1, 'aramid-cloth': 3, oilcloth: 3, thread: 6 }, s: 90, at: 'sewing-table', skill: 'crafting' }],
];

/** Applying a dye sets `tint`; its index is the one lot F gives this key in its palette. */
export const DYES: Row[] = [
  [280, 'madder-dye', 'Teinture garance', 'Madder dye', 'Un brun rosé, tiré d’une racine.', 'A rosy brown, drawn from a root.', { tags: ['dye'] }, { in: { 'dye-plants': 3, salt: 1 }, out: 2, s: 20, at: 'campfire', tool: 'bucket', skill: 'crafting' }],
  [281, 'woad-dye', 'Teinture guède', 'Woad dye', 'L’étoffe sort jaune du bain, puis bleuit à l’air.', 'The cloth leaves the vat yellow, then turns blue in the air.', { tags: ['dye'] }, { in: { 'dye-plants': 3, quicklime: 1 }, out: 2, s: 25, at: 'campfire', tool: 'bucket', skill: 'crafting' }],
  [282, 'weld-dye', 'Teinture réséda', 'Weld dye', 'Le jaune des lampes et des cirés.', 'The yellow of lamps and raincoats.', { tags: ['dye'] }, { in: { 'dye-plants': 3, resin: 1 }, out: 2, s: 20, at: 'campfire', tool: 'bucket', skill: 'crafting' }],
  [283, 'bark-dye', 'Teinture brou', 'Bark dye', 'Les mains restent brunes jusqu’au dimanche.', 'Your hands stay brown until Sunday.', { tags: ['dye'] }, { in: { 'willow-bark': 3 }, out: 2, s: 20, at: 'campfire', skill: 'crafting' }],
  [284, 'iron-black-dye', 'Noir de fer', 'Iron black', 'Des clous oubliés dans du vinaigre d’écorce.', 'Nails forgotten in bark vinegar.', { tags: ['dye'] }, { in: { 'willow-bark': 2, 'scrap-iron': 1 }, out: 2, s: 25, at: 'campfire', skill: 'crafting' }],
  [285, 'lime-white-dye', 'Blanc de chaux', 'Lime white', 'Pour disparaître dans la neige, ou se marier.', 'To vanish in the snow, or to get married.', { tags: ['dye'] }, { in: { quicklime: 2 }, out: 2, s: 15, skill: 'crafting' }],
  [286, 'verdigris-dye', 'Vert-de-gris', 'Verdigris', 'La couleur des toits d’église et des vieux fils d’antenne.', 'The colour of church roofs and old antenna wire.', { tags: ['dye'] }, { in: { 'copper-wire': 1, salt: 1 }, out: 2, s: 25, skill: 'crafting' }],
  [287, 'ochre-dye', 'Ocre', 'Ochre', 'La plus vieille couleur du monde, et elle tient encore.', 'The oldest colour in the world, and it still holds.', { tags: ['dye'] }, { in: { clay: 2, 'iron-ore': 1 }, out: 2, s: 20, at: 'campfire', skill: 'crafting' }],
];

/** Sewn into a piece of armour, one each. `MODULE_EFFECTS` says what they add. */
export const MODULES: Row[] = [
  [290, 'fleece-lining', 'Doublure de laine', 'Fleece lining', 'Trois degrés de plus. On les sent tous les trois.', 'Three degrees more. You can feel each of them.', { tier: 2, tags: ['module'] }, { in: { 'wool-cloth': 1, thread: 2 }, s: 20, at: 'sewing-table', skill: 'crafting' }],
  [291, 'vent-panel', 'Panneau d’aération', 'Vent panel', 'Un filet là où l’on transpire.', 'Mesh where you sweat.', { tier: 2, tags: ['module'] }, { in: { 'linen-cloth': 1, thread: 2 }, s: 20, at: 'sewing-table', skill: 'crafting' }],
  [292, 'steel-insert', 'Plaque d’acier', 'Steel insert', 'Sur le cœur, pas dans la poche.', 'Over the heart, not in the pocket.', { tier: 3, tags: ['module'] }, { in: { 'steel-ingot': 1, leather: 1 }, s: 25, at: 'forge', skill: 'crafting' }],
  [293, 'rubber-lining', 'Doublure isolante', 'Insulating lining', 'Mille volts s’arrêtent à un millimètre de la peau.', 'A thousand volts stop a millimetre from the skin.', { tier: 3, tags: ['module'] }, { in: { 'rubber-sheet': 2, thread: 2 }, s: 25, at: 'sewing-table', skill: 'crafting' }],
  [294, 'aramid-insert', 'Insert d’aramide', 'Aramid insert', 'Il arrête ce qui vient vite.', 'It stops what comes fast.', { tier: 4, tags: ['module'] }, { in: { 'aramid-cloth': 2, thread: 4 }, s: 40, at: 'sewing-table', skill: 'crafting' }],
  [295, 'charcoal-filter', 'Filtre à charbon', 'Charcoal filter', 'L’air a un goût de cendre. C’est l’air qui est bon.', 'The air tastes of ash. That is the good air.', { tier: 3, tags: ['module'] }, { in: { charcoal: 2, rag: 1, 'plastic-scrap': 1 }, s: 20, at: 'workbench', skill: 'crafting' }],
  [296, 'heated-lining', 'Doublure chauffante', 'Heated lining', 'Du fil fin et une pile. L’hiver négocie.', 'Fine wire and a cell. Winter negotiates.', { tier: 4, tags: ['module'] }, { in: { 'enamelled-wire': 4, 'lithium-cell': 1, 'wool-cloth': 1 }, s: 45, at: 'sewing-table', skill: 'electronics' }],
];
export type ModuleEffect = { warmth?: number; resist?: Partial<Record<DamageKind, number>>; slots: ('head' | 'body' | 'hands' | 'legs' | 'feet')[] };
export const MODULE_EFFECTS: Record<string, ModuleEffect> = {
  'fleece-lining': { warmth: 3, slots: ['head', 'body', 'hands', 'legs', 'feet'] },
  'vent-panel': { warmth: -3, slots: ['head', 'body', 'legs'] },
  'steel-insert': { resist: { blunt: 0.04, blade: 0.05, pierce: 0.05 }, slots: ['body', 'legs'] },
  'rubber-lining': { resist: { shock: 0.1 }, slots: ['body', 'hands', 'feet'] },
  'aramid-insert': { resist: { pierce: 0.08, explosion: 0.08, fire: 0.05 }, slots: ['head', 'body', 'legs'] },
  'charcoal-filter': { resist: { poison: 0.15, suffocation: 0.1 }, slots: ['head'] },
  'heated-lining': { warmth: 6, slots: ['body', 'hands', 'feet'] },
};

const SLOTS = ['head', 'body', 'hands', 'legs', 'feet'] as const;
/** Share of the whole set that each piece brings, and what it takes of each material. */
const SHARE = [0.2, 0.35, 0.1, 0.25, 0.1] as const;

type Piece = readonly [key: string, fr: string, en: string, descFr: string, descEn: string];
type SetRow = {
  n: number;
  key: string;
  fr: string;
  en: string;
  tier: Tier;
  /** For the five pieces together, before the bonus. `warmth` in degrees: below zero it keeps cool. */
  total: { resist: Partial<Record<DamageKind, number>>; warmth: number; speed?: number };
  bonus: ArmorSetDef['bonus'];
  /** Materials of the whole set, shared by `spread`. */
  cloth: Record<string, number>;
  craft: Omit<Craft, 'in'>;
  pieces: readonly [Piece, Piece, Piece, Piece, Piece];
};

const SETS: SetRow[] = [
  { n: 0, key: 'reed', fr: 'Tenue de jonc', en: 'Reed outfit', tier: 1, total: { resist: { blunt: 0.08, heat: 0.2 }, warmth: -5 }, bonus: { resist: { heat: 0.1 } }, cloth: { reed: 24, cord: 6 }, craft: { s: 15, skill: 'crafting' }, pieces: [
    ['reed-hat', 'Chapeau de jonc', 'Reed hat', 'De l’ombre, partout où l’on va.', 'Shade, wherever you go.'],
    ['reed-cape', 'Cape de jonc', 'Reed cape', 'La pluie met dix minutes à comprendre.', 'It takes the rain ten minutes to work it out.'],
    ['reed-cuffs', 'Manchettes de jonc', 'Reed cuffs', 'Contre les ronces et les coups de soleil.', 'Against brambles and sunburn.'],
    ['reed-skirt', 'Pagne de jonc', 'Reed skirt', 'Il bruisse. Les lièvres le savent.', 'It rustles. Hares know.'],
    ['reed-sandals', 'Sandales de jonc', 'Reed sandals', 'Une paire par semaine, et toujours neuves.', 'A pair a week, and always new.'],
  ] },
  { n: 1, key: 'hide', fr: 'Tenue de peau', en: 'Hide outfit', tier: 1, total: { resist: { blunt: 0.1, blade: 0.12, pierce: 0.1, cold: 0.1 }, warmth: 6 }, bonus: { warmth: 1 }, cloth: { 'raw-hide': 10, sinew: 5 }, craft: { s: 20, skill: 'crafting' }, pieces: [
    ['hide-hood', 'Capuche de peau', 'Hide hood', 'On entend moins bien, on dort mieux.', 'You hear less, and sleep better.'],
    ['hide-jacket', 'Veste de peau', 'Hide jacket', 'Les chiens s’y intéressent beaucoup.', 'Dogs take a great interest in it.'],
    ['hide-mittens', 'Moufles de peau', 'Hide mittens', 'On ne règle pas un cristal avec. On garde ses doigts.', 'No good for tuning a crystal. Good for keeping your fingers.'],
    ['hide-leggings', 'Jambières de peau', 'Hide leggings', 'Poils dedans ou poils dehors : deux écoles.', 'Fur inside or fur outside: there are two schools.'],
    ['hide-boots', 'Bottes de peau', 'Hide boots', 'Bourrées de foin, elles passent l’hiver.', 'Stuffed with hay, they last the winter.'],
  ] },
  { n: 2, key: 'linen', fr: 'Tenue de lin', en: 'Linen outfit', tier: 2, total: { resist: { heat: 0.4 }, warmth: -9, speed: 0.04 }, bonus: { speed: 0.02, resist: { heat: 0.1 } }, cloth: { 'linen-cloth': 10, thread: 6 }, craft: { s: 25, at: 'sewing-table', skill: 'crafting' }, pieces: [
    ['linen-scarf', 'Chèche de lin', 'Linen scarf', 'Trois mètres de toile entre le sable et les dents.', 'Three metres of cloth between the sand and your teeth.'],
    ['linen-shirt', 'Chemise de lin', 'Linen shirt', 'Elle sèche avant que l’on ait trouvé l’ombre.', 'Dry before you have found the shade.'],
    ['linen-wraps', 'Bandes de lin', 'Linen hand wraps', 'Une échelle de mât brûle, en août.', 'A mast ladder burns in August.'],
    ['linen-trousers', 'Pantalon de lin', 'Linen trousers', 'Froissé pour toujours.', 'Creased for ever.'],
    ['canvas-shoes', 'Espadrilles', 'Rope-soled shoes', 'La semelle est une corde qui a changé de vie.', 'The sole is a rope that changed careers.'],
  ] },
  { n: 3, key: 'wool', fr: 'Tenue de laine', en: 'Wool outfit', tier: 2, total: { resist: { cold: 0.35, blunt: 0.08 }, warmth: 12 }, bonus: { warmth: 3 }, cloth: { 'wool-cloth': 10, thread: 6 }, craft: { s: 25, at: 'sewing-table', skill: 'crafting' }, pieces: [
    ['wool-cap', 'Bonnet de laine', 'Wool cap', 'Tricoté par quelqu’un qui pensait à quelqu’un.', 'Knitted by someone thinking of someone.'],
    ['wool-coat', 'Manteau de drap', 'Wool coat', 'Lourd sous la pluie, chaud quand même.', 'Heavy in the rain, and warm regardless.'],
    ['wool-gloves', 'Gants de laine', 'Wool gloves', 'Le bout des doigts est coupé : il faut bien tourner un bouton.', 'The fingertips are cut off: someone has to turn the knob.'],
    ['wool-trousers', 'Pantalon de drap', 'Wool trousers', 'Il gratte. On s’habitue, ou l’on a froid.', 'It itches. Get used to it, or be cold.'],
    ['felt-boots', 'Bottes de feutre', 'Felt boots', 'Dans la neige, on n’entend plus ses propres pas.', 'In the snow you cannot hear your own steps.'],
  ] },
  { n: 4, key: 'leather', fr: 'Tenue de cuir', en: 'Leather outfit', tier: 2, total: { resist: { blunt: 0.18, blade: 0.26, pierce: 0.2, bleed: 0.15 }, warmth: 3 }, bonus: { resist: { blade: 0.05 } }, cloth: { leather: 10, thread: 5 }, craft: { s: 30, at: 'sewing-table', skill: 'crafting' }, pieces: [
    ['leather-cap', 'Casque de cuir', 'Leather cap', 'D’un motard prudent.', 'From a careful motorcyclist.'],
    ['leather-vest', 'Gilet de cuir', 'Leather vest', 'Une entaille par histoire.', 'One cut per story.'],
    ['leather-gloves', 'Gants de cuir', 'Leather gloves', 'Ils ont pris la forme de vos mains, ou l’inverse.', 'They took the shape of your hands, or the other way round.'],
    ['leather-trousers', 'Pantalon de cuir', 'Leather trousers', 'Il grince à l’affût.', 'They creak when you lie in wait.'],
    ['leather-boots', 'Chaussures de cuir', 'Leather boots', 'Graissées le samedi, elles vous enterreront.', 'Grease them on Saturdays and they will outlive you.'],
  ] },
  { n: 5, key: 'scrap', fr: 'Armure de tôle', en: 'Scrap armour', tier: 3, total: { resist: { blunt: 0.42, blade: 0.42, pierce: 0.36, shock: -0.1 }, warmth: 0, speed: -0.08 }, bonus: { resist: { blunt: 0.06 } }, cloth: { 'steel-ingot': 8, leather: 4, nails: 20 }, craft: { s: 45, at: 'forge', skill: 'crafting' }, pieces: [
    ['scrap-helm', 'Heaume de tôle', 'Scrap helm', 'Un capot, deux fentes, un écho.', 'A car bonnet, two slits, an echo.'],
    ['scrap-plate', 'Plastron de tôle', 'Scrap breastplate', 'On lit encore la plaque d’immatriculation.', 'You can still read the number plate.'],
    ['scrap-gauntlets', 'Gantelets de tôle', 'Scrap gauntlets', 'Pour dire bonjour, prévenez.', 'Give warning before you shake hands.'],
    ['scrap-cuisses', 'Cuissards de tôle', 'Scrap leg plates', 'S’asseoir demande un plan.', 'Sitting down requires a plan.'],
    ['scrap-boots', 'Solerets de tôle', 'Scrap sabatons', 'La discrétion est restée à la casse.', 'Discretion stayed at the scrapyard.'],
  ] },
  { n: 6, key: 'lineman', fr: 'Tenue de monteur', en: 'Lineman outfit', tier: 3, total: { resist: { shock: 0.6, fall: 0.3, blunt: 0.2, fire: 0.15 }, warmth: 3 }, bonus: { resist: { shock: 0.15, fall: 0.1 } }, cloth: { 'rubber-sheet': 8, leather: 5, rope: 2 }, craft: { s: 40, at: 'sewing-table', skill: 'crafting' }, pieces: [
    ['lineman-helmet', 'Casque de monteur', 'Lineman helmet', 'Un nom est écrit dedans, au marqueur.', 'A name is written inside, in marker.'],
    ['lineman-harness', 'Harnais de monteur', 'Lineman harness', 'Deux longes. On n’en détache jamais deux.', 'Two lanyards. Never unclip both.'],
    ['lineman-gloves', 'Gants isolants', 'Insulating gloves', 'Gonflez-les avant de grimper : s’ils sifflent, redescendez.', 'Blow them up before you climb: if they hiss, come down.'],
    ['lineman-trousers', 'Pantalon de monteur', 'Lineman trousers', 'Une poche pour la clé, une pour la tartine.', 'One pocket for the spanner, one for the sandwich.'],
    ['lineman-boots', 'Bottes de monteur', 'Lineman boots', 'La semelle ne conduit rien, pas même l’humidité.', 'The sole conducts nothing, not even damp.'],
  ] },
  { n: 7, key: 'oilskin', fr: 'Ciré', en: 'Oilskins', tier: 3, total: { resist: { cold: 0.3, poison: 0.35, blunt: 0.12 }, warmth: 7 }, bonus: { buff: 'dry' }, cloth: { oilcloth: 10, 'rubber-sheet': 3, thread: 6 }, craft: { s: 35, at: 'sewing-table', skill: 'crafting' }, pieces: [
    ['sou-wester', 'Suroît', 'Sou’wester', 'Le bord arrière est plus long : la nuque vous remercie.', 'The brim is longer at the back: your neck says thank you.'],
    ['oilskin-coat', 'Manteau ciré', 'Oilskin coat', 'Jaune, pour qu’on vous retrouve.', 'Yellow, so that they can find you.'],
    ['oilskin-gloves', 'Gants cirés', 'Oilskin gloves', 'Ils sentent le port et la corde.', 'They smell of harbour and rope.'],
    ['waders', 'Cuissardes', 'Waders', 'Jusqu’à la taille, le marais ne compte pas.', 'Up to the waist, the marsh does not count.'],
    ['rubber-boots', 'Bottes de caoutchouc', 'Rubber boots', 'Celle de gauche fuit. Celle de gauche fuit toujours.', 'The left one leaks. The left one always leaks.'],
  ] },
  { n: 8, key: 'patrol', fr: 'Tenue de patrouille', en: 'Patrol outfit', tier: 4, total: { resist: { pierce: 0.52, blade: 0.4, explosion: 0.45, blunt: 0.3, fire: 0.3 }, warmth: 4 }, bonus: { resist: { pierce: 0.06 }, speed: 0.02 }, cloth: { 'aramid-cloth': 10, 'composite-sheet': 2, thread: 10 }, craft: { s: 60, at: 'sewing-table', skill: 'crafting' }, pieces: [
    ['patrol-helmet', 'Casque de patrouille', 'Patrol helmet', 'L’ancien insigne a été poncé.', 'The old badge has been sanded off.'],
    ['patrol-vest', 'Gilet pare-balles', 'Ballistic vest', 'Il n’arrête pas tout. Il arrête assez.', 'It does not stop everything. It stops enough.'],
    ['patrol-gloves', 'Gants coqués', 'Knuckled gloves', 'Assez fins pour tourner une page.', 'Thin enough to turn a page.'],
    ['patrol-trousers', 'Pantalon renforcé', 'Reinforced trousers', 'Genoux doublés : on passe beaucoup de temps à genoux.', 'Double knees: you spend a lot of time on them.'],
    ['patrol-boots', 'Bottes de patrouille', 'Patrol boots', 'Quarante kilomètres, puis quarante autres.', 'Forty kilometres, then forty more.'],
  ] },
  { n: 9, key: 'polar', fr: 'Tenue grand froid', en: 'Deep cold outfit', tier: 4, total: { resist: { cold: 0.7, blunt: 0.25, blade: 0.2 }, warmth: 26, speed: -0.03 }, bonus: { warmth: 4 }, cloth: { 'wool-cloth': 8, oilcloth: 6, feather: 30, 'raw-hide': 4 }, craft: { s: 60, at: 'sewing-table', skill: 'crafting' }, pieces: [
    ['polar-hood', 'Cagoule grand froid', 'Deep cold hood', 'Le souffle gèle dehors, pas dedans.', 'Your breath freezes outside, not inside.'],
    ['polar-parka', 'Parka', 'Parka', 'Du duvet, et une poche où la batterie reste tiède.', 'Down, and a pocket where the battery stays warm.'],
    ['polar-mitts', 'Moufles grand froid', 'Deep cold mitts', 'Attachées par une ficelle, comme à six ans.', 'Joined by a string, as when you were six.'],
    ['polar-trousers', 'Salopette grand froid', 'Deep cold bibs', 'Mettre et enlever : prévoir la matinée.', 'On and off: allow a morning.'],
    ['polar-boots', 'Bottes grand froid', 'Deep cold boots', 'Le chausson se sèche contre soi, la nuit.', 'The liner dries against you at night.'],
  ] },
  { n: 10, key: 'composite', fr: 'Armure composite', en: 'Composite armour', tier: 5, total: { resist: { pierce: 0.6, blade: 0.6, blunt: 0.55, explosion: 0.5, fall: 0.2 }, warmth: 4, speed: -0.03 }, bonus: { resist: { explosion: 0.08, blunt: 0.05 } }, cloth: { 'composite-sheet': 10, 'titanium-plate': 5, 'aramid-cloth': 5 }, craft: { s: 90, at: 'machine-shop', skill: 'crafting' }, pieces: [
    ['composite-helm', 'Casque composite', 'Composite helm', 'Une pale d’éolienne qui protège du vent.', 'A turbine blade that keeps the wind off.'],
    ['composite-cuirass', 'Cuirasse composite', 'Composite cuirass', 'Elle sonne creux. Elle ne l’est pas.', 'It sounds hollow. It is not.'],
    ['composite-gauntlets', 'Gantelets composites', 'Composite gauntlets', 'Chaque doigt a été poncé à la main. Ironique.', 'Every finger sanded by hand. Ironically.'],
    ['composite-greaves', 'Jambières composites', 'Composite greaves', 'Six couches, croisées à quarante-cinq degrés.', 'Six layers, crossed at forty-five degrees.'],
    ['composite-boots', 'Bottes composites', 'Composite boots', 'On saute d’un camion sans y penser.', 'You jump off a lorry without a thought.'],
  ] },
  { n: 11, key: 'watcher', fr: 'Tenue de veille', en: 'Watch outfit', tier: 5, total: { resist: { cold: 0.5, heat: 0.3, shock: 0.5, pierce: 0.35, blade: 0.35, blunt: 0.3 }, warmth: 14, speed: 0.03 }, bonus: { buff: 'quiet', speed: 0.03 }, cloth: { 'aramid-cloth': 6, 'wool-cloth': 8, 'copper-wire': 20, 'titanium-plate': 2 }, craft: { s: 90, at: 'sewing-table', skill: 'crafting', plan: true }, pieces: [
    ['watcher-hood', 'Capuche de veille', 'Watch hood', 'Un écouteur est cousu dedans, du côté du cœur.', 'An earphone is sewn inside, on the side of the heart.'],
    ['watcher-coat', 'Manteau de veille', 'Watch coat', 'Du cuivre tissé dans la doublure : il ne rayonne rien.', 'Copper woven into the lining: it gives nothing away.'],
    ['watcher-gloves', 'Gants de veille', 'Watch gloves', 'Ils savent tourner un bouton dans le noir.', 'They can turn a dial in the dark.'],
    ['watcher-trousers', 'Pantalon de veille', 'Watch trousers', 'Coupé pour rester assis toute une nuit.', 'Cut for sitting up all night.'],
    ['watcher-boots', 'Bottes de veille', 'Watch boots', 'On les entend arriver quand ils le veulent bien.', 'You hear them coming when they choose.'],
  ] },
];

/** No piece cuts less than half a percent: rounded to keep the tables readable. */
const part = (total: number, share: number): number => Math.round(total * share * 1000) / 1000;
/** Whole units of `n` for each piece, `n` in all: the largest remainders are served first, so a rare plate goes to the coat and not to the gloves. */
const spread = (n: number): number[] => {
  const exact = SHARE.map((s) => Math.round(n * s * 1000) / 1000);
  const served = exact.map((e, i) => [e % 1, i] as const).toSorted((a, b) => b[0] - a[0]).slice(0, n - exact.reduce((sum, e) => sum + Math.floor(e), 0)).map(([, i]) => i);
  return exact.map((e, i) => Math.floor(e) + Number(served.includes(i)));
};
/** Numbers 300 to 359: ten apart would waste ids, five pieces per set are enough for ever. */
export const ARMOR: Row[] = SETS.flatMap((set) =>
  set.pieces.map((p, i): Row => {
    const share = SHARE[i]!;
    return [
      300 + set.n * 5 + i, ...p,
      {
        tier: set.tier,
        tags: ['armour', 'dyeable'],
        armor: {
          slot: SLOTS[i]!,
          set: set.key,
          durability: TOOL_USES[set.tier - 1]!,
          resist: Object.fromEntries(Object.entries(set.total.resist).map(([kind, v]) => [kind, part(v, share)])),
          ...(set.total.warmth && { warmth: part(set.total.warmth, share) }),
          ...(set.total.speed && { speed: part(set.total.speed, share) }),
        },
      },
      { ...set.craft, s: Math.ceil(set.craft.s * (0.5 + share)), in: Object.fromEntries(Object.entries(set.cloth).map(([item, n]) => [item, spread(n)[i]!] as const).filter(([, n]) => n)) },
    ];
  }),
);
export const ARMOR_SETS = SETS.map(({ n, key, fr, en, tier, pieces, bonus }) => ({ n: 2900 + n, key, name: { fr, en }, tier, pieces: pieces.map(([piece]) => piece), bonus }));
/** What a whole set costs, by set. */
export const SET_CLOTH = Object.fromEntries(SETS.map((s) => [s.key, s.cloth]));
