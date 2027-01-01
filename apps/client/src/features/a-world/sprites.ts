import { content } from '@bml/content';
import { Texture } from 'pixi.js';

type Box = [color: string, x: number, y: number, w: number, h: number];
const SHADOW = 'rgba(0,10,14,.4)';
/** Blocks on a 16 x 16 grid, like the other drawings made in code. Lot F's atlas comes after and replaces them. */
const DRAWN: Record<string, Box[]> = {
  pine: [['#33291f', 7, 12, 2, 3], ['#0d332e', 3, 9, 10, 4], ['#154840', 4, 6, 8, 4], ['#1e5a4d', 5, 3, 6, 4], ['#2b7060', 7, 0, 2, 4]],
  birch: [['#93a19a', 7, 9, 2, 5], ['#4a5a56', 7, 11, 1, 1], ['#2c5f3e', 3, 4, 10, 6], ['#3f7a4f', 4, 2, 8, 5], ['#5b9a62', 5, 1, 5, 2]],
  'dead-tree': [['#54493d', 7, 4, 2, 11], ['#54493d', 3, 6, 4, 1], ['#54493d', 3, 3, 1, 3], ['#6c6355', 9, 7, 4, 1], ['#6c6355', 12, 4, 1, 3], ['#6c6355', 8, 1, 1, 4]],
  stump: [['#4a3527', 5, 9, 6, 4], ['#a8825c', 5, 8, 6, 2], ['#7f5f42', 7, 8, 2, 1]],
  'fallen-branch': [['#5a4231', 2, 10, 11, 1], ['#7a5a40', 3, 9, 9, 1], ['#7a5a40', 5, 7, 1, 2], ['#5a4231', 10, 11, 1, 2]],
  hedge: [[SHADOW, 0, 13, 16, 2], ['#1c4630', 0, 5, 16, 9], ['#28603f', 0, 4, 16, 5], ['#3a7a50', 1, 4, 3, 2], ['#3a7a50', 7, 5, 4, 1], ['#3a7a50', 13, 4, 2, 2]],
  'berry-bush': [['#235040', 3, 8, 10, 6], ['#30684f', 4, 7, 7, 3], ['#8a5fae', 5, 9, 1, 1], ['#8a5fae', 9, 8, 1, 1], ['#a87fca', 7, 11, 1, 1], ['#8a5fae', 11, 11, 1, 1]],
  mushroom: [['#d9cdb0', 5, 10, 2, 3], ['#b27a4e', 4, 8, 4, 2], ['#d9cdb0', 10, 11, 1, 2], ['#c8925f', 9, 10, 3, 1]],
  herbs: [['#5d8a56', 5, 9, 1, 5], ['#5d8a56', 9, 8, 1, 6], ['#8dbb78', 4, 8, 3, 1], ['#8dbb78', 8, 7, 3, 1], ['#e6e3b6', 5, 7, 1, 1], ['#e6e3b6', 9, 6, 1, 1]],
  nettle: [['#2e6443', 4, 7, 1, 7], ['#2e6443', 8, 5, 1, 9], ['#2e6443', 11, 8, 1, 6], ['#4c8c5c', 3, 8, 3, 1], ['#4c8c5c', 7, 7, 3, 1], ['#4c8c5c', 7, 10, 3, 1], ['#4c8c5c', 10, 10, 3, 1]],
  'wild-wheat': [['#8f7d48', 3, 6, 1, 8], ['#8f7d48', 7, 5, 1, 9], ['#8f7d48', 11, 7, 1, 7], ['#d6bb6c', 3, 4, 1, 4], ['#d6bb6c', 7, 2, 1, 5], ['#d6bb6c', 11, 5, 1, 4], ['#b59b58', 5, 7, 1, 7], ['#b59b58', 9, 6, 1, 8]],
  heather: [['#39514a', 3, 10, 10, 4], ['#7d5f86', 3, 8, 3, 3], ['#9a79a3', 7, 7, 3, 3], ['#7d5f86', 11, 9, 2, 2], ['#b795bd', 8, 7, 1, 1]],
  reeds: [['#66783f', 3, 4, 1, 11], ['#7f8f56', 6, 2, 1, 13], ['#66783f', 9, 5, 1, 10], ['#7f8f56', 12, 3, 1, 12], ['#6a4a34', 6, 1, 1, 3], ['#6a4a34', 12, 2, 1, 3]],
  driftwood: [[SHADOW, 2, 12, 12, 1], ['#9a8d78', 2, 9, 12, 2], ['#c2b69c', 3, 8, 9, 1], ['#756a59', 11, 7, 1, 2]],
  shells: [['#e2d6bd', 4, 10, 2, 2], ['#cbbfa6', 9, 8, 3, 2], ['#a99a80', 10, 9, 1, 1], ['#d8b8a4', 7, 12, 2, 1]],
  'dry-scrub': [['#6d6038', 7, 8, 1, 6], ['#8a7a4c', 4, 7, 3, 1], ['#8a7a4c', 8, 6, 4, 1], ['#a5945f', 3, 5, 1, 2], ['#a5945f', 12, 4, 1, 2], ['#8a7a4c', 6, 4, 1, 4]],
  rubble: [[SHADOW, 1, 13, 14, 1], ['#55544a', 2, 8, 12, 6], ['#7a7466', 3, 6, 6, 5], ['#948d7c', 4, 5, 4, 2], ['#8a5f4c', 9, 9, 4, 3], ['#a5745c', 9, 8, 3, 1], ['#55544a', 7, 11, 2, 2]],
  'scrap-heap': [[SHADOW, 1, 13, 14, 1], ['#54453c', 2, 8, 12, 6], ['#80604c', 3, 6, 5, 4], ['#9c7458', 4, 5, 3, 1], ['#6a7f86', 9, 5, 2, 8], ['#8fa0a0', 9, 5, 1, 7], ['#3b4a4c', 5, 10, 6, 2]],
  'car-wreck': [[SHADOW, 1, 13, 14, 2], ['#6a4438', 1, 6, 14, 7], ['#8a5a48', 2, 5, 12, 5], ['#1b2f38', 4, 6, 3, 3], ['#1b2f38', 9, 6, 3, 3], ['#a5715a', 2, 4, 12, 1], ['#10191d', 2, 12, 3, 2], ['#10191d', 11, 12, 3, 2]],
  'car-end': [],
  'lamp-post': [[SHADOW, 5, 14, 5, 1], ['#5f7274', 7, 2, 1, 12], ['#8fa0a0', 7, 1, 5, 1], ['#3b4a4c', 11, 2, 2, 1], ['#5f7274', 6, 13, 3, 1]],
  barrel: [[SHADOW, 3, 13, 10, 1], ['#4b5f66', 4, 4, 8, 10], ['#6a7f86', 5, 4, 3, 10], ['#8ba0a6', 4, 3, 8, 2], ['#3b4c52', 4, 8, 8, 1]],
  'old-mast': [['#7f8d8b', 4, 0, 1, 15], ['#7f8d8b', 11, 0, 1, 15], ['#a8b4b0', 5, 3, 6, 1], ['#a8b4b0', 5, 8, 6, 1], ['#a8b4b0', 5, 13, 6, 1]],
  stalagmite: [[SHADOW, 3, 13, 10, 1], ['#4d5e5e', 4, 9, 3, 5], ['#6a7c7c', 7, 4, 3, 10], ['#8c9d9b', 7, 4, 1, 8], ['#4d5e5e', 11, 10, 2, 4]],
  'forgotten-crate': [[SHADOW, 1, 14, 14, 1], ['#4a3423', 1, 4, 14, 10], ['#8a6a3c', 2, 5, 12, 8], ['#a98650', 2, 5, 12, 1], ['#5d4529', 2, 8, 12, 1], ['#cfe0dc', 7, 7, 2, 3]],
};

