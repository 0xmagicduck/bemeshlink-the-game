/**
 * Contact sheets: `node tools/f-art/sheets.ts <folder> [filter] [scale] [background]`. To look at the drawings enlarged, by kind,
 * each with its key.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { book } from './book.ts';
import { crowd } from './crowd.ts';
import { PALETTE, type Pic, SHADOW } from './draw.ts';
import { png } from './png.ts';

// 3 x 5 letters, three bits per row.
const LETTERS: Record<string, string> = { a: '25755', b: '65656', c: '34443', d: '65556', e: '74647', f: '74644', g: '34553', h: '55755', i: '72227', j: '11152', k: '55655', l: '44447', m: '57755', n: '65555', o: '25552', p: '65644', q: '25563', r: '65655', s: '34216', t: '72222', u: '55557', v: '55552', w: '55775', x: '55255', y: '55222', z: '71247', '-': '00700', '.': '00002', 0: '25552', 1: '26227', 2: '61247', 3: '61216', 4: '55711', 5: '74616', 6: '34652', 7: '71222', 8: '25252', 9: '25311' };
const text = (out: Uint8Array, w: number, x: number, y: number, words: string, color: number): void => {
  Array.from(words.slice(0, 40), (ch, i) => Array.from(LETTERS[ch] ?? '00000', (row, j) => { for (let b = 0; b < 3; b++) if (Number(row) & (4 >> b)) out[(y + j) * w + x + i * 4 + b] = color; }));
};
const [folder = '/tmp/f-art', filter = '', scale = '4', back = '0c2b33'] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const under = Number.parseInt(back, 16);
// A shadow as the map shows it: this page has no transparency of its own.
const dim = [16, 8, 0].reduce((sum, s) => sum | (Math.round((((under >> s) & 255) * (255 - PALETTE[SHADOW]![1]) + ((PALETTE[SHADOW]![0] >> s) & 255) * PALETTE[SHADOW]![1]) / 255) << s), 0);
const palette = [...PALETTE, [under, 255], [0x9dbdb4, 255], [dim, 255]] as const;
const [BACK, WORDS, DIM] = [PALETTE.length, PALETTE.length + 1, PALETTE.length + 2];
const all = await book();
const groups = Map.groupBy(Object.entries({ ...all, ...crowd(all) }).filter(([key]) => key.match(filter)), ([key]) => key.split('.')[0]!);
const z = Number(scale);
const [W, H] = [1560, 1400];
for (const [name, list] of groups) {
  // In lines, each as high as its tallest drawing.
  const pages: { y: number; h: number; x: number; of: { x: number; key: string; g: Pic }[] }[][] = [[]];
  for (const [key, g] of list) {
    const [w, h] = [Math.max(g.w * z, 20) + 8, g.h * z + 14];
    let line = pages.at(-1)!.at(-1);
    if (!line || line.x + w > W) {
      const y = line ? line.y + line.h : 0;
      line = { y: y + h > H ? 0 : y, h: 0, x: 0, of: [] };
      if (y + h > H) pages.push([line]);
      else pages.at(-1)!.push(line);
    }
    line.of.push({ x: line.x + 4, key, g });
    line.x += w;
    line.h = Math.max(line.h, h);
  }
  pages.forEach((page, n) => {
    const h = page.at(-1)!.y + page.at(-1)!.h;
    const out = new Uint8Array(W * h).fill(BACK);
    for (const line of page) {
      for (const { x: x0, key, g } of line.of) {
        const y0 = line.y + line.h - 12 - g.h * z;
        for (let y = 0; y < g.h * z; y++) for (let x = 0; x < g.w * z; x++) { const v = g.px[Math.floor(y / z) * g.w + Math.floor(x / z)]!; if (v) out[(y0 + y) * W + x0 + x] = v === SHADOW ? DIM : v; }
        text(out, W, x0, line.y + line.h - 9, key.slice(key.indexOf('.') + 1).slice(0, Math.floor(Math.max(g.w * z, 20) / 4)), WORDS);
      }
    }
    const file = join(folder, `${name}${pages.length > 1 ? `-${n + 1}` : ''}${z === 4 ? '' : `-x${z}`}.png`);
    writeFileSync(file, png(W, h, out, palette));
    console.log(file, `${W}x${h}`);
  });
}
