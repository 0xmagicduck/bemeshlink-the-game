import type { Layer } from './dsp.ts';

/**
 * Throats and motors. One voice per family, so that a creature nobody has drawn yet still has the voice of its kind.
 * `mood`: what it says. A call carries far and says what is there; a threat comes before a blow; a cry answers one.
 */
export type Mood = 'call' | 'threat' | 'cry';
type Voice = (mood: Mood) => Layer[];
type Breath = readonly (readonly [t: number, v: number])[];

const throat = (hz: Breath, seconds: number, formants: Layer['formants'], rough: number, more: Partial<Layer> = {}): Layer[] => [
  { tone: 'saw', hz, rough, attack: 0.03, hold: seconds * 0.55, decay: seconds * 0.9, formants, dry: 0.06, ...more } as Layer,
  { noise: 'pink', attack: 0.03, hold: seconds * 0.5, decay: seconds * 0.7, gain: 0.12 + rough * 0.25, formants: formants?.map(([f, w, g]) => [f, w * 1.6, g] as const) },
];
const later = (layers: Layer[], at: number, gain = 1): Layer[] => layers.map((l) => ({ ...l, at: (l.at ?? 0) + at, gain: (l.gain ?? 1) * gain }));
const bark = (hz: number, size: number): Layer[] => throat([[0, hz * 0.8], [0.04, hz * 1.5], [0.14, hz * 0.7]], 0.13, [[620 / size, 200, 1], [1250 / size, 260, 0.8], [2700 / size, 500, 0.3]], 0.35);
const growl = (hz: number, size: number, seconds = 1): Layer[] => throat([[0, hz], [seconds * 0.5, hz * 1.15], [seconds, hz * 0.9]], seconds, [[380 / size, 160, 1], [900 / size, 260, 0.6], [2100 / size, 600, 0.2]], 0.8, { swell: [27, 0.5] });
const whistle = (hz: Breath, seconds: number, gain = 1): Layer => ({ tone: 'sine', hz, attack: 0.012, hold: seconds * 0.6, decay: seconds * 0.7, gain });
const howl = (top: number, seconds: number): Layer[] => [
  { tone: 'triangle', hz: [[0, top * 0.55], [seconds * 0.18, top * 0.97], [seconds * 0.55, top], [seconds * 0.8, top * 0.94], [seconds, top * 0.68]], vibrato: [4.6, 22, seconds * 0.25], rough: 0.03, attack: 0.16, hold: seconds * 0.55, decay: seconds * 0.7, formants: [[top * 1.02, 160, 1], [top * 2.05, 260, 0.35], [1400, 500, 0.15]], dry: 0.25 },
  { noise: 'pink', filters: [{ kind: 'band', hz: 1100, q: 0.8 }], attack: 0.3, hold: seconds * 0.4, decay: seconds * 0.5, gain: 0.04 },
];
const servo = (from: number, to: number, seconds: number): Layer => ({ tone: 'square', hz: [[0, from], [seconds * 0.3, to], [seconds, to * 0.97]], fm: { ratio: 0.5, depth: 1.4 }, filters: [{ kind: 'band', hz: 1500, q: 0.8 }], attack: 0.02, hold: seconds * 0.6, decay: 0.12 });
const beeps = (notes: readonly number[], gap = 0.11): Layer[] => notes.map((hz, i) => ({ tone: 'triangle', hz, at: i * gap, attack: 0.005, hold: gap * 0.45, decay: 0.05, gain: 0.5 }));

