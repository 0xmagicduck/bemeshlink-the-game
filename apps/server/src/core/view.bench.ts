import { content } from '@bml/content';
import { type StructureDef, ZONE_TILES, chunkIdAt, zoneIdAt } from '@bml/shared';
import { writeSnapshot } from './interest.ts';
import { Ent, type OwnedZone, PlayerEnt, World, chunksAround } from './world.ts';

/**
 * Cost per tick of the snapshots of 100 players who run around a furnished base: two closed houses, 576 structures.
 * `node apps/server/src/core/view.bench.ts`. The whole tick has 50 ms.
 */
const base = { name: { fr: '', en: '' }, size: { w: 1, h: 1 }, cost: [], hp: 1, color: 0 };
const [WALL, WINDOW, LAMP, ROOF, DOOR] = [1, 2, 3, 4, 5];
const defs: StructureDef[] = [
  { ...base, id: WALL, key: 'wall', category: 'wall', solid: true, opaque: true, encloses: true },
  { ...base, id: WINDOW, key: 'window', category: 'wall', solid: true, encloses: true },
  { ...base, id: LAMP, key: 'lamp', category: 'light', solid: false },
  { ...base, id: ROOF, key: 'roof', category: 'roof', solid: false, roof: true },
  { ...base, id: DOOR, key: 'door', category: 'door', solid: true, opaque: true, encloses: true, opens: true },
];
content.structures.byId = (id) => defs[id - 1];
const SIDE = 12;
const TICKS = 300;

function measure(what: string, glass: (x: number, y: number) => boolean, running: boolean, door = false, works = false, travels = false): void {
  const world = new World();
  const area = ZONE_TILES * ZONE_TILES;
  const zone: OwnedZone = { id: zoneIdAt(0, 0), epoch: 1, levels: new Map(), pois: [], data: {}, dataDirty: false, changes: new Map(), generated: new Map(), wantedAt: 0, read: '' };
  world.zones.set(zone.id, zone);
  world.addLevel(zone, 0, { ground: new Uint8Array(area).fill(content.grounds.need('grass').id), objects: new Uint16Array(area), biomes: new Uint8Array(256), pois: [] });
  let id = 1;
  const build = (def: number, x: number, y: number): Ent => {
    const e = new Ent(id++, 'structure', def, { x: x + 0.5, y: y + 0.5, level: 0 }, {});
    world.add(e);
    return e;
  };
  let first: Ent | undefined;
  let pane: Ent | undefined;
  for (const left of [34, 50]) {
    for (let y = 0; y < SIDE; y++) {
      for (let x = 0; x < SIDE; x++) {
        build(ROOF, left + x, 40 + y);
        const edge = x === 0 || y === 0 || x === SIDE - 1 || y === SIDE - 1;
        const isDoor = door && !first && edge;
        if (works && left + x === 40 && y === 0) continue;
        const e = build(isDoor ? DOOR : !edge ? LAMP : glass(x, y) ? WINDOW : WALL, left + x, 40 + y);
        if (isDoor) first = e;
      }
    }
  }
  const players = Array.from({ length: 100 }, (_, i) => {
    const p = new PlayerEnt(id++, 'player', 0, { x: 34.5 + (i % 28), y: i % 2 ? 53 + (i % 13) : 39 - (i % 13), level: 0 }, {});
    world.add(p);
    return p;
  });
  const times: number[] = [];
  for (let tick = 0; tick < TICKS; tick++) {
    if (running) {
      for (const [i, p] of players.entries()) {
        // 6.4 tiles per second, back and forth in front of the houses, each on his own line.
        const lap = (tick * 0.64 + i * 3.7) % 60;
        world.place(p, { ...p.pos, x: 33 + Math.min(lap, 60 - lap) });
      }
    }
    if (first) world.set(first, { open: tick % 2 === 0 });
    if (works) {
      // The same pane of glass, taken away and put back.
      if (pane) world.remove(pane);
      pane = tick % 2 ? undefined : build(WINDOW, 40, 40);
    }
    // Somebody else walks along a border of another zone: new chunks every second.
    if (travels && tick % 10 === 0) for (let y = 0; y < 5; y++) world.knowChunk(chunkIdAt(4 * ZONE_TILES + tick * 3.2, 4 * ZONE_TILES + y * 32, 0), true);
    const from = performance.now();
    for (const p of players) writeSnapshot(world, tick, { known: p.known, chunks: chunksAround(p.pos, 1), reset: false, ghosts: true, eye: p });
    times.push(performance.now() - from);
    world.endTick();
  }
  const sorted = times.slice(5).toSorted((a, b) => a - b);
  const at = (q: number): string => `${sorted[Math.floor(sorted.length * q)]!.toFixed(1).padStart(6)} ms`;
  const seen = players.reduce((n, p) => n + p.known.size, 0);
  console.log(`${what.padEnd(34)} p50 ${at(0.5)}  p95 ${at(0.95)}  first ${times[0]!.toFixed(1).padStart(6)} ms  (${seen} known, ${new Set(players.map((p) => chunkIdAt(p.pos.x, p.pos.y, 0))).size} chunks)`);
}

const middle = (x: number, y: number): boolean => x === 6 || y === 6;
for (const running of [false, true]) {
  const how = running ? 'running' : 'standing';
  measure(`no window, ${how}`, () => false, running);
  measure(`one window per wall, ${how}`, middle, running);
  measure(`all glass, ${how}`, () => true, running);
}
measure('windows, a door moves every tick', middle, true, true);
measure('all glass, a door moves every tick', () => true, true, true);
measure('all glass, a wall moves every tick', () => true, true, false, true);
measure('all glass, a trip far away', () => true, true, false, false, true);
measure('same, and a door every tick', () => true, true, true, false, true);
