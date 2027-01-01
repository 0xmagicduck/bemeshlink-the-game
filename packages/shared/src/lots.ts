/** The order fixes the content id range of each lot: never reorder. */
export const LOTS = ['a-world', 'b-zones', 'c-render', 'd-radio', 'e-content', 'f-art', 'g-survival', 'h-combat', 'i-clans', 'j-director', 'k-interface', 'l-accounts', 'm-audio', 'n-economy', 'o-story', 'p-mines', 'q-homes', 'r-animals'] as const;
export type Lot = (typeof LOTS)[number];
