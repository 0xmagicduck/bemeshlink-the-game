import type { LotContent } from '@bml/shared';
import { lotIds } from '../ids.ts';

export * from './beacons.ts';

const id = lotIds('d-radio');

/** The two sets of the first tiers. All the others, and how each one is made, are in `e-content/radio.ts`. */
export const content: LotContent = {
  items: [
    {
      id: id(1),
      key: 'vhf-handheld',
      name: { fr: 'Portatif VHF', en: 'VHF handheld' },
      stack: 1,
      tier: 2,
      value: 79.8,
      desc: { fr: 'Il parle aussi loin que le relief le permet.', en: 'It speaks as far as the relief allows.' },
      readouts: ['dial'],
      radio: { role: 'handheld', band: 'vhf', freq: [144_000, 146_000], txPower: 37, canTransmit: true, gain: 0, sensitivity: -116, idleW: 0.3, txW: 12, batteryWh: 10 },
    },
    {
      id: id(2),
      key: 'vhf-receiver',
      name: { fr: 'Récepteur VHF', en: 'VHF receiver' },
      stack: 1,
      tier: 1,
      value: 31.3,
      desc: { fr: 'Il écoute, il n’émet pas.', en: 'It listens, it does not transmit.' },
      readouts: ['dial'],
      radio: { role: 'handheld', band: 'vhf', freq: [144_000, 146_000], txPower: 0, canTransmit: false, gain: 0, sensitivity: -116, idleW: 0.2, txW: 0, batteryWh: 10 },
    },
  ],
};
