import type { Vec } from '@bml/shared';
import { type Signal, effect, signal } from '@preact/signals';

/** Each sound goes through one of these, each with its own volume. */
export const SOUND_BUSES = ['music', 'ambience', 'effects', 'radio', 'interface'] as const;
export type SoundBus = (typeof SOUND_BUSES)[number];
export type Volumes = Record<SoundBus, number> & { muted: boolean };

/** All optional: an engine without a use for one ignores it. */
export type CueParams = {
  /** World position; absent = not spatialised. */
  at?: Vec;
  /** 0..1: force of a blow, size of an explosion. */
  intensity?: number;
  /** Ground, tool, armour: `stone`, `wood`... */
  material?: string;
  /** Radio only, 0 (noise) to 1 (perfect). */
  signal?: number;
  /** Which one, among several of the same family: mob, boss, hop number. */
  variant?: string | number;
};

/** What the music follows. Each lot writes only the fields it knows. */
export type Situation = {
  time: 'day' | 'dusk' | 'night' | 'dawn';
  biome: string;
  /** 0..1: something dangerous is near. */
  danger: number;
  combat: boolean;
  /** Key of the boss being fought. */
  boss: string | undefined;
  /** At one's own base, or an ally's. */
  base: boolean;
  raid: boolean;
  dead: boolean;
  /** True for a moment after a message from someone far away. */
  radioContact: boolean;
};

/** What lot M provides. */
export type SoundEngine = {
  cue(key: string, params: CueParams): void;
  /** Starts, updates, or stops (`undefined`) a lasting sound: hiss, rain, generator. `id` tells two sources apart. */
  sustain(key: string, id: string | number, params: CueParams | undefined): void;
  /** Called at once and after each change. */
  volumes(volumes: Volumes): void;
  situation(situation: Situation): void;
};

/** Other lots only emit cues, named `<area>.<what>`: `step.grass`, `radio.receive`, `ui.open`. Silent without an engine. */
export type Sound = {
  cue(key: string, params?: CueParams): void;
  sustain(key: string, id: string | number, params: CueParams | undefined): void;
  readonly situation: Signal<Situation>;
  describe(change: Partial<Situation>): void;
  readonly volumes: Signal<Volumes>;
  engine(engine: SoundEngine): void;
};

const STORAGE = 'bml.volumes';
const DEFAULTS: Volumes = { music: 0.6, ambience: 0.7, effects: 0.8, radio: 0.9, interface: 0.6, muted: false };

export function createSound(): Sound {
  let engine: SoundEngine | undefined;
  const volumes = signal<Volumes>({ ...DEFAULTS, ...(JSON.parse(localStorage.getItem(STORAGE) ?? '{}') as Partial<Volumes>) });
  const situation = signal<Situation>({ time: 'day', biome: '', danger: 0, combat: false, boss: undefined, base: false, raid: false, dead: false, radioContact: false });
  effect(() => localStorage.setItem(STORAGE, JSON.stringify(volumes.value)));
  return {
    cue: (key, params = {}) => engine?.cue(key, params),
    sustain: (key, id, params) => engine?.sustain(key, id, params),
    situation,
    describe(change) {
      const now = situation.peek();
      if (Object.entries(change).some(([k, v]) => now[k as keyof Situation] !== v)) situation.value = { ...now, ...change };
    },
    volumes,
    engine(next) {
      engine = next;
      effect(() => next.volumes(volumes.value));
      effect(() => next.situation(situation.value));
    },
  };
}
