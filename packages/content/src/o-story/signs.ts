import type { StructureDef } from '@bml/shared';
import { type Both, def, say } from './write.ts';

/**
 * What tells a place from the field around it. A story only gives a side of the sky and a length of walk: at the end there is
 * something to see. It stands there while somebody looks for it, and for nobody else's use.
 */
const HINTS: Record<string, string> = {};
const sign = (n: number, key: string, name: Both, desc: Both, seek: Both, color: number, more: Partial<StructureDef> = {}): StructureDef => {
  HINTS[key] = say(`sign.${key}`, seek);
  return { ...def(n, `sign-${key}`, name, desc), category: 'decor', size: { w: 1, h: 1 }, solid: false, cost: [], hp: 200, color, ...more };
};
export const SIGN_STRUCTURES: StructureDef[] = [
  sign(241, 'stake', ['Piquet au chiffon', 'Stake with a rag'], ['Un chiffon jaune, noué haut. Celui qui l’a mis là voulait qu’on le trouve.', 'A yellow rag, tied high. Whoever put it there wanted it found.'], ['un piquet avec un chiffon jaune', 'a stake with a yellow rag on it'], 0xc79a3c),
  sign(242, 'crates', ['Caisses vertes', 'Green crates'], ['Des étiquettes à la main, des angles au cordeau. Ça sent encore la peinture.', 'Labelled by hand, stacked with a ruler. They still smell of paint.'], ['des caisses vertes', 'some green crates'], 0x5c7a63),
  sign(243, 'tin', ['Boîte à biscuits', 'Biscuit tin'], ['Un château sur le couvercle. Trop légère pour des biscuits.', 'A castle on the lid. Too light for biscuits.'], ['une boîte à biscuits', 'a biscuit tin'], 0x52707c),
  sign(244, 'camp', ['Camp froid', 'Cold camp'], ['Des cendres tassées par la pluie, et un bol bleu retourné.', 'Ashes packed down by rain, and a blue bowl turned upside down.'], ['un bol bleu près d’un feu mort', 'a blue bowl by a dead fire'], 0x5f7f9a),
  sign(245, 'goat', ['Chèvre égarée', 'Stray goat'], ['Elle mâche quelque chose qui avait une étiquette.', 'She is chewing something that used to have a label.'], ['une chèvre', 'a goat'], 0xd8d2c0),
  sign(246, 'brazier', ['Feu éteint', 'Dead beacon'], ['Un panier de fer sur un poteau. La suie ne tache même plus les doigts.', 'An iron basket on a post. The soot no longer marks your fingers.'], ['un panier de fer sur un poteau', 'an iron basket on a post'], 0x3c4448),
  sign(247, 'lamp', ['Lampe éteinte', 'Dead street lamp'], ['Le globe est entier. Le fil, non.', 'The globe is in one piece. The wire is not.'], ['un lampadaire éteint, le seul qui soit entier', 'a dead street lamp, the only one still whole'], 0x6c7a80),
  sign(248, 'mast', ['Mât qui penche', 'Leaning mast'], ['Il penche du côté où personne ne passe. C’est déjà une politesse.', 'It leans to the side where nobody walks. That is manners, of a kind.'], ['un mât qui penche', 'a mast that leans'], 0x80868c),
  sign(249, 'route', ['Poteau de la ligne 42', 'Route 42 post'], ['Un poteau et un numéro. Il manque tout le reste de l’arrêt.', 'A pole and a number. The rest of the stop is missing.'], ['un poteau avec un 42', 'a pole with a 42 on it'], 0x52707c),
  sign(250, 'drawers', ['Meuble à fiches', 'Card cabinet'], ['Neuf tiroirs. Un seul ferme mal.', 'Nine drawers. Only one will not shut.'], ['un meuble à tiroirs, dehors', 'a chest of drawers, out of doors'], 0x8a6a3c),
  sign(251, 'rows', ['Rangs de légumes', 'Vegetable rows'], ['Semés au cordeau. La carte n’en dit rien.', 'Sown along a string. The map says nothing about them.'], ['des légumes en rangs bien droits', 'vegetables in very straight rows'], 0x6c7f4e),
  sign(252, 'tide', ['Vieux bâton', 'Old stick'], ['Une encoche tous les deux doigts, jusqu’à une certaine hauteur.', 'A notch every two fingers, up to a certain height.'], ['un vieux bâton planté près de l’eau', 'an old stick standing near the water'], 0x9a7a4e),
  sign(253, 'chair', ['Chaise de garde', 'Night chair'], ['« D. » au marqueur, sous l’assise. Réglée pour quelqu’un de grand.', '“D.” in marker pen, under the seat. Set for somebody tall.'], ['une chaise de bureau', 'an office chair'], 0x4a5458),
  sign(254, 'suitcase', ['Valise grise', 'Grey suitcase'], ['Debout, la poignée vers la route. Elle a l’habitude.', 'Upright, handle towards the road. It has done this before.'], ['une valise grise', 'a grey suitcase'], 0x7a8288),
  sign(255, 'shutters', ['Volets bleus', 'Blue shutters'], ['Fermés de l’intérieur, il y a longtemps, par quelqu’un de soigneux.', 'Closed from the inside, long ago, by somebody careful.'], ['des volets bleus', 'blue shutters'], 0x5f7f9a),
  sign(256, 'door', ['Porte debout', 'Standing door'], ['Le mur est parti, la porte est restée. Elle est fermée à clé.', 'The wall has gone, the door has stayed. It is locked.'], ['une porte sans mur', 'a door without a wall'], 0x7a5f3c),
  sign(257, 'slab', ['Pierre plate', 'Flat stone'], ['Assez plate pour y poser quelque chose, assez haute pour qu’on le voie.', 'Flat enough to leave something on, high enough for it to be seen.'], ['une grande pierre plate', 'a large flat stone'], 0x7a8288),
  sign(258, 'dogs', ['Chiens gris', 'Grey dogs'], ['Trois paillassons, trois chiens. Ils ont gardé leurs places.', 'Three doormats, three dogs. They have kept their places.'], ['trois chiens couchés', 'three dogs lying down'], 0x80868c),
  sign(259, 'traps', ['Piège huilé', 'Oiled trap'], ['Des mâchoires propres, ouvertes, sous trois feuilles.', 'Clean jaws, wide open, under three leaves.'], ['un piège sous des feuilles', 'a trap under some leaves'], 0x6d7a6a),
  sign(260, 'winch', ['Treuil', 'Winch'], ['Une manivelle, un trou noir, et trop peu de corde.', 'A crank, a black hole, and not enough rope.'], ['un treuil au-dessus d’un trou', 'a winch above a hole'], 0x8a6a3c),
];
HINTS['watch-relay'] = say('sign.watch-relay', ['un coffret vert sur un pied', 'a green box on a post']);
HINTS.villager = say('sign.villager', ['quelqu’un qui fait de grands signes', 'somebody waving both arms']);
HINTS.lison = say('sign.lison', ['une femme les bras pleins de farine', 'a woman with flour up to her elbows']);

