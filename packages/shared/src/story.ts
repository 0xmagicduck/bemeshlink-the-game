import type { Count, Def, Range, Readout } from './content.ts';
import type { ServerEvents } from './registry.ts';
import type { Poi } from './world.ts';

/**
 * Shapes of the stories of lot O. The data is in `packages/content/src/o-story`, the texts in the dictionaries of its
 * client feature: everything here that is read by a player is an i18n key.
 */

/**
 * True or false for one player. Facts are the events of `ServerEvents`, counted from the moment the step starts, in
 * the process of the player; the rest is read from the current state.
 */
export type StoryCondition =
  | { all: StoryCondition[] }
  | { any: StoryCondition[] }
  | { not: StoryCondition }
  /** `where`: fields of the event that must be equal, `{ item: 'galena' }`. `here`: only inside the place of the step. */
  | { [K in keyof ServerEvents]: { fact: K; where?: Partial<ServerEvents[K]>; count?: number; here?: boolean } }[keyof ServerEvents]
  | { at: 'place' }
  | { with: number /** Other players inside the place, taking part */ }
  | { has: Count }
  | { readout: Readout }
  | { standing: string; min?: number; max?: number }
  /** What a character remembers of the player. */
  | { remembers: string; of: string }
  | { fragment: string }
  | { chapter: string; state: ChapterState }
  | { citiesLinked: number }
  | { chose: string; in: string }
  | { night: boolean };

/**
 * A place by what it is, never by where it is. The server looks for it once around `from`, keeps the answer with the
 * player, and drops the `prefer` criteria from the last to the first until something matches: `distance` alone must
 * always resolve, at sea and in a desert too. `ctx.terrain.read` answers for a place nobody has loaded.
 */
export type StoryPlace = {
  /** `home`: that of the giver, or of the character whose routine it is. */
  from: 'player' | 'start' | 'previous' | 'giver' | 'home';
  /** Tiles. */
  distance: Range;
  prefer: ({ poi: Poi['kind'] } | { biome: string } | { ground: string } | { object: string } | { height: 'hill' | 'valley' } | { shore: true } | { level: Range })[];
  /** Radius inside which the player is there. */
  radius: number;
};

/** What a step or a choice does. Applied once by the server, in the tick that saves the progress: see `StoryDef`. */
export type StoryEffect =
  | { give: Count[] }
  | { take: Count[] }
  | { teach: string }
  | { fragment: string }
  | { standing: string; by: number }
  | { remember: string; of: string }
  /** Adds a line to the notebook. */
  | { note: string }
  /** Puts something in the world at the place of the step: for everyone, through the usual content. */
  | { spawn: { mob?: string; object?: string; structure?: string; character?: string; item?: string }; qty: number }
  /** Public chronicle. Never a position. */
  | { chronicle: string };

export type StoryChoice = { key: string; text: string; when?: StoryCondition; effects?: StoryEffect[]; /** Step that follows; absent = the end */ next?: string };
export type StoryStep = {
  key: string;
  place?: StoryPlace;
  /** Line written in the notebook when the step starts. */
  note?: string;
  /** Finished when it is true. With `choices`, the player then has to choose. */
  until: StoryCondition;
  choices?: StoryChoice[];
  effects?: StoryEffect[];
  /** Step that follows; absent = the end. */
  next?: string;
};
/**
 * A quest: something heard, found or asked. The first step is the first of the list. Progress and the rewards already
 * given live in the private data of the player (`ctx.data`), so they are saved in the same transaction as his items:
 * a reward cannot be given twice, nor lost.
 */
export type StoryDef = Def & {
  kind: 'main' | 'side' | 'request';
  chapter?: string;
  starts: { from: 'voice' | 'place' | 'object' | 'person'; character?: string; when: StoryCondition };
  /** Players needed at least. 1 by default. */
  players?: number;
  steps: StoryStep[];
  /** Requests only: it may be asked again after so many game hours. */
  againHours?: number;
};

export type FactionDef = Def & { color: number; /** Standing of a newcomer, -100..100 */ start: number; /** Standing below which it attacks, above which it opens its doors */ hostile: number; friendly: number };
/** An `npc` entity whose `def` is this id. */
export type CharacterDef = Def & {
  faction: string;
  callsign?: string;
  /**
   * Where he lives: in or near a city of the `cities` table, by name, at the nearest place of this kind. He is one person for the
   * whole world, so his places hang on this one and never on a player.
   */
  home: { city: string; poi?: Poi['kind'] };
  /** Where he is, by hour of the local day. */
  routine: { from: number; to: number; place: StoryPlace & { from: 'home' | 'previous' } }[];
  needs: Count[];
  dialogue: string;
};
/** One line of a character and the answers to it. The first line whose `when` is true opens the dialogue. */
export type DialogueDef = { id: number; key: string; lines: { key: string; text: string; when?: StoryCondition; choices: StoryChoice[] }[] };
/** A piece of the Register. `needs`: fragments to put beside it, held by this player or by another one, to read it. */
export type FragmentDef = Def & { chapter: string; place: StoryPlace; text: string; needs?: string[] };

export type ChapterState = 'closed' | 'open' | 'done';
/** Shared by the whole world; the `story` service opens it. */
export type ChapterDef = Def & {
  order: number;
  opens: { citiesLinked: number };
  /** Collective decision, one voice per radio station and not per account. */
  choice?: { options: { key: string; text: string }[]; days: number; /** Stations needed for it to count */ quorum: number };
};
