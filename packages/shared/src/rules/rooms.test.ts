import { expect, test } from 'vitest';
import { planBuilding } from './q-homes/index.ts';
import { ROOM_TILES, roomAround } from './rooms.ts';

const probe = (rows: string[]) => ({ covered: (x: number, y: number) => 'f#D'.includes(rows[y]?.[x] ?? '.'), encloses: (x: number, y: number) => '#D'.includes(rows[y]?.[x] ?? '.') });

test('a room stops at its walls and doors, and a hole in the roof or the wall opens it', () => {
  expect(roomAround(1, 1, probe(['#####', '#ff##', '#ffD.', '#####']))).toHaveLength(4);
  expect(roomAround(1, 1, probe(['#####', '#ff##', '#fff.', '#####']))).toBeUndefined();
  expect(roomAround(1, 1, probe(['#####', '#f.##', '#ffD.', '#####']))).toBeUndefined();
  expect(roomAround(4, 2, probe(['#####', '#ff##', '#ffD.', '#####']))).toBeUndefined();
  const seen: { x: number; y: number }[] = [];
  expect(roomAround(0, 0, { covered: () => true, encloses: () => false }, seen)).toBeUndefined();
  expect(seen.length).toBe(ROOM_TILES);
});

test('a building has a door that leads to every tile of its floor, and the same plan each time', () => {
  for (let seed = 0; seed < 30; seed++) {
    const input = { footprint: new Uint8Array(9 * 7).fill(1), width: 9, seed };
    const { tiles } = planBuilding(input);
    expect(planBuilding(input).tiles).toEqual(tiles);
    const at = (x: number, y: number) => tiles.find((t) => t.x === x && t.y === y)?.tile;
    const door = tiles.find((t) => t.tile === 'door')!;
    const inside = [[0, 1], [0, -1]].map(([dx, dy]) => [door.x + dx!, door.y + dy!] as const).find(([x, y]) => at(x, y) === 'floor')!;
    const room = roomAround(inside[0], inside[1], { covered: (x, y) => at(x, y) !== undefined, encloses: (x, y) => at(x, y) !== 'floor' });
    expect(room).toHaveLength(tiles.filter((t) => t.tile === 'floor').length);
  }
});