/** By story, then by the step that has the place. `villager` and `lison` are characters, `watch-relay` is there already. */
const PLACES: Record<string, Record<string, string>> = {
  'first-night': { relay: 'watch-relay' }, 'name-board': { s2: 'watch-relay' }, 'silent-relay': { s2: 'watch-relay' },
  'two-bearings': { s1: 'stake' }, 'green-boxes': { s1: 'crates' }, 'two-halves': { s1: 'tin' }, 'storm-night': { s1: 'stake' }, oven: { s2: 'villager' }, salt: { s1: 'camp' }, 'two-bowls': { s1: 'lison' },
  goat: { s2: 'goat' }, lamp: { s2: 'brazier' }, fog: { s2: 'stake' }, 'crooked-wire': { s2: 'lamp' }, 'twelve-volts': { s2: 'villager' }, 'silence-stone': { s2: 'stake' }, 'school-mast': { s1: 'mast' },
  'bus-stop': { s2: 'route' }, terminus: { s1: 'route', s2: 'route', s3: 'route' }, 'missing-card': { s1: 'drawers' }, 'false-map': { s1: 'rows' }, net: { s2: 'villager' }, tides: { s1: 'tide', s2: 'tide' },
  'the-technician': { s1: 'chair' }, bolts: { s2: 'mast' }, suitcase: { s1: 'suitcase', s2: 'shutters' }, 'better-days': { s1: 'slab' }, headaches: { s2: 'villager' }, stretcher: { s2: 'villager', s3: 'villager' },
  dance: { s1: 'stake' }, 'grey-dog': { s2: 'dogs' }, 'trap-line': { s2: 'traps' }, 'long-hours': { s1: 'door', s2: 'door' }, 'two-keys': { s2: 'door' }, 'sold-letter': { s2: 'villager' }, 'last-key': { s1: 'door' },
  loaves: { s3: 'slab' }, rope: { s2: 'winch' }, 'string-telephone': { s2: 'stake' }, shortage: { s2: 'villager' }, threatened: { s1: 'villager' },
};
export type Sign = { /** i18n key: what to look for */ hint: string; structure?: string; character?: string };
export const SIGNS: Record<string, Record<string, Sign>> = Object.fromEntries(
  Object.entries(PLACES).map(([story, steps]) => [story, Object.fromEntries(Object.entries(steps).map(([step, key]): [string, Sign] => [step, { hint: HINTS[key]!, ...(key === 'villager' || key === 'lison' ? { character: key } : key !== 'watch-relay' && { structure: `sign-${key}` }) }]))]),
);
/** `<story>.<step or answer>` after which it is no longer there: it was picked up, or something else has taken its place. */
export const GONE: ReadonlySet<string> = new Set(['suitcase.s1', 'stretcher.s2', 'goat.lead', 'lamp.light', 'crooked-wire.mend', 'crooked-wire.ask', 'school-mast.cut', 'school-mast.keep', 'bus-stop.bench', 'grey-dog.drive', 'bolts.raise', 'bolts.fell', 'trap-line.keep', 'trap-line.spring']);
say('story.way', ['D’ici, c’est {dir}, {far}. Je cherche {sign}.', 'From here it is {dir}, {far}. I am looking for {sign}.']);
say('story.way.there', ['C’est resté là-bas : {dir}, {far}.', 'I left it back there: {dir}, {far}.']);
