import type { ServerMessages, Spoken } from '@bml/shared';

export type Progress = ServerMessages['radio.progress'];
export type Target = ServerMessages['radio.message']['to'];
export type Line = { id: number; at: number; from?: string; text: Spoken; signal?: { snr: number; rssi: number }; hops?: number; /** Of what was heard, for a bearing */ heard?: number; ref?: number; steps?: Progress[] };
export type Threads = Record<string, Line[]>;

/** What was said on the air in clear, in a channel, with somebody, in a room. */
export const threadOf = (to: Target): string => (to.t === 'clear' ? 'air' : to.t === 'channel' ? `c:${to.channel}` : to.t === 'contact' ? `p:${to.contact}` : `r:${to.room}`);

const KEPT = { lines: 80, threads: 30 };
/** Adds a line once: two sets of the same player may have received it. */
export function addLine(threads: Threads, key: string, line: Line): Threads {
  const before = threads[key] ?? [];
  if (before.some((l) => l.id === line.id)) return threads;
  // Last in the record: the oldest conversation is the first to go.
  const { [key]: _old, ...others } = threads;
  return Object.fromEntries([...Object.entries(others).slice(-(KEPT.threads - 1)), [key, [...before, line].toSorted((a, b) => a.at - b.at).slice(-KEPT.lines)]]);
}
/** A new attempt begins again from the first step. */
export const addStep = (threads: Threads, p: Progress): Threads =>
  Object.fromEntries(Object.entries(threads).map(([key, lines]) => [key, lines.some((l) => l.ref === p.ref) ? lines.map((l) => (l.ref === p.ref ? { ...l, steps: p.result === 'sent' ? [p] : [...(l.steps ?? []), p] } : l)) : lines]));

/** Where a message has got to: the line that is drawn, and what is said under it. */
export type Way = { done: number; total: number; state: 'waiting' | 'sent' | 'relayed' | 'delivered' | 'failed'; last?: Progress; through: Progress[] };
export function wayOf(steps: readonly Progress[] = []): Way {
  const through: Progress[] = [];
  // Flooded, several repeaters take it at the same step: the first one is enough to follow.
  for (const s of steps) if (s.result === 'relayed' && !through.some((t) => t.hop === s.hop)) through.push(s);
  const last = steps.findLast((s) => s.result !== 'relayed') ?? undefined;
  const state = last?.result === 'delivered' || last?.result === 'failed' ? last.result : through.length ? 'relayed' : (last?.result ?? 'waiting');
  const far = Math.max(0, ...through.map((t) => t.hop));
  const done = state === 'delivered' ? Math.max(last!.hop, far + 1) : state === 'failed' ? Math.min(far, Math.max(last!.hop - 1, 0)) : far;
  return { done, total: Math.max(last?.of ?? 0, state === 'delivered' ? done : far + 1, last?.hop ?? 0, 1), state, ...(last && { last }), through };
}

/** Kept on this device only: the server does not remember what people told each other. */
export const save = (player: number, threads: Threads): void => {
  try {
    localStorage.setItem(`bml.radio.${player}`, JSON.stringify(threads));
  } catch {
    // Full, or refused by the browser: the conversation lasts as long as the page.
  }
};
export const restore = (player: number): Threads => {
  try {
    return JSON.parse(localStorage.getItem(`bml.radio.${player}`) ?? '{}') as Threads;
  } catch {
    return {};
  }
};
