import { PATTERNS, RAMPS, type Ramp, SET_CLOTH, TINTS } from '@bml/shared/rules/f-art/index';
import { content } from '@bml/content';
import { ImageSource, Rectangle, Texture } from 'pixi.js';
import picture from './atlas.png?url';
import places from './atlas.json?url';
import { isPerson, who } from './cast.ts';
import { type Dress, type Stance, type Traits, layers } from './compose.ts';
import { FRAME, type PoseName, type Way } from './figure.ts';
import { type Swap, patterned, recolour } from './dye.ts';

type Frame = [x: number, y: number, w: number, h: number, left: number, top: number, wide: number, high: number];
type Places = { frames: Record<string, Frame>; vents: Record<string, [x: number, y: number]>; traits: Traits };
/** More people than a screen holds, in every pose they are seen in. */
const KEPT = 400;

/** The atlas, once it is here: drawings by key, and what is made from them. */
export class Sheet {
  #places: Places | undefined;
  #image!: ImageBitmap;
  #source!: ImageSource;
  #people = new Map<string, Texture>();
  /** For colour swaps: read back by the processor, never shown. */
  #bench = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
  season = '';
  /** The bundle names both files after their content, and the service worker keeps them. */
  async load(): Promise<void> {
    const [image, known] = await Promise.all([
      fetch(picture).then((r) => r.blob()).then((b) => createImageBitmap(b)),
      fetch(places).then((r) => r.json() as Promise<Places>),
    ]);
    this.#image = image;
    this.#source = new ImageSource({ resource: image, scaleMode: 'nearest' });
    this.#places = known;
  }
  get ready(): boolean {
    return !!this.#places;
  }
  has = (key: string): boolean => !!this.#places && key in this.#places.frames;

