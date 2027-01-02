import type { AnimalDef, BiomeKey, LootDef } from '@bml/shared';
import { lotIds } from '../ids.ts';

const id = lotIds('r-animals');

type Row = readonly [n: number, key: string, fr: string, en: string, descFr: string, descEn: string, rest: Omit<AnimalDef, 'id' | 'key' | 'name' | 'desc' | 'coats'> & { coats?: number }];

/**
 * Days are those of the game (two hours), minutes and hours those of the clock. Livestock pays for its feed in goods, a mount in
 * miles. Nothing on hooves beats an engine on a road, and nothing with wheels follows it into a wood.
 */
const ROWS: Row[] = [
  // Mounts. The first id is the oldest: tests of the core ride it.
  [1, 'horse', 'Cheval', 'Horse', 'Il connaît le chemin du retour. Le vôtre, pas le sien.', 'It knows the way home. Yours, not its own.', {
    hp: 200, speed: 3, grownDays: 30, lifeDays: 400, eats: ['fodder'], foodPerDay: 4, waterPerDay: 4, taming: { trust: 7, everyMinutes: 90 }, color: 0x8a6a4a,
    breeding: { days: 20, litter: [1, 1], perClaim: 6 }, harvest: [{ item: 'manure', qty: [2, 4], everyHours: 3, tool: 'shovel' }],
    carrier: { speed: 13, terrain: { road: 0.95, grass: 1, dirt: 1, snow: 0.75, mud: 0.65, sand: 0.7 }, elsewhere: 0.8, seats: 2, slots: 8, tows: true, trust: 60, stamina: 100 },
  }],
  [10, 'donkey', 'Âne', 'Donkey', 'Il réfléchit. C’est ce qu’on lui reproche.', 'It thinks things over. People hold that against it.', {
    hp: 140, speed: 2.5, grownDays: 24, lifeDays: 460, eats: ['fodder'], foodPerDay: 2, waterPerDay: 2, taming: { trust: 9, everyMinutes: 75 }, color: 0x7d766c,
    breeding: { days: 18, litter: [1, 1], perClaim: 6 }, harvest: [{ item: 'manure', qty: [1, 3], everyHours: 3, tool: 'shovel' }],
    carrier: { speed: 9, terrain: { road: 0.95, grass: 1, dirt: 1, stone: 1, snow: 0.85, mud: 0.8, sand: 0.85 }, elsewhere: 0.9, seats: 1, slots: 16, tows: true, trust: 50, stamina: 170 },
  }],
  [11, 'stag', 'Cerf de selle', 'Saddle stag', 'Il passe entre les arbres. Le cavalier, parfois.', 'It fits between the trees. The rider sometimes does.', {
    hp: 150, speed: 3.5, grownDays: 28, lifeDays: 320, eats: ['fodder'], foodPerDay: 3, waterPerDay: 3, taming: { trust: 5, everyMinutes: 100 }, wild: 'red-stag', color: 0x8c5f3c,
    breeding: { days: 20, litter: [1, 1], perClaim: 5 }, harvest: [{ item: 'bone', qty: [2, 4], everyHours: 24 }],
    carrier: { speed: 11.5, terrain: { road: 0.85, grass: 1, dirt: 1, snow: 0.95, mud: 0.85, stone: 0.9 }, elsewhere: 0.9, seats: 1, slots: 6, trust: 70, stamina: 120 },
  }],
  [12, 'ox', 'Bœuf', 'Ox', 'Deux vitesses : lentement, et non.', 'Two speeds: slowly, and no.', {
    hp: 260, speed: 1.8, grownDays: 26, lifeDays: 360, eats: ['fodder'], foodPerDay: 5, waterPerDay: 5, taming: { trust: 9, everyMinutes: 90 }, color: 0x8b4f34,
    breeding: { days: 20, litter: [1, 1], perClaim: 6 }, harvest: [{ item: 'manure', qty: [3, 6], everyHours: 3, tool: 'shovel' }], slaughter: 'slaughter-ox',
    carrier: { speed: 8, terrain: { road: 1, grass: 1, dirt: 1, mud: 1, snow: 0.9, sand: 0.8 }, elsewhere: 0.95, seats: 1, slots: 12, tows: true, trust: 50, stamina: 260 },
  }],
  [13, 'camel', 'Chameau', 'Camel', 'L’enclos du zoo était ouvert. Il a marché vers le sud.', 'The zoo gate was open. It walked south.', {
    hp: 220, speed: 2.5, grownDays: 32, lifeDays: 440, eats: ['fodder'], foodPerDay: 3, waterPerDay: 0.8, taming: { trust: 5, everyMinutes: 120 }, color: 0xb08a58,
    breeding: { days: 24, litter: [1, 1], perClaim: 4 }, harvest: [{ item: 'raw-wool', qty: [2, 5], everyHours: 14, tool: 'knife' }],
    carrier: { speed: 11, terrain: { sand: 1, stone: 0.9, road: 0.9, dirt: 1, grass: 0.9, snow: 0.85, mud: 0.5 }, elsewhere: 0.85, seats: 2, slots: 16, trust: 65, stamina: 220 },
  }],

  // Livestock.
  [2, 'hen', 'Poule', 'Hen', 'Elle a une opinion sur tout ce qui brille.', 'It has views on anything that shines.', {
    hp: 12, speed: 2, grownDays: 4, lifeDays: 140, eats: ['seed', 'fodder'], foodPerDay: 0.5, waterPerDay: 0.5, taming: { trust: 18, everyMinutes: 15 }, color: 0xb5682f,
    breeding: { days: 3, litter: [2, 5], perClaim: 20 }, harvest: [{ item: 'egg', qty: [1, 3], everyHours: 2 }, { item: 'feather', qty: [1, 4], everyHours: 10 }], slaughter: 'slaughter-hen',
  }],
  [3, 'sheep', 'Mouton', 'Sheep', 'Il suit. Ne le prenez pas pour un compliment.', 'It follows. Do not take it as a compliment.', {
    hp: 38, speed: 2, grownDays: 9, lifeDays: 200, eats: ['fodder'], foodPerDay: 2, waterPerDay: 1.5, taming: { trust: 14, everyMinutes: 30 }, wild: 'feral-sheep', color: 0xcfc8b6,
    breeding: { days: 8, litter: [1, 2], perClaim: 12 }, harvest: [{ item: 'raw-wool', qty: [2, 5], everyHours: 12, tool: 'knife' }], slaughter: 'slaughter-sheep',
  }],
  [4, 'goat', 'Chèvre', 'Goat', 'La clôture n’est pas une limite, c’est une question.', 'A fence is not a limit, it is a question.', {
    hp: 36, speed: 2.6, grownDays: 8, lifeDays: 200, eats: ['fodder', 'fibre'], foodPerDay: 1.5, waterPerDay: 1, taming: { trust: 14, everyMinutes: 30 }, color: 0x9a8a74,
    breeding: { days: 8, litter: [1, 2], perClaim: 12 }, harvest: [{ item: 'milk', qty: [1, 3], everyHours: 2, tool: 'bucket' }], slaughter: 'slaughter-goat',
  }],
  [5, 'cow', 'Vache', 'Cow', 'Elle regardait passer les trains. Elle attend toujours.', 'It used to watch the trains. It is still waiting.', {
    hp: 180, speed: 1.6, grownDays: 20, lifeDays: 300, eats: ['fodder'], foodPerDay: 5, waterPerDay: 5, taming: { trust: 9, everyMinutes: 60 }, color: 0xd9d2c4,
    breeding: { days: 16, litter: [1, 1], perClaim: 8 }, slaughter: 'slaughter-cow',
    harvest: [{ item: 'milk', qty: [3, 8], everyHours: 2, tool: 'bucket' }, { item: 'manure', qty: [3, 6], everyHours: 3, tool: 'shovel' }],
  }],
  [6, 'pig', 'Cochon', 'Pig', 'Il est plus malin que la barrière, et il le sait.', 'It is cleverer than the gate, and it knows.', {
    hp: 80, speed: 2, grownDays: 10, lifeDays: 180, eats: ['fodder', 'food'], foodPerDay: 3, waterPerDay: 2, taming: { trust: 10, everyMinutes: 40 }, wild: 'boar', color: 0xc98f7e,
    breeding: { days: 8, litter: [2, 5], perClaim: 10 }, harvest: [{ item: 'manure', qty: [2, 5], everyHours: 3, tool: 'shovel' }], slaughter: 'slaughter-pig',
  }],
  [7, 'hutch-rabbit', 'Lapin', 'Rabbit', 'Il y en avait deux. C’était hier.', 'There were two. That was yesterday.', {
    hp: 9, speed: 2.5, grownDays: 4, lifeDays: 100, eats: ['fodder'], foodPerDay: 0.5, waterPerDay: 0.4, taming: { trust: 16, everyMinutes: 20 }, wild: 'rabbit', color: 0x9c8873,
    breeding: { days: 3, litter: [2, 6], perClaim: 16 }, harvest: [{ item: 'raw-wool', qty: [1, 2], everyHours: 14 }], slaughter: 'slaughter-rabbit',
  }],
  [8, 'bees', 'Essaim d’abeilles', 'Honeybee swarm', 'Trente mille ouvrières et pas une réunion.', 'Thirty thousand workers and not one meeting.', {
    hp: 20, speed: 2.5, grownDays: 2, lifeDays: 240, eats: ['fodder'], foodPerDay: 0, waterPerDay: 0, taming: { trust: 12, everyMinutes: 45 }, coats: 1, color: 0xc79a3a,
    breeding: { days: 10, litter: [1, 1], perClaim: 6 }, harvest: [{ item: 'honey', qty: [1, 4], everyHours: 8 }, { item: 'beeswax', qty: [1, 2], everyHours: 12 }],
  }],
  [9, 'nightlight', 'Veilleuse', 'Lamp moth', 'Depuis que les lampadaires sont éteints, les papillons ne tournent plus en rond. Ils ont grandi.', 'Since the street lamps went out, moths have stopped going in circles. They have grown.', {
    hp: 24, speed: 2.4, grownDays: 7, lifeDays: 120, eats: ['fibre', 'fodder'], foodPerDay: 1, waterPerDay: 0.5, taming: { trust: 9, everyMinutes: 40 }, color: 0xd8cfae,
    breeding: { days: 6, litter: [1, 3], perClaim: 10 }, harvest: [{ item: 'thread', qty: [3, 8], everyHours: 6 }],
  }],

  // Those that work beside their keeper.
  [14, 'dog', 'Chien', 'Dog', 'Il vous a attendu. Il ne dira pas combien de temps.', 'It waited for you. It will not say how long.', {
    hp: 60, speed: 5, grownDays: 8, lifeDays: 220, eats: ['meat', 'food'], foodPerDay: 1, waterPerDay: 1, taming: { trust: 8, everyMinutes: 45 }, wild: 'feral-dog', talent: 'guard', color: 0x8b6b46,
    breeding: { days: 9, litter: [2, 5], perClaim: 5 },
  }],
  [15, 'cat', 'Chat', 'Cat', 'Il tolère votre maison.', 'It puts up with your house.', {
    hp: 30, speed: 3.5, grownDays: 7, lifeDays: 220, eats: ['meat'], foodPerDay: 0.5, waterPerDay: 0.5, taming: { trust: 7, everyMinutes: 50 }, talent: 'ratter', color: 0x5a5350,
    breeding: { days: 8, litter: [2, 5], perClaim: 5 },
  }],
  [16, 'pigeon', 'Pigeon voyageur', 'Homing pigeon', 'Trente grammes de papier, trois cents kilomètres, aucune batterie.', 'An ounce of paper, two hundred miles, no battery.', {
    hp: 8, speed: 3, grownDays: 5, lifeDays: 160, eats: ['seed', 'fodder'], foodPerDay: 0.3, waterPerDay: 0.3, taming: { trust: 14, everyMinutes: 20 }, talent: 'pigeon', color: 0x6c7484,
    breeding: { days: 4, litter: [1, 2], perClaim: 16 },
  }],
];
export const animals: AnimalDef[] = ROWS.map(([n, key, fr, en, descFr, descEn, rest]) => ({ id: id(n), key, name: { fr, en }, desc: { fr: descFr, en: descEn }, coats: 4, ...rest }));

