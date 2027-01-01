import { content } from '@bml/content';
import { ZONE_AREA, ZONE_TILES, type ZoneTerrain } from '@bml/shared';

const ground = (key: string): number => content.grounds.need(key).id;
/** What lies under what: a room is recognised by what was left in it. The first that is there decides. */
const FLOORS: readonly (readonly [floor: string, objects: readonly string[]])[] = [
  ['flagstones-in', ['stripped-altar', 'church-pew', 'choir-organ', 'crypt-slab', 'dry-font', 'votive-stand']],
  ['checker-tiles-in', ['dry-bathtub', 'cold-range']],
  ['linoleum-in', ['ward-bed', 'medicine-trolley', 'school-desk', 'blackboard', 'cell-bunk', 'rifled-cabinet']],
  ['terracotta-floor-in', ['shop-counter', 'shop-shelf', 'shop-window-display', 'stone-sink']],
  ['cement-floor-in', ['hose-reel', 'seized-lathe', 'tool-wall', 'dead-boiler', 'coal-heap', 'bottle-rack', 'pallet-stack', 'jar-shelf']],
  ['mosaic-floor-in', ['departures-board', 'ticket-window', 'luggage-lockers', 'council-bench']],
  ['madder-carpet-in', ['gutted-sofa']],
  ['parquet-in', ['laid-table', 'fallen-bookcase', 'dead-television', 'globe-stand']],
];
const BARE = ground('floorboards');
const RANK = new Map(FLOORS.flatMap(([, keys], i) => keys.map((k) => [content.objects.need(k).id, i] as const)));
const LAID = FLOORS.map(([floor]) => ground(floor));
const ENCLOSES = new Set(content.objects.list.filter((o) => o.encloses).map((o) => o.id));

/** Lays a floor in each room of the buildings of the map, from what stands there. Same bytes for the same terrain: nothing is drawn by lot. */
export function layFloors({ ground: under, objects }: Pick<ZoneTerrain, 'ground' | 'objects'>): void {
  const seen = new Uint8Array(ZONE_AREA);
  const inside = (i: number): boolean => under[i] === BARE && !ENCLOSES.has(objects[i]!);
  for (let start = 0; start < ZONE_AREA; start++) {
    if (seen[start] || !inside(start)) continue;
    seen[start] = 1;
    const room = [start];
    let floor = FLOORS.length;
    for (const i of room) {
      floor = Math.min(floor, RANK.get(objects[i]!) ?? floor);
      const x = i % ZONE_TILES;
      for (const n of [x > 0 ? i - 1 : -1, x < ZONE_TILES - 1 ? i + 1 : -1, i - ZONE_TILES, i + ZONE_TILES]) {
        if (n < 0 || n >= ZONE_AREA || seen[n] || !inside(n)) continue;
        seen[n] = 1;
        room.push(n);
      }
    }
    if (floor < FLOORS.length) for (const i of room) under[i] = LAID[floor]!;
  }
}
