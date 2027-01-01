import { expect, test } from '@playwright/test';
import { HERE, Sky } from '../../apps/server/src/modules/d-radio/air.fixture.ts';
import { beaconSignal, beaconsAround } from '../../apps/server/src/modules/d-radio/beacons.ts';
import { content } from '../../packages/content/src/index.ts';
import { Player } from '../game.ts';

// In its own file: CI shares files between its jobs by their number of tests, and those of `mesh.spec.ts` are long.
test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
test.setTimeout(240_000);
test.use({ actionTimeout: 20_000 });
const shots = process.env.BML_SHOTS;

test('with the receiver of the first day, a station of the game answers the dial', async ({ browser }, info) => {
  const ada = new Player(await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-GB' })).newPage());
  await ada.page.goto('/');
  await ada.page.getByRole('button', { name: 'Play' }).click();
  await ada.page.getByRole('button', { name: 'Pick a city' }).click();
  await ada.page.getByRole('button', { name: 'Appear here' }).click();
  await ada.ready();
  await ada.teleport(HERE);
  const sky = new Sky();
  const set = sky.node(1, HERE, content.items.need('vhf-receiver').radio!, { clutter: 4 });
  const best = beaconsAround('vhf', HERE).map((b) => ({ b, snr: beaconSignal(b, set, 0, 0, sky.air.noiseAt(set))?.snr ?? -99 })).toSorted((a, b) => b.snr - a.snr)[0]!.b;
  await ada.page.getByRole('button', { name: /^Radio/ }).click();
  const dial = ada.page.getByRole('slider', { name: 'Frequency' });
  await dial.focus();
  const now = Number(await dial.getAttribute('aria-valuenow'));
  for (let i = 0; i < Math.abs(best.freq - now) / 10; i++) await dial.press(best.freq > now ? 'ArrowRight' : 'ArrowLeft');
  await expect(dial).toHaveAttribute('aria-valuenow', String(best.freq));
  await expect(ada.page.getByText(/^Voice, .* signal/).first()).toBeVisible({ timeout: 90_000 });
  await ada.page.screenshot({ path: shots ? `${shots}/390-beacon-en.png` : info.outputPath('beacon.png') });
  await ada.page.context().close();
});
