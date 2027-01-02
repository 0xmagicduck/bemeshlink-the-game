import type { Pos } from '@bml/shared';

/**
 * Between this lot and lot G, who owns `build.place` and `build.remove`. Both sides see what the other answers.
 */
declare module '@bml/shared/registry' {
  interface Questions {
    /** Lot Q. May he put this there? Asked by lot G in place of all it checks itself but the reach and the cost; no answer for what is not a matter of houses. `at` is the top left tile. */
    placing: [{ player: number; structure: number; at: Pos; rot: number }, { why?: string } | undefined];
    /** Lot G. Pays for a structure and builds it there, the place being already accepted: a plan, a step undone. */
    'structure.place': [{ player: number; structure: number; at: Pos; rot: number }, { why: string } | { entity: number }];
    /** Lot G. `build.remove` without the reach, for a step undone. */
    'structure.take': [{ player: number; entity: number }, { why: string } | undefined];
  }
}
