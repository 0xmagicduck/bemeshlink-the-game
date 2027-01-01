import { content } from '@bml/content';
import { ANIMALS, CARRIERS, MOBS, THE_FIVE } from './creatures.ts';
import { type Draw, Pic, draw } from './draw.ts';
import { GEAR_ITEMS, clothes } from './gear.ts';
import { ITEMS } from './items.ts';
import { people } from './people.ts';
import { EFFECTS, OBJECTS, type Scenery, stand } from './scenery.ts';
import { STRUCTURES } from './structures.ts';

/** On the ground or in a hand: the same shapes, smaller, never a shrunk picture. */
const small = (paint: Draw): Pic => draw(20, 20, (g) => void g.at(0, 0, 0, 0.62, paint));

/** Every drawing of the game by its key, in the order of the atlas. */
export async function book(): Promise<Record<string, Pic>> {
  const out: Record<string, Pic> = {};
  for (const [key, paint] of Object.entries({ ...ITEMS, ...GEAR_ITEMS, ...clothes(content.armorSets.list) })) out[`items.${key}`] = draw(32, 32, paint);
  const put = (collection: string, scenery: Scenery): void => {
    for (const [key, p] of Object.entries(scenery)) out[`${collection}.${key}`] = stand(new Pic(p.w, p.h), p);
  };
  put('objects', OBJECTS);
  put('structures', STRUCTURES);
  put('mobs', MOBS);
  put('bosses', THE_FIVE);
  put('vehicles', CARRIERS);
  put('animals', ANIMALS);
  put('fx', EFFECTS);
  Object.assign(out, people());
  for (const [key, paint] of Object.entries({ ...ITEMS, ...GEAR_ITEMS, ...clothes(content.armorSets.list) })) out[`small.${key}`] = small(paint);
  return out;
}
