import { content } from '@bml/content';
import { Pic, draw } from './draw.ts';
import { GEAR_ITEMS, clothes } from './gear.ts';
import { ITEMS } from './items.ts';
import { EFFECTS, OBJECTS, type Scenery, stand } from './scenery.ts';
import { STRUCTURES } from './structures.ts';

/** Every drawing of the game by its key, in the order of the atlas. */
export async function book(): Promise<Record<string, Pic>> {
  const out: Record<string, Pic> = {};
  for (const [key, paint] of Object.entries({ ...ITEMS, ...GEAR_ITEMS, ...clothes(content.armorSets.list) })) out[`items.${key}`] = draw(32, 32, paint);
  const put = (collection: string, scenery: Scenery): void => {
    for (const [key, p] of Object.entries(scenery)) out[`${collection}.${key}`] = stand(new Pic(p.w, p.h), p);
  };
  put('objects', OBJECTS);
  put('structures', STRUCTURES);
  put('fx', EFFECTS);
  return out;
}
