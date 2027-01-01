/** 0: everything. 1: one dot per pixel of the drawings. 2: also without the glow of the lamps, and 20 images a second. */
export type Effort = 0 | 1 | 2;
const FRAMES = 60;
const SLOW_MS = 40;

/** What the machine can draw. Never goes back up before the page is opened again: a picture that comes and goes is worse. */
export class Pace {
  saved: Effort;
  #sum = 0;
  #count = 0;
  constructor(saved: Effort) {
    this.saved = saved;
  }
  /** True when the machine has just been found too slow. */
  frame(ms: number): boolean {
    this.#sum += ms;
    if (this.saved === 2 || ++this.#count < FRAMES) return false;
    const slow = this.#sum / this.#count > SLOW_MS;
    this.#sum = this.#count = 0;
    if (slow) this.saved++;
    return slow;
  }
}

/**
 * Without a graphics card, the processor draws every dot, and everything else waits for it. By the name of the renderer:
 * Chromium does not always admit it to `failIfMajorPerformanceCaveat`.
 */
export const drawnByProcessor = (gl: WebGL2RenderingContext): boolean => /swiftshader|llvmpipe|softpipe|basic render/i.test(String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)));
