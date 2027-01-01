/** LoRa as MeshCore uses it in Europe: 62.5 kHz, spreading factor 8, coding rate 4/8. */
export const LORA_KHZ = 869_618;
const SPREADING = 8;
const SYMBOL_MS = 2 ** SPREADING / 62.5;
const PREAMBLE = 16;
/** Header, route, addresses, signature or checksum added to a body. */
export const OVERHEAD_BYTES = 20;
export const ACK_BYTES = 12;
export const ADVERT_BYTES = 110;
/** Longest packet of the real protocol: what is longer goes in several. */
const PACKET_BYTES = 184;

/** Attempts of a message that waits for an acknowledgement: by the way that worked last time, then through every repeater. */
export const TRIES = { direct: 3, flood: 2 } as const;

/** Time on the air, in ms. */
export function airtime(bytes: number): number {
  if (bytes > PACKET_BYTES) return airtime(PACKET_BYTES) + airtime(bytes - PACKET_BYTES);
  return (PREAMBLE + 4.25 + 8 + Math.max(Math.ceil((8 * bytes - 4 * SPREADING + 44) / (4 * SPREADING)), 0) * 8) * SYMBOL_MS;
}
/** A voice says two and a half words a second. */
export const speakingTime = (words: number): number => 400 + words * 400;

const HOUR = 3_600_000;
/** Time already spent on the air: it is given back little by little, so that one hour of silence gives everything back. */
export type Duty = { usedMs: number; at: number };
export const dutyNow = ({ usedMs, at }: Duty, now: number, percent: number): number => Math.max(usedMs - Math.max(now - at, 0) * (percent / 100), 0);
/** What is left to transmit now, in ms. */
export const airtimeLeft = (duty: Duty, now: number, percent: number): number => (HOUR * percent) / 100 - dutyNow(duty, now, percent);
