import { mkdirSync } from 'node:fs';
import { CUES, made, paramsOf } from '../../apps/client/src/features/m-audio/cues.ts';
import { RATE, loudest, peak, render } from '../../apps/client/src/features/m-audio/dsp.ts';
import { hash } from '../../packages/shared/src/rules/rng.ts';
import type { CueParams } from '../../apps/client/src/core/sound.ts';
import { brightness, picture, wav } from './picture.ts';

/**
 * Every sound of the game as it leaves the synthesiser: `node tools/m-audio/cues.ts <folder> [prefix]`.
 * A line of figures each, one WAV each, and sheets of spectrograms to look at.
 */
const [folder = 'data/audio', prefix = ''] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const SHOWN: Record<string, CueParams> = { 'radio.voice': { variant: '4711:1111011', signal: 0.5 }, 'radio.relayed': { variant: 3 }, 'radio.ident': { variant: 'CQ DE' }, 'mob.call': { variant: 'wolf' }, 'mob.threat': { variant: 'boar' }, 'mob.cry': { variant: 'watch-unit' }, 'combat.shoot': { variant: 'bolt-rifle' }, 'gather.hit': { material: 'tree', variant: 'axe' } };
const strips: { x: Float32Array; rate: number }[] = [];
const names: string[] = [];
const sheet = (): void => {
  if (!strips.length) return;
  const file = `${folder}/sheet-${names[0]}.png`;
  picture(file, strips, 900, 90);
  console.log(`  ${file}: ${names.join(', ')}`);
  strips.length = names.length = 0;
};
for (const key of Object.keys(CUES).filter((k) => k.startsWith(prefix))) {
  const before = performance.now();
  const sides = render(made({ key, params: paramsOf(CUES[key]!, SHOWN[key] ?? { intensity: 0.7, signal: 0.6 }), take: 0 }), hash(...Buffer.from(key)), 0);
  const ms = performance.now() - before;
  const db = (v: number): string => (20 * Math.log10(v)).toFixed(1).padStart(6);
  console.log(`${key.padEnd(20)} ${(sides[0]!.length / RATE).toFixed(2).padStart(5)} s  peak ${db(peak(sides))} dB  ${loudest(sides, 0.05).toFixed(1).padStart(6)} LUFS(50ms)  ${Math.round(brightness(sides[0]!, RATE)).toString().padStart(5)} Hz  ${ms.toFixed(0).padStart(4)} ms`);
  wav(`${folder}/${key}.wav`, sides, RATE);
  const top = peak(sides);
  strips.push({ x: sides[0]!.map((v) => v / top), rate: RATE });
  names.push(key);
  if (strips.length === 8) sheet();
}
sheet();
