import { RADIO_PARTS, type RadioPart } from '@bml/content/e-content/radio';
import type { RadioDef, StructureDef } from '@bml/shared';
import type { Station } from './air.ts';

type Fitted = { mast?: StructureDef['mast']; /** Metres of line between the set and the foot of the mast */ metres?: number; parts: readonly string[] };
type Of<P extends RadioPart['part']> = Extract<RadioPart, { part: P }>;
/** What comes with a mast when nobody chose the line. */
const DEFAULT_LINE = 'feed-line-thick';
/** A mast is sold with an antenna for the mesh. On another band it only carries higher the antenna one brings. */
const MAST_BAND = 'lora';

/** What a set radiates once it has its mast, its antenna, its line and its filter. Losses take as much as the antenna gives. */
export function rig(radio: RadioDef, ownHeight: number, { mast, metres = 0, parts }: Fitted): Pick<Station, 'height' | 'gain' | 'rejects' | 'preamp'> & { beam?: number } {
  const part = <P extends RadioPart['part']>(kind: P): Of<P> | undefined => {
    const fits = (p: RadioPart | undefined): p is Of<P> => p?.part === kind && (!('bands' in p) || p.bands.includes(radio.band));
    return parts.map((key) => RADIO_PARTS[key]).find(fits);
  };
  const antenna = part('antenna');
  const filter = part('filter');
  const preamp = part('preamplifier')?.gain;
  const line = part('feed-line') ?? (RADIO_PARTS[DEFAULT_LINE] as Of<'feed-line'>);
  const own = mast && radio.band === MAST_BAND && mast.gain > (antenna?.gain ?? -Infinity) ? mast : antenna;
  const best = own && own.gain >= radio.gain ? own : { gain: radio.gain, ...(radio.beam && { beam: radio.beam }) };
  const lost = mast && radio.band !== 'crystal' ? (line.loss[radio.band] * (mast.height + metres)) / 10 : 0;
  return {
    height: Math.max(mast?.height ?? 0, ownHeight),
    gain: best.gain - lost - (filter?.loss ?? 0),
    ...(best.beam && { beam: best.beam }),
    ...(filter && { rejects: filter.rejects }),
    ...(preamp && { preamp }),
  };
}
/** Kind of part of an item that can be fitted on a station, one of each. */
export function slotOf(key: string, radio?: RadioDef): RadioPart['part'] | undefined {
  const p = RADIO_PARTS[key];
  if (!p || p.part === 'cable' || p.part === 'arrester') return undefined;
  return !radio || !('bands' in p) || p.bands.includes(radio.band) ? p.part : undefined;
}
