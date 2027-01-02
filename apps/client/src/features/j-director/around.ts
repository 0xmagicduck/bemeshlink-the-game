import { type Vec, ZONE_TILES, deltaX, zoneOrigin } from '@bml/shared';

/** The sheet of a station: what it shows of the country, and where its marks and names go. In pixels, from the top left. */
export const HEIGHT = 224;
/** Towns it tries to show. The others are there if they happen to fit. */
const SHOWN = 4;
/** The first neighbour is the one to reach: the country between the two must be read, whatever lies further. */
export const APART = 36;
/** Tiles across, at least. */
const CLOSE = 8192;

export const middle = (cell: number): Vec => {
  const o = zoneOrigin(cell);
  return { x: o.x + ZONE_TILES / 2, y: o.y + ZONE_TILES / 2 };
};
/** `second`: what is written under the name, where there is room. */
type Town = { name: string; cell: number; state: string; second: string };
type Box = readonly [left: number, top: number, right: number, bottom: number];

/** `towns`: the station, then the others from the nearest. */
export function layout<T extends Town>(towns: T[], width: number) {
  const centre = middle(towns[0]!.cell);
  const from = (t: Town): Vec => ({ x: deltaX(centre.x, middle(t.cell).x), y: middle(t.cell).y - centre.y });
  const away = towns.slice(1, SHOWN + 1).map(from);
  // Room is kept on the sides for the names.
  const holding = (n: number): number => Math.max(CLOSE, ...away.slice(0, n).map((a) => Math.max(Math.abs(a.x) / 0.34, (Math.abs(a.y) * (width || 360)) / HEIGHT / 0.4)));
  let shown = away.length;
  while (shown > 1 && (Math.hypot(away[0]!.x, away[0]!.y) / holding(shown)) * width < APART) shown--;
  const span = holding(shown);

  const taken: Box[] = [];
  const marks = towns.flatMap((t) => {
    const a = from(t);
    const [x, y] = [width / 2 + (a.x / span) * width, HEIGHT / 2 + (a.y / span) * width];
    if (x < 8 || x > width - 8 || y < 14 || y > HEIGHT - 14) return [];
    taken.push([x - 7, y - 7, x + 7, y + 7]);
    return [{ ...t, x, y }];
  });
  // Each name takes the first free side of its mark, without its state where there is no room for both: the mark tells it too. The one to reach goes first.
  const names = [...marks.slice(1, 2), ...marks.slice(0, 1), ...marks.slice(2)].flatMap((m) => {
    const here = m === marks[0];
    for (const second of m.second ? [m.second, ''] : ['']) {
      const w = Math.max(m.name.length * (here ? 10 : 8), second.length * 7) + 4;
      const h = (here ? 24 : 18) + (second ? 15 : 0);
      const sides = [[m.x + 10, m.y - h / 2], [m.x - 10 - w, m.y - h / 2], [m.x - w / 2, m.y - 9 - h], [m.x - w / 2, m.y + 9]] as const;
      const at = sides.find(([x, y]) => x > 2 && x + w < width - 2 && y > 2 && y + h < HEIGHT - 2 && !taken.some(([l, t, r, b]) => x < r && x + w > l && y < b && y + h > t));
      if (!at) continue;
      taken.push([at[0], at[1], at[0] + w, at[1] + h]);
      return [{ ...m, second, left: at[0], top: at[1], w, end: at === sides[1], mid: at === sides[2] || at === sides[3] }];
    }
    return [];
  });
  return { span, marks, names };
}
