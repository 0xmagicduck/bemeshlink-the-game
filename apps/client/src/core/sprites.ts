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
  paint(canvas: HTMLCanvasElement, key: string): void {
    const { frame, source } = this.get(key);
    canvas.width = frame.width;
    canvas.height = frame.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(source.resource as CanvasImageSource, frame.x, frame.y, frame.width, frame.height, 0, 0, frame.width, frame.height);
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

/** Enough to tell them apart in a slot. Same grid as below. */
const ITEMS: Record<string, [color: string, x: number, y: number, w: number, h: number][]> = {
  wood: [['#6b4630', 2, 4, 11, 4], ['#c98f5a', 13, 4, 1, 4], ['#8a5c3c', 2, 9, 11, 4], ['#e0a873', 13, 9, 1, 4], ['#4a2f20', 2, 7, 11, 1]],
  stone: [['#4d666e', 3, 6, 10, 7], ['#7d979c', 3, 5, 7, 4], ['#a9bfbf', 4, 5, 3, 2], ['#354b53', 9, 10, 4, 3]],
  'water-flask': [['#9a6a3e', 4, 5, 8, 8], ['#c08a56', 5, 6, 3, 4], ['#5a3c26', 4, 9, 8, 1], ['#cfe0dc', 7, 2, 2, 3]],
  biscuit: [['#a86e38', 3, 5, 10, 7], ['#dca05c', 3, 4, 10, 6], ['#8a5628', 5, 6, 1, 1], ['#8a5628', 8, 7, 1, 1], ['#8a5628', 10, 5, 1, 1]],
  watch: [['#5a3c26', 6, 1, 4, 14], ['#b9c8c6', 4, 4, 8, 8], ['#f4f0df', 5, 5, 6, 6], ['#1b2f38', 8, 6, 1, 3], ['#1b2f38', 8, 8, 2, 1]],
  thermometer: [['#cfe0dc', 7, 1, 3, 11], ['#e9805a', 8, 5, 1, 7], ['#e9805a', 6, 11, 5, 4], ['#f6b79d', 7, 12, 1, 1]],
  'vhf-receiver': [['#3a5a60', 3, 6, 10, 8], ['#577f84', 3, 6, 10, 1], ['#0c2b33', 4, 8, 5, 4], ['#f2b65c', 10, 8, 2, 2], ['#b9c8c6', 11, 1, 1, 5]],
  'vhf-handheld': [['#2c484e', 5, 5, 6, 10], ['#4f8f88', 5, 5, 6, 1], ['#f2b65c', 6, 7, 4, 2], ['#16323a', 6, 10, 4, 4], ['#b9c8c6', 9, 0, 1, 5]],
  'charged-cell': [['#4f8f88', 5, 4, 6, 10], ['#cfe0dc', 7, 2, 2, 2], ['#f2b65c', 5, 7, 6, 3]],
};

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
  const def = { objects: content.objects, structures: content.structures, mobs: content.mobs, vehicles: content.vehicles, animals: content.animals }[collection]?.get(name);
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
  } else if (key === 'fx.roof') {
    for (let y = 0; y < 16; y += 4) {
      box('#33464a', 0, y, 16, 4);
      box('#4a5f60', 0, y, 16, 1);
      for (let x = (y / 2) % 4; x < 16; x += 4) box('#26373b', x, y + 1, 1, 3);
    }
  } else if (name === 'house-wall' || name === 'window') {
    box('#3a2c22', 0, 0, 16, 16);
    box('#6b4a30', 0, 3, 16, 12);
    for (let y = 6; y < 15; y += 3) box('#543823', 0, y, 16, 1);
    box('#8a623e', 0, 2, 16, 1);
    if (name === 'window') {
      box('#3a2c22', 4, 5, 8, 7);
      box('#e8c98a', 5, 6, 6, 5);
      box('#3a2c22', 8, 6, 1, 5);
    }
  } else if (name === 'door-closed') {
    box('#3a2c22', 0, 0, 16, 16);
    box('#a8683a', 2, 2, 12, 14);
    box('#7d4a28', 7, 2, 1, 14);
    box('#f2b65c', 11, 9, 1, 2);
  } else if (name === 'door-open') {
    box('#3a2c22', 0, 0, 2, 16);
    box('#3a2c22', 14, 0, 2, 16);
    box('#a8683a', 2, 1, 3, 15);
  } else if (name === 'stair-down' || name === 'stair-up') {
    const up = name === 'stair-up';
    box('#10282e', 1, 1, 14, 14);
    for (let i = 0; i < 6; i++) box(shade(0x7f9a96, up ? 0.4 + i * 0.13 : 1.05 - i * 0.15), 2, 2 + i * 2, 12, 2);
  } else if (name === 'horse') {
    box('rgba(0,10,14,.45)', 2, 14, 12, 1);
    box(shade(color, 0.7), 3, 10, 2, 4);
    box(shade(color, 0.7), 10, 10, 2, 4);
    box(shade(color, 1), 2, 6, 11, 5);
    box(shade(color, 1.1), 11, 2, 3, 6);
    box('#3a2a24', 10, 2, 1, 5);
    box('#3a2a24', 1, 6, 1, 5);
  } else if (collection === 'items' && ITEMS[name]) {
    for (const [c, x, y, w, h] of ITEMS[name]) box(c, x, y, w, h);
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