  /** Where a drawing smokes: from the middle of its bottom edge, how far to the right and how far up. */
  vent(key: string): { x: number; up: number } | undefined {
    const [at, frame] = [this.#places?.vents[key], this.#places?.frames[key]];
    return at && frame && { x: at[0] - frame[6] / 2, up: frame[7] - at[1] };
  }

  find = (key: string): Texture | undefined => {
    if (!this.#places) return undefined;
    const [collection = '', name = '', part = '', ...rest] = key.split('.');
    const own = `${collection}.${name}`;
    if (collection === 'player') return this.#compose({ look: { body: 0, skin: 0, hair: 0, hairTint: 0, top: 0, bottom: 0 }, gear: [], held: 0 }, part === 'up' ? 'up' : part === 'side' ? 'right' : 'down', 'stand');
    if (isPerson(own)) return this.#compose(who(own), 'down', 'stand');
    // A dyed thing, in a slot or on the ground: `items.<key>.<tint>`, `small.<key>.<tint>`.
    if ((collection === 'items' || collection === 'small') && part) return this.#dyed(own, dyeOf(name, Number(part)));
    // A painted wall: `structures.<key>[.top].paint.<tint>.<pattern>`.
    const at = [part, ...rest].indexOf('paint');
    if (at >= 0) return this.#painted([own, ...[part, ...rest].slice(0, at)].join('.'), Number([part, ...rest][at + 1]), Number([part, ...rest][at + 2]));
    const frame = this.#frame(key) ?? (part === 'top' ? this.#frame(own) : undefined);
    return frame && this.#cut(frame);
  };
  #frame(key: string): Frame | undefined {
    return this.#places?.frames[`${key}@${this.season}`] ?? this.#places?.frames[key];
  }
  #cut([x, y, w, h, left, top, wide, high]: Frame): Texture {
    return new Texture({ source: this.#source, frame: new Rectangle(x, y, w, h), orig: new Rectangle(0, 0, wide, high), trim: new Rectangle(left, top, w, h) });
  }
  /** One drawing with its colours changed, as read from the bench. */
  #read([x, y, w, h]: Frame): ImageData {
    const { canvas } = this.#bench;
    [canvas.width, canvas.height] = [w, h];
    this.#bench.drawImage(this.#image, x, y, w, h, 0, 0, w, h);
    return this.#bench.getImageData(0, 0, w, h);
  }
  #changed(key: string, change: (data: ImageData, left: number, top: number) => void): Texture | undefined {
    const frame = this.#frame(key);
    if (!frame) return undefined;
    const data = this.#read(frame);
    const [, , , , left, top, wide, high] = frame;
    change(data, left, top);
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [wide, high];
    canvas.getContext('2d')!.putImageData(data, left, top);
    return sharp(canvas);
  }
  #dyed = (key: string, swap: Swap[] | undefined): Texture | undefined => (swap ? this.#changed(key, (d) => recolour(d.data, swap)) : this.find(key));
  #painted = (key: string, tint: number, pattern: number): Texture | undefined => {
    const ramp = TINTS[tint]?.ramp;
    return ramp ? this.#changed(key, (d, left, top) => patterned(d, left, top, RAMPS[ramp], PATTERNS[pattern]?.key ?? 'plain')) : this.find(key);
  };

  /** Somebody, as he is dressed. Ask at each image: what is not asked for is forgotten. */
  person(dress: Dress, way: Way, pose: PoseName, stance: Stance = {}): Texture {
    const { look, gear, held } = dress;
    const key = [look.body, look.skin, look.hair, look.hairTint, look.top, look.bottom, held, way, pose, !!stance.low, !!stance.guard, ...gear.map((g) => (g ? `${g.item}:${g.tint}` : 0))].join();
    let texture = this.#people.get(key);
    this.#people.delete(key);
    texture ??= this.#compose(dress, way, pose, stance);
    this.#people.set(key, texture);
    if (this.#people.size > KEPT) {
      const [oldest, forgotten] = this.#people.entries().next().value!;
      this.#people.delete(oldest);
      forgotten.destroy(true);
    }
    return texture;
  }
  /** Somebody in the interface: a part of his frame, one pixel for one. */
  paint(canvas: HTMLCanvasElement, dress: Dress, way: Way, [x, y, w, h]: readonly [number, number, number, number]): void {
    [canvas.width, canvas.height] = [w, h];
    canvas.getContext('2d')!.drawImage(this.person(dress, way, 'stand').source.resource as HTMLCanvasElement, x, y, w, h, 0, 0, w, h);
  }
  #compose(dress: Dress, way: Way, pose: PoseName, stance?: Stance): Texture {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [FRAME.w, FRAME.h];
    const ctx = canvas.getContext('2d')!;
    for (const { key, x, y, swap, turn } of layers(dress, way, pose, this.#places!.traits, (k) => this.has(`held.${k}.down.0`), stance)) {
      const frame = this.#places!.frames[key];
      if (!frame) continue;
      const [fx, fy, w, h, left, top, wide, high] = frame;
      if (turn) {
        ctx.save();
        ctx.translate(x + wide / 2, y + high / 2);
        ctx.rotate((turn * Math.PI) / 2);
        ctx.drawImage(this.#image, fx, fy, w, h, left - wide / 2, top - high / 2, w, h);
        ctx.restore();
      } else if (!swap) ctx.drawImage(this.#image, fx, fy, w, h, x + left, y + top, w, h);
      else {
        const data = this.#read(frame);
        recolour(data.data, swap);
        this.#bench.putImageData(data, 0, 0);
        ctx.drawImage(this.#bench.canvas, 0, 0, w, h, x + left, y + top, w, h);
      }
    }
    return sharp(canvas);
  }
}
const sharp = (canvas: HTMLCanvasElement): Texture => new Texture({ source: new ImageSource({ resource: canvas, scaleMode: 'nearest' }) });
const SET_OF = new Map(content.armorSets.list.flatMap((s) => s.pieces.map((piece) => [piece, SET_CLOTH[s.key]] as const)));
const dyeOf = (item: string, tint: number): Swap[] | undefined => {
  const [from, to] = [SET_OF.get(item), TINTS[tint]?.ramp] as [Ramp | undefined, Ramp | undefined];
  return from && to ? [[RAMPS[from], RAMPS[to]]] : undefined;
};
