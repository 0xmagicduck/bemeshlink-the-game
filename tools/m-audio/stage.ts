import type { CueParams, Situation, Volumes } from '../../apps/client/src/core/sound.ts';
import { type Place, produce } from '../../apps/client/src/features/m-audio/bank.ts';
import { RATE } from '../../apps/client/src/features/m-audio/dsp.ts';
import { Engine } from '../../apps/client/src/features/m-audio/engine.ts';
import type { Mood, Piece } from '../../apps/client/src/features/m-audio/score.ts';
import { rng } from '../../packages/shared/src/rules/rng.ts';

/** Runs in the browser: the real engine of the game, on a context that writes a file instead of playing. */
export type Act = { at: number } & (
  | { cue: string; params?: CueParams }
  | { sustain: string; id?: string; params?: CueParams }
  | { situation: Partial<Situation & { title: boolean }> }
  | { once: Piece; mood?: Mood }
  | { place: Place }
  | { volumes: Partial<Volumes> }
);
export const CALM: Situation & { title: boolean } = { time: 'day', biome: 'plain', danger: 0, combat: false, boss: undefined, base: false, raid: false, dead: false, radioContact: false, title: false };
/** Those of a new player (`core/sound.ts`). */
const VOLUMES: Volumes = { music: 0.6, ambience: 0.7, effects: 0.8, radio: 0.9, interface: 0.6, muted: false };

export async function play(acts: Act[], seconds: number, seed: number): Promise<{ sides: string[]; ms: number; voices: number; notes: number; lasting: number; pieces: [number, string][] }> {
  const ctx = new OfflineAudioContext(2, seconds * RATE, RATE);
  const r = rng(seed);
  let t = 0;
  const engine = new Engine(ctx, produce, { now: () => t, random: r.next, seed });
  engine.volumes(VOLUMES);
  let situation = CALM;
  const silent = !acts.some((a) => 'situation' in a || 'once' in a);
  const waiting = acts.toSorted((a, b) => a.at - b.at);
  const most = { voices: 0, notes: 0, lasting: 0 };
  const pieces: [number, string][] = [];
  for (; t < seconds; t += 0.05) {
    while (waiting[0] && waiting[0].at <= t) {
      const act = waiting.shift()!;
      if ('cue' in act) engine.cue(act.cue, act.params ?? {});
      else if ('sustain' in act) engine.sustain(act.sustain, act.id ?? 0, act.params);
      else if ('situation' in act) engine.situation((situation = { ...situation, ...act.situation }));
      else if ('once' in act) engine.once(act.once, act.mood);
      else if ('place' in act) engine.place(act.place);
      else engine.volumes({ ...VOLUMES, ...act.volumes });
    }
    if (!silent) engine.tick();
    const c = engine.counts();
    if (c.piece && c.piece !== pieces.at(-1)?.[1]) pieces.push([Math.round(t * 10) / 10, c.piece]);
    for (const k of ['voices', 'notes', 'lasting'] as const) most[k] = Math.max(most[k], c[k]);
  }
  const before = performance.now();
  const buffer = await ctx.startRendering();
  const ms = performance.now() - before;
  const sides = await Promise.all([0, 1].map(async (c) => {
    const reader = new FileReader();
    const done = new Promise((then) => reader.addEventListener('load', then));
    reader.readAsDataURL(new Blob([buffer.getChannelData(c)]));
    await done;
    return (reader.result as string).slice((reader.result as string).indexOf(',') + 1);
  }));
  return { sides, ms, ...most, pieces };
}
