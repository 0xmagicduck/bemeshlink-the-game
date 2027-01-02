import type { PowerLoad } from '../power.ts';

/** Tiles a power line crosses between two things, and how many lines hold on one. */
export const WIRE_TILES = 12;
export const MAX_WIRES = 8;

/** Everything joined by lines, from one of them. `linksOf` is undefined for what is not there. */
export function joined(start: number, linksOf: (id: number) => readonly number[] | undefined): number[] {
  const out = [start];
  const known = new Set(out);
  for (const id of out) for (const next of linksOf(id) ?? []) {
    if (known.has(next) || !linksOf(next)) continue;
    known.add(next);
    out.push(next);
  }
  return out;
}

export type Member = { drawW?: number; supplyW?: number; source?: 'solar' | 'wind' | 'crank' | 'fuel' | 'water'; capacityWh?: number; /** End of its tank, or of the crank being turned */ until?: number; /** A machine that stops when its queue is done */ work?: { w: number; until: number }; on: boolean };
/** The load of a whole installation. What is switched off neither draws nor gives; a battery is always there. */
export function loadOf(members: readonly Member[]): PowerLoad & { capacityWh: number } {
  const load = { drawW: 0, supplyW: 0, solarW: 0, windW: 0, fuel: [] as { w: number; until: number }[], capacityWh: 0 };
  for (const m of members) {
    load.capacityWh += m.capacityWh ?? 0;
    if (!m.on) continue;
    load.drawW += m.drawW ?? 0;
    if (m.work) load.fuel.push({ w: -m.work.w, until: m.work.until });
    const w = m.supplyW ?? 0;
    if (!w) continue;
    if (m.source === 'solar') load.solarW += w;
    else if (m.source === 'wind') load.windW += w;
    else if (m.source === 'fuel' || m.source === 'crank') {
      if (m.until !== undefined) load.fuel.push({ w, until: m.until });
    } else load.supplyW += w;
  }
  return load;
}
/** What it draws now, machines at work included. */
export const drawnAt = (load: PowerLoad, now: number): number => (load.fuel ?? []).reduce((w, f) => (f.w < 0 && now < f.until ? w - f.w : w), load.drawW);
