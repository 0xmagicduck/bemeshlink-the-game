import { type Browser, type Page, expect, test } from '@playwright/test';
import { HERE, Sky } from '../../apps/server/src/modules/d-radio/air.fixture.ts';
import { beaconSignal, beaconsAround } from '../../apps/server/src/modules/d-radio/beacons.ts';
import { content } from '../../packages/content/src/index.ts';
import { BRUSSELS, doorNear, openNear } from '../a-world/ground.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
test.setTimeout(240_000);
test.use({ actionTimeout: 20_000 });
const shots = process.env.BML_SHOTS;

type Counts = { voices: number; lasting: number; notes: number; playing: string[] };
type Sound = { engine: { cue(key: string, params: object): void; out: AudioNode; counts(): Counts }; context: AudioContext };
declare const bmlSound: Sound;
declare const bmlCues: string[];
declare const bmlPeak: () => number;

/** From now on, every cue that reaches the engine is written down, and what leaves for the ears is measured. */
const spy = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const { engine, context } = bmlSound;
    const cue = engine.cue.bind(engine);
    const heard: string[] = [];
    engine.cue = (key, params) => {
      heard.push(key);
      cue(key, params);
    };
    const meter = new AnalyserNode(context, { fftSize: 32_768 });
    engine.out.connect(meter);
    const x = new Float32Array(meter.fftSize);
    const level = (): number => {
      meter.getFloatTimeDomainData(x);
      return x.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
    };
    Object.assign(globalThis, { bmlCues: heard, bmlPeak: level });
  });
const cues = (page: Page): Promise<string[]> => page.evaluate(() => bmlCues);
const peak = (page: Page): Promise<number> => page.evaluate(() => bmlPeak());
const counts = (page: Page): Promise<Counts> => page.evaluate(() => bmlSound.engine.counts());
const heard = (page: Page, key: string, timeout = 10_000): Promise<void> => expect.poll(() => cues(page), { timeout }).toContain(key);

async function enter(browser: Browser, size = { width: 390, height: 844 }): Promise<{ p: Player; problems: string[] }> {
  const page = await (await browser.newContext({ viewport: size, locale: 'fr-BE' })).newPage();
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  const p = new Player(page);
  await p.enter();
  await page.waitForFunction(() => 'bmlSound' in globalThis && bmlSound.context.state === 'running');
  await spy(page);
  return { p, problems };
}

