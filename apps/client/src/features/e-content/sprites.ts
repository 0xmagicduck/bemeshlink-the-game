import { LOT_CONTENT } from '@bml/content';
import { Texture } from 'pixi.js';

type Box = [color: string, x: number, y: number, w: number, h: number];
const SHADOW = 'rgba(0,10,14,.4)';
/** Blocks on a 16 x 16 grid, until the atlas of lot F. What is not here really is a box: cupboards, racks, cabinets. */
const DRAWN: Record<string, Box[]> = {
  pebbles: [['#4d666e', 3, 10, 4, 3], ['#8b9896', 3, 9, 3, 2], ['#5c6f75', 9, 11, 3, 2], ['#a9bfbf', 9, 11, 2, 1], ['#6c7f84', 8, 7, 2, 2]],
  'tall-grass': [['#2f5f48', 3, 9, 10, 5], ['#5d8a54', 3, 6, 1, 7], ['#5d8a54', 6, 4, 1, 9], ['#7ba06a', 8, 6, 1, 7], ['#5d8a54', 10, 3, 1, 10], ['#7ba06a', 12, 7, 1, 6]],
  willow: [['#4a3b2e', 7, 10, 2, 5], ['#4d6f4c', 2, 3, 12, 8], ['#6f8f62', 3, 1, 10, 6], ['#8aa878', 5, 1, 4, 2], ['#4d6f4c', 2, 11, 1, 3], ['#4d6f4c', 5, 11, 1, 2], ['#4d6f4c', 13, 11, 1, 3]],
  hazel: [['#5a4231', 6, 10, 1, 4], ['#5a4231', 9, 10, 1, 4], ['#355c34', 3, 5, 10, 6], ['#4f7a42', 4, 4, 7, 4], ['#c98f5a', 6, 6, 1, 1], ['#c98f5a', 10, 8, 1, 1]],
  'apple-tree': [['#4a3423', 7, 10, 2, 5], ['#3f6230', 2, 4, 12, 7], ['#6a8a3e', 4, 2, 8, 5], ['#d9a04a', 4, 7, 2, 2], ['#d9a04a', 10, 5, 2, 2], ['#d9a04a', 8, 8, 2, 2]],
  'flax-patch': [['#4f7a50', 3, 8, 1, 6], ['#4f7a50', 6, 7, 1, 7], ['#4f7a50', 9, 8, 1, 6], ['#4f7a50', 12, 7, 1, 7], ['#8fb0cf', 2, 6, 3, 2], ['#8fb0cf', 5, 5, 3, 2], ['#8fb0cf', 8, 6, 3, 2], ['#8fb0cf', 11, 5, 3, 2]],
  'feral-crops': [['#4a3b2e', 1, 9, 14, 1], ['#4a3b2e', 1, 13, 14, 1], ['#7c8a42', 2, 6, 3, 3], ['#7c8a42', 7, 6, 3, 3], ['#9aa85a', 12, 7, 2, 2], ['#7c8a42', 4, 10, 3, 3], ['#9aa85a', 10, 10, 3, 3]],
  cactus: [[SHADOW, 3, 13, 10, 1], ['#3f6a48', 6, 5, 4, 9], ['#5a8a5c', 6, 5, 2, 9], ['#3f6a48', 2, 6, 4, 4], ['#5a8a5c', 9, 2, 4, 5], ['#c98f5a', 11, 1, 1, 1], ['#c98f5a', 3, 5, 1, 1]],
  'wild-hive': [['#4a3423', 1, 4, 14, 2], ['#8a6428', 5, 6, 6, 7], ['#c0913c', 5, 6, 4, 6], ['#3a2a24', 7, 10, 2, 1], ['#f2b65c', 12, 8, 1, 1], ['#f2b65c', 3, 11, 1, 1]],
  'fishing-spot': [['#7fb0bc', 4, 5, 8, 1], ['#7fb0bc', 2, 7, 1, 3], ['#7fb0bc', 13, 7, 1, 3], ['#7fb0bc', 4, 11, 8, 1], ['#cfe0dc', 7, 8, 3, 1]],
  'sand-bank': [['#8a7f58', 1, 10, 14, 4], ['#b5a878', 2, 8, 11, 4], ['#cfc498', 4, 7, 6, 2]],
  'salt-pan': [['#a9b0a8', 2, 8, 12, 5], ['#d8dcd4', 3, 7, 9, 4], ['#f4f0df', 5, 8, 3, 1], ['#8d958f', 9, 9, 1, 3]],
  'limestone-face': [[SHADOW, 1, 13, 14, 1], ['#77745f', 1, 6, 14, 8], ['#b9b6a2', 2, 4, 11, 7], ['#d3d0bd', 3, 4, 7, 2], ['#77745f', 2, 8, 11, 1]],
  'pyrite-vein': [[SHADOW, 1, 13, 14, 1], ['#26383e', 2, 7, 12, 7], ['#3a5058', 3, 5, 9, 7], ['#a8954a', 4, 7, 3, 2], ['#d8c27a', 8, 6, 2, 2], ['#a8954a', 9, 10, 3, 2]],
  'cellar-wall': [['#8d958f', 3, 9, 9, 4], ['#d8dcd4', 4, 10, 3, 2], ['#d8dcd4', 9, 11, 2, 1], ['#b8b8a8', 6, 7, 4, 2]],
  'fallen-pole': [[SHADOW, 0, 11, 16, 1], ['#54412f', 0, 8, 16, 3], ['#806448', 0, 8, 16, 1], ['#54412f', 11, 4, 2, 10], ['#cfe0dc', 11, 3, 2, 1], ['#cfe0dc', 11, 14, 2, 1], ['#10282e', 2, 12, 7, 1]],
  'engine-block': [[SHADOW, 2, 13, 12, 1], ['#3b4142', 2, 7, 12, 6], ['#5c605e', 3, 6, 9, 5], ['#22292b', 4, 7, 2, 2], ['#22292b', 7, 7, 2, 2], ['#22292b', 10, 7, 2, 2], ['#80604c', 3, 11, 4, 1]],
  'electric-car': [[SHADOW, 1, 13, 14, 2], ['#566f78', 1, 6, 14, 7], ['#7d98a0', 2, 5, 12, 5], ['#1b2f38', 4, 6, 3, 3], ['#1b2f38', 9, 6, 3, 3], ['#10191d', 2, 12, 3, 2], ['#10191d', 11, 12, 3, 2], ['#10282e', 15, 7, 1, 6]],
  pylon: [['#7f8d8b', 3, 9, 1, 6], ['#7f8d8b', 12, 9, 1, 6], ['#7f8d8b', 5, 4, 1, 6], ['#7f8d8b', 10, 4, 1, 6], ['#a3b0b0', 1, 3, 14, 1], ['#a3b0b0', 7, 0, 2, 4], ['#a3b0b0', 4, 9, 8, 1], ['#cfe0dc', 1, 4, 1, 1], ['#cfe0dc', 14, 4, 1, 1]],
  'solar-field': [[SHADOW, 2, 13, 12, 1], ['#8fa0a0', 4, 10, 1, 4], ['#8fa0a0', 11, 10, 1, 4], ['#25405e', 1, 4, 14, 7], ['#3a567a', 1, 4, 14, 1], ['#8fa0a0', 5, 4, 1, 7], ['#8fa0a0', 10, 4, 1, 7], ['#a9bfbf', 7, 6, 1, 3]],
  'boat-wreck': [[SHADOW, 1, 13, 14, 1], ['#5a4634', 1, 7, 14, 4], ['#5a4634', 3, 11, 10, 2], ['#8c7458', 2, 7, 12, 2], ['#22292b', 6, 9, 3, 2], ['#8fa0a0', 10, 2, 1, 5]],
  'wind-turbine': [['#8fa0a0', 7, 5, 2, 10], ['#c4cfcf', 7, 5, 1, 10], ['#c4cfcf', 7, 0, 1, 5], ['#c4cfcf', 2, 7, 5, 1], ['#c4cfcf', 9, 7, 5, 1], ['#5f7274', 6, 5, 4, 2]],
};
const own = new Set(LOT_CONTENT['e-content'].objects?.map((o) => `objects.${o.key}`));

export function drawing(key: string): Texture | undefined {
  const boxes = own.has(key) ? DRAWN[key.slice('objects.'.length)] : undefined;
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
