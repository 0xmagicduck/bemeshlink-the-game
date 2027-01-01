import { dayFraction } from '@bml/shared';

/** Time where the player stands, as a French or English watch would say it. */
export function clockText(now: number, x: number, lang: 'fr' | 'en', roundTo = 1): string {
  const minutes = Math.floor((dayFraction(now, x) * 1440) / roundTo) * roundTo;
  const [h, m] = [Math.floor(minutes / 60), String(minutes % 60).padStart(2, '0')];
  return lang === 'fr' ? `${h} h ${m}` : `${String(h).padStart(2, '0')}:${m}`;
}