/** Strays by biome, with their weight: what the farms let go. None underground, none where nobody ever kept a beast. */
export const STRAYS: Partial<Record<BiomeKey, Record<string, number>>> = {
  plain: { horse: 3, sheep: 3, cow: 3, hen: 2, donkey: 1, bees: 1, goat: 1 },
  farmland: { cow: 4, hen: 4, pig: 3, sheep: 2, horse: 2, ox: 2, donkey: 1, cat: 1 },
  forest: { nightlight: 3, bees: 2, pig: 1, stag: 1 },
  upland: { goat: 4, sheep: 3, donkey: 2, horse: 1 },
  heath: { sheep: 3, goat: 2, horse: 2, bees: 2, nightlight: 1 },
  wetland: { ox: 2, cow: 1, nightlight: 2 },
  coast: { donkey: 2, goat: 1, hen: 1, pigeon: 1 },
  town: { pigeon: 5, cat: 4, dog: 3, hen: 1, 'hutch-rabbit': 2 },
  industrial: { pigeon: 3, dog: 3, cat: 3, nightlight: 1 },
  desert: { camel: 4, goat: 2, donkey: 1 },
  snowfield: { stag: 2, dog: 1 },
};
/** How many keep together. */
export const HERD: Record<string, readonly [number, number]> = { horse: [1, 3], sheep: [2, 5], goat: [2, 4], cow: [1, 4], hen: [2, 4], pigeon: [3, 6], camel: [1, 2], nightlight: [1, 3] };

