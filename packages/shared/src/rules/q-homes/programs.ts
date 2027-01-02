import type { Range } from '../../content.ts';

/** What stands in a kind of room, by object key (`packages/content/src/q-homes/ruins.ts`), the most telling first. */
export type Role = { /** Along the walls */ walls: readonly string[]; /** Away from them */ centre?: readonly string[]; /** In rows: benches, desks. An aisle every so many tiles */ rows?: { key: string; every: number } };
export type Program = {
  /** Floors above the ground, from so many tiles inside. */
  floors: Range;
  floorsFrom: number;
  /** How many of them have one, 0..1. */
  cellar: number;
  /** Tiles of a room, below which it is not divided again. */
  room: number;
  roomAbove?: number;
  corridor?: boolean;
  hall?: boolean;
  /** From the largest room to the smallest; the last ones are used again when there are more rooms. */
  rooms: readonly Role[];
  above?: readonly Role[];
  under: readonly Role[];
  /** Loot table of what was hidden there. */
  find?: string;
};

const living: Role = { walls: ['gutted-sofa', 'dead-television', 'fallen-bookcase', 'last-camp'], centre: ['laid-table'] };
const kitchen: Role = { walls: ['cold-range', 'stone-sink', 'cracked-dresser', 'left-note'] };
const bath: Role = { walls: ['dry-bathtub', 'stone-sink'] };
const bedroom: Role = { walls: ['stripped-bed', 'gaping-wardrobe', 'left-note', 'cracked-dresser'] };
const study: Role = { walls: ['silent-station', 'fallen-bookcase', 'rifled-cabinet'] };
const office: Role = { walls: ['rifled-cabinet', 'overturned-desk', 'left-note', 'fallen-bookcase'] };
const cellar: Role = { walls: ['coal-heap', 'bottle-rack', 'dead-boiler', 'jar-shelf', 'last-camp'] };
const store: Role = { walls: ['pallet-stack', 'jar-shelf', 'rifled-cabinet'] };
const ward: Role = { walls: ['medicine-trolley', 'stone-sink'], rows: { key: 'ward-bed', every: 3 } };
const flat = [living, bedroom, kitchen, bath];

export const PROGRAMS: Record<string, Program> = {
  hut: { floors: [0, 0], floorsFrom: 1, cellar: 0, room: 400, rooms: [], under: [] },
  house: { floors: [0, 1], floorsFrom: 8, cellar: 0.4, room: 11, rooms: [living, kitchen, study, bath, bedroom], above: [bedroom, bedroom, bath, study], under: [cellar], find: 'find-home' },
  flats: { floors: [1, 3], floorsFrom: 16, cellar: 0.5, room: 10, corridor: true, rooms: flat, above: flat, under: [cellar, store], find: 'find-home' },
  shop: { floors: [0, 1], floorsFrom: 12, cellar: 0.6, room: 18, roomAbove: 10, rooms: [{ walls: ['shop-counter', 'shop-window-display', 'shop-shelf', 'shop-shelf'], rows: { key: 'shop-shelf', every: 4 } }, store, office], above: [bedroom, kitchen, bath], under: [store, cellar], find: 'find-shop' },
  school: { floors: [0, 2], floorsFrom: 30, cellar: 0.2, room: 22, corridor: true, rooms: [{ walls: ['blackboard', 'fallen-bookcase', 'left-note'], rows: { key: 'school-desk', every: 3 } }, { walls: ['blackboard', 'class-skeleton', 'rifled-cabinet'], rows: { key: 'school-desk', every: 3 } }, office], under: [cellar, store], find: 'find-school' },
  church: { floors: [0, 0], floorsFrom: 1, cellar: 0.5, room: 12, hall: true, rooms: [{ walls: ['stripped-altar', 'choir-organ', 'dry-font', 'votive-stand'], rows: { key: 'church-pew', every: 4 } }, office], under: [{ walls: ['crypt-slab', 'votive-stand', 'last-camp'] }], find: 'find-church' },
  station: { floors: [0, 1], floorsFrom: 40, cellar: 0.3, room: 14, hall: true, rooms: [{ walls: ['departures-board', 'ticket-window', 'luggage-lockers', 'left-note'], rows: { key: 'waiting-bench', every: 4 } }, { walls: ['silent-station', 'rifled-cabinet', 'overturned-desk'] }, office], under: [store], find: 'find-station' },
  hospital: { floors: [1, 2], floorsFrom: 30, cellar: 0.8, room: 16, corridor: true, rooms: [ward, ward, office, bath], under: [store, { walls: ['dead-boiler', 'medicine-trolley', 'last-camp'] }], find: 'find-hospital' },
  townhall: { floors: [0, 2], floorsFrom: 24, cellar: 0.6, room: 16, corridor: true, rooms: [{ walls: ['council-bench', 'fallen-bookcase', 'left-note'], centre: ['laid-table'] }, office], under: [{ walls: ['rifled-cabinet', 'rifled-cabinet', 'coal-heap'] }], find: 'find-office' },
  police: { floors: [0, 1], floorsFrom: 24, cellar: 0.5, room: 12, corridor: true, rooms: [office, { walls: ['silent-station', 'rifled-cabinet', 'overturned-desk'] }, { walls: ['cell-bunk', 'left-note'] }], under: [{ walls: ['cell-bunk', 'luggage-lockers'] }], find: 'find-guard' },
  firestation: { floors: [0, 1], floorsFrom: 30, cellar: 0.1, room: 12, hall: true, rooms: [{ walls: ['hose-reel', 'luggage-lockers', 'tool-wall', 'pallet-stack'] }, { walls: ['stripped-bed', 'luggage-lockers'] }, office], under: [store], find: 'find-guard' },
  library: { floors: [0, 2], floorsFrom: 24, cellar: 0.5, room: 26, rooms: [{ walls: ['fallen-bookcase', 'globe-stand', 'left-note'], rows: { key: 'fallen-bookcase', every: 4 } }, { walls: ['overturned-desk', 'globe-stand', 'rifled-cabinet'] }], under: [{ walls: ['fallen-bookcase', 'rifled-cabinet'] }], find: 'find-school' },
  workshop: { floors: [0, 1], floorsFrom: 60, cellar: 0.1, room: 12, hall: true, rooms: [{ walls: ['seized-lathe', 'tool-wall', 'pallet-stack', 'dead-boiler', 'left-note'], rows: { key: 'pallet-stack', every: 3 } }, office], under: [store], find: 'find-workshop' },
};
