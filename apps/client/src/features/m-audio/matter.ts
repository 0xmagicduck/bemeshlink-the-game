import type { Layer } from './dsp.ts';

/** What things are made of, for the ear: each answers a blow in its own way. */
export const MATTERS = ['wood', 'stone', 'metal', 'glass', 'plant', 'earth', 'flesh', 'cloth', 'water', 'plastic', 'bone', 'snow'] as const;
export type Matter = (typeof MATTERS)[number];

/** Any word another lot may give: an item, a ground, a tool, a structure. The first that fits; wood otherwise. */
const WORDS: readonly (readonly [RegExp, Matter])[] = [
  [/snow|ice|frost/, 'snow'],
  [/water|sea|surf|shallows|fish|well\b/, 'water'],
  [/glass|window|lamp|bottle|lens|hood/, 'glass'],
  [/iron|steel|metal|copper|tin\b|bronze|lead|alumin|titan|wire|car\b|wreck|engine|pylon|machine|rail|barrel|mast|locker|chain|scrap|generator|robot|drone|sweeper|unit|crane|harvester|listener/, 'metal'],
  [/stone|rock|brick|ore|boulder|rubble|scree|flint|coal|concrete|pavement|road|mortar|quartz|gallery|cave|salt/, 'stone'],
  [/bone|shell|horn|antler|crab|scorpion/, 'bone'],
  [/plastic|composite|rubber|circuit|radio|electronic|board/, 'plastic'],
  [/flesh|meat|body|hide|leather|wolf|boar|bear|deer|dog|fox|player|mob|animal/, 'flesh'],
  [/cloth|wool|linen|rag|bed|rug|curtain|paper|bag/, 'cloth'],
  [/earth|dirt|mud|clay|sand|soil|peat|furrow/, 'earth'],
  [/plant|grass|leaf|bush|berry|herb|crop|wheat|flax|nettle|reed|hay|heather|mushroom|seed|straw|thatch|hedge|scrub/, 'plant'],
];
export const matterOf = (word = ''): Matter => (MATTERS as readonly string[]).includes(word) ? (word as Matter) : (WORDS.find(([r]) => r.test(word))?.[1] ?? 'wood');

const noise = (kind: 'white' | 'pink' | 'brown', hz: number, q: number, decay: number, gain: number, attack = 0.001): Layer => ({ noise: kind, filters: [{ kind: 'band', hz, q }], decay, gain, attack });

/** A blow. `force` 0..1 brightens it; `size` 1 is a plank, a brick, a pan. */
export function blow(matter: Matter, force = 0.6, size = 1): Layer[] {
  const soft = 0.0012 - 0.0009 * force;
  const f = (hz: number): number => hz / size;
  const thump = (from: number, to: number, seconds: number, gain: number): Layer => ({ tone: 'sine', hz: [[0, f(from)], [seconds * 0.5, f(to)]], decay: seconds, gain });
  switch (matter) {
    case 'wood':
      return [{ modes: [[f(186), 0.13, 1], [f(402), 0.1, 0.9], [f(731), 0.075, 0.6], [f(1240), 0.05, 0.4], [f(2150), 0.03, 0.25 * force]], soft }, noise('pink', f(1100), 0.8, 0.03, 0.9 * force), thump(130, 84, 0.09, 0.5)];
    case 'stone':
      return [{ modes: [[f(1260), 0.05, 1], [f(2370), 0.045, 0.8], [f(3810), 0.03, 0.6], [f(5600), 0.02, 0.4 * force]], soft: soft / 2, gain: 0.8 }, noise('white', f(3200), 0.7, 0.035, 0.9), thump(170, 95, 0.06, 0.5), { grains: [noise('white', 4200, 2, 0.012, 0.5)], n: 7, over: 0.16, at: 0.03, decay: 0.16, gain: 0.35 }];
    case 'metal':
      return [{ modes: [[f(392), 0.42, 0.5], [f(968), 0.62, 1], [f(1710), 0.5, 0.8], [f(2890), 0.34, 0.6], [f(4230), 0.22, 0.45 * force], [f(6110), 0.13, 0.35 * force]], soft: soft / 2 }, noise('white', f(4200), 0.8, 0.02, 0.6), thump(150, 90, 0.05, 0.35)];
    case 'glass':
      return [{ modes: [[f(1830), 0.3, 1], [f(3140), 0.24, 0.7], [f(4920), 0.16, 0.5], [f(7350), 0.09, 0.3]], soft: 0.0002 }, noise('white', 6200, 1, 0.014, 0.4)];
    case 'plant':
      return [{ grains: [noise('white', 3600, 1.4, 0.022, 1)], n: 16, over: 0.16, attack: 0.02, hold: 0.06, decay: 0.16 }, noise('pink', 1900, 0.6, 0.12, 0.5, 0.02)];
    case 'earth':
      return [thump(118, 62, 0.12, 0.9), noise('brown', 420, 0.6, 0.09, 1.6), { grains: [noise('pink', 1500, 1.2, 0.016, 1)], n: 9, over: 0.14, at: 0.02, decay: 0.2, gain: 0.5 }];
    case 'flesh':
      return [thump(168, 74, 0.1, 1), noise('pink', 640, 0.7, 0.06, 1.1), noise('white', 2300, 1, 0.014, 0.35 * force)];
    case 'cloth':
      return [noise('pink', 1500, 0.5, 0.14, 1, 0.03), noise('white', 4200, 0.7, 0.07, 0.2, 0.02)];
    case 'water':
      return [noise('white', 1500, 0.6, 0.2, 0.8, 0.006), { grains: [{ tone: 'sine', hz: [[0, 480], [0.05, 1150]], attack: 0.004, decay: 0.06 }], n: 9, over: 0.24, pitch: 0.7, gain: 0.55 }, thump(150, 80, 0.1, 0.5)];
    case 'plastic':
      return [{ modes: [[f(620), 0.045, 1], [f(1480), 0.035, 0.7], [f(2660), 0.02, 0.5]], soft }, noise('white', 2600, 1, 0.012, 0.5)];
    case 'bone':
      return [{ modes: [[f(980), 0.06, 1], [f(1930), 0.045, 0.7], [f(3320), 0.03, 0.5]], soft: 0.0003 }, noise('white', 3000, 1.2, 0.01, 0.5)];
    case 'snow':
      return [{ grains: [noise('white', 2700, 1.8, 0.012, 1)], n: 26, over: 0.15, every: 0.7, attack: 0.03, hold: 0.05, decay: 0.14 }, noise('pink', 700, 0.6, 0.12, 0.7, 0.03)];
  }
}

