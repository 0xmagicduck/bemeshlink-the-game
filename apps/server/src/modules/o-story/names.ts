import type { I18nText, Pos, Vec } from '@bml/shared';

declare module '@bml/shared/registry' {
  interface StoryMethods {
    /** The relay that serves this zone: the nearest one, or a new one at `at`. */
    relay: [{ zone: number; at: Vec }, Vec];
    /** Somebody with a receiver is around: what he still has to hear, the most pressing first. */
    listen: [{ zone: number; player: number; wanted: Wanted[] }, void];
    /** This zone is lived in: whoever has his town around needs a home. */
    near: [{ zone: number }, void];
  }
  interface Replicas {
    /** Key: zone. `dry`: nobody has changed its batteries. */
    storyRelay: { zone: number; at: Vec; dry: boolean };
    /** Key: key of the character. */
    storyHome: { character: string; at: Pos };
    /** Key: key of the chapter. While a choice is open. */
    storyVote: { chapter: string; until: number; stations: number; shares: { option: string; percent: number }[] };
  }
  interface Effects {
    /** Somebody does this step beside you: you do it with him. */
    'story.join': { story: string; step: string; at: Pos };
    /** A piece of the Register, from hand to hand. */
    'story.fragment': { fragment: string; from: string };
    /** Test mode: see the command `story`. */
    'story.test': { args: string[] };
    /** What he did in a zone that is not his: a kill across a border, the other side of a trade. */
    'story.fact': { name: string; data: object };
    'story.ask': { player: number; name: string; mine: string; theirs: string };
  }
  interface Mail {
    /** To the zone of `at`, by lot O: what a choice leaves there. */
    'story.spawn': { at: Pos; structure?: string; mob?: string; qty: number };
    /** To the service, by lot O: somebody has changed the batteries of the relay at `at`, or taken them. */
    'story.tend': { at: Vec; dry: boolean };
  }
  interface BusMessages {
    /** A character has just spoken on a relay. `story`: the one he was asking about. */
    'story.said': { zone: number; character: string; story?: string };
    /** Somebody looks for the place of his story: what marks it stands there for a few seconds more, or is gone. */
    'story.sign': { what: string; at: Pos; gone: boolean };
    /** Test mode: so many cities linked. */
    'story.cities': { total: number };
  }
}
/** A line to be said: of the character, or of one of his stories. */
export type Wanted = { character: string; story?: string };
export type Note = { id: number; player: number; at: number; story?: number; text: I18nText };
