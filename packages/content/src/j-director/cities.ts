/**
 * Towns whose station can be heard again. Every city where one may start is here, and each has another one within 60 km: a first
 * link is always within the means of a few people. `world.test.ts` of the lot
 * checks it. The place in the list is the id: append only.
 */
export const STATIONS: readonly (readonly [name: string, lat: number, lon: number])[] = [
  // Where one starts: same places as `features/l-accounts/cities.ts`.
  ['Amsterdam', 52.3702, 4.8952], ['Athína', 37.9838, 23.7275], ['Barcelona', 41.3874, 2.1686], ['Berlin', 52.52, 13.405], ['Bruxelles', 50.8466, 4.3517], ['Buenos Aires', -34.6037, -58.3816],
  ['Casablanca', 33.5731, -7.5898], ['Dakar', 14.7167, -17.4677], ['Genève', 46.2044, 6.1432], ['Kinshasa', -4.4419, 15.2663], ['København', 55.6761, 12.5683], ['Liège', 50.6326, 5.5797],
  ['Lille', 50.6292, 3.0573], ['Lisboa', 38.7223, -9.1393], ['London', 51.5074, -0.1278], ['Luxembourg', 49.6116, 6.1319], ['Lyon', 45.764, 4.8357], ['Madrid', 40.4168, -3.7038],
  ['Marseille', 43.2965, 5.3698], ['Ciudad de México', 19.4326, -99.1332], ['Montréal', 45.5019, -73.5674], ['Mumbai', 19.076, 72.8777], ['Namur', 50.4674, 4.872], ['New York', 40.7128, -74.006],
  ['Oslo', 59.9139, 10.7522], ['Paris', 48.8566, 2.3522], ['Praha', 50.0755, 14.4378], ['Québec', 46.8139, -71.208], ['Roma', 41.9028, 12.4964], ['São Paulo', -23.5505, -46.6333],
  ['Sydney', -33.8688, 151.2093], ['Tōkyō', 35.6762, 139.6503], ['Warszawa', 52.2297, 21.0122], ['Wien', 48.2082, 16.3738],
  // Belgium, where the mesh is the closest to the real one.
  ['Antwerpen', 51.2194, 4.4025], ['Gent', 51.0543, 3.7174], ['Brugge', 51.2093, 3.2247], ['Oostende', 51.2247, 2.913], ['Kortrijk', 50.8277, 3.2646], ['Tournai', 50.6056, 3.3879],
  ['Mons', 50.4542, 3.9523], ['Charleroi', 50.4108, 4.4446], ['Mechelen', 51.0259, 4.4776], ['Leuven', 50.8798, 4.7005], ['Hasselt', 50.9307, 5.3325], ['Verviers', 50.5894, 5.8624],
  ['Dinant', 50.2611, 4.9122], ['Bastogne', 50.0039, 5.7153], ['Arlon', 49.6833, 5.8167],
  // The first neighbour of each of the others.
  ['Utrecht', 52.0907, 5.1214], ['Mégara', 37.9963, 23.3444], ['Manresa', 41.7289, 1.8286], ['Potsdam', 52.3906, 13.0645], ['La Plata', -34.9205, -57.9536], ['Mohammedia', 33.6866, -7.3829],
  ['Thiès', 14.791, -16.9359], ['Annecy', 45.8992, 6.1294], ['Brazzaville', -4.2634, 15.2429], ['Malmö', 55.605, 13.0038], ['Setúbal', 38.5244, -8.8882], ['Chelmsford', 51.7356, 0.4685],
  ['Trier', 49.7499, 6.6371], ['Saint-Étienne', 45.4397, 4.3872], ['Guadalajara', 40.6337, -3.1674], ['Aix-en-Provence', 43.5297, 5.4474], ['Toluca', 19.2826, -99.6557], ['Saint-Jérôme', 45.7804, -74.0036],
  ['Panvel', 18.9894, 73.1175], ['Newark', 40.7357, -74.1724], ['Drammen', 59.744, 10.2045], ['Meaux', 48.9601, 2.8788], ['Kladno', 50.1473, 14.1028], ['Montmagny', 46.9806, -70.5549],
  ['Tivoli', 41.9635, 12.7985], ['Santos', -23.9608, -46.3336], ['Parramatta', -33.815, 151.0011], ['Yokohama', 35.4437, 139.638], ['Żyrardów', 52.0488, 20.446], ['Bratislava', 48.1486, 17.1077],
];
/**
 * What gives a station its voice back. One person alone would need about what a first repeater asks; several bring what they
 * have, a plank included.
 */
export const NEEDS: readonly (readonly [item: string, qty: number])[] = [['plank', 30], ['nails', 60], ['glass', 6], ['copper-wire', 40], ['steel-tube', 6], ['lead-battery', 2], ['relay-board', 1]];
