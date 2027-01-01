import type { RadioBand, ServerMessages, Spoken } from '@bml/shared';
import { TRIES } from '@bml/shared/rules/d-radio/lora';

export type Progress = ServerMessages['radio.progress'];
export type Target = ServerMessages['radio.message']['to'];
export type Line = { id: number; at: number; from?: string; text: Spoken; signal?: { snr: number; rssi: number }; hops?: number; /** Of what was heard, for a bearing */ heard?: number; ref?: number; /** Band it was sent on */ band?: RadioBand; /** Attempts so far, and how many there may be */ tries?: number; most?: number; steps?: Progress[] };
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
/** A new attempt begins again from the first step: it says why the last one failed. */
export const addStep = (threads: Threads, p: Progress): Threads =>
  Object.fromEntries(Object.entries(threads).map(([key, lines]) => [key, lines.some((l) => l.ref === p.ref) ? lines.map((l) => (l.ref === p.ref ? p.result === 'sent' ? { ...l, steps: [p], tries: (l.tries ?? 0) + 1, most: l.most ?? (p.of === undefined ? 0 : TRIES.direct) + TRIES.flood } : { ...l, steps: [...(l.steps ?? []), p] } : l)) : lines]));

/** It arrived, at somebody who does not want it: the failure bears his name, without a place. */
const refused = (p: Progress): boolean => p.result === 'failed' && p.callsign !== undefined && p.cell === undefined;

/** Where a message has got to: the line that is drawn, and what is said under it. */
export type Way = { done: number; total: number; state: 'waiting' | 'sent' | 'relayed' | 'delivered' | 'failed'; last?: Progress; through: Progress[] };
export function wayOf(steps: readonly Progress[] = []): Way {
  const last = steps.findLast((s) => s.result !== 'relayed') ?? undefined;
  // Flooded, it follows one way, then may find another: the last news of each step is right, as far as the last one goes.
  const by = new Map(steps.filter((s) => s.result === 'relayed' && (!last || !(last.result === 'delivered' || refused(last)) || s.hop < last.hop)).map((s) => [s.hop, s]));
  const through = [...by.values()].toSorted((a, b) => a.hop - b.hop);
  const state = last?.result === 'delivered' || last?.result === 'failed' ? last.result : through.length ? 'relayed' : (last?.result ?? 'waiting');
  const far = Math.max(0, ...through.map((t) => t.hop));
  const done = state === 'delivered' ? Math.max(last!.hop, far + 1) : state === 'failed' ? Math.min(far, Math.max(last!.hop - 1, 0)) : far;
  return { done, total: Math.max(last?.of ?? 0, state === 'delivered' ? done : far + 1, last?.hop ?? 0, 1), state, ...(last && { last }), through };
}

/** Real or not, a message that had no news for so long has none to expect: whoever carried it may have been killed. A channel acknowledges nothing. */
const SILENCE_MS = 3 * 60_000;
export function isLost(key: string, line: Line, now: number): boolean {
  const { state, through } = wayOf(line.steps);
  return state !== 'delivered' && state !== 'failed' && !(key.startsWith('c:') && state === 'relayed') && now - (through.at(-1)?.at ?? line.steps?.at(-1)?.at ?? line.at) > SILENCE_MS;
}
/** The room got it, and does not know who wrote. */
export const isRefused = (key: string, p: Progress | undefined): boolean => key.startsWith('r:') && p !== undefined && refused(p);

/** Kept on this device only: the server does not remember what people told each other. */
export const save = (player: number, threads: unknown, what = ''): void => {
  try {
    localStorage.setItem(`bml.radio.${what}${player}`, JSON.stringify(threads));
  } catch {
    // Full, or refused by the browser: the conversation lasts as long as the page.
  }
};
export const restore = <T = Threads>(player: number, what = ''): T => {
  try {
    return JSON.parse(localStorage.getItem(`bml.radio.${what}${player}`) ?? '{}') as T;
  } catch {
    return {} as T;
  }
};
