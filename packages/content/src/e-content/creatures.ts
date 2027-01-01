import type { BiomeKey, BiomeMobs, BossDef, DamageKind, MobDef, Range } from '@bml/shared';
import { mobDps, mobHp, mobXp } from './balance.ts';
import type { Draw } from './sources.ts';

/** What each behaviour does. Lot H implements them under these names; two creatures that share one differ by their figures. */
export const BEHAVIORS = {
  flee: 'Runs from any player in sight, away from the noise.',
  graze: 'Grazes in a group; the group runs when one is hit.',
  burrow: 'Runs to the nearest thicket and stays there, unseen.',
  flock: 'Takes off together; comes back where it was.',
  scavenge: 'Comes near food on the ground, steals it, runs.',
  swarm: 'Attacks only when at least three are around; scatters in the light.',
  skirmish: 'Bites, backs off, comes back from the side.',
  pack: 'Circles the prey, attacks together, gives up when half are down.',
  ambush: 'Lies still until someone is within three tiles, then strikes once very hard.',
  charge: 'Lowers its head, runs straight, cannot turn.',
  territorial: 'Warns first, attacks only who stays.',
  guard: 'Walks a fixed round; raises the alarm before it attacks.',
  patrol: 'Follows the road from place to place.',
  hover: 'Stays out of reach, drops down on who stands still.',
  mow: 'Goes up and down its field and takes no notice of anyone.',
  shooter: 'Keeps its distance, looks for cover, retreats to reload.',
  brawler: 'Comes straight for the strongest.',
  thief: 'Takes something from a container, not a life, and runs.',
  saboteur: 'Goes for masts and repeaters; fights only who stands in the way.',
  listener: 'Walks towards the last radio transmission it heard.',
} as const;
type Behavior = keyof typeof BEHAVIORS;

