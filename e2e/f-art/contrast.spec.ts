import { expect, test } from '@playwright/test';
import { Player } from '../game.ts';

test.use({ viewport: { width: 390, height: 844 } });

/** The palest ground there is: snow at noon. */
const SNOW = '#b0d0cc';

test('the words written on the map can be read over snow at noon', async ({ page }) => {
  const p = new Player(page);
  await p.enter();
  await page.addStyleTag({ content: `canvas { visibility: hidden !important } body { background: ${SNOW} !important }` });
  for (const at of ['.hint', '.osm', '.hud-topRight']) {
    const words = page.locator(at).first();
    await expect(words).toBeVisible();
    const box = (await words.boundingBox())!;
    const shot = async (): Promise<string> => (await page.screenshot({ clip: box })).toString('base64');
    const written = await shot();
    const hidden = await page.addStyleTag({ content: `${at}, ${at} * { color: transparent !important; text-decoration-color: transparent !important }` });
    const bare = await shot();
    await hidden.evaluate((e) => (e as HTMLStyleElement).remove());
    const contrast = await words.evaluate(async (_, [written, bare]) => {
      const read = async (png: string): Promise<ImageData> => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
        const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        return ctx.getImageData(0, 0, image.width, image.height);
      };
      const [letters, ground] = [await read(written!), await read(bare!)];
      const light = (d: Uint8ClampedArray, i: number): number => [0.2126, 0.7152, 0.0722].reduce((sum, k, n) => sum + k * (d[i + n]! / 255 <= 0.04045 ? d[i + n]! / 255 / 12.92 : ((d[i + n]! / 255 + 0.055) / 1.055) ** 2.4), 0);
      const found: number[] = [];
      for (let i = 0; i < letters.data.length; i += 4) {
        // A pixel all of ink, and the four around it.
        if (light(letters.data, i) < 0.75) continue;
        for (const d of [-4, 4, -4 * letters.width, 4 * letters.width]) if (i + d >= 0 && i + d < ground.data.length) found.push((light(letters.data, i) + 0.05) / (light(ground.data, i + d) + 0.05));
      }
      // One pixel in twenty may touch the end of the edge, at the corner of a letter.
      return found.toSorted((a, b) => a - b)[Math.floor(found.length / 20)] ?? 0;
    }, [written, bare]);
    expect(contrast, at).toBeGreaterThanOrEqual(4.5);
  }
});
