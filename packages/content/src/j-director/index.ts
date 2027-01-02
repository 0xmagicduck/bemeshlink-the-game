import type { LotContent } from '@bml/shared';
import { lotIds } from '../ids.ts';

const id = lotIds('j-director');
/** Ordinary hours of the game: twelve of them last one real hour. */
export const content: LotContent = {
  structures: [
    {
      id: id(1), key: 'city-station', name: { fr: 'Station de la ville', en: 'Town station' }, desc: { fr: 'Une baraque, un pylône, des feuilles punaisées. Elle parlait pour toute la ville.', en: 'A hut, a mast, sheets pinned to the boards. It used to speak for the whole town.' },
      category: 'monument', size: { w: 3, h: 2 }, solid: true, opaque: true, cost: [], hp: 5000, light: 6, power: {}, color: 0x7c6a4c,
    },
  ],
  events: [
    { id: id(20), key: 'solar-storm', name: { fr: 'Grand orage solaire', en: 'Great solar storm' }, desc: { fr: 'Le soleil couvre toutes les voix.', en: 'The sun drowns every voice.' }, scope: 'world', hours: [8, 16], effects: { radioNoise: 12, hfBlackout: 1 } },
    { id: id(21), key: 'blackout', name: { fr: 'Le Voile', en: 'The Veil' }, desc: { fr: 'Une brume sèche cache le soleil. Les panneaux ne donnent presque rien.', en: 'A dry haze hides the sun. Panels give next to nothing.' }, scope: 'region', hours: [12, 24], effects: { powerLoss: 0.7 } },
    { id: id(22), key: 'cold-snap', name: { fr: 'Coup de gel', en: 'Hard frost' }, desc: { fr: 'L’air descend du nord et ne remonte pas.', en: 'The air comes down from the north and stays.' }, scope: 'region', hours: [18, 36], effects: { celsius: -14 } },
    { id: id(23), key: 'heat-wave', name: { fr: 'Grande chaleur', en: 'Heatwave' }, desc: { fr: 'Même les corneilles marchent à l’ombre.', en: 'Even the crows walk in the shade.' }, scope: 'region', hours: [18, 36], effects: { celsius: 12 } },
    { id: id(24), key: 'march-drifters', name: { fr: 'Péages sur les routes', en: 'Tolls on the roads' }, desc: { fr: 'Des gens barrent les routes et demandent à voir les sacs.', en: 'People are blocking the roads and asking to see inside bags.' }, scope: 'region', hours: [10, 20], effects: { mobs: 'toll-keeper' } },
    { id: id(25), key: 'march-mutes', name: { fr: 'Marche des Muets', en: 'March of the Mutes' }, desc: { fr: 'Ils vont de mât en mât, une scie sur l’épaule.', en: 'They go from mast to mast with a saw on the shoulder.' }, scope: 'region', hours: [10, 20], effects: { mobs: 'mast-cutter' } },
    { id: id(26), key: 'march-machine', name: { fr: 'Réveil des machines', en: 'The machines wake' }, desc: { fr: 'Des chiens mécaniques refont des rondes que personne n’a commandées.', en: 'Mechanical dogs are back on rounds nobody ordered.' }, scope: 'region', hours: [10, 20], effects: { mobs: 'watch-unit', radioNoise: 6 } },
    { id: id(27), key: 'good-season', name: { fr: 'Belle semaine', en: 'A good week' }, desc: { fr: 'Tout pousse, et le gibier revient voir.', en: 'Everything grows, and the game comes back to look.' }, scope: 'region', hours: [24, 48], effects: {} },
  ],
};
