/** 0: everything. 1: one dot per pixel of the page, whatever the screen has. 2: also without the glow of the lamps. */
export type Effort = 0 | 1 | 2;
const FRAMES = 60;
const SLOW_MS = 40;
/** Well above what a screen of 60 images a second asks for. */
const CALM_MS = 25;
const CALM_FOR_MS = 30_000;

/**
 * What the machine can draw. It comes back after a long calm, and waits twice as long each time: a few bad seconds are
 * forgotten, and the picture of a machine that is really slow does not keep changing.
 */
export class Pace {
  saved: Effort = 0;
  #sum = 0;
  #count = 0;
  #calm = 0;
  #wait = CALM_FOR_MS;
  frame(ms: number): void {
    this.#sum += ms;
    if (++this.#count < FRAMES) return;
    const mean = this.#sum / this.#count;
    this.#calm = mean < CALM_MS ? this.#calm + this.#sum : 0;
    this.#sum = this.#count = 0;
    if (mean > SLOW_MS && this.saved < 2) this.saved++;
    else if (this.saved && this.#calm >= this.#wait) {
      this.saved--;
      this.#calm = 0;
      this.#wait *= 2;
    }
  }
}

/**
 * Without a graphics card, the processor draws every dot, and everything else waits for it. By the name of the renderer:
 * Chromium does not always admit it to `failIfMajorPerformanceCaveat`.
 */
export const drawnByProcessor = (gl: WebGL2RenderingContext): boolean => /swiftshader|llvmpipe|softpipe|basic render/i.test(String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)));
