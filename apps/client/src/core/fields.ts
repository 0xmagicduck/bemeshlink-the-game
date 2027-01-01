/** Whether furrows are drawn on a tile: a ploughed one, or the bare row that parts two of them. Never a road, a track or a hedge between two fields. */
export function ploughed(ground: (dx: number) => string | undefined): boolean {
  if (ground(0) !== 'dirt') return ground(0) === 'furrows';
  // A bare row is one tile wide, or two.
  return [[1, 1], [1, 2], [2, 1]].some(([west, east]) => ground(-west!) === 'furrows' && ground(east!) === 'furrows' && (west === 1 || ground(-1) === 'dirt') && (east === 1 || ground(1) === 'dirt'));
}
