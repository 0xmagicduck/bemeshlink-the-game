import { type Heard, type I18nText, type Spoken, rng } from '@bml/shared';
import { hearVoice } from '@bml/shared/rules/d-radio/index';

/** A character speaks the language of the interface. A packet is whole; the gaps of a voice stay where they are at each drawing. */
export const heard = (spoken: Spoken, translate: (text: I18nText) => string, id: number, snr: number): Heard =>
  spoken.flatMap((p): Heard => (p.t !== 'line' ? [p] : p.whole ? [{ t: 'said', v: translate(p.text) }] : hearVoice(translate(p.text), snr, rng(id).next)));
