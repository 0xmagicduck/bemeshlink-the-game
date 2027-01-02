import type { ObjectDef, StructureDef } from '@bml/shared';
import { type Both, def, say } from './write.ts';

/** What stories leave in the world. No cost: nobody builds one from the menu. */
const made = (n: number, key: string, name: Both, desc: Both, color: number, more: Partial<StructureDef> = {}): StructureDef => ({ ...def(n, key, name, desc), category: 'decor', size: { w: 1, h: 1 }, solid: true, cost: [], hp: 200, color, ...more });
export const STRUCTURES: StructureDef[] = [
  made(201, 'watch-relay', ['Coffret des Veilleurs', 'Watchers’ box'], ['Un coffret vert, une charnière, un combiné. La peinture est plus récente qu’elle ne devrait.', 'A green box, a hinge, a handset. The paint is newer than it ought to be.'], 0x5c7a63, { category: 'monument', hp: 5000, light: 3 }),
  made(202, 'cairn', ['Cairn', 'Cairn'], ['Quelqu’un est passé, et a pris le temps.', 'Someone came this way, and took their time.'], 0x7a8288),
  made(203, 'letter-box', ['Boîte aux lettres', 'Letter box'], ['Levée : quand il passe quelqu’un.', 'Collection: whenever somebody passes.'], 0xc79a3c, { category: 'storage', slots: 4 }),
  made(204, 'name-board', ['Planche des présents', 'Board of names'], ['Des noms au crayon. La dernière ligne est libre.', 'Names in pencil. The last line is free.'], 0x9a7a4e, { size: { w: 2, h: 1 } }),
  made(205, 'common-oven', ['Four commun', 'Common oven'], ['Tout le monde s’en sert, personne ne le nettoie.', 'Everybody uses it, nobody cleans it.'], 0xa06a4c, { category: 'workshop', size: { w: 2, h: 2 }, workshop: { queue: 3, speed: 1 }, warmth: 8, light: 4 }),
  made(206, 'bell-post', ['Cloche de brume', 'Fog bell'], ['Un coup : on mange. Le reste est écrit dessous.', 'One ring: food. The rest is written underneath.'], 0xb0894a),
  made(207, 'silence-stone', ['Pierre de silence', 'Silence stone'], ['Rien n’est gravé dessus. C’est le message.', 'Nothing is carved on it. That is the message.'], 0x6a747c, { hp: 800 }),
  made(208, 'wind-sock', ['Manche à air', 'Wind sock'], ['Un bout de drap qui a une opinion.', 'A piece of sheet with an opinion.'], 0xd8d2c0, { solid: false }),
  made(209, 'cut-mast', ['Mât coupé', 'Felled mast'], ['Coupé proprement. Il y avait de la place pour un ciel.', 'A clean cut. There was room for a sky.'], 0x80868c, { size: { w: 3, h: 1 }, hp: 600 }),
  made(210, 'road-bench', ['Arrêt facultatif', 'Request stop'], ['Un banc qui regarde la route. Prochain passage : oui.', 'A bench facing the road. Next departure: yes.'], 0x8a6a3c, { size: { w: 2, h: 1 }, solid: false }),
  made(211, 'scarecrow', ['Épouvantail', 'Scarecrow'], ['Il a le manteau de quelqu’un et ne fait peur qu’aux gens.', 'It wears somebody’s coat and frightens only people.'], 0xa88a50),
  made(212, 'music-stand', ['Pupitre', 'Music stand'], ['Une valse, page une. Le vent tourne les pages.', 'A waltz, page one. The wind turns the pages.'], 0x4a3423, { solid: false }),
];

/**
 * Scenes: small things the map leaves in its ruins, caves, camps and lairs. Nobody gathers them, one only looks at them:
 * the sentence is the desc.
 */