type MobRow = readonly [n: number, key: string, fr: string, en: string, descFr: string, descEn: string, behavior: Behavior, faction: string, level: number, speed: number, sight: number, color: number, loot: Draw[], more?: { hp?: number; dps?: number; kind?: DamageKind; range?: number; cooldownMs?: number; projectile?: string; group?: Range; radius?: number; resist?: MobDef['resist']; rolls?: Range }];
/** `hp` and `dps` are shares of what the level gives. */
const MOB_ROWS: MobRow[] = [
  // Game
  [1, 'hare', 'Lièvre', 'Hare', 'Il savait que vous alliez ouvrir la porte.', 'It knew you were about to open the door.', 'flee', 'wild', 1, 7, 12, 0x9a7f5c, [['raw-meat', 1, 1, 4], ['raw-hide', 1, 1, 2], ['bone', 1, 1, 2]], { hp: 0.3, dps: 0.2 }],
  [2, 'rabbit', 'Lapin de garenne', 'Wild rabbit', 'Les ronds-points lui appartiennent désormais.', 'The roundabouts are his now.', 'burrow', 'wild', 1, 5.5, 9, 0x8c7a68, [['raw-meat', 1, 1, 4], ['raw-hide', 1, 1, 2], ['sinew', 1, 1, 2]], { hp: 0.25, dps: 0.2, group: [1, 4] }],
  [3, 'pheasant', 'Faisan', 'Pheasant', 'Il attend la dernière seconde, puis tout le monde sursaute.', 'It waits for the last second, then everybody jumps.', 'flock', 'wild', 1, 6, 8, 0x8a5c3c, [['feather', 3, 6, 5], ['raw-meat', 1, 1, 4]], { hp: 0.3, dps: 0.2, group: [1, 3] }],
  [4, 'duck', 'Canard', 'Duck', 'L’étang de l’autoroute affiche complet.', 'The motorway pond is fully booked.', 'flock', 'wild', 1, 5.5, 9, 0x4f6f5a, [['feather', 3, 5, 5], ['raw-meat', 1, 1, 4], ['tallow', 1, 1, 2]], { hp: 0.3, dps: 0.2, group: [2, 6] }],
  [5, 'roe-deer', 'Chevreuil', 'Roe deer', 'Il mange les rosiers de la mairie.', 'It is eating the town hall roses.', 'flee', 'wild', 3, 7.5, 14, 0xa07a50, [['raw-meat', 2, 3, 5], ['raw-hide', 1, 1, 4], ['sinew', 1, 2, 3], ['bone', 1, 2, 2]], { hp: 0.8, dps: 0.4, rolls: [2, 3] }],
  [6, 'feral-sheep', 'Mouton ensauvagé', 'Feral sheep', 'Personne ne l’a tondu depuis le Silence. Il ne voit plus rien.', 'Nobody has shorn it since the Silence. It can no longer see.', 'graze', 'wild', 2, 4.5, 6, 0xd0cbb8, [['raw-wool', 2, 4, 6], ['raw-meat', 1, 2, 3], ['tallow', 1, 2, 3]], { hp: 0.9, dps: 0.4, group: [3, 7], rolls: [2, 2] }],
  [7, 'red-stag', 'Cerf', 'Red stag', 'En octobre, il ne faut pas être sur sa route.', 'In October, do not be in his way.', 'territorial', 'wild', 6, 7, 12, 0x8a5a3a, [['raw-meat', 2, 4, 5], ['raw-hide', 1, 2, 4], ['bone', 2, 3, 3], ['sinew', 1, 3, 3]], { dps: 0.8, kind: 'pierce', rolls: [3, 3], radius: 0.5 }],
  [8, 'ibex', 'Bouquetin', 'Ibex', 'Il regarde les pylônes et pense pouvoir faire mieux.', 'It looks at the pylons and thinks it could do better.', 'graze', 'wild', 4, 6, 14, 0x8f8068, [['raw-meat', 2, 3, 5], ['raw-hide', 1, 1, 4], ['bone', 1, 3, 3], ['tallow', 1, 1, 2]], { dps: 0.6, group: [2, 5], rolls: [2, 3] }],
  // Small trouble
  [9, 'rat', 'Rat', 'Rat', 'Un seul est timide. Douze ont des projets.', 'One is shy. Twelve have plans.', 'swarm', 'wild', 1, 4.5, 7, 0x5f5a56, [['bone', 1, 1, 3], ['rag', 1, 1, 2], ['raw-hide', 1, 1, 1]], { hp: 0.4, dps: 0.5, group: [3, 8] }],
  [10, 'crow', 'Corneille', 'Crow', 'Elle connaît votre visage, et l’endroit où vous mettez le pain.', 'It knows your face, and where you keep the bread.', 'scavenge', 'wild', 1, 7, 14, 0x2f3a40, [['feather', 2, 4, 5], ['spring', 1, 1, 0.5], ['razor-blade', 1, 1, 0.5]], { hp: 0.3, dps: 0.3, group: [1, 4] }],
  [11, 'shore-crab', 'Crabe vert', 'Shore crab', 'Il recule en menaçant. Méthode éprouvée.', 'It retreats while threatening. A proven method.', 'territorial', 'wild', 1, 2.5, 5, 0x5c7a5a, [['raw-fish', 1, 1, 5], ['salt', 1, 1, 2]], { hp: 0.6, dps: 0.5, group: [1, 5] }],
  [12, 'adder', 'Vipère', 'Adder', 'Elle dort sur la pierre chaude que vous aviez choisie.', 'It is asleep on the warm stone you had picked.', 'ambush', 'wild', 3, 3, 4, 0x6f6a4a, [['venom', 1, 1, 5], ['raw-meat', 1, 1, 2], ['raw-hide', 1, 1, 1]], { hp: 0.4, dps: 0.8, kind: 'poison' }],
  [13, 'scorpion', 'Scorpion', 'Scorpion', 'Secouez vos chaussures.', 'Shake out your shoes.', 'ambush', 'wild', 4, 3.5, 4, 0x9a7a48, [['venom', 1, 2, 5], ['plant-fibre', 1, 1, 1]], { hp: 0.4, dps: 0.9, kind: 'poison' }],
  // Predators
  [14, 'fox', 'Renard', 'Fox', 'Il ne mord que si vous tenez à vos poules.', 'He only bites if you insist on keeping your hens.', 'scavenge', 'wild', 2, 6.5, 12, 0xa8683c, [['raw-hide', 1, 1, 5], ['raw-meat', 1, 1, 2], ['bone', 1, 1, 2]], { hp: 0.6, dps: 0.6 }],
  [15, 'feral-dog', 'Chien errant', 'Stray dog', 'Il porte encore un collier. On lit « Biscotte ».', 'Still wearing a collar. It says “Biscuit”.', 'pack', 'wild', 4, 6.5, 12, 0x7a6650, [['raw-hide', 1, 1, 4], ['bone', 1, 2, 4], ['raw-meat', 1, 1, 2]], { hp: 0.7, dps: 0.7, group: [2, 5] }],
  [16, 'wolf', 'Loup', 'Wolf', 'Revenu sans demander. Il évite les lampes.', 'Came back without asking. He avoids lamps.', 'pack', 'wild', 7, 7, 15, 0x6b7274, [['raw-hide', 1, 2, 5], ['sinew', 1, 2, 3], ['bone', 1, 2, 3], ['raw-meat', 1, 2, 3]], { hp: 0.8, dps: 0.8, group: [3, 6], rolls: [2, 2] }],
  [17, 'boar', 'Sanglier', 'Wild boar', 'Quatre-vingts kilos de mauvaise humeur dans un jardin public.', 'Eighty kilos of bad temper in a public garden.', 'charge', 'wild', 6, 6.5, 8, 0x4f4438, [['raw-meat', 2, 4, 5], ['raw-hide', 1, 1, 4], ['tallow', 2, 3, 3], ['bone', 1, 2, 2]], { hp: 1.2, kind: 'pierce', radius: 0.5, rolls: [2, 3] }],
  [18, 'lynx', 'Lynx', 'Lynx', 'Vous ne l’avez pas vu. C’est une information.', 'You did not see it. That is information.', 'skirmish', 'wild', 9, 7.5, 14, 0xa89468, [['raw-hide', 2, 3, 5], ['sinew', 2, 3, 3], ['bone', 1, 2, 2]], { hp: 0.8, dps: 1.2, kind: 'blade', rolls: [2, 2] }],
  [19, 'brown-bear', 'Ours brun', 'Brown bear', 'Parlez doucement, reculez, laissez le miel.', 'Speak softly, back away, leave the honey.', 'territorial', 'wild', 13, 6.5, 10, 0x5c4430, [['raw-hide', 3, 4, 5], ['raw-meat', 3, 5, 5], ['tallow', 3, 5, 4], ['honey', 1, 2, 1]], { hp: 1.5, dps: 1.2, kind: 'blade', radius: 0.7, rolls: [3, 3] }],
  [20, 'white-wolf', 'Loup blanc', 'White wolf', 'Seules les empreintes ne sont pas blanches.', 'Only the tracks are not white.', 'pack', 'wild', 10, 7.2, 16, 0xc8d2d2, [['raw-hide', 2, 2, 5], ['raw-wool', 1, 2, 2], ['bone', 1, 3, 3], ['sinew', 1, 2, 3]], { hp: 0.8, dps: 0.8, group: [3, 5], resist: { cold: 0.7 }, rolls: [2, 2] }],
  // Machines nobody switched off
  [21, 'lawn-robot', 'Tondeuse autonome', 'Robot mower', 'Elle tond le même carré depuis des années. Il est impeccable.', 'It has been mowing the same square for years. It is immaculate.', 'mow', 'machine', 3, 3, 3, 0x6f8a5c, [['scrap-iron', 1, 2, 4], ['plastic-scrap', 1, 2, 4], ['bearing', 1, 1, 2]], { hp: 1, dps: 1, kind: 'blade', resist: { blade: 0.4, poison: 1, bleed: 1, shock: -0.5 } }],
  [22, 'parcel-drone', 'Drone de livraison', 'Delivery drone', 'Il cherche encore l’adresse. Il insiste.', 'It is still looking for the address. It insists.', 'hover', 'machine', 5, 7, 14, 0x8fa4ac, [['plastic-scrap', 1, 2, 4], ['dead-board', 1, 1, 3], ['aluminium-scrap', 1, 1, 2], ['lithium-cell', 1, 1, 1]], { hp: 0.5, dps: 0.8, kind: 'blunt', resist: { poison: 1, bleed: 1, shock: -0.5 } }],
  [23, 'street-sweeper', 'Balayeuse de rue', 'Street sweeper', 'Elle passe le mardi. C’est mardi.', 'It comes on Tuesdays. It is Tuesday.', 'patrol', 'machine', 8, 3.5, 6, 0xb0904c, [['scrap-iron', 2, 4, 5], ['old-tyre', 1, 1, 3], ['bearing', 1, 2, 3], ['old-cable', 1, 2, 2]], { hp: 1.8, dps: 0.9, kind: 'crush', radius: 0.8, resist: { blade: 0.5, pierce: 0.3, poison: 1, bleed: 1, shock: -0.5 }, rolls: [2, 3] }],
  [24, 'watch-unit', 'Chien de garde mécanique', 'Mechanical watchdog', 'Le contrat de surveillance a été reconduit tacitement.', 'The security contract was renewed automatically.', 'guard', 'machine', 11, 6.5, 16, 0x56666c, [['dead-board', 1, 2, 4], ['bearing', 1, 2, 3], ['lithium-cell', 1, 2, 2], ['magnet', 1, 1, 1], ['aramid-cloth', 1, 1, 1]], { hp: 1.1, kind: 'shock', resist: { blade: 0.5, pierce: 0.3, poison: 1, bleed: 1, shock: -0.3 }, rolls: [2, 2] }],
  // People, with their reasons
  [25, 'prowler', 'Rôdeur', 'Prowler', 'Il a faim. Il aurait pu demander.', 'He is hungry. He could have asked.', 'thief', 'drifters', 4, 5, 12, 0x6a5f52, [['rag', 1, 2, 4], ['tin-of-food', 1, 1, 3], ['candle', 1, 1, 2], ['pencil', 1, 1, 1]], { kind: 'blunt' }],
  [26, 'toll-keeper', 'Péagiste', 'Toll keeper', 'Il a mis une barrière sur un pont. Il y croit.', 'He put a barrier on a bridge. He believes in it.', 'brawler', 'drifters', 7, 4.8, 12, 0x74584a, [['scrap-iron', 1, 3, 4], ['bandage', 1, 1, 3], ['leather', 1, 1, 2], ['small-beer', 1, 1, 2]], { group: [1, 3], rolls: [2, 2] }],
  [27, 'road-archer', 'Guetteur des routes', 'Road lookout', 'Trois cailloux empilés au bord du chemin : on a déjà compté vos pas.', 'Three stacked pebbles by the path: you have already been counted.', 'shooter', 'drifters', 8, 5, 18, 0x5f6a50, [['flint-arrow', 2, 6, 5], ['sinew', 1, 2, 2], ['trail-ration', 1, 1, 2], ['bandage', 1, 1, 2]], { hp: 0.8, kind: 'pierce', range: 14, projectile: 'flint-arrow', rolls: [2, 2] }],
  [28, 'mast-cutter', 'Coupeur de mâts', 'Mast cutter', 'Il dort mieux quand rien ne bourdonne. Il vous le dira poliment, scie en main.', 'He sleeps better when nothing hums. He will say so politely, saw in hand.', 'saboteur', 'mutes', 9, 5, 12, 0x4c5a58, [['steel-cable', 1, 2, 3], ['aluminium-scrap', 1, 2, 3], ['bread', 1, 1, 2], ['plan-jammer', 1, 1, 0.15]], { kind: 'blade', group: [1, 3], rolls: [2, 2] }],
  [29, 'wave-hunter', 'Chasseur d’ondes', 'Wave hunter', 'Un cadre dans une main, une arbalète dans l’autre. Il attend que vous parliez.', 'A loop in one hand, a crossbow in the other. He is waiting for you to talk.', 'listener', 'mutes', 12, 5.2, 16, 0x3f4f54, [['crossbow-bolt', 2, 6, 4], ['lens', 1, 1, 2], ['trail-ration', 1, 1, 2], ['plan-jammer', 1, 1, 0.4]], { kind: 'pierce', range: 16, projectile: 'crossbow-bolt', rolls: [2, 2] }],
  [30, 'cave-bat', 'Chauve-souris', 'Bat', 'Elle émet sans licence, et s’oriente très bien.', 'It transmits without a licence, and finds its way very well.', 'swarm', 'wild', 2, 6.5, 8, 0x4a4650, [['raw-hide', 1, 1, 2], ['saltpetre', 1, 1, 4], ['bone', 1, 1, 2]], { hp: 0.3, dps: 0.4, group: [3, 7] }],
  [31, 'blind-salamander', 'Salamandre des profondeurs', 'Deep salamander', 'Un mètre de long, aucun regret d’avoir manqué le soleil.', 'A metre long, and no regrets about the sun.', 'ambush', 'wild', 9, 3, 5, 0xc0a8a0, [['raw-meat', 1, 2, 4], ['tallow', 1, 3, 4], ['venom', 1, 1, 1]], { hp: 1.3, dps: 1.1, kind: 'poison' }],
  [32, 'seal', 'Phoque', 'Seal', 'Il occupe la cale du port et n’a pas l’intention de payer.', 'It has taken the slipway and does not intend to pay.', 'graze', 'wild', 4, 2.5, 8, 0x7f8a8c, [['raw-hide', 1, 2, 4], ['tallow', 3, 5, 5], ['raw-meat', 1, 2, 3]], { hp: 1.4, dps: 0.6, group: [2, 6], radius: 0.6, rolls: [2, 2] }],
];
const KINDS: Partial<Record<Behavior, number>> = { shooter: 1800, listener: 2200, ambush: 2500, charge: 2600 };
export const MOBS = MOB_ROWS.map(([n, key, fr, en, descFr, descEn, behavior, faction, level, speed, sight, color, draws, more = {}]) => {
  const cooldownMs = more.cooldownMs ?? KINDS[behavior] ?? 1200;
  return {
    n: 2400 + n, draws, rolls: more.rolls ?? ([1, 2] as Range),
    def: {
      key, name: { fr, en }, desc: { fr: descFr, en: descEn }, behavior, faction, level, speed, sight, color, loot: key, xp: mobXp(level),
      hp: Math.round(mobHp(level) * (more.hp ?? 1)),
      attack: { damage: Math.max(Math.round((mobDps(level) * (more.dps ?? 1) * cooldownMs) / 1000), 1), kind: more.kind ?? 'blade', range: more.range ?? 1.4, cooldownMs, ...(more.projectile && { projectile: more.projectile }) },
      ...(more.resist && { resist: more.resist }), ...(more.group && { group: more.group }), ...(more.radius && { radius: more.radius }),
      ...(faction === 'wild' && (['flee', 'graze', 'burrow', 'flock'] as Behavior[]).includes(behavior) && { wildlife: true }),
    } satisfies Omit<MobDef, 'id'>,
  };
});

