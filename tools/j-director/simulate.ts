/**
 * Sixty days of the world without the game around it: `node tools/j-director/simulate.ts [days] [seed]`. A square of 12 x 12
 * regions, one of them crowded, a few with some people, the rest empty. Prints what became of it.
 */
import { rng } from '../../packages/shared/src/index.ts';
import { FORCES, type Force, type Region, STEP_MS, pressure, regionAt, settle, step } from '../../apps/server/src/modules/j-director/world.ts';

export const SIDE = 12;
export const CROWDED = regionAt(506, 506);
const SOME = [regionAt(503, 503), regionAt(509, 508), regionAt(502, 509), regionAt(508, 502)];
export type Run = { world: Map<number, Region>; /** Regions held by each, at the end of each day */ held: Record<Force, number>[]; low: Map<number, number>; changes: number; facts: number; crowd: number[]; longest: number };

/** `people`: in the crowded region, each gathering 400 things and killing 8 beasts and 2 enemies a day. */
export function simulate(days: number, seed: number, people = 60): Run {
  const draw = rng(seed);
  const world = new Map<number, Region>();
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) world.set(regionAt(500 + x, 500 + y), settle(draw, 0));
  const run: Run = { world, held: [], low: new Map([...world.keys()].map((id) => [id, 1])), changes: 0, facts: 0, crowd: [], longest: 0 };
  /** Marches under way: about as many as the service draws. */
  const marches = new Map<number, { march: Force; until: number }>();
  const since = new Map<number, number>();
  for (let n = 1; n <= (days * 86_400_000) / 12 / STEP_MS; n++) {
    const day = (n * STEP_MS * 12) / 86_400_000;
    for (const [id, share] of [[CROWDED, 1], ...SOME.map((id) => [id, 0.1])] as const) {
      const { got } = world.get(id)!;
      got.gathered = (people * share * 400) / 4;
      got.hunted = (people * share * 8) / 4;
      for (const f of FORCES) got[f] = (people * share * 2) / 12;
    }
    for (const [id, m] of marches) if (m.until <= n) marches.delete(id);
    for (const id of world.keys()) if (!marches.has(id) && draw.chance(1 / 40)) marches.set(id, { march: draw.weighted({ drifters: pressure(world, id, 'drifters'), mutes: pressure(world, id, 'mutes'), machine: pressure(world, id, 'machine') }) as Force, until: n + draw.int(2, 4) });
    for (const f of step(world, draw, (id) => ({ ...(marches.has(id) && { march: marches.get(id)!.march }) }))) {
      run.facts++;
      if (f.kind === 'taken') run.changes++;
      if (f.kind === 'taken' || f.kind === 'left') {
        run.longest = Math.max(run.longest, day - (since.get(f.region) ?? day));
        if (f.kind === 'taken') since.set(f.region, day);
        else since.delete(f.region);
      }
    }
    for (const [id, r] of world) run.low.set(id, Math.min(run.low.get(id)!, r.resources, r.wildlife));
    if (n % 4) continue;
    run.held.push(Object.fromEntries(FORCES.map((f) => [f, [...world.values()].filter((r) => r.held === f).length])) as Record<Force, number>);
    run.crowd.push(world.get(CROWDED)!.resources);
  }
  return { ...run, longest: Math.max(run.longest, ...[...since.values()].map((d) => days - d)) };
}

if (import.meta.main) {
  const [days = 60, seed = 1] = process.argv.slice(2).map(Number);
  const t = performance.now();
  const { held, low, changes, crowd, longest, world } = simulate(days, seed);
  const ms = performance.now() - t;
  const pc = (v: number): string => `${Math.round(v * 100)} %`;
  console.log(`${world.size} regions, ${days} days, seed ${seed}: ${ms.toFixed(0)} ms, ${((ms / days / 4) * 1000).toFixed(0)} µs a step`);
  console.log('day      drifters  mutes  machines  nobody');
  for (const [d, h] of held.entries()) if (d % 5 === 4) console.log(`${String(d + 1).padStart(3)} ${FORCES.map((f) => String(h[f]).padStart(8)).join('')} ${String(world.size - FORCES.reduce((s, f) => s + h[f], 0)).padStart(8)}`);
  for (const f of FORCES) console.log(`${f}: ${pc(held.reduce((s, h) => s + h[f], 0) / held.length / world.size)} of the regions on average, ${pc(Math.min(...held.map((h) => h[f])) / world.size)} to ${pc(Math.max(...held.map((h) => h[f])) / world.size)}`);
  console.log(`${changes} regions changed hands, ${(days * world.size / changes).toFixed(1)} days between two in one region; the longest hold lasted ${longest.toFixed(1)} days`);
  console.log(`crowded region, resources: lowest ${pc(Math.min(...crowd))}, at the end ${pc(crowd.at(-1)!)}; lowest level of anything anywhere: ${pc(Math.min(...low.values()))}`);
  // Everybody leaves: how long before it is itself again?
  let n = 0;
  const gone = rng(seed + 1);
  for (; world.get(CROWDED)!.resources < 0.8; n++) step(world, gone);
  console.log(`once people are gone, it is back to 80 % after ${(n / 4).toFixed(1)} days`);
}
