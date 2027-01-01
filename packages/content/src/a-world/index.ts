import type { LotContent } from '@bml/shared';
import { lotIds } from '../ids.ts';

const id = lotIds('a-world');

/** Provisional: enough for the procedural fallback. Lot A replaces it. Ground ids are bytes, 0 is never generated. */
export const content: LotContent = {
  grounds: [
    { id: 0, key: 'void', name: { fr: 'Inconnu', en: 'Unknown' }, solid: true, opaque: true, color: 0x08212a },
    { id: 1, key: 'grass', name: { fr: 'Herbe', en: 'Grass' }, step: 'grass', color: 0x1b5352 },
    { id: 2, key: 'meadow', name: { fr: 'Prairie', en: 'Meadow' }, step: 'grass', color: 0x225e58 },
    { id: 3, key: 'dirt', name: { fr: 'Terre', en: 'Dirt' }, step: 'dirt', color: 0x3d5650 },
    { id: 4, key: 'sand', name: { fr: 'Sable', en: 'Sand' }, step: 'sand', speed: 0.85, color: 0x6a7a66 },
    { id: 5, key: 'rock', name: { fr: 'Roche', en: 'Rock' }, step: 'stone', color: 0x2f5a60 },
    { id: 6, key: 'water', name: { fr: 'Eau', en: 'Water' }, solid: true, water: 'fresh', unbuildable: true, color: 0x0a3a52 },
    { id: 7, key: 'shallows', name: { fr: 'Gué', en: 'Shallows' }, step: 'water', speed: 0.5, water: 'fresh', unbuildable: true, color: 0x0e4660 },
    { id: 8, key: 'bedrock', name: { fr: 'Roche massive', en: 'Solid rock' }, solid: true, opaque: true, unbuildable: true, rock: { tier: 1, seconds: 8, span: 3, leaves: 'gallery' }, color: 0x0c2228 },
    { id: 9, key: 'gallery', name: { fr: 'Sol de galerie', en: 'Gallery floor' }, step: 'stone', color: 0x2a4046 },
    { id: 10, key: 'floorboards', name: { fr: 'Plancher', en: 'Floorboards' }, step: 'wood', cover: true, unbuildable: true, color: 0x5a4a3a },
  ],
  objects: [
    { id: id(1), key: 'tree', name: { fr: 'Arbre', en: 'Tree' }, solid: true, opaque: true, color: 0x0f3a2c },
    { id: id(2), key: 'boulder', name: { fr: 'Rocher', en: 'Boulder' }, solid: true, color: 0x5c6f75 },
    { id: id(3), key: 'bush', name: { fr: 'Buisson', en: 'Bush' }, color: 0x2f6b4a },
    { id: id(4), key: 'stair-down', name: { fr: 'Rampe qui descend', en: 'Ramp down' }, leads: 'down', ramp: true, color: 0x0a1a20 },
    { id: id(5), key: 'stair-up', name: { fr: 'Rampe qui monte', en: 'Ramp up' }, leads: 'up', ramp: true, color: 0x8fa39a },
    { id: id(6), key: 'house-wall', name: { fr: 'Mur', en: 'Wall' }, solid: true, opaque: true, encloses: true, color: 0x6b6a5c },
    { id: id(7), key: 'window', name: { fr: 'Fenêtre', en: 'Window' }, solid: true, encloses: true, color: 0x7fa6a8 },
    { id: id(8), key: 'door-closed', name: { fr: 'Porte fermée', en: 'Closed door' }, solid: true, opaque: true, encloses: true, toggles: 'door-open', color: 0x8a5a34 },
    { id: id(9), key: 'door-open', name: { fr: 'Porte ouverte', en: 'Open door' }, encloses: true, toggles: 'door-closed', color: 0x4a3322 },
  ],
  biomes: [
    { id: 1, key: 'plain', name: { fr: 'Plaine', en: 'Plain' }, celsius: 0, ground: { grass: 1 }, objects: { tree: 1 }, day: {}, night: {}, color: 0x1f4a3d },
    { id: 2, key: 'forest', name: { fr: 'Forêt', en: 'Forest' }, celsius: -1, ground: { grass: 1 }, objects: { tree: 1 }, day: {}, night: {}, color: 0x0f3a2c },
    { id: 3, key: 'upland', name: { fr: 'Hauteurs', en: 'Upland' }, celsius: -3, ground: { rock: 1 }, objects: { boulder: 1 }, day: {}, night: {}, color: 0x3a4a50 },
  ],
};
