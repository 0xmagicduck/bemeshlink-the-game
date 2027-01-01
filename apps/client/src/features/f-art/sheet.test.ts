import { RAMPS, TINTS } from '@bml/shared/rules/f-art/index';
import { afterEach, expect, test, vi } from 'vitest';
import places from './atlas.json?raw';
import { Sheet } from './sheet.ts';

afterEach(() => vi.unstubAllGlobals());

test('a dyed garment has its colour in a slot, and on the ground too', async () => {
  const put: number[] = [];
  // A picture all of undyed wool cloth, as far as the canvas tells.
  const wool = (w: number, h: number): ImageData => ({ data: new Uint8ClampedArray(Array.from({ length: w * h }, () => [RAMPS.verdi[3]! >> 16, (RAMPS.verdi[3]! >> 8) & 255, RAMPS.verdi[3]! & 255, 255]).flat()) }) as ImageData;
  const canvas = { width: 0, height: 0, getContext: () => ({ canvas, drawImage: () => undefined, getImageData: (_x: number, _y: number, w: number, h: number) => wool(w, h), putImageData: ({ data }: ImageData) => put.push((data[0]! << 16) | (data[1]! << 8) | data[2]!) }) };
  vi.stubGlobal('OffscreenCanvas', class { getContext = canvas.getContext; });
  vi.stubGlobal('document', { createElement: () => canvas });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 2048, height: 2048 }));
  vi.stubGlobal('fetch', async () => ({ blob: async () => undefined, json: async () => JSON.parse(places) }));
  const sheet = new Sheet();
  await sheet.load();
  const tint = TINTS.findIndex((t) => t.ramp);
  for (const key of ['items', 'small']) expect(sheet.find(`${key}.wool-coat.${tint}`), key).toBeDefined();
  expect(put).toEqual(Array.from({ length: 2 }, () => RAMPS[TINTS[tint]!.ramp!][3]));
});
