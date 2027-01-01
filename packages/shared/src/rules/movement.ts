import { clampY, type Vec, wrapX } from '../coords.ts';

/** One movement intent covers one step. The client predicts and the server simulates with the same function. */
export const MOVE_STEP_MS = 50;
/** Tiles per second. */
export const WALK_SPEED = 4;
export const RUN_FACTOR = 1.6;
const HALF_BODY = 0.3;
const quantize = (v: number): number => Math.round(v * 256) / 256;

/** Whether a body centred on x, y touches a tile. */
const inside = (x: number, y: number, tx: number, ty: number): boolean => Math.floor(x - HALF_BODY) <= tx && Math.floor(x + HALF_BODY) >= tx && Math.floor(y - HALF_BODY) <= ty && Math.floor(y + HALF_BODY) >= ty;

export type MoveInput = { dx: number; dy: number; run: boolean };

/** `blocked` receives the integer coordinates of a tile, on the level of the walker: nobody changes level by walking. */
export function stepMovement<P extends Vec>(pos: P, input: MoveInput, speed: number, blocked: (tx: number, ty: number) => boolean): P {
  const length = Math.sqrt(input.dx * input.dx + input.dy * input.dy);
  if (length === 0) return pos;
  // A joystick pushed halfway walks slowly; a keyboard diagonal is not faster.
  const reach = (Math.min(length / 127, 1) * speed * (input.run ? RUN_FACTOR : 1) * MOVE_STEP_MS) / 1000 / length;
  const free = (x: number, y: number): boolean => {
    for (const cx of [x - HALF_BODY, x + HALF_BODY]) {
      for (const cy of [y - HALF_BODY, y + HALF_BODY]) {
        const tx = Math.floor(cx);
        const ty = Math.floor(cy);
        // Someone caught inside a new wall can still walk out of it.
        if (blocked(wrapX(tx), ty) && !inside(pos.x, pos.y, tx, ty)) return false;
      }
    }
    return true;
  };
  const x = quantize(pos.x + input.dx * reach);
  const y = quantize(clampY(pos.y + input.dy * reach));
  // Axis by axis, to slide along walls.
  const nx = free(x, pos.y) ? x : pos.x;
  const ny = free(nx, y) ? y : pos.y;
  return { ...pos, x: wrapX(nx), y: ny };
}
