import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { RATE, loudest, loudness, peak } from '../../apps/client/src/features/m-audio/dsp.ts';
import { picture, wav } from './picture.ts';
import { SCENES } from './scenes.ts';
import type { Act } from './stage.ts';

/**
 * The music and the scenes of the game, mixed by the engine of the game in a real browser, written as WAV files with their
 * figures and their picture: `node --env-file-if-exists=.env tools/m-audio/render.ts <folder> [name...]`.
 */
const [folder = 'data/audio', ...only] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const root = join(import.meta.dirname, '../..');
const server = await createServer({ configFile: join(root, 'apps/client/vite.config.ts'), logLevel: 'warn', server: { port: Number(process.env.BML_PORT_BASE ?? 7400) + 25, strictPort: true, hmr: false, ws: false, fs: { allow: [root] } } });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.BML_BROWSER ?? '/usr/bin/chromium' });
const page = await browser.newPage();
await page.goto(`${server.resolvedUrls!.local[0]}manifest.webmanifest`);
console.log('scene                seconds  integrated  loudest 0.4 s   peak   silent   voices+lasting+notes   cost');
for (const [name, { seconds, acts, seed = 1 }] of Object.entries(SCENES)) {
  if (only.length && !only.some((o) => name.startsWith(o))) continue;
  const made = await page.evaluate(async ([path, acts, seconds, seed]) => ((await import(path)) as typeof import('./stage.ts')).play(acts, seconds, seed), [`/@fs${root}/tools/m-audio/stage.ts`, acts as Act[], seconds, seed] as const);
  const sides = made.sides.map((s) => {
    const bytes = Buffer.from(s, 'base64');
    return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  });
  const { integrated, silent } = loudness(sides);
  console.log(`${name.padEnd(20)} ${String(seconds).padStart(5)} s  ${integrated.toFixed(1).padStart(6)} LUFS  ${loudest(sides, 0.4).toFixed(1).padStart(6)} LUFS  ${(20 * Math.log10(peak(sides))).toFixed(1).padStart(6)} dB  ${Math.round(silent * 100).toString().padStart(3)} %   ${made.voices}+${made.lasting}+${made.notes}`.padEnd(104) + `${((made.ms / seconds / 10)).toFixed(2)} % of one core  ${made.pieces.map(([t, p]) => `${p}@${t}`).join(' ')}`);
  wav(`${folder}/${name}.wav`, sides, RATE);
  const mono = sides[0]!.map((v, i) => (v + sides[1]![i]!) / 2);
  // An hour does not fit on one line.
  const rows = Math.max(Math.ceil(seconds / 30), 1);
  picture(`${folder}/${name}.png`, Array.from({ length: rows }, (_, i) => ({ x: mono.subarray(i * 30 * RATE, (i + 1) * 30 * RATE).map((v) => v * 2), rate: RATE })), 1400, 150, Math.min(seconds, 30));
}
await browser.close();
await server.close();
