import { signal } from '@preact/signals';

/** The set that was picked in the radio sheet. */
export const chosen = signal<number | undefined>(undefined);
/** The set in hand: the one picked, else one that can answer, else one that is on. What the dial shows is what is heard. */
export const inHand = <T extends { id: number; txPower: number; on: boolean }>(nodes: readonly T[]): T | undefined =>
  nodes.find((n) => n.id === chosen.value) ?? nodes.find((n) => n.txPower > 0 && n.on) ?? nodes.find((n) => n.on) ?? nodes[0];
