const BLUR = [1, 4, 6, 4, 1].map((v) => v / 16);

/**
 * Roads arrive as squares: a slanted street is a staircase. Each tile gets its share of road, blurred enough to forget the
 * steps, and the share from which one is on the road, lower along a narrow one, which would vanish otherwise. Two numbers
 * per tile, for a square of `side` tiles from `from`, `from`.
 */
export function smoothRoads(from: number, side: number, isRoad: (x: number, y: number) => boolean): Float32Array {
  const wide = side + 6;
  const row = new Float32Array(wide * wide);
  const share = new Float32Array(wide * wide);
  const raw = Float32Array.from({ length: wide * wide }, (_, i) => Number(isRoad(from - 3 + (i % wide), from - 3 + Math.floor(i / wide))));
  for (const [source, target, step] of [[raw, row, 1], [row, share, wide]] as const) for (let i = 0; i < source.length; i++) for (let k = 0; k < 5; k++) target[i]! += (source[i + (k - 2) * step] ?? 0) * BLUR[k]!;
  const out = new Float32Array(side * side * 2);
  // Found by hand, so that a road of one, two or four tiles is drawn about as wide as it is, and a path reaches the street.
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const at = (y + 3) * wide + x + 3;
      let most = 0;
      for (const dy of [-wide, 0, wide]) for (const dx of [-1, 0, 1]) most = Math.max(most, share[at + dy + dx]!);
      out.set([share[at]!, Math.min(0.5, 0.06 + 0.33 * (most + share[at]!))], (y * side + x) * 2);
    }
  }
  return out;
}
