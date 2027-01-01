import type { LotContent } from '@bml/shared';
import { CHAPTERS, FRAGMENTS, MAIN } from './main.ts';
import { CHARACTERS, DIALOGUES, FACTIONS } from './people.ts';
import { SIDE } from './side.ts';
import { OBJECTS, STRUCTURES } from './world.ts';

export const content: LotContent = {
  stories: [...MAIN, ...SIDE], characters: CHARACTERS, dialogues: DIALOGUES, factions: FACTIONS, fragments: FRAGMENTS, chapters: CHAPTERS,
  structures: STRUCTURES, objects: OBJECTS,
};
export { TEXTS } from './write.ts';
export { AIR, DRESS, type Dress } from './people.ts';
export { SCENES, type Scene } from './world.ts';
