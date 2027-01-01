import type { Localized, RadioBand, RadioDef, Tier } from '@bml/shared';
import type { AltRow, Row } from './rows.ts';

/**
 * Figures a radio amateur would accept. Bands in kHz; dBm at the antenna socket, without the gain; sensitivity for voice on VHF and HF, and
 * for LoRa at 62.5 kHz, spreading factor 8, as MeshCore is used in Europe. The LoRa sub-band 869.4 to 869.65 MHz allows
 * 500 mW radiated, 27 dBm ERP, and a tenth of the time on the air: `LORA_EIRP` is the same limit for power and gain added up.
 */
export const LORA_EIRP = 29.15;
export const CRYSTAL_KHZ = [150, 1600] as const;
export const VHF_KHZ = [144_000, 146_000] as const;
export const LORA_KHZ = [869_400, 869_650] as const;
export const HF_KHZ = [3500, 14_350] as const;
const LORA = { band: 'lora', freq: LORA_KHZ, canTransmit: true, sensitivity: -129, dutyCycle: 10 } as const satisfies Partial<RadioDef>;

export const RADIOS: Row[] = [
  [500, 'crystal-receiver', 'Poste à galène', 'Crystal receiver', 'Sans pile. C’est l’onde elle-même qui pousse la membrane.', 'No battery. The wave itself moves the diaphragm.', { stack: 1, tags: ['radio'], readouts: ['dial'], radio: { role: 'handheld', band: 'crystal', freq: CRYSTAL_KHZ, txPower: 0, canTransmit: false, gain: -10, sensitivity: -45, idleW: 0, txW: 0 } }, { in: { 'crystal-detector': 1, 'tuning-coil': 1, earphone: 1, 'long-wire-antenna': 1, plank: 1 }, s: 30, at: 'workbench', skill: 'radio' }],
  [501, 'regenerative-receiver', 'Poste à réaction', 'Regenerative receiver', 'Un tube, trop de gain. Au bord du sifflement, il entend l’autre côté de la mer.', 'One tube, too much gain. On the edge of howling, it hears across the sea.', { stack: 1, tier: 2, tags: ['radio'], readouts: ['dial'], radio: { role: 'handheld', band: 'hf', freq: [3500, 7300], txPower: 0, canTransmit: false, gain: -6, sensitivity: -100, idleW: 1.5, txW: 0, batteryWh: 20 } }, { in: { 'vacuum-tube': 1, 'variable-capacitor': 1, 'tuning-coil': 2, earphone: 1, 'voltaic-pile': 2 }, s: 60, at: 'electronics-bench', skill: 'radio' }],
  [502, 'vhf-manpack', 'Poste VHF portable', 'VHF manpack', 'Vingt-cinq watts sur le dos. Les collines comptent un peu moins.', 'Twenty-five watts on your back. Hills matter a little less.', { stack: 1, tier: 3, tags: ['radio'], readouts: ['dial'], radio: { role: 'handheld', band: 'vhf', freq: VHF_KHZ, txPower: 44, canTransmit: true, gain: 2, sensitivity: -119, idleW: 1.5, txW: 60, batteryWh: 90 } }, { in: { 'vhf-handheld': 1, 'power-stage': 2, 'sealed-case': 1, 'lead-battery': 1, 'whip-antenna': 1 }, s: 90, at: 'radio-bench', skill: 'radio' }],
  [503, 'mesh-companion', 'Compagnon de maillage', 'Mesh companion', 'Il ne relaie personne. Il sait par qui passer.', 'It relays nobody. It knows who to go through.', { stack: 1, tier: 3, tags: ['radio'], readouts: ['dial', 'contacts'], radio: { ...LORA, role: 'companion', txPower: 22, gain: 0, idleW: 0.05, txW: 0.6, batteryWh: 10 } }, { in: { 'lora-module': 1, microcontroller: 1, 'small-screen': 1, 'lithium-cell': 1, 'sealed-case': 1 }, s: 90, at: 'radio-bench', skill: 'radio' }],
  [504, 'solar-companion', 'Compagnon solaire', 'Solar companion', 'Posé sur une fenêtre, il ne s’éteint plus.', 'Leave it on a windowsill and it never goes out.', { stack: 1, tier: 4, tags: ['radio'], readouts: ['dial', 'contacts', 'clock'], radio: { ...LORA, role: 'companion', txPower: 22, gain: 2, idleW: 0.02, txW: 0.6, batteryWh: 40 } }, { in: { 'mesh-companion': 1, 'solar-cell': 1, 'charge-controller': 1, 'lithium-cell': 3 }, s: 90, at: 'radio-bench', skill: 'radio' }],
  [505, 'hf-suitcase', 'Valise à ondes courtes', 'Short wave suitcase', 'Dix watts et du fil entre deux arbres. La nuit, un continent.', 'Ten watts and a wire between two trees. At night, a continent.', { stack: 1, tier: 5, tags: ['radio'], readouts: ['dial'], radio: { role: 'station', band: 'hf', freq: HF_KHZ, txPower: 40, canTransmit: true, gain: -3, sensitivity: -121, idleW: 4, txW: 40, batteryWh: 200 } }, { in: { 'hf-transceiver': 1, 'sealed-case': 1, 'lithium-pack': 1, 'long-wire-antenna': 2 }, s: 120, at: 'radio-bench', skill: 'radio' }],
  [506, 'direction-loop', 'Cadre goniométrique', 'Direction finding loop', 'On tourne jusqu’au silence. L’autre est dans ce trou-là.', 'Turn it until it goes quiet. The other one is in that hole.', { stack: 1, tier: 3, tags: ['radio', 'direction-finder'], readouts: ['dial'], radio: { role: 'handheld', band: 'vhf', freq: VHF_KHZ, txPower: 0, canTransmit: false, gain: -4, sensitivity: -112, idleW: 0.5, txW: 0, batteryWh: 15, beam: 12 } }, { in: { 'vhf-receiver': 1, 'aluminium-ingot': 1, 'feed-line-thin': 2, 'small-parts': 2 }, s: 70, at: 'radio-bench', skill: 'radio' }],
  [507, 'mesh-direction-finder', 'Goniomètre de maillage', 'Mesh direction finder', 'Un paquet dure un tiers de seconde. Il faut déjà regarder du bon côté.', 'A packet lasts a third of a second. Be looking the right way already.', { stack: 1, tier: 4, tags: ['radio', 'direction-finder'], readouts: ['dial'], radio: { ...LORA, role: 'handheld', txPower: 0, canTransmit: false, gain: 9, idleW: 0.4, txW: 0, batteryWh: 20, beam: 9 } }, { in: { 'lora-module': 1, 'mesh-yagi': 1, 'small-screen': 1, 'small-parts': 2 }, s: 90, at: 'radio-bench', skill: 'radio' }],
  [508, 'vhf-jammer', 'Brouilleur VHF', 'VHF jammer', 'Il fait taire tout le monde, et dit à tous où vous êtes.', 'It silences everyone, and tells everyone where you are.', { stack: 1, tier: 4, tags: ['radio', 'jammer'], radio: { role: 'handheld', band: 'vhf', freq: VHF_KHZ, txPower: 47, canTransmit: true, gain: 2, sensitivity: -100, idleW: 2, txW: 150, batteryWh: 150 } }, { in: { 'power-stage': 4, 'quartz-oscillator': 1, 'lead-battery': 1, 'heat-sink': 2, 'vhf-dipole': 1 }, s: 120, at: 'radio-bench', skill: 'radio', plan: true }],
  [509, 'lora-jammer', 'Brouilleur de maillage', 'Mesh jammer', 'Un souffle sur une bande étroite. Les paquets tombent sans savoir pourquoi.', 'A hiss on a narrow band. Packets fall without knowing why.', { stack: 1, tier: 5, tags: ['radio', 'jammer'], radio: { ...LORA, role: 'handheld', dutyCycle: 100, txPower: 36, gain: 5, sensitivity: -110, idleW: 1, txW: 20, batteryWh: 120 } }, { in: { 'lora-module': 2, 'power-transistor': 2, 'mesh-collinear': 1, 'lithium-pack': 1 }, s: 150, at: 'radio-bench', skill: 'radio', plan: true }],
  // What a station is made of
  [510, 'room-board', 'Carte de salle', 'Room board', 'Elle garde les messages dans l’ordre, pour ceux qui dormaient.', 'It keeps messages in order, for those who were asleep.', { tier: 4, tags: ['electronics'] }, { in: { 'relay-board': 1, 'hard-drive': 1, microcontroller: 2, 'etched-board': 2 }, s: 120, at: 'radio-bench', skill: 'radio', plan: true }],
  [511, 'hf-transceiver', 'Émetteur-récepteur HF', 'HF transceiver', 'Le cœur d’une station : il change d’avis entre écouter et parler.', 'The heart of a station: it keeps changing its mind between listening and talking.', { tier: 5, tags: ['electronics'] }, { in: { 'power-stage': 2, 'variable-capacitor': 2, 'quartz-oscillator': 4, 'small-screen': 1, 'ferrite-core': 2, speaker: 1, microphone: 1 }, s: 180, at: 'clean-hood', skill: 'radio', plan: true }],
];

