import { content } from '@bml/content';
import { type Pos, type Vec, type Weather, WORLD_TILES, ZONE_TILES, clampY, wrapX, zoneIdAt, zoneOrigin } from '@bml/shared';
import { type Link, gameLink, shownSignal, weatherLoss } from '@bml/shared/rules/d-radio/index';
import { LORA_KHZ } from '@bml/shared/rules/d-radio/lora';
import { type Site, siteAt } from '@bml/shared/rules/d-radio/site';
import { noiseFloor } from '@bml/shared/rules/d-radio/sky';

/**
 * What a station would reach from here, before it is built, with the rules the server applies. The trees are those around the
 * player: what grows far away is not known, and the real thing may do a little less.
 */
export type Plan = { site: Site; /** Cells of the ground where a companion would hear it: side of the square, in cells, then 0 to 3 from nothing to very good */ side: number; cells: Uint8Array; /** Known repeaters, and whether both would hear each other */ repeaters: { id: number; snr?: number; why?: Link['why'] }[] };
type Known = { id: number; cell: number };

const middle = (cell: number): Vec => {
  const o = zoneOrigin(cell);
  return { x: o.x + ZONE_TILES / 2, y: o.y + ZONE_TILES / 2 };
};
/** A point of that cell of the wanted class, or its middle when none is found. */
function placeIn(cell: number, wanted: Site): Vec {
  const o = zoneOrigin(cell);
  for (let i = 0; i < 64; i++) {
    const at = { x: o.x + (((i * 37) % 64) + 0.5) * (ZONE_TILES / 64), y: o.y + (((i * 23) % 64) + 0.5) * (ZONE_TILES / 64) };
    if (siteAt(at.x, at.y) === wanted) return at;
  }
  return middle(cell);
}

export function planSite(structure: string, here: Pos, clutter: number, weather: Weather | undefined, known: readonly Known[], side: number, now: number): Plan {
  const def = content.structures.need(structure);
  const radio = def.radio!;
  const noise = noiseFloor(LORA_KHZ, { ...(weather && { weather }) });
  const from = { pos: { ...here, level: 0 }, height: def.mast?.height ?? 2, gain: radio.gain, clutter, txPower: radio.txPower };
  const sky = weather?.kind ?? 'clear';
  const companion = content.items.need('mesh-companion').radio!;
  const cells = new Uint8Array(side * side);
  const half = Math.floor(side / 2);
  for (let i = 0; i < cells.length; i++) {
    const at = { x: wrapX(here.x + ((i % side) - half) * ZONE_TILES), y: here.y + (Math.floor(i / side) - half) * ZONE_TILES };
    if (at.y < 0 || at.y >= WORLD_TILES) continue;
    const ground = placeIn(zoneIdAt(at.x, clampY(at.y)), 'slope');
    const to = { pos: { ...ground, level: 0 }, height: 1.5, gain: companion.gain, clutter, sensitivity: companion.sensitivity };
    const got = shownSignal({ from, to, freq: LORA_KHZ, now, noise, loss: weatherLoss(from, to, [sky, sky], LORA_KHZ) });
    cells[i] = !got ? 0 : got.snr >= 12 ? 3 : got.snr >= 0 ? 2 : 1;
  }
  const repeaters = known.map(({ id, cell }) => {
    // Somebody put it there with the same idea: on a crest.
    const to = { pos: { ...placeIn(cell, 'crest'), level: 0 }, height: 3, gain: 6, clutter, sensitivity: radio.sensitivity };
    const link = gameLink({ from, to, freq: LORA_KHZ, now, noise, loss: weatherLoss(from, to, [sky, sky], LORA_KHZ) });
    return link.ok ? { id, snr: link.snr } : { id, why: link.why };
  });
  return { site: siteAt(here.x, here.y), side, cells, repeaters };
}
