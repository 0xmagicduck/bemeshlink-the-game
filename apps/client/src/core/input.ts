import type { MoveInput } from '@bml/shared';
import { signal } from '@preact/signals';

const DIRECTIONS: Record<string, [number, number]> = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

/** Travel of the stick, and what a thumb moves without meaning it. */
export const STICK_PX = 52;
export const DEAD_PX = 12;
/** Pushed past the ring, one runs. */
const RUN_PX = STICK_PX * 1.15;

/** Keyboard and touch stick, merged in one direction. */
export class Input {
  readonly labels = new Map<string, string>([['KeyW', 'keys.move'], ['ShiftLeft', 'keys.run']]);
  #held = new Set<string>();
  #bound = new Map<string, { down(): void; up?: (() => void) | undefined }>();
  #run = false;
  /** Touch stick, -1..1. */
  stick = { x: 0, y: 0 };
  /** Where the thumb was put down and where it is, in pixels, while it steers. */
  readonly thumb = signal<{ x: number; y: number; dx: number; dy: number; run: boolean } | undefined>(undefined);
  /** The player has walked once: the hint goes away for good. */
  readonly walked = signal(localStorage.getItem('bml.walked') === '1');
  /** Shown only once a finger has touched the screen. */
  readonly touch = signal(matchMedia('(pointer: coarse)').matches);

  constructor() {
    const typing = (e: KeyboardEvent): boolean => e.target instanceof HTMLElement && e.target.matches('input, textarea, select, [role=slider]');
    addEventListener('keydown', (e) => {
      // A list or a grid that used the arrow keeps it.
      if (e.defaultPrevented || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (DIRECTIONS[e.code] || e.code === 'ShiftLeft') this.#held.add(e.code);
      // A focused button keeps its own keys.
      const onButton = e.target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space');
      const action = this.#bound.get(e.code);
      if (!action || e.repeat || onButton) return;
      e.preventDefault();
      action.down();
    });
    addEventListener('keyup', (e) => {
      this.#held.delete(e.code);
      this.#bound.get(e.code)?.up?.();
    });
    addEventListener('blur', () => this.#held.clear());
    addEventListener('pointerdown', (e) => e.pointerType === 'touch' && (this.touch.value = true));
  }
  bind(code: string, label: string, down: () => void, up?: () => void): void {
    if (this.#bound.has(code) || DIRECTIONS[code]) throw new Error(`key ${code} is already taken`);
    this.#bound.set(code, { down, up });
    this.labels.set(code, label);
  }
  /** The stick appears under the thumb, wherever it lands on the world. A short touch stays a tap. */
  touchOn(world: HTMLElement): void {
    let id: number | undefined;
    let [x, y] = [0, 0];
    world.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || id !== undefined) return;
      id = e.pointerId;
      [x, y] = [e.clientX, e.clientY];
      world.setPointerCapture(id);
    });
    world.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const [dx, dy] = [e.clientX - x, e.clientY - y];
      const length = Math.hypot(dx, dy);
      if (!this.thumb.peek() && length < DEAD_PX) return;
      const far = Math.max(length, STICK_PX);
      this.#run = length > RUN_PX;
      // Full speed is reached on the ring, and the first pixels do not jump to a slow walk.
      const force = Math.max(Math.min(length, STICK_PX) - DEAD_PX, 0) / (STICK_PX - DEAD_PX);
      this.stick = { x: (dx / (length || 1)) * force, y: (dy / (length || 1)) * force };
      this.thumb.value = { x, y, dx: (dx / far) * STICK_PX, dy: (dy / far) * STICK_PX, run: this.#run };
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== id) return;
      id = undefined;
      this.stick = { x: 0, y: 0 };
      this.#run = false;
      this.thumb.value = undefined;
    };
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) world.addEventListener(name, end);
  }
  read(): MoveInput {
    let { x, y } = this.stick;
    for (const code of this.#held) {
      x += DIRECTIONS[code]?.[0] ?? 0;
      y += DIRECTIONS[code]?.[1] ?? 0;
    }
    if ((x || y) && !this.walked.peek()) {
      this.walked.value = true;
      localStorage.setItem('bml.walked', '1');
    }
    const clamp = (v: number): number => Math.round(Math.min(Math.max(v, -1), 1) * 127);
    return { dx: clamp(x), dy: clamp(y), run: this.#held.has('ShiftLeft') || this.#run };
  }
}
