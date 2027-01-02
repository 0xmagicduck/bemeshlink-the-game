import { content } from '@bml/content';
import { daylight } from '@bml/shared';
import { solarStorm } from '@bml/shared/rules/d-radio/sky';
import { Sprite, Texture, TilingSprite } from 'pixi.js';
import type { ClientContext } from '../../core/api.ts';
import { still } from '../../core/motion.ts';

/** Ordered dither, as for the rest of the light. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const [WIDTH, HEIGHT, PIXEL] = [256, 128, 4];
/** Long folds, brighter on one edge: what a curtain of light leaves on the ground. */
function curtain(seed: number, [r, g, b]: readonly [number, number, number]): Texture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [WIDTH, HEIGHT];
  const c = canvas.getContext('2d')!;
  const image = c.createImageData(WIDTH, HEIGHT);
  const turn = (Math.PI * 2) / WIDTH;
  for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
    const edge = HEIGHT * (0.45 + 0.16 * Math.sin(x * turn * 2 + seed) + 0.09 * Math.sin(x * turn * 5 + seed * 3));
    const far = (edge - y) / HEIGHT;
    const folds = 0.65 + 0.35 * Math.sin(x * turn * 17 + Math.sin(x * turn * 3 + seed) * 4);
    const light = far < 0 ? Math.max(1 + far * 14, 0) : Math.max(1 - far * 2.6, 0);
    if (light * folds * 16 > BAYER[(y % 4) * 4 + (x % 4)]! + 1) image.data.set([r, g, b, 255], (y * WIDTH + x) * 4);
  }
  c.putImageData(image, 0, 0);
  const texture = Texture.from(canvas);
  texture.source.scaleMode = 'nearest';
  return texture;
}

/**
 * When the sun is loud, the night has colours: the only sign of a storm for those who have no radio. Under the Veil, the day has
 * none left. `storm` and `haze`: 0 to 1.
 */
export function sky(ctx: ClientContext, { storm, haze }: { storm(): number; haze(): number }): void {
  const layer = ctx.scene.layer(300);
  const sheets = ([[1, [88, 190, 150]], [4, [104, 120, 190]]] as const).map(([seed, color]) => {
    const s = new TilingSprite({ texture: curtain(seed, color), height: HEIGHT, tileScale: { x: 1, y: 1 } });
    s.scale.set(PIXEL);
    s.blendMode = 'add';
    s.anchor.set(0.5);
    layer.addChild(s);
    return s;
  });
  const dust = ctx.scene.layer(301).addChild(new Sprite(Texture.WHITE));
  dust.anchor.set(0.5);
  dust.tint = 0xb3a383;
  let [time, shown, dim] = [0, 0, 0];
  ctx.scene.onFrame((ms, view) => {
    const now = ctx.state.now();
    const weather = ctx.state.weather.value?.kind;
    const clear = view.centre.level < 0 || !weather ? 0 : weather === 'clear' ? 1 : weather === 'cloudy' ? 0.5 : 0;
    const wanted = Math.max(solarStorm(now).storm / 255, storm()) * clear * (1 - daylight(now, view.centre.x));
    dim += ((view.centre.level < 0 ? 0 : haze()) - dim) * Math.min(ms / 2000, 1);
    dust.visible = dim > 0.02;
    dust.setSize(view.width, view.height);
    dust.alpha = dim * (0.15 + 0.5 * daylight(now, view.centre.x));
    shown += (wanted - shown) * Math.min(ms / 2000, 1);
    layer.visible = shown > 0.05;
    if (!layer.visible) return;
    if (!still()) time += ms / 1000;
    for (const [i, s] of sheets.entries()) {
      s.width = Math.ceil(view.width / PIXEL) + 2;
      // By whole pixels of the drawing, or it crawls.
      s.tilePosition.x = Math.round(Math.sin(time / (23 + i * 11) + i) * 22);
      s.position.set(0, Math.round((-view.height * (0.28 - i * 0.34) + Math.sin(time / 17 + i * 2) * 24) / PIXEL) * PIXEL);
      s.alpha = shown * (0.3 + 0.07 * Math.sin(time / 3 + i * 2));
    }
  });
}
export const strongest = (events: Iterable<{ event: number; power: number }>, effect: 'hfBlackout' | 'powerLoss'): number => Math.max(0, ...[...events].map((e) => ((content.events.byId(e.event)?.effects[effect] ?? 0) * e.power) / 255));
