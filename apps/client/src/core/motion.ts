const query = matchMedia('(prefers-reduced-motion: reduce)');
/** Read each time: the setting may change while the game runs. */
export const still = (): boolean => query.matches;