type BossRow = { n: number; def: Omit<BossDef, 'id' | 'loot' | 'xp'>; biomes: BiomeKey[]; draws: Draw[] };
/** People a boss is meant for, from three to five. */
export const BOSS_GROUP = 4;
/** Health: twelve times a creature of the level, for a group like that. Each asks for something else than hitting harder. */
const bossHp = (level: number): number => mobHp(level) * 12;
export const BOSSES: BossRow[] = [
  {
    n: 1, biomes: ['forest', 'plain'],
    def: {
      key: 'old-tusker', name: { fr: 'Le Vieux Solitaire', en: 'The Old Loner' }, desc: { fr: 'Un sanglier de la taille d’une voiture. Il charge droit : placez quelque chose de solide derrière vous.', en: 'A boar the size of a car. It charges straight: keep something solid behind you.' },
      behavior: 'boss-charge', faction: 'wild', level: 10, hp: bossHp(10), speed: 7.5, sight: 14, radius: 1.2, color: 0x3c342c, arena: { radius: 16 }, respawnHours: 72,
      phases: [
        { below: 1, attacks: [{ key: 'charge', damage: 40, kind: 'pierce', range: 14, windupMs: 1200, cooldownMs: 6000 }, { key: 'gore', damage: 20, kind: 'pierce', range: 2, windupMs: 400, cooldownMs: 1600 }] },
        { below: 0.4, attacks: [{ key: 'double-charge', damage: 40, kind: 'pierce', range: 16, windupMs: 900, cooldownMs: 5000 }, { key: 'trample', damage: 28, kind: 'crush', range: 3, windupMs: 700, cooldownMs: 3500 }], summons: [{ item: 'boar', qty: 2 }] },
      ],
    },
    draws: [['raw-hide', 6, 10, 4], ['tallow', 8, 12, 3], ['bone', 8, 12, 3], ['plan-repeater', 1, 1, 1.5], ['watch', 1, 1, 1]],
  },
  {
    n: 2, biomes: ['farmland'],
    def: {
      key: 'night-harvester', name: { fr: 'La Moissonneuse', en: 'The Harvester' }, desc: { fr: 'Elle récolte toute seule, rang après rang. Comptez les rangs : elle ne sait pas changer d’avis.', en: 'It harvests alone, row after row. Count the rows: it cannot change its mind.' },
      behavior: 'boss-lanes', faction: 'machine', level: 13, hp: bossHp(13), speed: 5, sight: 30, radius: 2, resist: { blade: 0.6, pierce: 0.3, poison: 1, bleed: 1, shock: -0.4 }, color: 0x9a7f3c, arena: { radius: 28 }, respawnHours: 96,
      phases: [
        { below: 1, attacks: [{ key: 'reap-row', damage: 70, kind: 'blade', range: 30, windupMs: 2500, cooldownMs: 7000 }, { key: 'straw-blast', damage: 15, kind: 'blunt', range: 8, windupMs: 800, cooldownMs: 4000 }] },
        { below: 0.5, attacks: [{ key: 'reap-row', damage: 70, kind: 'blade', range: 30, windupMs: 1800, cooldownMs: 5000 }, { key: 'stubble-fire', damage: 12, kind: 'fire', range: 10, windupMs: 1500, cooldownMs: 9000 }], summons: [{ item: 'lawn-robot', qty: 3 }] },
      ],
    },
    draws: [['bearing', 6, 10, 4], ['engine-assembly', 1, 1, 3], ['microcontroller', 2, 3, 3], ['plan-lithium', 1, 1, 2], ['stale-petrol', 4, 8, 3]],
  },
  {
    n: 3, biomes: ['heath', 'upland', 'plain', 'forest'],
    def: {
      key: 'the-listener', name: { fr: 'L’Écouteur', en: 'The Ear' }, desc: { fr: 'Un ancien poste d’écoute qui marche. Il est aveugle : il va droit sur celui qui émet. Quelqu’un doit parler, et pas toujours le même.', en: 'An old listening post that walks. It is blind: it goes straight for whoever transmits. Someone has to talk, and not always the same one.' },
      behavior: 'boss-homing', faction: 'machine', level: 16, hp: bossHp(16), speed: 5.5, sight: 4, radius: 1.5, resist: { pierce: 0.4, blade: 0.4, poison: 1, bleed: 1, shock: -0.3 }, color: 0x42565c, arena: { radius: 32 }, respawnHours: 120,
      phases: [
        { below: 1, attacks: [{ key: 'home-on-signal', damage: 55, kind: 'shock', range: 32, windupMs: 2000, cooldownMs: 6000 }, { key: 'sweep', damage: 25, kind: 'blunt', range: 4, windupMs: 600, cooldownMs: 2500 }] },
        { below: 0.6, attacks: [{ key: 'home-on-signal', damage: 55, kind: 'shock', range: 32, windupMs: 1600, cooldownMs: 5000 }, { key: 'feedback', damage: 30, kind: 'shock', range: 12, windupMs: 1800, cooldownMs: 10_000 }] },
        { below: 0.25, attacks: [{ key: 'white-noise', damage: 20, kind: 'shock', range: 20, windupMs: 1200, cooldownMs: 4000 }], summons: [{ item: 'watch-unit', qty: 2 }] },
      ],
    },
    draws: [['power-transistor', 1, 3, 4], ['vacuum-tube', 2, 4, 3], ['plan-hf', 1, 1, 3], ['copper-wire', 10, 20, 2], ['quartz-oscillator', 1, 3, 2]],
  },
  {
    n: 4, biomes: ['industrial', 'coast', 'town'],
    def: {
      key: 'harbour-crane', name: { fr: 'La Grue', en: 'The Crane' }, desc: { fr: 'Elle ne bouge pas, elle soulève. L’aimant prend les armures d’acier, et ceux qui sont dedans.', en: 'It does not move, it lifts. The magnet takes steel armour, and whoever is inside.' },
      behavior: 'boss-turret', faction: 'machine', level: 18, hp: bossHp(18), speed: 0, sight: 26, radius: 2, resist: { blade: 0.7, pierce: 0.5, poison: 1, bleed: 1, fall: 1, shock: -0.4 }, color: 0xb08a3c, arena: { radius: 26 }, respawnHours: 120,
      phases: [
        { below: 1, attacks: [{ key: 'drop-load', damage: 80, kind: 'crush', range: 26, windupMs: 2200, cooldownMs: 5000 }, { key: 'magnet-pull', damage: 5, kind: 'blunt', range: 20, windupMs: 1500, cooldownMs: 12_000 }] },
        { below: 0.5, attacks: [{ key: 'swing-jib', damage: 45, kind: 'blunt', range: 24, windupMs: 1800, cooldownMs: 7000 }, { key: 'drop-load', damage: 80, kind: 'crush', range: 26, windupMs: 1700, cooldownMs: 3500 }], summons: [{ item: 'parcel-drone', qty: 4 }] },
      ],
    },
    draws: [['magnet', 3, 6, 4], ['titanium-scrap', 3, 6, 3], ['steel-cable', 6, 12, 3], ['plan-room', 1, 1, 2.5], ['plan-coil-gun', 1, 1, 1.5]],
  },
  {
    n: 5, biomes: ['snowfield', 'upland'],
    def: {
      key: 'white-matriarch', name: { fr: 'La Louve grise', en: 'The Grey Mother' }, desc: { fr: 'Elle ne se bat presque pas. Elle place les autres. Elle s’en va si sa meute tombe, et revient avec la nuit.', en: 'She hardly fights. She places the others. She leaves if her pack falls, and comes back with the night.' },
      behavior: 'boss-pack', faction: 'wild', level: 20, hp: Math.round(bossHp(20) * 0.6), speed: 8, sight: 24, radius: 0.8, resist: { cold: 0.9 }, color: 0x98a4a6, arena: { radius: 30 }, respawnHours: 144,
      phases: [
        { below: 1, attacks: [{ key: 'howl', damage: 1, kind: 'cold', range: 30, windupMs: 1500, cooldownMs: 15_000 }, { key: 'hamstring', damage: 30, kind: 'bleed', range: 1.8, windupMs: 350, cooldownMs: 3000 }], summons: [{ item: 'white-wolf', qty: 4 }] },
        { below: 0.5, attacks: [{ key: 'encircle', damage: 20, kind: 'blade', range: 10, windupMs: 1000, cooldownMs: 8000 }, { key: 'throat', damage: 60, kind: 'blade', range: 2, windupMs: 900, cooldownMs: 6000 }], summons: [{ item: 'white-wolf', qty: 3 }] },
      ],
    },
    draws: [['raw-hide', 8, 12, 4], ['raw-wool', 8, 14, 3], ['sinew', 6, 10, 2], ['plan-watch', 1, 1, 3], ['compass', 1, 1, 1]],
  },
];

