import { content } from '@bml/content';
import { hash } from '@bml/shared';
import { Texture } from 'pixi.js';

const SIZE = 32;
const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
const shade = (color: number, by: number): string => css([16, 8, 0].reduce((out, s) => out | (Math.min(Math.max(((color >> s) & 255) * by, 0), 255) << s), 0));

/** Drawings by key. Provisional shapes, drawn in code: lot F provides the atlas. */
export class Sprites {
  #cache = new Map<string, Texture>();
  #providers: ((key: string) => Texture | undefined)[] = [];

  provide(find: (key: string) => Texture | undefined): void {
    this.#providers.unshift(find);
    this.#cache.clear();
  }
  get(key: string): Texture {
    let texture = this.#cache.get(key);
    if (!texture) {
      for (const find of this.#providers) if ((texture = find(key))) break;
      texture ??= placeholder(key);
      this.#cache.set(key, texture);
    }
    return texture;
  }
}

function placeholder(key: string): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  /** Coordinates on a 16 x 16 grid: blocks of two pixels. */
  const box = (color: string, x: number, y: number, w: number, h: number): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x * 2, y * 2, w * 2, h * 2);
  };
  const [collection = '', name = ''] = key.split('.');
  const def = { objects: content.objects, structures: content.structures, mobs: content.mobs, vehicles: content.vehicles }[collection]?.get(name);
  const color = def?.color ?? [0x7f9c93, 0xa08a5c, 0x6d8fa3, 0x9a7f6b][hash(...Array.from(key, (c) => c.charCodeAt(0))) % 4]!;
  if (key === 'player.body') {
    box('rgba(0,10,14,.45)', 4, 14, 8, 1);
    box('#1b2f38', 5, 11, 2, 3);
    box('#1b2f38', 9, 11, 2, 3);
    box('#c9854a', 4, 6, 8, 6);
    box('#a5683a', 4, 10, 8, 2);
    box('#e5b98f', 5, 2, 6, 5);
    box('#3a2a24', 5, 1, 6, 2);
    box('#3a2a24', 4, 2, 1, 3);
    box('#0c1d23', 6, 4, 1, 1);
    box('#0c1d23', 9, 4, 1, 1);
  } else if (name === 'tree') {
    box('#3b2f27', 7, 11, 2, 4);
    for (const [x, y, w, h, by] of [[3, 7, 10, 5, 1], [4, 4, 8, 4, 1.3], [5, 1, 6, 4, 1.65]] as const) box(shade(color, by), x, y, w, h);
  } else if (name === 'boulder') {
    box(shade(color, 0.6), 3, 7, 11, 7);
    box(shade(color, 1), 3, 6, 9, 6);
    box(shade(color, 1.35), 5, 5, 5, 3);
  } else if (name === 'bush') {
    box(shade(color, 0.8), 4, 9, 8, 5);
    box(shade(color, 1.25), 5, 8, 5, 3);
  } else if (collection === 'items') {
    box('rgba(0,10,14,.4)', 5, 12, 7, 1);
    box(shade(color, 0.75), 5, 6, 7, 6);
    box(shade(color, 1.2), 5, 5, 6, 5);
    box('#f2b25c', 7, 7, 2, 2);
  } else {
    box(shade(color, 0.6), 1, 3, 14, 12);
    box(shade(color, 1), 2, 2, 12, 11);
    box(shade(color, 1.3), 2, 2, 12, 2);
    box(shade(color, 0.7), 2, 7, 12, 1);
  }
  const texture = Texture.from(canvas);
  texture.source.scaleMode = 'nearest';
  return texture;
}
