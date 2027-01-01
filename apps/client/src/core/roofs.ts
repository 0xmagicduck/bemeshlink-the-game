/** Farther from the edge than this, a roof is flat. */
const ROOF_REACH = 7;
/** What a roof looks like from the plan of its building: it rises from every edge, and each slope has its light. */
export function roofSlope(cover: (x: number, y: number) => boolean): { light(x: number, y: number): number; ridge(x: number, y: number): boolean; deep(x: number, y: number): boolean } {
  const known = new Map<number, number>();
  // The last row of a house is its front wall, and has no roof.
  const roof = (x: number, y: number): boolean => cover(x, y) && cover(x, y + 1);
  const height = (x: number, y: number): number => {
    const key = y * 4096 + x;
    let h = known.get(key);
    if (h !== undefined) return h;
    h = 0;
    if (roof(x, y)) for (h = 1; h < ROOF_REACH; h++) {
      const [far, across] = [h, Math.ceil(h * 0.7)];
      if (!roof(x - far, y) || !roof(x + far, y) || !roof(x, y - far) || !roof(x, y + far) || !roof(x - across, y - across) || !roof(x + across, y - across) || !roof(x - across, y + across) || !roof(x + across, y + across)) break;
    }
    known.set(key, h);
    return h;
  };
  // Where the two slopes of a narrow building meet, in the middle of a column.
  const top = (x: number, y: number): boolean => {
    if (!roof(x, y)) return false;
    let [above, below] = [0, 0];
    while (above <= ROOF_REACH && roof(x, y - above - 1)) above++;
    while (below <= ROOF_REACH && roof(x, y + below + 1)) below++;
    return above <= ROOF_REACH && below <= ROOF_REACH && above === Math.ceil((above + below) / 2);
  };
  const bounded = (v: number): number => Math.max(-1, Math.min(1, v / 2));
  return {
    // The light comes from the front and from the left, as on every drawing.
    light: (x, y) => Math.min(1, 0.8 + 0.1 * bounded(height(x + 1, y) - height(x - 1, y)) - 0.14 * bounded(height(x, y + 1) - height(x, y - 1))),
    // A ridge shorter than that is a step of a building across the grid: its slopes say enough.
    ridge: (x, y) => {
      if (!top(x, y)) return false;
      let run = 1;
      for (let i = 1; i < 4 && top(x - i, y); i++) run++;
      for (let i = 1; i < 4 && top(x + i, y); i++) run++;
      return run >= 4;
    },
    deep: (x, y) => height(x, y) >= 3,
  };
}
