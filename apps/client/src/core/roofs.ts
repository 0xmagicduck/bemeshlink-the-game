/** Farther from the edge than this, a roof is flat. */
const ROOF_REACH = 7;
/** A hole with a roof this near on its four sides is a courtyard. */
const YARD = [1, 2, 3];
/** The light of a slope is the mean of this many tiles around. */
const SOFT = 2;
/** What a roof looks like from the plan of its building: it rises from every edge, and each slope has its light. */
export function roofSlope(cover: (x: number, y: number) => boolean): { light(x: number, y: number): number; ridge(x: number, y: number): boolean; deep(x: number, y: number): boolean } {
  const once = (f: (x: number, y: number) => number): ((x: number, y: number) => number) => {
    const known = new Map<number, number>();
    return (x, y) => {
      const key = y * 4096 + x;
      const old = known.get(key);
      if (old !== undefined) return old;
      const v = f(x, y);
      known.set(key, v);
      return v;
    };
  };
  // The last row of a house is its front wall, and has no roof.
  const roof = (x: number, y: number): boolean => cover(x, y) && cover(x, y + 1);
  // A small courtyard is a hole in a roof, not one more edge that the slopes come down to.
  const within = (x: number, y: number): boolean => roof(x, y) || [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => YARD.some((n) => roof(x + dx! * n, y + dy! * n)));
  const rise = once((x, y) => {
    if (!within(x, y)) return 0;
    let h = 1;
    for (; h < ROOF_REACH; h++) {
      const [far, across] = [h, Math.ceil(h * 0.7)];
      if (!within(x - far, y) || !within(x + far, y) || !within(x, y - far) || !within(x, y + far) || !within(x - across, y - across) || !within(x + across, y - across) || !within(x - across, y + across) || !within(x + across, y + across)) break;
    }
    return h;
  });
  // Where the two slopes of a narrow building meet, in the middle of a column.
  const top = (x: number, y: number): boolean => {
    if (!roof(x, y)) return false;
    let [above, below] = [0, 0];
    while (above <= ROOF_REACH && roof(x, y - above - 1)) above++;
    while (below <= ROOF_REACH && roof(x, y + below + 1)) below++;
    return above <= ROOF_REACH && below <= ROOF_REACH && above === Math.ceil((above + below) / 2);
  };
  const bounded = (v: number): number => Math.max(-1, Math.min(1, v / 2));
  // The light comes from the front and from the left, as on every drawing.
  const lit = once((x, y) => 0.1 * bounded(rise(x + 1, y) - rise(x - 1, y)) - 0.14 * bounded(rise(x, y + 1) - rise(x, y - 1)));
  return {
    // Smoothed: each step of a crooked wall would otherwise draw a square stain on the slates.
    light: (x, y) => {
      let [sum, tiles] = [0, 0];
      for (let dy = -SOFT; dy <= SOFT; dy++) for (let dx = -SOFT; dx <= SOFT; dx++) if (rise(x + dx, y + dy)) {
        const weight = (SOFT + 1 - Math.abs(dx)) * (SOFT + 1 - Math.abs(dy));
        sum += weight * lit(x + dx, y + dy);
        tiles += weight;
      }
      return Math.min(1, 0.8 + sum / Math.max(1, tiles));
    },
    // A ridge shorter than that is a step of a building across the grid: its slopes say enough.
    ridge: (x, y) => {
      if (!top(x, y)) return false;
      let run = 1;
      for (let i = 1; i < 4 && top(x - i, y); i++) run++;
      for (let i = 1; i < 4 && top(x + i, y); i++) run++;
      return run >= 4;
    },
    deep: (x, y) => rise(x, y) >= 3,
  };
}