const VOICES = {
  wolf: (m) => (m === 'call' ? howl(470, 2.6) : m === 'threat' ? growl(86, 1, 1.2) : throat([[0, 700], [0.1, 980], [0.3, 520]], 0.28, [[900, 260, 1], [1900, 420, 0.5]], 0.15)),
  dog: (m) => (m === 'call' ? [...bark(230, 1), ...later(bark(215, 1), 0.34, 0.8)] : m === 'threat' ? growl(105, 0.85, 0.9) : throat([[0, 850], [0.12, 1150], [0.3, 700]], 0.25, [[1000, 300, 1], [2200, 500, 0.4]], 0.1)),
  fox: (m) => (m === 'call' ? throat([[0, 620], [0.1, 980], [0.42, 760]], 0.4, [[1050, 260, 1], [2300, 500, 0.6]], 0.55) : m === 'threat' ? growl(170, 0.7, 0.5) : bark(460, 0.6)),
  boar: (m) => (m === 'call' ? [0, 0.24, 0.43].flatMap((at, i) => later(throat([[0, 92 + i * 9], [0.12, 70]], 0.15, [[310, 130, 1], [760, 220, 0.7], [1900, 500, 0.2]], 0.9), at, 1 - i * 0.2)) : m === 'threat' ? growl(64, 1.25, 1.1) : throat([[0, 520], [0.15, 900], [0.6, 430]], 0.5, [[820, 220, 1], [1700, 380, 0.8], [3100, 600, 0.3]], 0.5)),
  bear: (m) => (m === 'call' ? throat([[0, 74], [0.3, 96], [1.1, 58]], 1, [[330, 140, 1], [720, 230, 0.7], [1600, 500, 0.25]], 0.9) : m === 'threat' ? throat([[0, 95], [0.35, 138], [1.5, 62]], 1.4, [[420, 170, 1], [860, 260, 0.9], [2000, 600, 0.35]], 0.85) : growl(110, 1.1, 0.6)),
  lynx: (m) => (m === 'call' ? throat([[0, 260], [0.3, 430], [0.9, 250]], 0.8, [[760, 220, 1], [1500, 320, 0.7]], 0.4) : m === 'threat' ? [...growl(140, 0.8, 0.5), { noise: 'white', filters: [{ kind: 'band', hz: 4800, q: 0.9 }], at: 0.2, attack: 0.04, hold: 0.25, decay: 0.25, gain: 0.5 }] : throat([[0, 640], [0.2, 420]], 0.25, [[1100, 280, 1]], 0.4)),
  deer: (m) => (m === 'call' ? throat([[0, 118], [0.35, 175], [1.5, 104]], 1.3, [[440, 150, 1], [980, 240, 0.7], [2300, 500, 0.2]], 0.6) : m === 'threat' ? [{ noise: 'pink', filters: [{ kind: 'band', hz: 900, q: 0.7 }], attack: 0.02, hold: 0.08, decay: 0.2 }] : bark(300, 0.8)),
  sheep: (m) => throat([[0, m === 'cry' ? 420 : 265], [0.15, m === 'cry' ? 500 : 290], [0.75, 240]], 0.65, [[680, 170, 1], [1500, 280, 0.8], [2600, 420, 0.4]], 0.22, { swell: [8.5, 0.65] }),
  cow: (m) => throat([[0, 92], [0.35, m === 'cry' ? 178 : 132], [1.5, 88]], 1.3, [[290, 100, 1], [640, 180, 0.6], [1900, 420, 0.12]], 0.12),
  pig: () => [0, 0.2, 0.36].flatMap((at) => later(throat([[0, 155], [0.1, 120]], 0.12, [[480, 170, 1], [1150, 300, 0.7]], 0.85), at)),
  horse: (m) => (m === 'cry' ? throat([[0, 820], [0.3, 1100], [1.1, 420]], 0.9, [[1100, 300, 1], [2200, 500, 0.5]], 0.25, { swell: [13, 0.6] }) : m === 'threat' ? [{ noise: 'pink', filters: [{ kind: 'band', hz: 520, q: 0.7 }], attack: 0.03, hold: 0.25, decay: 0.35, swell: [24, 0.8] }] : throat([[0, 640], [0.25, 880], [0.6, 610], [1.5, 300]], 1.3, [[900, 260, 1], [1900, 420, 0.6]], 0.2, { swell: [11, 0.7] })),
  rodent: (m) => beepsOf(m === 'cry' ? [4300, 3500] : [3300, 3650, 3200], 0.07),
  bat: () => [{ grains: [whistle([[0, 8800], [0.018, 5200]], 0.02)], n: 7, over: 0.42, every: 0.3, pitch: 0.1 }, { grains: [{ noise: 'pink', filters: [{ kind: 'band', hz: 900, q: 0.8 }], attack: 0.01, decay: 0.05 }], n: 6, over: 0.5, every: 0.2, gain: 0.35 }],
  crow: (m) => [0, ...(m === 'call' ? [0.34, 0.66] : [])].flatMap((at) => later(throat([[0, 520], [0.07, 610], [0.25, 430]], 0.2, [[1150, 260, 1], [1750, 300, 0.9], [3100, 600, 0.3]], 0.75), at, at ? 0.85 : 1)),
  hen: (m) => (m === 'call' ? [0, 0.2, 0.37, 0.58].flatMap((at, i) => later(throat([[0, 410], [0.05, 520 + (i === 3 ? 260 : 0)], [0.14, 380]], i === 3 ? 0.28 : 0.09, [[950, 260, 1], [2000, 420, 0.5]], 0.3), at)) : throat([[0, 600], [0.1, 980], [0.35, 620]], 0.3, [[1200, 320, 1], [2400, 500, 0.5]], 0.5)),
  duck: () => [0, 0.19, 0.36, 0.52].flatMap((at, i) => later(throat([[0, 235], [0.1, 190]], 0.12, [[1000, 200, 1], [1650, 260, 0.9], [2900, 500, 0.3]], 0.4), at, 1 - i * 0.16)),
  pigeon: () => [0, 0.5, 0.78].flatMap((at, i): Layer[] => later([{ tone: 'sine', hz: [[0, 330], [0.12, 410 - i * 15], [0.35, 335]], swell: [22, 0.5], attack: 0.05, hold: 0.14, decay: 0.2 }], at)),
  snake: () => [{ noise: 'white', filters: [{ kind: 'band', hz: 5600, q: 0.8 }], attack: 0.15, hold: 0.5, decay: 0.5, swell: [7, 0.25] }],
  insect: () => [{ grains: [{ modes: [[2900, 0.012, 1], [4700, 0.008, 0.6]], soft: 0.0001 }], n: 9, over: 0.45, every: 0.5, pitch: 0.15 }],
  bee: () => [{ tone: 'saw', hz: [[0, 225], [0.4, 262], [1.2, 214]], rough: 0.06, filters: [{ kind: 'band', hz: 900, q: 0.6 }], attack: 0.25, hold: 0.5, decay: 0.6, swell: [3.1, 0.5] }],
  seal: (m) => throat([[0, 190], [0.2, m === 'call' ? 310 : 240], [0.7, 170]], 0.6, [[520, 170, 1], [1050, 260, 0.8]], 0.65),
  newt: () => [{ tone: 'sine', hz: [[0, 210], [0.15, 120]], attack: 0.02, hold: 0.05, decay: 0.3 }, ...throat([[0, 62], [0.5, 48]], 0.6, [[260, 120, 1], [1400, 400, 0.15]], 0.9)],
  human: (m) => (m === 'call' ? [...throat([[0, 150], [0.06, 185], [0.25, 128]], 0.2, [[520, 120, 1], [1080, 180, 0.7], [2500, 300, 0.25]], 0.12), ...later(throat([[0, 170], [0.3, 105]], 0.28, [[680, 130, 1], [1150, 180, 0.6], [2600, 300, 0.2]], 0.12), 0.26)] : throat([[0, m === 'cry' ? 260 : 165], [0.08, m === 'cry' ? 310 : 190], [0.3, 120]], 0.22, [[700, 150, 1], [1220, 200, 0.8], [2600, 380, 0.3]], 0.3)),
  robot: (m) => (m === 'call' ? [servo(140, 210, 0.5), ...later(beeps([880, 660]), 0.45)] : m === 'threat' ? [servo(180, 420, 0.7), ...later(beeps([1240, 1240, 1240], 0.09), 0.1)] : [...beeps([740, 520, 370], 0.08), { noise: 'white', filters: [{ kind: 'high', hz: 3000 }], decay: 0.12, gain: 0.3 }]),
  drone: (m) => [{ tone: 'saw', hz: [[0, 190], [0.3, m === 'threat' ? 320 : 228], [1, 205]], fm: { ratio: 1.01, depth: 2 }, filters: [{ kind: 'band', hz: 1300, q: 0.5 }], attack: 0.12, hold: 0.5, decay: 0.5, swell: [31, 0.35] }, ...(m === 'threat' ? later(beeps([1480, 1480], 0.12), 0.25) : [])],

  // Bosses: nobody else sounds like them.
  'old-tusker': (m) => [...throat([[0, 44], [0.4, m === 'cry' ? 96 : 66], [1.8, 36]], 1.7, [[190, 80, 1], [430, 130, 0.9], [980, 300, 0.35]], 0.95), { noise: 'brown', filters: [{ kind: 'low', hz: 240 }], attack: 0.1, hold: 0.8, decay: 0.8, gain: 0.9 }, ...later(VOICES_boar(), 0.5, 0.4)],
  'night-harvester': (m) => [{ tone: 'saw', hz: m === 'cry' ? [[0, 92], [1.6, 41]] : [[0, 46], [0.9, 73], [2, 69]], fm: { ratio: 0.5, depth: 1.8 }, filters: [{ kind: 'low', hz: 900 }], attack: 0.2, hold: 1.2, decay: 0.8 }, { grains: [{ modes: [[1900, 0.05, 1], [3300, 0.04, 0.8], [5100, 0.03, 0.5]] }], n: 22, over: 2, every: 0.05, pitch: 0.03, gain: 0.7 }],
  'the-listener': (m) => [{ tone: 'sine', hz: m === 'threat' ? [[0, 587], [0.7, 830], [1.4, 830]] : [[0, 1174], [1.2, 415]], fm: { ratio: 2.01, depth: [[0, 0.2], [1.2, 3.2]] }, attack: 0.08, hold: 0.9, decay: 0.7, swell: [5, 0.3] }, { noise: 'white', filters: [{ kind: 'band', hz: [[0, 700], [0.6, 2900], [1.3, 900]], q: 5 }], attack: 0.1, hold: 0.9, decay: 0.5, gain: 0.8 }],
  'harbour-crane': (m) => [{ tone: 'saw', hz: [[0, 58], [0.7, m === 'cry' ? 139 : 82], [1.1, 78], [2.4, 49]], rough: 0.5, attack: 0.25, hold: 1.1, decay: 1, formants: [[233, 30, 1], [466, 40, 0.8], [1108, 70, 0.6], [2217, 120, 0.35]] }, { modes: [[98, 1.8, 1], [233, 1.5, 0.8], [611, 1.1, 0.5], [1290, 0.6, 0.3]], soft: 0.004, at: 0.1, gain: 0.9 }],
  'white-matriarch': (m) => (m === 'threat' ? growl(58, 1.5, 1.6) : [...howl(349, 3.6), ...later(howl(523, 2.4), 1.3, 0.22)]),
} satisfies Record<string, Voice>;
function VOICES_boar(): Layer[] {
  return throat([[0, 92], [0.12, 70]], 0.15, [[310, 130, 1], [760, 220, 0.7]], 0.9);
}
function beepsOf(notes: readonly number[], gap: number): Layer[] {
  return notes.map((hz, i) => ({ ...whistle([[0, hz], [gap * 0.5, hz * 1.12], [gap, hz * 0.9]], gap * 0.7), at: i * gap * 1.3 }));
}
export type VoiceKey = keyof typeof VOICES;
export const VOICE_KEYS = Object.keys(VOICES) as VoiceKey[];

