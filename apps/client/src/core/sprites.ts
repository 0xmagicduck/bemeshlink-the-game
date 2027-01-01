import { content } from '@bml/content';
import { hash } from '@bml/shared';
import { Texture } from 'pixi.js';
import type { ClientEntity } from './api.ts';

const SIZE = 32;
const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
const shade = (color: number, by: number): string => css([16, 8, 0].reduce((out, s) => out | (Math.min(Math.max(((color >> s) & 255) * by, 0), 255) << s), 0));

/** Drawings by key. Provisional shapes, drawn in code: lot F provides the atlas. */
export class Sprites {
  #cache = new Map<string, Texture | undefined>();
  #drawn = new Map<string, Texture>();
  #variants = new Map<string, number>();
  #providers: ((key: string) => Texture | undefined)[] = [];

  /** Changes when the drawings do: whoever holds one asks again. */
  version = 0;
  /** A player as he is dressed, when somebody can draw that. */
  dressed: ((e: ClientEntity, way: 'down' | 'up' | 'left' | 'right', step: number, ms: number) => Texture) | undefined;
  /** The colour of a ground at this time of the year. Call `provide` again when it changes. */
  ground: (key: string, color: number) => number = (_, color) => color;

  /** Again with the same function: it has something new to say. */
  provide(find: (key: string) => Texture | undefined): void {
    if (!this.#providers.includes(find)) this.#providers.unshift(find);
    this.#cache.clear();
    this.#variants.clear();
    this.version++;
    for (const c of document.querySelectorAll<HTMLCanvasElement>('canvas[data-sprite]')) this.paint(c, c.dataset.sprite!);
  }
  /** Kept, found or not: a texture listens to its source for as long as that one lives. */
  #find(key: string): Texture | undefined {
    if (this.#cache.has(key)) return this.#cache.get(key);
    let found: Texture | undefined;
    for (const find of this.#providers) if ((found = find(key))) break;
    this.#cache.set(key, found);
    return found;
  }
  has = (key: string): boolean => !!this.#find(key);
  /** One of the drawings `<key>`, `<key>~1`, `<key>~2`: always the same for a place. */
  variant(key: string, pick: number): string {
    let n = this.#variants.get(key);
    if (n === undefined) {
      n = 1;
      while (n < 8 && this.has(`${key}~${n}`)) n++;
      this.#variants.set(key, n);
    }
    return pick % n ? `${key}~${pick % n}` : key;
  }
  paint(canvas: HTMLCanvasElement, key: string): void {
    canvas.dataset.sprite = key;
    const { frame, source } = this.get(key);
    canvas.width = frame.width;
    canvas.height = frame.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(source.resource as CanvasImageSource, frame.x, frame.y, frame.width, frame.height, 0, 0, frame.width, frame.height);
  }
  get(key: string): Texture {
    let texture = this.#find(key) ?? this.#find('fx.missing') ?? this.#drawn.get(key);
    if (!texture) this.#drawn.set(key, (texture = placeholder(key)));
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

type Box = (color: string, x: number, y: number, w: number, h: number) => void;
const SHADOW = 'rgba(8,33,42,.5)';

/** Somebody who walks: `way` and one of four drawings, 1 and 3 with a foot forward. */
function person(box: Box, way: string, frame: number): void {
  const step = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const up = frame % 2 ? 1 : 0;
  box(SHADOW, 9, 42, 14, 3);
  if (way === 'side') {
    box('#26353f', 14 - step * 3, 34, 4, 9 - up);
    box('#1a262e', 14 + step * 3, 34, 4, 9);
    box('#0f191f', 14 - step * 3, 42 - up, 6, 2);
    box('#0f191f', 14 + step * 3, 42, 6, 2);
    box('#6f4722', 9, 22 - up, 4, 11);
    box('#c9853c', 12, 21 - up, 9, 14);
    box('#e6a95a', 12, 21 - up, 9, 2);
    box('#9a5f28', 15 + step * 2, 23 - up, 3, 8);
    box('#e3b08a', 15 + step * 2, 31 - up, 3, 2);
    box('#e3b08a', 12, 12 - up, 10, 9);
    box('#2a1f1d', 19, 16 - up, 2, 2);
    box('#2f5d66', 11, 9 - up, 11, 5);
    box('#3e7680', 12, 8 - up, 9, 2);
    box('#2f5d66', 11, 13 - up, 3, 4);
    return;
  }
  const back = way === 'up';
  box('#26353f', 11, 34, 4, 9 - (step > 0 ? 2 : 0));
  box('#26353f', 17, 34, 4, 9 - (step < 0 ? 2 : 0));
  box('#0f191f', 11, 42 - (step > 0 ? 2 : 0), 4, 2);
  box('#0f191f', 17, 42 - (step < 0 ? 2 : 0), 4, 2);
  box('#c9853c', 9, 21 - up, 14, 14);
  box('#e6a95a', 9, 21 - up, 14, 2);
  box('#a86a2c', 7, 22 - up + step, 3, 9);
  box('#a86a2c', 22, 22 - up - step, 3, 9);
  box('#e3b08a', 7, 31 - up + step, 3, 2);
  box('#e3b08a', 22, 31 - up - step, 3, 2);
  box(back ? '#2f5d66' : '#e3b08a', 11, 12 - up, 10, 9);
  if (back) {
    box('#6f4722', 10, 22 - up, 12, 11);
    box('#8a6142', 11, 23 - up, 10, 4);
  } else {
    box('#6f4722', 13, 21 - up, 2, 14);
    box('#2a1f1d', 13, 16 - up, 2, 2);
    box('#2a1f1d', 18, 16 - up, 2, 2);
  }
  box('#2f5d66', 10, 9 - up, 12, 5);
  box('#3e7680', 11, 8 - up, 10, 2);
}

/** One drawing each, on the 32 pixel grid, standing on the bottom of its canvas. */
const DRAWN: Record<string, { w?: number; h?: number; draw(box: Box): void }> = {
  tree: {
    h: 46,
    draw(box) {
      box(SHADOW, 6, 41, 21, 4);
      box('#4a3b33', 14, 34, 4, 9);
      for (const [top, wide, dark, light] of [[24, 22, '#0f4440', '#17594f'], [15, 17, '#15554b', '#1f6d5b'], [6, 11, '#1d6857', '#318268']] as const) {
        for (let i = 0; i < 12; i++) {
          const w = Math.max(2, Math.round((wide * (i + 2)) / 13 / 2) * 2);
          // A ragged edge: needles, not a triangle.
          const ragged = i % 3 === 2 ? 2 : 0;
          box(dark, 16 - w / 2 - ragged / 2, top + i, w + ragged, 1);
          box(light, 16 - w / 2 + 1, top + i, Math.ceil(w / 3), 1);
        }
      }
    },
  },
  boulder: {
    draw(box) {
      box(SHADOW, 4, 26, 24, 4);
      box('#2f4a54', 5, 16, 22, 11);
      box('#41606a', 5, 15, 17, 11);
      box('#587c84', 8, 11, 13, 7);
      box('#8fb0b0', 9, 12, 6, 2);
      box('#37545e', 19, 20, 7, 7);
    },
  },
  bush: {
    draw(box) {
      box(SHADOW, 7, 27, 19, 3);
      box('#15554b', 7, 19, 18, 9);
      box('#1f6d5b', 9, 16, 12, 7);
      box('#318268', 10, 17, 4, 2);
      box('#318268', 17, 20, 4, 2);
    },
  },
  'house-wall': {
    draw(box) {
      box('#6b4f3c', 0, 0, 32, 32);
      for (let x = 5; x < 32; x += 6) box('#553d30', x, 0, 1, 32);
      box('#8a6649', 0, 0, 32, 2);
      box('#2c211d', 0, 28, 32, 4);
    },
  },
  window: {
    draw(box) {
      DRAWN['house-wall']!.draw(box);
      box('#3a2a24', 7, 7, 18, 15);
      box('#86a7a4', 9, 9, 14, 11);
      box('#b5cfc8', 9, 9, 6, 4);
      box('#3a2a24', 15, 9, 2, 11);
      box('#3a2a24', 9, 14, 14, 1);
      box('#8a6649', 6, 22, 20, 2);
    },
  },
  'door-closed': {
    draw(box) {
      DRAWN['house-wall']!.draw(box);
      box('#2c211d', 6, 2, 20, 30);
      box('#8a6142', 8, 4, 16, 28);
      box('#a5774f', 8, 4, 16, 2);
      box('#6b4a33', 15, 6, 1, 26);
      box('#f2b65c', 20, 18, 2, 3);
    },
  },
  'door-open': {
    draw(box) {
      box('#553d30', 0, 0, 6, 32);
      box('#553d30', 26, 0, 6, 32);
      box('#8a6649', 0, 0, 6, 2);
      box('#8a6649', 26, 0, 6, 2);
      box('#8a6142', 6, 2, 5, 29);
      box('#6b4a33', 10, 2, 1, 29);
    },
  },
  'stair-down': {
    draw(box) {
      box('#0a2027', 1, 1, 30, 30);
      for (let i = 0; i < 6; i++) box(shade(0x7f9a96, 1.1 - i * 0.16), 3, 3 + i * 5, 26, 4);
    },
  },
  'stair-up': {
    draw(box) {
      box('#0a2027', 1, 1, 30, 30);
      for (let i = 0; i < 6; i++) box(shade(0x7f9a96, 0.45 + i * 0.15), 3, 3 + i * 5, 26, 4);
    },
  },
  horse: {
    w: 44,
    h: 36,
    draw(box) {
      box(SHADOW, 6, 32, 32, 3);
      for (const x of [9, 14, 27, 32]) box('#4a3426', x, 22, 3, 11);
      box('#7d5a40', 7, 12, 28, 12);
      box('#96704f', 8, 12, 24, 3);
      box('#7d5a40', 31, 3, 6, 14);
      box('#7d5a40', 33, 3, 9, 6);
      box('#2a1f1d', 37, 4, 2, 2);
      box('#2c211d', 29, 2, 4, 13);
      box('#2c211d', 4, 12, 4, 13);
    },
  },
};
/** Top of a wall that goes on towards the viewer. */
const wallTop = (box: Box): void => {
  box('#3b2c25', 0, 0, 32, 32);
  box('#8a6649', 2, 0, 28, 32);
  box('#76563f', 5, 0, 22, 32);
};
const shingles = (box: Box): void => {
  for (let y = 0; y < 32; y += 8) {
    box('#3d6468', 0, y, 32, 8);
    box('#58868a', 0, y, 32, 1);
    box('#2a494f', 0, y + 7, 32, 1);
    for (let x = y % 16 ? 2 : 7; x < 32; x += 10) box('#2a494f', x, y + 1, 1, 6);
  }
};

function placeholder(key: string): Texture {
  const [collection = '', name = '', part = ''] = key.split('.');
  const drawn = collection === 'objects' || collection === 'animals' ? DRAWN[name] : undefined;
  const canvas = document.createElement('canvas');
  const [w, h] = collection === 'player' ? [32, 46] : part === 'top' ? [SIZE, SIZE] : [drawn?.w ?? SIZE, drawn?.h ?? SIZE];
  [canvas.width, canvas.height] = [w, h];
  const ctx = canvas.getContext('2d')!;
  const box: Box = (color, x, y, bw, bh) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, bw, bh);
  };
  /** Coordinates on a 16 x 16 grid: blocks of two pixels. */
  const block: Box = (color, x, y, bw, bh) => box(color, x * 2, y * 2, bw * 2, bh * 2);
  const def = { objects: content.objects, structures: content.structures, mobs: content.mobs, vehicles: content.vehicles, animals: content.animals }[collection]?.get(name);
  const color = def?.color ?? [0x7f9c93, 0xa08a5c, 0x6d8fa3, 0x9a7f6b][hash(...Array.from(key, (c) => c.charCodeAt(0))) % 4]!;
  if (collection === 'player') person(box, name, Number(part));
  else if (part === 'top') wallTop(box);
  else if (drawn) drawn.draw(box);
  else if (key === 'fx.roof') shingles(box);
  else if (key === 'fx.roof-ridge') {
    shingles(box);
    box('#7fa9a8', 0, 0, 32, 3);
    box('#24434a', 0, 3, 32, 2);
  } else if (key === 'fx.roof-eave') {
    ctx.clearRect(0, 0, SIZE, SIZE);
    box('#1b3c42', 0, 0, 32, 3);
    box('rgba(8,33,42,.45)', 0, 3, 32, 5);
  } else if (key === 'fx.roof-edge') {
    box('#1b3c42', 0, 0, 2, 32);
    box('#58868a', 2, 0, 1, 32);
  } else if (collection === 'items' && ITEMS[name]) {
    for (const [c, x, y, bw, bh] of ITEMS[name]) block(c, x, y, bw, bh);
  } else if (collection === 'items') {
    block('rgba(0,10,14,.4)', 5, 12, 7, 1);
    block(shade(color, 0.75), 5, 6, 7, 6);
    block(shade(color, 1.2), 5, 5, 6, 5);
    block('#f2b25c', 7, 7, 2, 2);
  } else {
    block(shade(color, 0.6), 1, 3, 14, 12);
    block(shade(color, 1), 2, 2, 12, 11);
    block(shade(color, 1.3), 2, 2, 12, 2);
    block(shade(color, 0.7), 2, 7, 12, 1);
  }
  const texture = Texture.from(canvas);
  texture.source.scaleMode = 'nearest';
  return texture;
}
