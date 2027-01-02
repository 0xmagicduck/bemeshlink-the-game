import type { LotContent } from '@bml/shared';
import { CHAPTERS, FRAGMENTS, MAIN } from './main.ts';
import { CHARACTERS, DIALOGUES, FACTIONS } from './people.ts';
import { SIDE } from './side.ts';
import { SIGN_STRUCTURES } from './signs.ts';
import { OBJECTS, STRUCTURES } from './world.ts';

export const content: LotContent = {
  stories: [...MAIN, ...SIDE], characters: CHARACTERS, dialogues: DIALOGUES, factions: FACTIONS, fragments: FRAGMENTS, chapters: CHAPTERS,
  structures: [...STRUCTURES, ...SIGN_STRUCTURES], objects: OBJECTS,
};
export { TEXTS } from './write.ts';
export { AIR, DRESS, type Dress } from './people.ts';
export { SCENES, SCENE_OF, type Scene } from './world.ts';
export { GONE, SIGNS } from './signs.ts';
