import { type Vec, heightAt } from '@bml/shared';

/** Strokes the contour lines of the relief over a square of the world, by marching squares. */
export function drawContours(ctx: CanvasRenderingContext2D, origin: Vec, tiles: number, pixels: number, options: { cell: number; step: number; color: string; strong: string }): void {
  const n = Math.round(tiles / options.cell);
  const size = pixels / n;
  const h: number[][] = [];
  for (let y = 0; y <= n; y++) h.push(Array.from({ length: n + 1 }, (_, x) => heightAt(origin.x + x * options.cell, origin.y + y * options.cell)));
  for (const strong of [false, true]) {
    ctx.beginPath();
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const c = [h[y]![x]!, h[y]![x + 1]!, h[y + 1]![x + 1]!, h[y + 1]![x]!];
        const corner = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]] as const;
        const [low, high] = [Math.min(...c), Math.max(...c)];
        for (let k = Math.ceil(low / options.step); k * options.step <= high; k++) {
          // One line in five is an index contour, drawn stronger, as on paper maps.
          if ((k % 5 === 0) !== strong) continue;
          const level = k * options.step;
          const cuts: [number, number][] = [];
          for (let i = 0; i < 4; i++) {
            const [a, b] = [c[i]!, c[(i + 1) % 4]!];
            if (a < level === b < level) continue;
            const t = (level - a) / (b - a);
            const [p, q] = [corner[i]!, corner[(i + 1) % 4]!];
            cuts.push([(p[0] + (q[0] - p[0]) * t) * size, (p[1] + (q[1] - p[1]) * t) * size]);
          }
          for (let i = 0; i + 1 < cuts.length; i += 2) {
            ctx.moveTo(...cuts[i]!);
            ctx.lineTo(...cuts[i + 1]!);
          }
        }
      }
    }
    ctx.strokeStyle = strong ? options.strong : options.color;
    ctx.lineWidth = strong ? 1.5 : 1;
    ctx.stroke();
  }
}
