import type { MoveInput } from '@bml/shared';
import { signal } from '@preact/signals';

const DIRECTIONS: Record<string, [number, number]> = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

/** Keyboard and touch stick, merged in one direction. */
export class Input {
  readonly labels = new Map<string, string>([['KeyW', 'keys.move'], ['ShiftLeft', 'keys.run']]);
  #held = new Set<string>();
  #bound = new Map<string, { down(): void; up?: (() => void) | undefined }>();
  /** Set by the touch stick, -1..1. */
  stick = { x: 0, y: 0 };
  /** Shown only once a finger has touched the screen. */
  readonly touch = signal(matchMedia('(pointer: coarse)').matches);

  constructor() {
    const typing = (e: KeyboardEvent): boolean => e.target instanceof HTMLElement && e.target.matches('input, textarea, select');
    addEventListener('keydown', (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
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
  read(): MoveInput {
    let { x, y } = this.stick;
    for (const code of this.#held) {
      x += DIRECTIONS[code]?.[0] ?? 0;
      y += DIRECTIONS[code]?.[1] ?? 0;
    }
    const clamp = (v: number): number => Math.round(Math.min(Math.max(v, -1), 1) * 127);
    return { dx: clamp(x), dy: clamp(y), run: this.#held.has('ShiftLeft') || Math.hypot(this.stick.x, this.stick.y) > 0.95 };
  }
}