export type Scene = 'ruin' | 'cave' | 'camp' | 'dungeon' | 'boss' | 'mast';
const seen = (n: number, key: string, name: Both, desc: Both, color: number): ObjectDef => ({ ...def(n, key, name, desc), color });
export const OBJECTS: ObjectDef[] = [
  seen(221, 'scene-table', ['Table mise', 'Laid table'], ['Mise pour cinq. Il reste une chaise propre.', 'Laid for five. One chair is still clean.'], 0x8a6a3c),
  seen(222, 'scene-pram', ['Landau', 'Pram'], ['Plein de bois sec. Il a servi jusqu’au bout.', 'Full of firewood. It made itself useful to the end.'], 0x52707c),
  seen(223, 'scene-phone', ['Cabine ouverte', 'Open phone box'], ['Le combiné pend. Quelqu’un avait composé trois chiffres sur dix.', 'The receiver is dangling. Someone had dialled three digits out of ten.'], 0x6c7f4e),
  seen(224, 'scene-notches', ['Encoches', 'Notches'], ['Des jours, par paquets de cinq. Puis une flèche.', 'Days, in groups of five. Then an arrow.'], 0xb9b4a6),
  seen(225, 'scene-candles', ['Bougies fondues', 'Melted candles'], ['Trente bougies, et une seule allumette.', 'Thirty candles, and a single match.'], 0xe0d6b0),
  seen(226, 'scene-chess', ['Partie en cours', 'Game in progress'], ['Les blancs gagnent en deux coups. Ils sont partis avant.', 'White to win in two. White left first.'], 0xcabf9e),
  seen(227, 'scene-boots', ['Bottes au sec', 'Boots set to dry'], ['Une grande paire, une petite paire. Les lacets sont noués ensemble.', 'One large pair, one small pair. The laces are tied together.'], 0x5a4632),
  seen(228, 'scene-line', ['Corde à linge', 'Washing line'], ['Quatre chemises, du même côté du vent depuis longtemps.', 'Four shirts, on the same side of the wind for a long time.'], 0xd8d2c0),
  seen(229, 'scene-board', ['Tableau de service', 'Duty roster'], ['Tous les noms sont rayés sauf « nuit : O. »', 'Every name is crossed out except “nights: O.”'], 0x3c4c44),
  seen(230, 'scene-bunk', ['Couchette', 'Bunk'], ['Le lit est fait. La poussière aussi est bien bordée.', 'The bed is made. Even the dust is tucked in.'], 0x6d7a6a),
  seen(231, 'scene-hoard', ['Trésor de bête', 'A beast’s hoard'], ['Une chaussure, une poupée, un panneau de sortie. Rien qui se mange.', 'A shoe, a doll, an exit sign. Nothing to eat.'], 0x7a5f52),
  seen(232, 'scene-height', ['Marques de taille', 'Height marks'], ['Une par année. Puis elles s’arrêtent, à hauteur d’épaule.', 'One a year. Then they stop, at shoulder height.'], 0x8b8f93),
];
/** The scene a story is about: where it is not, the story does not begin. */
export const SCENE_OF: Record<string, string> = { 'laid-table': 'scene-table', tally: 'scene-notches', bunk: 'scene-bunk', lair: 'scene-hoard', initials: 'scene-height' };
/** What may be found where. */
export const SCENES: Record<Scene, string[]> = {
  ruin: ['scene-table', 'scene-pram', 'scene-phone', 'scene-chess', 'scene-line'], cave: ['scene-notches', 'scene-candles', 'scene-boots'], camp: ['scene-boots', 'scene-line', 'scene-chess'],
  dungeon: ['scene-board', 'scene-bunk', 'scene-candles'], boss: ['scene-hoard'], mast: ['scene-height'],
};

// Words of a place, as somebody would say them on the air.
for (const [key, fr, en] of [
  ['e', 'vers l’est', 'to the east'], ['se', 'vers le sud-est', 'to the south-east'], ['s', 'vers le sud', 'to the south'], ['sw', 'vers le sud-ouest', 'to the south-west'],
  ['w', 'vers l’ouest', 'to the west'], ['nw', 'vers le nord-ouest', 'to the north-west'], ['n', 'vers le nord', 'to the north'], ['ne', 'vers le nord-est', 'to the north-east'],
] as const) say(`story.dir.${key}`, [fr, en]);
([['à deux pas', 'a stone’s throw away'], ['à portée de voix', 'within a good shout'], ['à cinq minutes de marche', 'five minutes on foot'], ['à vingt minutes de marche', 'twenty minutes on foot'], ['à une petite heure de marche', 'the better part of an hour on foot'], ['assez loin pour prendre un sac léger', 'far enough to pack light']] as Both[]).forEach((t, i) => say(`story.far.${i}`, t));
say('story.offer.yes', ['Il vous manque quelque chose ?', 'Is there anything you need?']);
say('story.leave', ['S’en aller', 'Leave']);
