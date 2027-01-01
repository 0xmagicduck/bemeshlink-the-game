import { type Pos, deltaX, wrapX } from '../coords.ts';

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

/** A straight line from place to place that `stops` nowhere, nor passes where two walls touch by a corner. The end tiles do not count: one can look at a wall. */
export function lineClear(from: Pos, to: Pos, stops: (x: number, y: number, level: number) => boolean): boolean {
  if (from.level !== to.level) return false;
  const dx = deltaX(from.x, to.x);
  const dy = to.y - from.y;
  const steps = Math.ceil(Math.hypot(dx, dy) * 4);
  let [lastX, lastY] = [Math.floor(from.x), Math.floor(from.y)];
  for (let i = 1; i <= steps; i++) {
    const x = Math.floor(wrapX(from.x + (dx * i) / steps));
    const y = Math.floor(from.y + (dy * i) / steps);
    if (x === lastX && y === lastY) continue;
    if (x !== lastX && y !== lastY && stops(lastX, y, from.level) && stops(x, lastY, from.level)) return false;
    [lastX, lastY] = [x, y];
    if ((x !== Math.floor(to.x) || y !== Math.floor(to.y)) && stops(x, y, from.level)) return false;
  }
  return true;
}

/** A door is used from one side or the other, in view of its threshold. Of a door seen through a wall, nothing. */
export const doorInView = (from: Pos, door: Pos, opaque: (x: number, y: number, level: number) => boolean): boolean =>
  ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).some(([dx, dy]) => {
    const side = { x: wrapX(door.x + dx), y: door.y + dy, level: door.level };
    return !opaque(Math.floor(side.x), Math.floor(side.y), side.level) && lineClear(from, side, opaque);
  });
