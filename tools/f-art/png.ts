import { crc32, deflateSync, inflateSync } from 'node:zlib';

const chunk = (type: string, data: Uint8Array): Buffer => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length);
  out.write(type, 4, 'latin1');
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};
/** One byte per pixel, an index of `palette`. zlib may pack it otherwise on another processor: compare pixels (`pixels`), not files, across machines. */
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
    chunk('IDAT', deflateSync(rows, { level: 9, memLevel: 9 })),
    chunk('IEND', new Uint8Array()),
  ]);
}
/** Back to the indexes, for a picture written by `png`. */
export function pixels(file: Buffer): Uint8Array {
  const data: Buffer[] = [];
  for (let at = 8; at < file.length; at += 12 + file.readUInt32BE(at)) if (file.toString('latin1', at + 4, at + 8) === 'IDAT') data.push(file.subarray(at + 8, at + 8 + file.readUInt32BE(at)));
  const w = file.readUInt32BE(16);
  return inflateSync(Buffer.concat(data)).filter((_, i) => i % (w + 1) > 0);
}
