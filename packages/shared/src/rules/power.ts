import { weatherAt, daylight } from './time.ts';

/** An installation: everything linked by cables around one battery bank. Energy is integrated from timestamps, never tick by tick. */
export type PowerState = { chargeWh: number; capacityWh: number; at: number };
export type PowerLoad = { drawW: number; /** Constant supply that never stops: water wheel */ supplyW: number; /** One entry for each supply that ends: a generator when its tank is empty (`until`, game time), a crank being turned. Negative: a machine that stops by itself, a workshop at the end of its queue */ fuel?: { w: number; until: number }[]; solarW: number; windW: number };

const HOUR = 3_600_000;
/** Precision of the solar and wind integration. */
const STEP_MS = 5 * 60_000;
/** Beyond this, a day is representative: a base left for a month must not cost thousands of steps. */
const MAX_STEPS = 24 * 12;

/** Share of the sun that a world event hides there and then, 0 to 1. Lot J answers in every server process; nothing is hidden without it. */
export const haze = { at: (_now: number, _x: number, _y: number): number => 0 };

/** Average supply in watts at a time and place. */
export function supplyAt(load: PowerLoad, now: number, x: number, y: number): number {
  const constant = (load.fuel ?? []).reduce((w, f) => (now < f.until ? w + f.w : w), load.supplyW);
  if (load.solarW === 0 && load.windW === 0) return constant;
  const sky = weatherAt(now, x, y);
  const sun = daylight(now, x) * (sky.kind === 'clear' ? 1 : sky.kind === 'cloudy' || sky.kind === 'fog' ? 0.5 : 0.2) * (1 - haze.at(now, x, y));
  return constant + load.solarW * sun + load.windW * Math.min(sky.wind / 12, 1);
}

/**
 * Advances an installation to `now`. `on` is the share of the time the loads were supplied, and `supplied` whether
 * they are at the end.
 */
export function advancePower(state: PowerState, load: PowerLoad, now: number, x: number, y: number): PowerState & { on: number; supplied: boolean } {
  const elapsed = Math.max(now - state.at, 0);
  const end = Math.min(...(load.fuel ?? []).map((f) => f.until).filter((t) => t > state.at));
  if (end < now) {
    const before = advancePower(state, load, end, x, y);
    const after = advancePower(before, load, now, x, y);
    return { ...after, on: (before.on * (end - state.at) + after.on * (now - end)) / elapsed };
  }
  const steps = Math.min(Math.max(Math.ceil(elapsed / STEP_MS), 1), MAX_STEPS);
  const ms = elapsed / steps;
  let charge = Math.min(state.chargeWh, state.capacityWh);
  let onMs = 0;
  let supplied = load.drawW === 0;
  for (let i = 0; i < steps; i++) {
    const net = supplyAt(load, state.at + (i + 0.5) * ms, x, y) - load.drawW;
    const after = charge + (net * ms) / HOUR;
    supplied = after > 0 || net >= 0;
    onMs += supplied ? ms : (charge / -net) * HOUR;
    charge = Math.min(Math.max(after, 0), state.capacityWh);
  }
  return { chargeWh: charge, capacityWh: state.capacityWh, at: Math.max(now, state.at), on: elapsed ? onMs / elapsed : supplied ? 1 : 0, supplied };
}

/** Seconds before the battery is empty at a constant rate, undefined if it does not go down. */
export const autonomy = (chargeWh: number, drawW: number, supplyW: number): number | undefined => (drawW > supplyW ? Math.floor((chargeWh / (drawW - supplyW)) * 3600) : undefined);