/** It gives way: splinters, shards, rubble. */
export const crumble = (matter: Matter): Layer[] => [...blow(matter, 0.9, 1.3), ...[1, 0.8, 0.62].map((gain, i): Layer => ({ grains: blow(matter, 0.5, 0.55 + i * 0.2), n: 5, over: 0.3, at: 0.05 + i * 0.1, pitch: 0.5, gain: gain * 0.45 }))];

/** One step, heel then toe. */
export function step(ground: string): Layer[] {
  const pair = (heel: Layer[], toe: Layer[], gap = 0.07): Layer[] => [...heel, ...toe.map((l) => ({ ...l, at: (l.at ?? 0) + gap, gain: (l.gain ?? 1) * 0.55 }))];
  const heel = (hz: number, gain: number): Layer => ({ tone: 'sine', hz: [[0, hz], [0.04, hz * 0.6]], decay: 0.07, gain });
  const brush = (hz: number, q: number, seconds: number, gain: number, attack = 0.012): Layer => noise('pink', hz, q, seconds, gain, attack);
  switch (ground) {
    case 'grass':
      return pair([heel(95, 0.5), brush(2300, 0.7, 0.1, 1)], [{ grains: [noise('white', 4200, 1.6, 0.014, 1)], n: 9, over: 0.1, decay: 0.12, attack: 0.015, gain: 0.8 }]);
    case 'sand':
      return pair([heel(80, 0.4), brush(1700, 0.45, 0.16, 1, 0.03)], [brush(2900, 0.5, 0.13, 0.9, 0.03)], 0.09);
    case 'stone':
      return pair([heel(140, 0.6), { modes: [[640, 0.03, 1], [1330, 0.025, 0.7]], soft: 0.0006 }, noise('white', 2800, 0.8, 0.016, 0.6)], [noise('white', 3600, 0.7, 0.035, 0.7)]);
    case 'wood':
      return pair([heel(110, 0.9), { modes: [[142, 0.16, 1], [255, 0.12, 0.8], [478, 0.07, 0.4]], soft: 0.0016 }], [{ modes: [[205, 0.1, 1], [520, 0.05, 0.5]], soft: 0.0016 }, noise('pink', 1600, 0.8, 0.03, 0.3)]);
    case 'metal':
      return pair([heel(120, 0.6), { modes: [[233, 0.3, 0.8], [611, 0.34, 1], [1190, 0.22, 0.5], [2040, 0.12, 0.25]], soft: 0.001 }], [{ modes: [[655, 0.2, 1], [1420, 0.1, 0.5]], soft: 0.001 }]);
    case 'mud':
      return pair([heel(90, 0.8), brush(520, 0.9, 0.14, 1.3, 0.02)], [{ tone: 'sine', hz: [[0, 260], [0.07, 620]], attack: 0.02, decay: 0.07, gain: 0.5 }, brush(1100, 1.2, 0.07, 0.8)], 0.13);
    case 'water':
      return pair([heel(110, 0.4), ...blow('water', 0.4)], [{ grains: [{ tone: 'sine', hz: [[0, 700], [0.04, 1500]], attack: 0.004, decay: 0.05 }], n: 5, over: 0.16, pitch: 0.6, gain: 0.6 }], 0.12);
    case 'snow':
      return pair([heel(80, 0.3), ...blow('snow')], blow('snow').slice(0, 1), 0.1);
    case 'road':
      return pair([heel(150, 0.7), noise('pink', 1500, 0.8, 0.03, 0.8)], [brush(2300, 0.6, 0.06, 0.8, 0.006)]);
    case 'hoof':
      return [heel(150, 0.8), { modes: [[410, 0.05, 1], [880, 0.04, 0.8], [1510, 0.025, 0.4]], soft: 0.0007 }, noise('pink', 1200, 0.8, 0.03, 0.5)];
    default:
      return pair([heel(100, 0.8), brush(900, 0.6, 0.08, 1)], [brush(1700, 0.8, 0.06, 0.8)]);
  }
}
