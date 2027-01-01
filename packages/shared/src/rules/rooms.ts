/** Larger than this, it is not a room any more: a hall without walls, a cave. */
export const ROOM_TILES = 400;

export type RoomProbe = {
  /** Something is above this tile: roof, rock, upper floor. */
  covered(x: number, y: number): boolean;
  /** Wall, window or door, open or not: the room stops there. */
  encloses(x: number, y: number): boolean;
};

/**
 * Tiles of the closed room around a tile, or undefined when it is outside, in a wall, or open to the sky somewhere.
 * The server hides with it, the client lifts the roof with it. `seen` receives the tiles visited when there is no room.
 */
export function roomAround(x: number, y: number, { covered, encloses }: RoomProbe, seen: { x: number; y: number }[] = []): { x: number; y: number }[] | undefined {
  if (encloses(x, y) || !covered(x, y)) return undefined;
  const room = [{ x, y }];
  const known = new Set([`${x},${y}`]);
  for (const at of room) {
    for (const [nx, ny] of [[at.x + 1, at.y], [at.x - 1, at.y], [at.x, at.y + 1], [at.x, at.y - 1]] as const) {
      const key = `${nx},${ny}`;
      if (known.has(key)) continue;
      known.add(key);
      if (encloses(nx, ny)) continue;
      if (!covered(nx, ny) || room.length >= ROOM_TILES) {
        seen.push(...room);
        return undefined;
      }
      room.push({ x: nx, y: ny });
    }
  }
  return room;
}
