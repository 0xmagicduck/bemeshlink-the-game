import { WORLD_ZONES, ZONE_TILES } from '@bml/shared';
import { heightAt } from '@bml/shared/rules/relief';

/** Metres between two lines: a sheet of 512 tiles shows from three to ten. */
const STEP = 8;
const [PAPER, LINE, BOLD] = ['#cfdcd3', '#6f9488', '#33594f'];

/** The contours of a zone, as they are printed on its sheet: what one has walked, in a picture of `w` by `h` dots. */
export function contours(cell: number, w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const c = canvas.getContext('2d')!;
  c.fillStyle = PAPER;
  c.fillRect(0, 0, w, h);
  const origin = { x: (cell % WORLD_ZONES) * ZONE_TILES, y: Math.floor(cell / WORLD_ZONES) * ZONE_TILES };
  const at = (x: number, y: number): number => Math.floor(heightAt(origin.x + ((x + 0.5) * ZONE_TILES) / w, origin.y + ((y + 0.5) * ZONE_TILES) / h) / STEP);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const here = at(x, y);
    const high = Math.max(here, at(x + 1, y), at(x, y + 1));
    if (high === Math.min(here, at(x + 1, y), at(x, y + 1))) continue;
    // Every fifth is heavier, as on any map.
    c.fillStyle = high % 5 ? LINE : BOLD;
    c.fillRect(x, y, 1, 1);
  }
  return canvas;
}