/**
 * Parts paired with a radio or a station. They carry no field of their own in `ItemDef`, so lot D reads their figures here,
 * by item key.
 */
export type RadioPart =
  | { part: 'antenna'; bands: RadioBand[]; /** dBi */ gain: number; /** Half angle, 256 per turn */ beam?: number; /** Metres of free wire or boom */ metres: number }
  | { part: 'feed-line'; /** Loss in dB for 10 m, by band */ loss: Record<Exclude<RadioBand, 'crystal'>, number> }
  | { part: 'filter'; bands: RadioBand[]; /** dB taken off jamming and noise out of the channel */ rejects: number; /** dB lost on what goes through */ loss: number }
  | { part: 'preamplifier'; bands: RadioBand[]; /** dB gained in sensitivity, lost again when it is jammed */ gain: number }
  | { part: 'arrester'; /** Share of a lightning strike it takes, once: it is then used up */ absorbs: number }
  | { part: 'cable'; /** Metres joined by one item */ metres: number };
export const RADIO_PARTS: Record<string, RadioPart> = {
  'long-wire-antenna': { part: 'antenna', bands: ['crystal', 'hf'], gain: 0, metres: 20 },
  'whip-antenna': { part: 'antenna', bands: ['vhf'], gain: 1, metres: 0.5 },
  'vhf-dipole': { part: 'antenna', bands: ['vhf'], gain: 2.1, metres: 1 },
  'vhf-yagi': { part: 'antenna', bands: ['vhf'], gain: 11, beam: 18, metres: 3 },
  'mesh-collinear': { part: 'antenna', bands: ['lora'], gain: 6, metres: 1 },
  'mesh-yagi': { part: 'antenna', bands: ['lora'], gain: 12, beam: 13, metres: 1.2 },
  'hf-dipole': { part: 'antenna', bands: ['hf'], gain: 2.1, metres: 20 },
  'magnetic-loop': { part: 'antenna', bands: ['hf'], gain: -1, beam: 40, metres: 1 },
  'feed-line-thin': { part: 'feed-line', loss: { hf: 0.5, vhf: 1.8, lora: 5.4 } },
  'feed-line-thick': { part: 'feed-line', loss: { hf: 0.2, vhf: 0.8, lora: 2.2 } },
  'feed-line-rigid': { part: 'feed-line', loss: { hf: 0.1, vhf: 0.3, lora: 0.8 } },
  'ladder-line': { part: 'feed-line', loss: { hf: 0.05, vhf: 0.6, lora: 4 } },
  'vhf-cavity': { part: 'filter', bands: ['vhf'], rejects: 20, loss: 1 },
  'mesh-cavity': { part: 'filter', bands: ['lora'], rejects: 18, loss: 1.2 },
  'hf-low-pass': { part: 'filter', bands: ['hf'], rejects: 15, loss: 0.5 },
  'mast-preamplifier': { part: 'preamplifier', bands: ['vhf', 'lora'], gain: 4 },
  'surge-arrester': { part: 'arrester', absorbs: 0.95 },
  'field-cable': { part: 'cable', metres: 25 },
};
export const PARTS: Row[] = [
  [520, 'long-wire-antenna', 'Antenne filaire', 'Long wire antenna', 'Vingt mètres de fil, le plus haut possible, et un piquet en terre.', 'Twenty metres of wire, as high as you can, and a stake in the ground.', { tags: ['antenna'] }, { in: { 'copper-wire': 4, cord: 1 }, s: 12, skill: 'radio' }],
  [521, 'whip-antenna', 'Antenne fouet', 'Whip antenna', 'Elle plie dans les fourrés et revient toujours.', 'It bends in the thickets and always comes back.', { tier: 2, tags: ['antenna'] }, { in: { spring: 1, 'copper-wire': 1, 'coax-connector': 1 }, s: 15, at: 'workbench', skill: 'radio' }],
  [522, 'vhf-dipole', 'Dipôle VHF', 'VHF dipole', 'Deux brins d’un demi-mètre. Le premier pas loin du bruit.', 'Two arms, half a metre each. The first step away from the noise.', { tier: 2, tags: ['antenna'] }, { in: { 'copper-wire': 2, plank: 1, 'coax-connector': 1 }, s: 25, at: 'workbench', skill: 'radio' }],
  [523, 'vhf-yagi', 'Yagi VHF', 'VHF Yagi', 'Elle choisit une direction et oublie les autres.', 'It picks one direction and forgets the rest.', { tier: 3, tags: ['antenna'] }, { in: { 'aluminium-ingot': 2, screws: 6, 'coax-connector': 1 }, s: 45, at: 'radio-bench', skill: 'radio' }],
  [524, 'mesh-collinear', 'Colinéaire de maillage', 'Mesh collinear', 'Un tube blanc en haut d’un mât. Il écoute tout l’horizon à la fois.', 'A white tube at the top of a mast. It listens to the whole horizon at once.', { tier: 3, tags: ['antenna'] }, { in: { 'copper-wire': 3, 'glass-fibre': 1, 'coax-connector': 1 }, s: 45, at: 'radio-bench', skill: 'radio' }],
  [525, 'mesh-yagi', 'Yagi de maillage', 'Mesh Yagi', 'Un pont entre deux collines, à condition de viser la bonne.', 'A bridge between two hills, provided you aim at the right one.', { tier: 4, tags: ['antenna'] }, { in: { 'aluminium-ingot': 2, 'composite-sheet': 1, 'coax-connector': 1 }, s: 60, at: 'radio-bench', skill: 'radio' }],
  [526, 'hf-dipole', 'Dipôle HF', 'HF dipole', 'Deux fois dix mètres et un isolateur. Le ciel fait le reste.', 'Twice ten metres and an insulator. The sky does the rest.', { tier: 4, tags: ['antenna'] }, { in: { 'copper-wire': 16, 'ferrite-core': 1, rope: 2, 'coax-connector': 1 }, s: 60, at: 'radio-bench', skill: 'radio' }],
  [527, 'magnetic-loop', 'Boucle magnétique', 'Magnetic loop', 'Un cerceau d’un mètre, pour émettre loin depuis un grenier.', 'A one metre hoop, to reach far from an attic.', { tier: 5, tags: ['antenna'] }, { in: { 'copper-ingot': 4, 'variable-capacitor': 2, 'electric-motor': 1 }, s: 90, at: 'radio-bench', skill: 'radio' }],
  [530, 'feed-line-thin', 'Coaxial fin', 'Thin coax', 'Cinq mètres, pas plus. Au-delà, il boit tout.', 'Five metres, no more. Beyond that it drinks everything.', { tier: 2, tags: ['feed-line'] }, { in: { 'copper-wire': 2, 'plastic-scrap': 1 }, out: 2, s: 20, at: 'workbench', skill: 'radio' }],
  [531, 'feed-line-thick', 'Coaxial épais', 'Thick coax', 'Gros comme un pouce. Il rend presque ce qu’on lui donne.', 'As thick as a thumb. It gives back nearly all you put in.', { tier: 3, tags: ['feed-line'] }, { in: { 'copper-wire': 4, 'aluminium-scrap': 1, 'rubber-sheet': 1 }, out: 2, s: 35, at: 'radio-bench', skill: 'radio' }],
  [532, 'feed-line-rigid', 'Ligne rigide', 'Rigid line', 'Elle ne se plie qu’une fois. Mesurez deux fois.', 'It bends only once. Measure twice.', { tier: 4, tags: ['feed-line'] }, { in: { 'copper-ingot': 3, 'plastic-scrap': 1, 'coax-connector': 1 }, out: 2, s: 50, at: 'radio-bench', skill: 'radio' }],
  [533, 'ladder-line', 'Échelle à grenouille', 'Ladder line', 'Deux fils, des barreaux, et presque aucune perte en ondes courtes.', 'Two wires, some rungs, and hardly any loss on short waves.', { tier: 3, tags: ['feed-line'] }, { in: { 'copper-wire': 4, 'plastic-scrap': 2 }, out: 3, s: 30, at: 'workbench', skill: 'radio' }],
  [534, 'vhf-cavity', 'Cavité VHF', 'VHF cavity', 'Une grande boîte de cuivre argenté qui n’aime qu’une seule note.', 'A big silvered copper can that only likes one note.', { tier: 4, tags: ['filter'] }, { in: { 'copper-ingot': 4, silver: 1, 'coax-connector': 2, screws: 6 }, s: 70, at: 'radio-bench', skill: 'radio' }],
  [535, 'mesh-cavity', 'Filtre de maillage', 'Mesh filter', 'Le voisin d’à côté hurle sur un pylône. Plus maintenant.', 'The neighbour is shouting from a pylon. Not any more.', { tier: 4, tags: ['filter'] }, { in: { 'copper-ingot': 2, silver: 1, 'coax-connector': 2, screws: 4 }, s: 70, at: 'radio-bench', skill: 'radio' }],
  [536, 'hf-low-pass', 'Filtre passe-bas', 'Low-pass filter', 'Pour ne pas parler sur trois fréquences à la fois.', 'So as not to talk on three frequencies at once.', { tier: 4, tags: ['filter'] }, { in: { 'ferrite-core': 3, 'small-parts': 2, 'coax-connector': 2 }, s: 50, at: 'radio-bench', skill: 'radio' }],
  [537, 'mast-preamplifier', 'Préamplificateur de mât', 'Mast preamplifier', 'Placé tout en haut, il entend avant que le câble n’oublie.', 'Right at the top, it hears before the cable forgets.', { tier: 5, tags: ['amplifier'] }, { in: { transistor: 2, 'small-parts': 2, 'mesh-cavity': 1, 'sealed-case': 1 }, s: 80, at: 'clean-hood', skill: 'radio' }],
  [538, 'surge-arrester', 'Parafoudre', 'Surge arrester', 'Il ne sert qu’une fois. Cette fois-là compte.', 'It works once. That once matters.', { tier: 3, tags: ['arrester'] }, { in: { 'copper-ingot': 1, 'small-parts': 1, 'coax-connector': 2 }, s: 30, at: 'radio-bench', skill: 'radio' }],
  [539, 'field-cable', 'Câble de campagne', 'Field cable', 'Là où la roche arrête tout, deux fils torsadés passent encore.', 'Where rock stops everything, a twisted pair still gets through.', { tier: 2, tags: ['cable'] }, { in: { 'copper-wire': 4, 'rubber-sheet': 1 }, out: 2, s: 20, at: 'workbench', skill: 'radio' }],
];