/** Weights, day then night. Machines keep to roads and works; the Mutes walk where there are hills to put masts on. */
export const BIOME_MOBS: BiomeMobs[] = [
  { biome: 'plain', day: { hare: 5, pheasant: 3, 'feral-sheep': 4, crow: 3, 'roe-deer': 2, prowler: 1 }, night: { hare: 2, fox: 4, 'feral-dog': 3, wolf: 1, prowler: 2 } },
  { biome: 'forest', day: { 'roe-deer': 5, rabbit: 3, boar: 3, adder: 1, crow: 2, 'red-stag': 1, 'road-archer': 1 }, night: { wolf: 4, boar: 3, fox: 3, lynx: 1, 'cave-bat': 3, 'brown-bear': 0.5 } },
  { biome: 'upland', day: { ibex: 5, hare: 2, 'red-stag': 2, adder: 2, 'mast-cutter': 1, 'brown-bear': 0.5 }, night: { wolf: 5, lynx: 2, 'wave-hunter': 1, 'cave-bat': 2, 'brown-bear': 1 } },
  { biome: 'farmland', day: { 'feral-sheep': 4, rabbit: 4, pheasant: 3, crow: 4, 'lawn-robot': 1, 'toll-keeper': 1 }, night: { fox: 4, rat: 4, 'feral-dog': 3, boar: 2, prowler: 2 } },
  { biome: 'heath', day: { 'feral-sheep': 4, adder: 3, pheasant: 3, 'red-stag': 2, 'mast-cutter': 2 }, night: { fox: 3, wolf: 3, 'wave-hunter': 2, 'cave-bat': 2, 'feral-dog': 2 } },
  { biome: 'wetland', day: { duck: 6, adder: 2, rabbit: 2, 'roe-deer': 2, crow: 2 }, night: { boar: 4, fox: 3, rat: 2, 'cave-bat': 3 } },
  { biome: 'coast', day: { 'shore-crab': 5, seal: 3, duck: 3, crow: 2, 'toll-keeper': 1 }, night: { 'shore-crab': 5, 'feral-dog': 3, prowler: 2, 'parcel-drone': 1 } },
  { biome: 'town', day: { crow: 4, rat: 3, rabbit: 2, 'lawn-robot': 3, 'street-sweeper': 2, 'parcel-drone': 2, prowler: 2 }, night: { rat: 6, 'feral-dog': 4, prowler: 3, 'street-sweeper': 2, 'watch-unit': 1 } },
  { biome: 'industrial', day: { rat: 4, crow: 3, 'watch-unit': 2, 'parcel-drone': 2, 'toll-keeper': 2 }, night: { rat: 5, 'feral-dog': 4, 'watch-unit': 3, 'toll-keeper': 2 } },
  { biome: 'desert', day: { scorpion: 5, hare: 2, adder: 2, crow: 1, 'road-archer': 1 }, night: { scorpion: 4, 'feral-dog': 3, 'road-archer': 2, 'wave-hunter': 1, fox: 2 } },
  { biome: 'snowfield', day: { hare: 5, ibex: 3, seal: 2, 'white-wolf': 1, 'feral-sheep': 1 }, night: { 'white-wolf': 5, hare: 2, fox: 2, 'brown-bear': 1 } },
  { biome: 'underground', day: { 'cave-bat': 5, rat: 4, 'blind-salamander': 2 }, night: { 'cave-bat': 5, rat: 4, 'blind-salamander': 2 } },
];