const KINDS: readonly (readonly [RegExp, VoiceKey])[] = [
  [/robot|unit|sweeper|machine|mower|turret|sentry|drill/, 'robot'], [/drone/, 'drone'],
  [/wolf/, 'wolf'], [/dog|hound/, 'dog'], [/fox/, 'fox'], [/boar|tusker/, 'boar'], [/bear/, 'bear'], [/lynx|cat\b/, 'lynx'],
  [/deer|stag|elk|moose/, 'deer'], [/sheep|goat|ibex|ram\b|lamb/, 'sheep'], [/cow|ox\b|bull|calf/, 'cow'], [/pig\b|sow/, 'pig'], [/horse|donkey|mule|pony/, 'horse'],
  [/pigeon|dove/, 'pigeon'], [/hen\b|chicken|rooster|pheasant|quail/, 'hen'], [/duck|goose/, 'duck'], [/crow|raven|magpie|gull/, 'crow'],
  [/bat\b/, 'bat'], [/hare|rabbit|rat\b|mouse|marten|weasel/, 'rodent'], [/adder|snake|viper/, 'snake'], [/bee|wasp|fly\b|hive/, 'bee'],
  [/crab|scorpion|spider|beetle|insect/, 'insect'], [/seal\b|otter/, 'seal'], [/salamander|newt|toad|frog|worm|blind/, 'newt'],
  [/prowler|keeper|archer|cutter|hunter|raider|bandit|guard|man\b/, 'human'],
];
/** The voice of a mob, a boss or an animal, by its key. Something unknown grunts like a beast. */
export const voiceOf = (key: string): VoiceKey => (key in VOICES ? (key as VoiceKey) : (KINDS.find(([r]) => r.test(key))?.[1] ?? 'boar'));
export const speak = (key: string, mood: Mood): Layer[] => VOICES[voiceOf(key)](mood);