/** Every draw gives something: an animal is not a lottery. */
const slaughter = (n: number, key: string, rolls: [number, number], parts: Record<string, [number, number, number]>): LootDef => ({
  id: id(n), key: `slaughter-${key}`, rolls, entries: Object.entries(parts).map(([item, [lo, hi, weight]]) => ({ item, qty: [lo, hi], weight })),
});
export const loot: LootDef[] = [
  slaughter(500, 'hen', [2, 2], { 'raw-meat': [1, 1, 3], feather: [2, 4, 2] }),
  slaughter(501, 'sheep', [4, 5], { 'raw-meat': [1, 2, 4], 'raw-hide': [1, 1, 2], tallow: [1, 2, 2], bone: [1, 2, 1] }),
  slaughter(502, 'goat', [4, 5], { 'raw-meat': [1, 2, 4], 'raw-hide': [1, 1, 2], sinew: [1, 2, 2], bone: [1, 2, 1] }),
  slaughter(503, 'cow', [8, 10], { 'raw-meat': [2, 3, 4], 'raw-hide': [1, 2, 3], tallow: [1, 3, 2], bone: [1, 3, 2], sinew: [1, 2, 1] }),
  slaughter(504, 'pig', [6, 8], { 'raw-meat': [2, 3, 5], tallow: [2, 3, 3], bone: [1, 2, 1], 'raw-hide': [1, 1, 1] }),
  slaughter(505, 'rabbit', [2, 2], { 'raw-meat': [1, 1, 3], 'raw-hide': [1, 1, 1] }),
  slaughter(506, 'ox', [8, 10], { 'raw-meat': [2, 3, 4], 'raw-hide': [1, 2, 3], tallow: [1, 2, 2], bone: [1, 3, 2], sinew: [1, 3, 2] }),
];