const css = (color: number, by = 1): string => `rgb(${[16, 8, 0].map((s) => Math.min(Math.round(((color >> s) & 255) * by), 255)).join(',')})`;
/** An ore is a dark rock with the glint of its metal. */
const rock = (color: number): Box[] => [
  [SHADOW, 1, 13, 14, 1], ['#26383e', 2, 7, 12, 7], ['#3a5058', 3, 5, 9, 7], ['#4d666e', 4, 4, 5, 3],
  ...([[4, 7, 2, 2], [8, 6, 3, 2], [6, 10, 3, 2], [11, 10, 2, 2]] as const).map(([x, y, w, h]): Box => [css(color), x, y, w, h]),
  ...([[4, 7], [8, 6], [6, 10], [11, 10]] as const).map(([x, y]): Box => [css(color, 1.45), x, y, 1, 1]),
];

export function drawing(key: string): Texture | undefined {
  const [collection, name = ''] = key.split('.');
  if (collection !== 'objects' && collection !== 'structures') return undefined;
  const boxes = DRAWN[name] ?? (name.startsWith('ore-') && content.objects.get(name) ? rock(content.objects.get(name)!.color) : undefined);
  if (!boxes) return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  for (const [color, x, y, w, h] of boxes) {
    ctx.fillStyle = color;
    ctx.fillRect(x * 2, y * 2, w * 2, h * 2);
  }
  const texture = Texture.from(canvas);
  texture.source.scaleMode = 'nearest';
  return texture;
}
