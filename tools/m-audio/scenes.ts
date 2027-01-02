import { PIECES, type Piece, compose, secondsPerDot } from '../../apps/client/src/features/m-audio/score.ts';
import type { CueParams } from '../../apps/client/src/core/sound.ts';
import { type Around, bedsOf } from '../../apps/client/src/features/m-audio/around.ts';
import type { Act } from './stage.ts';

type Scene = { seconds: number; acts: Act[]; seed?: number };
const BOSSES: readonly Piece[] = PIECES.slice(PIECES.indexOf('city') + 1);
const of = (piece: Piece): Act => {
  if (piece === 'title') return { at: 0, situation: { title: true } };
  if (piece === 'contact' || piece === 'city') return { at: 0, once: piece, mood: { first: true } };
  if (BOSSES.includes(piece)) return { at: 0, situation: { boss: piece } };
  return { at: 0, situation: { day: {}, night: { time: 'night' as const }, deep: { biome: 'underground' }, base: { base: true }, danger: { danger: 1 }, combat: { combat: true }, raid: { raid: true }, death: { dead: true } }[piece as 'day']! };
};
/** Long enough for one turn of what rests, two of what goes round. */
const long = (piece: Piece): number => {
  const p = compose(piece, 1, { first: true });
  return Math.min(Math.ceil(p.bars * p.bar * secondsPerDot(p.bpm) * (p.rest ? 1 : 2)) + 6, 75);
};

/** Somebody walks: two steps and a bit each second. */
const walk = (ground: string, from: number, to: number): Act[] => Array.from({ length: Math.floor((to - from) / 0.42) }, (_, i) => ({ at: from + i * 0.42, cue: `step.${ground}`, params: { at: { x: 0, y: 0 } } }));
const beds = (around: Partial<Around>, at = 0): Act[] => Object.entries(bedsOf({ biome: 'forest', time: 'day', season: 'summer', weather: { kind: 'clear', intensity: 0, wind: 4, celsius: 18 }, below: false, indoors: false, ...around })).map(([sustain, intensity]) => ({ at, sustain, params: { intensity } }));
const ring = (cue: string, every: number, seconds: number, params: (i: number) => CueParams = () => ({})): Act[] => Array.from({ length: Math.floor(seconds / every) }, (_, i) => ({ at: 1 + i * every + ((i * 7) % 5) * 0.2, cue, params: { at: { x: ((i * 37) % 19) - 9, y: ((i * 23) % 15) - 7 }, ...params(i) } }));
/** From nothing to a clear voice: what the hand hears when it turns the dial. */
const approach = (signal: (t: number) => number, seconds: number): Act[] => Array.from({ length: seconds * 5 }, (_, i) => ({ at: i / 5, sustain: 'radio.hiss', params: { signal: signal(i / 5), intensity: 0.8 } }));
const NIGHT = { time: 'night', weather: { kind: 'clear', intensity: 0, wind: 3, celsius: 15 } } as const;
const STORM = { time: 'night', weather: { kind: 'storm', intensity: 220, wind: 17, celsius: 12 } } as const;
const fight: Act[] = [...ring('mob.threat', 3.3, 24, () => ({ variant: 'wolf' })), ...ring('combat.swing', 0.9, 24, () => ({ variant: 'spear' })), ...ring('combat.hit', 1.3, 24, (i) => ({ material: 'flesh', intensity: 0.4 + (i % 3) * 0.3 })), ...ring('combat.shoot', 4.1, 24, () => ({ variant: 'hunting-rifle' })), ...ring('mob.cry', 5, 24, () => ({ variant: 'wolf' })), { at: 9, cue: 'combat.hurt', params: { at: { x: 0, y: 0 } } }];

