import { existsSync, readdirSync } from 'node:fs';
import { content } from '@bml/content';
import { ANIMALS, CARRIERS, MOBS, THE_FIVE } from './creatures.ts';
import { type Draw, Pic, draw } from './draw.ts';
import { GEAR_ITEMS, clothes } from './gear.ts';
import { GROUNDS } from './grounds.ts';
import { ICONS } from './icons.ts';
import { ITEMS } from './items.ts';
import { people } from './people.ts';
import { EFFECTS, OBJECTS, type Piece, type Scenery, stand } from './scenery.ts';
import { STRUCTURES } from './structures.ts';

/** On the ground or in a hand: the same shapes, smaller, never a shrunk picture. */
const small = (paint: Draw): Pic => draw(20, 20, (g) => void g.at(0, 0, 0, 0.62, paint));

/** What `tools/<lot>/sprites.ts` exports as `SPRITES`, by whole key: `items.<key>`, `structures.<key>.on.0`... */
export type Sprites = Scenery;
const TOOLS = new URL('../', import.meta.url);
async function others(): Promise<[lot: string, Sprites][]> {
  const lots = readdirSync(TOOLS).toSorted().filter((lot) => existsSync(new URL(`${lot}/sprites.ts`, TOOLS)));
  return Promise.all(lots.map(async (lot) => [lot, ((await import(new URL(`${lot}/sprites.ts`, TOOLS).href)) as { SPRITES: Sprites }).SPRITES] as const)) as Promise<[string, Sprites][]>;
}

/** A drawing of another lot, made as ours of the same kind are: an icon has its outline at the edge of its slot too, a mark on a ground has none. */
export function built(key: string, p: Piece): Pic {
  if (key.startsWith('items.')) return draw(p.w, p.h, p.paint);
  if (!key.startsWith('grounds.')) return stand(new Pic(p.w, p.h), p);
  const g = new Pic(p.w, p.h);
  p.paint(g);
  return g;
}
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
  for (const [key, p] of Object.entries(GROUNDS)) out[`grounds.${key}`] = built(`grounds.${key}`, p);
  for (const [key, paint] of Object.entries(ICONS)) out[key] = draw(24, 24, paint);
  Object.assign(out, people());
  for (const [key, paint] of Object.entries({ ...ITEMS, ...GEAR_ITEMS, ...clothes(content.armorSets.list) })) out[`small.${key}`] = small(paint);
  for (const [lot, sprites] of await others()) {
    for (const [key, p] of Object.entries(sprites)) {
      if (out[key]) throw new Error(`${lot} draws ${key} again`);
      out[key] = built(key, p);
      if (/^items\.[^.]+$/.test(key)) out[key.replace('items', 'small')] = small(p.paint);
    }
  }
  return out;
}
