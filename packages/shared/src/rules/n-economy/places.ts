import { type Vec, distance, lonLatToTile } from '../../coords.ts';
import type { ClientMessages } from '../../protocol/client.ts';

export type Place = ClientMessages['notice.publish']['place'];

/**
 * Towns a notice or a contract may name: all it ever says of where a stall is. The id is the rank in this list: append only.
 * Written as on a local signpost; the same name in both languages.
 */
const LIST: readonly (readonly [name: string, lat: number, lon: number])[] = [
  ['Amsterdam', 52.3702, 4.8952], ['Athína', 37.9838, 23.7275], ['Barcelona', 41.3874, 2.1686], ['Berlin', 52.52, 13.405], ['Bruxelles', 50.8466, 4.3517], ['Buenos Aires', -34.6037, -58.3816],
  ['Casablanca', 33.5731, -7.5898], ['Dakar', 14.7167, -17.4677], ['Genève', 46.2044, 6.1432], ['Kinshasa', -4.4419, 15.2663], ['København', 55.6761, 12.5683], ['Liège', 50.6326, 5.5797],
  ['Lille', 50.6292, 3.0573], ['Lisboa', 38.7223, -9.1393], ['London', 51.5074, -0.1278], ['Luxembourg', 49.6116, 6.1319], ['Lyon', 45.764, 4.8357], ['Madrid', 40.4168, -3.7038],
  ['Marseille', 43.2965, 5.3698], ['Ciudad de México', 19.4326, -99.1332], ['Montréal', 45.5019, -73.5674], ['Mumbai', 19.076, 72.8777], ['Namur', 50.4674, 4.872], ['New York', 40.7128, -74.006],
  ['Oslo', 59.9139, 10.7522], ['Paris', 48.8566, 2.3522], ['Praha', 50.0755, 14.4378], ['Québec', 46.8139, -71.208], ['Roma', 41.9028, 12.4964], ['São Paulo', -23.5505, -46.6333],
  ['Sydney', -33.8688, 151.2093], ['Tōkyō', 35.6762, 139.6503], ['Warszawa', 52.2297, 21.0122], ['Wien', 48.2082, 16.3738],
  ['Antwerpen', 51.2194, 4.4025], ['Arlon', 49.6833, 5.8167], ['Bastogne', 50.0003, 5.7153], ['Brugge', 51.2093, 3.2247], ['Charleroi', 50.4108, 4.4446], ['Dinant', 50.2606, 4.9122],
  ['Gent', 51.0543, 3.7174], ['Hasselt', 50.9307, 5.3325], ['Kortrijk', 50.828, 3.2649], ['Leuven', 50.8798, 4.7005], ['Mons', 50.4542, 3.9523], ['Oostende', 51.2254, 2.9194],
  ['Spa', 50.4923, 5.8641], ['Tournai', 50.6056, 3.388], ['Verviers', 50.5891, 5.8624], ['Wavre', 50.7172, 4.6014],
];
export type Town = Vec & { id: number; name: string };
export const TOWNS: readonly Town[] = LIST.map(([name, lat, lon], i) => ({ id: i + 1, name, ...lonLatToTile({ lat, lon }) }));

/** The nearest first. */
export const townsAround = (at: Vec): Town[] => TOWNS.toSorted((a, b) => distance(a, at) - distance(b, at));
export const nearestTown = (at: Vec): Town => TOWNS.reduce((a, b) => (distance(b, at) < distance(a, at) ? b : a));
/** Tiles from the centre within which one is in a town: about six kilometres in Belgium. */
export const TOWN_TILES = 2048;
export const inTown = (at: Vec, id: number): boolean => {
  const town = TOWNS[id - 1];
  return !!town && distance(at, town) <= TOWN_TILES;
};
export const placeOfTown = ({ id, name }: Town): Place => ({ t: 'city', city: id, name });
export const samePlace = (a: Place, b: Place): boolean => (a.t === 'city' ? b.t === 'city' && a.city === b.city : b.t === 'territory' && a.clan === b.clan);