test('nothing is heard before a touch, a mute is total, a volume is kept, and an open page that is hidden is silent', async ({ browser }, info) => {
  const page = await (await browser.newContext({ locale: 'fr-BE' })).newPage();
  await page.addInitScript(() => {
    const Real = AudioContext;
    const made: AudioContext[] = [];
    Object.assign(globalThis, { made, AudioContext: new Proxy(Real, { construct: (T, args) => { const c = new T(...(args as [AudioContextOptions])); made.push(c); return c; } }) });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Jouer' }).waitFor();
  const made = (): Promise<number> => page.evaluate(() => (globalThis as unknown as { made: unknown[] }).made.length);
  expect(await made()).toBe(0);
  await page.mouse.click(5, 5);
  expect(await made()).toBe(1);
  // The title sings, and can be silenced from there, by hand or by key: nobody is held by it.
  await page.waitForFunction(() => 'bmlSound' in globalThis && bmlSound.context.state === 'running');
  await spy(page);
  await expect.poll(() => peak(page), { timeout: 30_000 }).toBeGreaterThan(0.001);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ animations: 'disabled', path: shots ? `${shots}/1440-title.png` : info.outputPath('title-wide.png') });
  await page.getByRole('button', { name: 'Couper le son' }).click();
  await expect.poll(() => peak(page)).toBeLessThan(0.00002);
  await page.keyboard.press('KeyN');
  await expect.poll(() => peak(page), { timeout: 30_000 }).toBeGreaterThan(0.001);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ animations: 'disabled', path: shots ? `${shots}/390-title.png` : info.outputPath('title.png') });
  await page.getByRole('button', { name: 'Jouer' }).click();
  await page.getByRole('button', { name: 'Choisir une ville' }).waitFor();
  await page.keyboard.press('KeyN');
  await expect(page.getByRole('button', { name: 'Remettre le son' })).toBeVisible();
  await page.screenshot({ animations: 'disabled', path: shots ? `${shots}/390-arrival.png` : info.outputPath('arrival.png') });
  await page.context().close();

  const { p, problems } = await enter(browser);
  // Wind, at least: the world is never an empty room.
  await expect.poll(async () => (await counts(p.page)).playing.some((k) => k.startsWith('air.'))).toBe(true);
  await expect.poll(() => peak(p.page)).toBeGreaterThan(0.0005);

  await p.page.getByRole('button', { name: 'Son' }).click();
  await heard(p.page, 'ui.open');
  const radio = p.page.getByRole('slider', { name: 'Radio' });
  await expect(radio).toHaveAttribute('aria-valuetext', '90 %');
  await radio.focus();
  await radio.press('ArrowLeft');
  await expect(radio).toHaveAttribute('aria-valuetext', '85 %');
  // One hears what one has just set.
  await heard(p.page, 'radio.receive');
  const music = p.page.getByRole('slider', { name: 'Musique' });
  await music.focus();
  await music.press('ArrowRight');
  await heard(p.page, 'music.call');
  await expect(p.page.getByRole('button', { name: 'Couper le son' })).toHaveCount(0);
  await radio.focus();
  await p.page.screenshot({ animations: 'disabled', path: shots ? `${shots}/390-sound.png` : info.outputPath('sound.png') });
  await p.page.setViewportSize({ width: 1440, height: 900 });
  await p.page.screenshot({ animations: 'disabled', path: shots ? `${shots}/1440-sound.png` : info.outputPath('sound-wide.png') });
  await p.page.setViewportSize({ width: 390, height: 844 });
  const mute = p.page.getByLabel('Couper tout le son');
  await mute.check();
  await expect.poll(() => peak(p.page)).toBeLessThan(0.00002);
  await mute.uncheck();
  await expect.poll(() => peak(p.page)).toBeGreaterThan(0.0005);
  expect(JSON.parse((await p.page.evaluate(() => localStorage.getItem('bml.volumes')))!)).toMatchObject({ radio: 0.85, muted: false });

  const hide = (hidden: boolean): Promise<void> => p.page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  const state = (): Promise<string> => p.page.evaluate(() => bmlSound.context.state);
  await hide(true);
  await expect.poll(state).toBe('suspended');
  // A minute of shots while nobody is there, and none of them waits for the one who comes back.
  await p.page.evaluate(() => {
    for (let i = 0; i < 40; i++) setTimeout(() => bmlSound.engine.cue('combat.shoot', { at: undefined, variant: 'rifle' }), i * 50);
  });
  await p.page.waitForTimeout(2500);
  expect((await counts(p.page)).playing).not.toContain('combat.shoot');
  await hide(false);
  await expect.poll(state).toBe('running');
  expect(problems).toEqual([]);
  await p.page.context().close();
});

