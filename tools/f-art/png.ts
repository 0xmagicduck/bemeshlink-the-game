import { constants, crc32, deflateSync } from 'node:zlib';

const chunk = (type: string, data: Uint8Array): Buffer => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length);
  out.write(type, 4, 'latin1');
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};
/**
 * One byte per pixel, an index of `palette`. Runs then Huffman, no search for matches: zlib does that search with other
 * instructions on other processors, and the same picture would not give the same bytes.
 */
export function png(w: number, h: number, px: Uint8Array, palette: readonly (readonly [color: number, alpha: number])[]): Buffer {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w);
  head.writeUInt32BE(h, 4);
  head.set([8, 3, 0, 0, 0], 8);
  const rows = new Uint8Array((w + 1) * h);
  for (let y = 0; y < h; y++) rows.set(px.subarray(y * w, (y + 1) * w), y * (w + 1) + 1);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('PLTE', Uint8Array.from(palette.flatMap(([c]) => [c >> 16, (c >> 8) & 255, c & 255]))),
    chunk('tRNS', Uint8Array.from(palette.map(([, a]) => a))),
    chunk('IDAT', deflateSync(rows, { level: 9, strategy: constants.Z_RLE })),
    chunk('IEND', new Uint8Array()),
  ]);
}
