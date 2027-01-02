import type { AnimalDef } from '@bml/shared';
import { KEEPS } from '@bml/shared/rules/r-animals/index';
import type { ClientContext } from '../../core/api.ts';
import type { Info } from './stock.ts';

export type Way = 'left' | 'right' | 'up' | 'down';
/** Half a turn is 128: 0 looks east, 64 south. */
export const wayOf = (turn: number): Way => (turn > 32 && turn < 96 ? 'down' : turn > 160 && turn < 224 ? 'up' : turn >= 96 && turn <= 160 ? 'left' : 'right');
/** The one on the left has its own drawing, so that the light stays where it is. */
export const poseKey = (animal: string, way: Way, state: string): string => `animals.${animal}${way === 'down' || way === 'up' ? `.${way}${state.startsWith('.walk') ? state : ''}` : `${state}${way === 'left' ? '.l' : ''}`}`;
export const coatKey = (def: AnimalDef, coat: number): string => `${def.key}${coat % def.coats ? `~${coat % def.coats}` : ''}`;

const MINUTE = 60_000;
/** Words, not figures: nobody reads a percentage on a muzzle. */
export const word = (need: string, value: number): string => `animals.${need}.${value < 15 ? 0 : value < 40 ? 1 : value < 70 ? 2 : 3}`;

export const timeLeft = (t: ClientContext['t'], ms: number): string => {
  const minutes = Math.max(1, Math.ceil(ms / MINUTE));
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  return h === 0 ? t('animals.minutes', { n: m }) : m === 0 ? t('animals.hoursOnly', { h }) : t('animals.hours', { h, m: String(m).padStart(2, '0') });
};
/** Key of the sentence that says what is most pressing; nothing when all is well. */
export function says(info: Info | undefined, { near, young, night, theirs }: { near: boolean; young: boolean; night: boolean; theirs?: boolean }): string | undefined {
  if (!info) return !near ? 'animals.says.far' : theirs ? 'animals.says.theirs' : 'animals.says.looking';
  const { needs } = info;
  if (needs.health < 50) return 'animals.says.ill';
  if (needs.water < 40) return 'animals.says.water';
  if (needs.food < 40) return 'animals.says.food';
  if (needs.warmth < 40) return 'animals.says.warmth';
  if (info.dueAt !== undefined) return 'animals.says.due';
  if (info.trust < KEEPS) return 'animals.says.shy';
  return young ? 'animals.says.young' : night ? 'animals.says.night' : undefined;
}