test('steps and a door are heard, by the one who acts and by the one beside him; without sound, a beast is written', async ({ browser }, info) => {
  const [{ p: ada, problems }, { p: bob }] = (await Promise.all([enter(browser), enter(browser)])) as [Awaited<ReturnType<typeof enter>>, Awaited<ReturnType<typeof enter>>];
  const door = await doorNear(BRUSSELS);
  await bob.teleport({ x: door.x + 0.5, y: door.y + 3.5 });
  await ada.teleport({ x: door.x + 0.5, y: door.y + 1.5 });
  await ada.page.getByRole('button', { name: 'Ouvrir' }).click();
  for (const p of [ada, bob]) await heard(p.page, 'door.open');
  await ada.page.keyboard.down('KeyS');
  await expect.poll(() => cues(ada.page)).toEqual(expect.arrayContaining([expect.stringMatching(/^step\./)]));
  await ada.page.keyboard.up('KeyS');

  const open = await openNear(BRUSSELS);
  await ada.teleport(open);
  const growl = (): Promise<void> => ada.page.evaluate(({ x, y }) => bmlSound.engine.cue('mob.threat', { at: { x: x - 6, y }, variant: 'wolf' }), open);
  await growl();
  await ada.page.waitForTimeout(400);
  await expect(ada.page.getByText('Loup menace')).toHaveCount(0);
  await ada.page.getByRole('button', { name: 'Son' }).click();
  await ada.page.getByLabel('Couper tout le son').check();
  // A tall sheet is open on a phone: what is written is not behind it, whatever its height.
  for (const size of [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 1440, height: 900 }]) {
    await ada.page.setViewportSize(size);
    await growl();
    const line = ada.page.getByText('Loup menace, à gauche').filter({ visible: true });
    await expect(line).toHaveCount(1);
    expect(await line.evaluate((li) => {
      const { x, y, height } = li.getBoundingClientRect();
      const sheet = document.querySelector('.sheet')!.getBoundingClientRect();
      return y >= 0 && (y + height <= sheet.top + 1 || x >= sheet.right);
    }), `${size.width}`).toBe(true);
    await ada.page.screenshot({ animations: 'disabled', path: shots ? `${shots}/${size.width}-captions-sheet.png` : info.outputPath(`captions-${size.width}.png`) });
  }
  await ada.page.setViewportSize({ width: 390, height: 844 });
  await expect(ada.page.getByText('Loup menace, à gauche')).toHaveCount(0, { timeout: 8000 });
  await ada.page.getByRole('button', { name: 'Fermer' }).click();
  await expect(ada.page.getByRole('button', { name: 'Fermer' })).toHaveCount(0);
  await growl();
  await expect(ada.page.getByText('Loup menace, à gauche')).toBeVisible();
  await ada.page.screenshot({ animations: 'disabled', path: shots ? `${shots}/390-captions.png` : info.outputPath('captions.png') });
  await expect(ada.page.getByText('Loup menace, à gauche')).toHaveCount(0, { timeout: 8000 });
  expect(problems).toEqual([]);
  for (const p of [ada, bob]) await p.page.context().close();
});

test('the radio is found by ear: silence, the breath of the set when one turns it, then a station', async ({ browser }) => {
  const { p, problems } = await enter(browser);
  await p.teleport(HERE);
  const sky = new Sky();
  const set = sky.node(1, HERE, content.items.need('vhf-receiver').radio!, { clutter: 4 });
  const best = beaconsAround('vhf', HERE).map((b) => ({ b, snr: beaconSignal(b, set, 0, 0, sky.air.noiseAt(set))?.snr ?? -99 })).toSorted((a, b) => b.snr - a.snr)[0]!.b;
  // In a pocket, a set that hears nothing says nothing.
  expect((await counts(p.page)).playing).not.toContain('radio.hiss');
  const dial = p.page.getByRole('slider', { name: 'Fréquence' });
  await dial.focus();
  const now = Number(await dial.getAttribute('aria-valuenow'));
  for (let i = 0; i < Math.abs(best.freq - now) / 10; i++) await dial.press(best.freq > now ? 'ArrowRight' : 'ArrowLeft');
  await heard(p.page, 'radio.tune');
  await heard(p.page, 'radio.squelch');
  await expect.poll(async () => (await counts(p.page)).playing).toContain('radio.hiss');
  await heard(p.page, 'radio.receive', 90_000);
  await heard(p.page, 'radio.voice');
  // And the set falls silent again, by itself.
  await expect.poll(async () => (await counts(p.page)).playing, { timeout: 60_000 }).not.toContain('radio.hiss');
  expect(problems).toEqual([]);
  await p.page.context().close();
});
