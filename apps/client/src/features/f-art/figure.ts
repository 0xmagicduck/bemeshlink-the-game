/** How a person stands. Used by the script that draws the parts and by the client that puts them together. */
export const WAYS = ['down', 'up', 'right', 'left'] as const;
export type Way = (typeof WAYS)[number];
/** A step has two drawings, `a` and `b`; `raise` and `hit` are the two halves of a blow. */
export const POSES = ['stand', 'a', 'b', 'raise', 'hit', 'sit'] as const;
export type PoseName = (typeof POSES)[number];
/** Frame of a person. His feet are at `FOOT`. */
export const FRAME = { w: 60, h: 66 };
export const FOOT = { x: 30, y: 60 };
type XY = readonly [x: number, y: number];
export type Joints = { /** Up or down of all that is above the hips */ bob: number; /** Half of the shoulders */ wide: number; shoulder: readonly [hold: XY, other: XY]; hand: readonly [hold: XY, other: XY]; foot: readonly [hold: XY, other: XY]; knee?: readonly [XY, XY] };

/** 0,0 is the ground under him, y goes down. Facing right; `left` is turned round. He holds in his right hand. */
export function joints(way: Way, pose: PoseName, slight: boolean): Joints {
  const bob = pose === 'a' || pose === 'b' ? -1 : pose === 'hit' ? 1 : 0;
  const step = pose === 'a' ? 1 : pose === 'b' ? -1 : 0;
  if (way === 'left' || way === 'right') {
    const wide = slight ? 4.4 : 5.2;
    const hand: XY = pose === 'raise' ? [-4, -34] : pose === 'hit' ? [10, -21] : pose === 'sit' ? [7, -19] : [1 + step * 5, -14.5 + bob - Math.abs(step)];
    const other: XY = pose === 'hit' ? [5, -18] : pose === 'sit' ? [9, -19] : [2 - step * 5, -15 + bob - Math.abs(step)];
    return {
      bob, wide, shoulder: [[-0.5, -24 + bob], [1, -24.5 + bob]], hand: [hand, other],
      foot: pose === 'sit' ? [[5, -2], [6, -3]] : pose === 'hit' ? [[-4.5, 0], [5, -0.5]] : [[-1 - step * 5, step > 0 ? -1 : 0], [1 + step * 5, step < 0 ? -1 : -0.5]],
      ...(pose === 'sit' && { knee: [[7, -10.5], [8, -11]] as const }),
    };
  }
  const wide = slight ? 5.6 : 6.8;
  // His right is on the left of the screen when he looks at us.
  const s = way === 'down' ? -1 : 1;
  // Astride: a leg on each side of the back, both hands on the reins.
  if (pose === 'sit') return { bob, wide, shoulder: [[s * wide, -24], [-s * wide, -24]], hand: [[s * 3, -17], [-s * 3, -17]], foot: [[s * 9.5, -3], [-s * 9.5, -3]], knee: [[s * 9, -11.5], [-s * 9, -11.5]] };
  const hand: XY = pose === 'raise' ? [s * (wide + 3.5), -33] : pose === 'hit' ? (way === 'down' ? [s * (wide - 2), -12] : [s * (wide - 1), -28]) : [s * (wide + 2), -14 + bob - step * 1.6];
  return {
    bob, wide, shoulder: [[s * wide, -24 + bob], [-s * wide, -24 + bob]], hand: [hand, [-s * (wide + 2), -14 + bob + step * 1.6]],
    foot: [[s * 3.3, step > 0 ? -2.5 : 0], [-s * 3.3, step < 0 ? -2.5 : 0]],
  };
}
/** Angle of what he holds, 0 upright: carried, lifted, and at the end of the blow. */
export const HOLD: Record<'down' | 'up' | 'right', readonly [carry: number, raise: number, hit: number]> = { down: [-30, -28, 190], up: [26, 28, -14], right: [34, -38, 92] };
export const phase = (pose: PoseName): 0 | 1 | 2 => (pose === 'raise' ? 1 : pose === 'hit' ? 2 : 0);
