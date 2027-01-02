import { content } from '@bml/content';
import { type Dress, type Stance, layers } from '../../apps/client/src/features/f-art/compose.ts';
import { recolour } from '../../apps/client/src/features/f-art/dye.ts';
import { FRAME, type PoseName, type Way } from '../../apps/client/src/features/f-art/figure.ts';
import { PALETTE, Pic, SHADOW } from './draw.ts';
import { TRAITS } from './people.ts';

const byColor = new Map(PALETTE.map(([c], i) => [c, i] as const).slice(3).toReversed());
/** As a canvas gives it, and back: what the client does to pixels is tried on the drawings themselves. */
export function repainted(from: Pic, change: (px: Uint8ClampedArray) => void): Pic {
  const px = new Uint8ClampedArray(from.px.length * 4);
  from.px.forEach((v, i) => px.set([PALETTE[v]![0] >> 16, (PALETTE[v]![0] >> 8) & 255, PALETTE[v]![0] & 255, PALETTE[v]![1]], i * 4));
  change(px);
  const out = new Pic(from.w, from.h);
  // Nothing, and the shadow, stay what they are.
  from.px.forEach((v, i) => void (out.px[i] = v && v !== SHADOW ? nearest((px[i * 4]! << 16) | (px[i * 4 + 1]! << 8) | px[i * 4 + 2]!) : v));
  return out;
}
/** A square drawing turned by a quarter, as the canvas of the client does it. */
const quarter = (from: Pic, turn: 1 | -1): Pic => {
  const out = new Pic(from.w, from.h);
  for (let y = 0; y < from.h; y++) for (let x = 0; x < from.w; x++) out.px[turn > 0 ? x * from.w + from.h - 1 - y : (from.w - 1 - x) * from.w + y] = from.px[y * from.w + x]!;
  return out;
};
/** A person put together as the client does it, in indexes of the palette. Colours of `look` that are not in it take the nearest. */
export function person(book: Record<string, Pic>, dress: Dress, way: Way, pose: PoseName, stance?: Stance): Pic {
  const out = new Pic(FRAME.w, FRAME.h);
  for (const { key, x, y, swap, turn } of layers(dress, way, pose, TRAITS, (k) => `held.${k}.down.0` in book, stance)) {
    const part = turn ? quarter(book[key]!, turn) : book[key];
    if (!part) throw new Error(`no part ${key}`);
    out.blit(swap ? repainted(part, (px) => recolour(px, swap)) : part, x, y);
  }
  return out;
}
const nearest = (c: number): number => byColor.get(c) ?? PALETTE.map(([p], i) => [i, i < 3 ? 1e9 : [16, 8, 0].reduce((sum, s) => sum + (((p >> s) & 255) - ((c >> s) & 255)) ** 2, 0)] as const).reduce((a, b) => (b[1] < a[1] ? b : a))[0];
export const id = (key: string): number => content.items.get(key)!.id;
export const LOOK = { body: 0, skin: 0, hair: 0, hairTint: 0, top: 0, bottom: 0 };
/** Who is looked at on the sheets: everything that can be worn, and how it mixes. */
export function crowd(book: Record<string, Pic>): Record<string, Pic> {
  const out: Record<string, Pic> = {};
  const add = (name: string, dress: Partial<Omit<Dress, 'held'>> & { held?: string }, shots: readonly (readonly [Way, PoseName])[]): void =>
    shots.forEach(([way, pose]) => void (out[`people.${name}.${way}.${pose}`] = person(book, { look: LOOK, gear: [], ...dress, held: dress.held ? id(dress.held) : 0 }, way, pose)));
  const still = (['down', 'right', 'up'] as const).map((w) => [w, 'stand'] as const);
  add('hero', { held: 'iron-axe' }, (['down', 'right', 'up', 'left'] as const).flatMap((w) => (['stand', 'a', 'b', 'raise', 'hit'] as const).map((p) => [w, p] as const)));
  // Bent down, on his guard, and both: what the others must see of it.
  for (const held of ['sabre', 'sledgehammer', 'boar-spear']) for (const [name, stance] of [['low', { low: true }], ['guard', { guard: true }], ['low-guard', { low: true, guard: true }]] as const)
    for (const way of ['down', 'right', 'up', 'left'] as const) out[`people.${name}.${held}.${way}`] = person(book, { look: LOOK, gear: [], held: id(held) }, way, 'stand', stance);
  add('rider', {}, [['right', 'sit'], ['left', 'sit']]);
  for (let i = 0; i < 9; i++) add(`hair${i}`, { look: { body: i % 2, skin: i % 6, hair: i, hairTint: i % 6, top: i % 6, bottom: i % 4 } }, [...still, ['down', 'a']]);
  const tools = ['flint-spear', 'stone-axe', 'sling', 'hunting-bow', 'iron-pickaxe', 'sledgehammer', 'iron-wrench', 'oil-lantern', 'bolt-rifle', 'electric-chainsaw', 'titanium-halberd', 'flare-pistol'];
  const bags = ['satchel', 'rucksack', 'frame-pack', 'expedition-pack'];
  content.armorSets.list.forEach((s, i) => {
    const gear = (tint: number): Dress['gear'] => [...s.pieces.map((p) => ({ item: id(p), tint })), { item: id(bags[i % 4]!), tint: 0 }, ...(i % 2 ? [{ item: id('vhf-handheld'), tint: 0 }] : [])];
    add(s.key, { look: { ...LOOK, body: i % 2, hair: i % 9, skin: i % 6 }, gear: gear(0), held: tools[i]! }, [...still, ['left', 'a'], ['down', 'hit']]);
    add(`${s.key}-dyed`, { gear: gear(1 + (i % 8)).slice(0, 5) }, [['down', 'stand']]);
  });
  return out;
}