/** The two sets of lot D: their recipes are here, their figures there. */
export const RADIO_ALTS: AltRow[] = [
  [30, 'vhf-receiver', 'Récepteur VHF', 'VHF receiver', 2, { 'vhf-receiver': 1 }, { in: { transistor: 1, 'small-parts': 1, 'variable-capacitor': 1, speaker: 1, 'voltaic-pile': 1, 'whip-antenna': 1 }, s: 60, at: 'electronics-bench', skill: 'radio' }],
  [31, 'vhf-handheld', 'Portatif VHF', 'VHF handheld', 2, { 'vhf-handheld': 1 }, { in: { 'vhf-receiver': 1, 'quartz-oscillator': 2, transistor: 2, microphone: 1, 'lead-ingot': 2, 'plastic-scrap': 2 }, s: 90, at: 'electronics-bench', skill: 'radio' }],
  [32, 'strip-handheld', 'Démonter un portatif', 'Strip a handheld', 2, { transistor: 1, 'quartz-oscillator': 1, microphone: 1 }, { in: { 'vhf-handheld': 1 }, s: 40, at: 'electronics-bench', skill: 'electronics' }],
  [33, 'strip-companion', 'Démonter un compagnon', 'Strip a companion', 3, { 'lora-module': 1, 'small-screen': 1 }, { in: { 'mesh-companion': 1 }, s: 60, at: 'radio-bench', skill: 'electronics' }],
];

/**
 * The order in which someone learns to be heard. `item`, or `structure` with everything it costs. Each step changes what one
 * can do with others (docs/DESIGN.md), and from the second on no single landscape holds all it takes.
 */
export const RADIO_STEPS: { key: string; tier: Tier; can: Localized; item?: string; structure?: string }[] = [
  { key: 'hear', tier: 1, item: 'crystal-receiver', can: { fr: 'entendre', en: 'hear' } },
  { key: 'answer', tier: 2, item: 'vhf-handheld', can: { fr: 'répondre', en: 'answer' } },
  { key: 'be-relayed', tier: 3, item: 'mesh-companion', can: { fr: 'être relayé', en: 'be relayed' } },
  { key: 'relay', tier: 3, structure: 'repeater', can: { fr: 'relayer les autres', en: 'relay others' } },
  { key: 'keep', tier: 4, structure: 'room-server', can: { fr: 'garder les messages', en: 'keep messages' } },
  { key: 'cross', tier: 5, structure: 'hf-station', can: { fr: 'franchir un continent', en: 'cross a continent' } },
];