export const SCENES: Record<string, Scene> = {
  ...Object.fromEntries(PIECES.map((p): [string, Scene] => [`music-${p}`, { seconds: long(p), acts: [{ at: 0, situation: {} }, of(p)] }])),
  'radio-far-to-near': { seconds: 26, acts: [{ at: 0, cue: 'radio.squelch', params: { variant: 'open' } }, ...approach((t) => Math.min(t / 20, 1), 26), ...ring('radio.tune', 0.5, 5, (i) => ({ at: { x: 0, y: 0 }, signal: i / 10 })), ...[0.1, 0.3, 0.6, 0.95].map((signal, i): Act => ({ at: 3 + i * 5.5, cue: 'radio.voice', params: { signal, variant: `4711:${['0100010010', '1011010110', '1110111111', '1111111111'][i]}` } })), { at: 14, cue: 'radio.lock' }] },
  'radio-mesh-hops': { seconds: 14, acts: [{ at: 0.5, cue: 'radio.sent' }, ...[1, 2, 3, 4].map((variant): Act => ({ at: 0.5 + variant * 1.3, cue: 'radio.relayed', params: { variant } })), { at: 7.2, cue: 'radio.delivered' }, { at: 9, cue: 'radio.sent' }, { at: 10.3, cue: 'radio.relayed', params: { variant: 1 } }, { at: 12, cue: 'radio.failed' }] },
  'radio-solar-storm': { seconds: 20, acts: [...approach((t) => 0.5 + 0.2 * Math.sin(t / 2), 20), { at: 0, sustain: 'radio.fading', params: { signal: 0.5, intensity: 0.8 } }, { at: 4, sustain: 'radio.storm', params: { intensity: 1 } }, { at: 8, cue: 'radio.whistler' }, { at: 13, cue: 'radio.whistler' }, { at: 15, sustain: 'radio.jam', params: { intensity: 1 } }] },
  'world-forest-dawn': { seconds: 30, acts: [...beds({ time: 'dawn' }), ...ring('life.blackbird', 6, 28), ...ring('life.tit', 11, 28), ...walk('grass', 6, 18)] },
  'world-forest-storm': { seconds: 30, acts: [...beds(STORM), ...ring('life.branch', 9, 28), { at: 7, cue: 'sky.thunder' }, { at: 19, cue: 'sky.thunder' }, ...walk('mud', 10, 20)] },
  'world-marsh-night': { seconds: 24, acts: [...beds({ ...NIGHT, biome: 'wetland' }), ...ring('life.frog', 3.5, 22), { at: 3, sustain: 'air.stream', params: { at: { x: -5, y: 2 }, intensity: 0.7 } }] },
  'world-cave': { seconds: 26, acts: [{ at: 0, place: 'cave' }, ...beds({ below: true }), ...ring('life.drip', 4, 24), ...walk('stone', 2, 12), ...ring('gather.hit', 0.8, 5, () => ({ at: { x: 1, y: 0 }, material: 'stone', variant: 'pickaxe' })), { at: 14, cue: 'mine.dust' }, { at: 16.5, cue: 'mine.creak' }, { at: 19, cue: 'mine.cracks' }, { at: 21, cue: 'mine.collapse', params: { intensity: 1 } }] },
  'world-home-night-rain': { seconds: 24, acts: [{ at: 0, place: 'room' }, ...beds({ ...STORM, indoors: true }), { at: 0, sustain: 'machine.stove', params: { at: { x: 2, y: -1 } } }, { at: 0, sustain: 'machine.hum', params: { at: { x: -3, y: 0 } } }, { at: 4, cue: 'door.close', params: { at: { x: 0, y: 2 }, material: 'wood' } }, ...walk('wood', 5, 9), { at: 14, cue: 'radio.receive', params: { signal: 0.7 } }, { at: 14.4, cue: 'radio.voice', params: { signal: 0.7, variant: '88:1110111011' } }] },
  'home-instruments': { seconds: 44, acts: [{ at: 0, place: 'room' }, ...['tin-guitar', 'squeeze-box', 'horn-gramophone', 'wind-chime'].flatMap((thing, i): Act[] => [{ at: i * 11, sustain: `home.play.${thing}`, params: { at: { x: 1, y: 0 } } }, { at: i * 11 + 10, sustain: `home.play.${thing}` }]), { at: 0, sustain: 'home.play.longcase-clock', params: { at: { x: -3, y: 1 } } }] },
  'play-fight': { seconds: 28, acts: [{ at: 0, situation: { danger: 0.9 } }, { at: 1, situation: { combat: true } }, ...beds({}), ...fight, { at: 25, situation: { combat: false, danger: 0 } }] },
  /** Twelve minutes, a whole day of the game: how much of it is silent. */
  'play-explore-day': { seconds: 720, acts: [{ at: 0, situation: { biome: 'forest', time: 'dawn' } }, { at: 90, situation: { time: 'day' } }, { at: 250, situation: { biome: 'plain' } }, { at: 400, situation: { radioContact: true } }, { at: 400, cue: 'radio.receive', params: { signal: 0.6 } }, { at: 430, situation: { radioContact: false } }, { at: 480, situation: { time: 'dusk' } }, { at: 530, situation: { time: 'night' } }] },
  /** More than a fight ever asks: what the caps and the limiter are for. */
  'play-worst': { seconds: 20, acts: [{ at: 0, situation: { combat: true, danger: 1 } }, ...beds(STORM), ...fight, ...Array.from({ length: 6 }, (_, i): Act => ({ at: 0, sustain: 'machine.engine', id: String(i), params: { at: { x: i - 3, y: 3 } } })), ...ring('combat.explosion', 0.7, 18, () => ({ intensity: 1 })), ...ring('combat.shoot', 0.12, 18, (i) => ({ at: { x: (i * 5) % 17 - 8, y: 1 }, variant: 'assault-rifle' })), ...ring('combat.hit', 0.15, 18, (i) => ({ at: { x: (i * 3) % 7, y: i % 9 }, material: ['metal', 'flesh', 'stone'][i % 3]!, intensity: 1 }))] },
};
