export const TICK_MS = 100;

/** Game time. Equal to real time, except in test mode where every process follows the same acceleration. */
export class Clock {
  #setting = { game: 0, real: 0, scale: 1 };
  now = (): number => Math.floor(this.#setting.game + (Date.now() - this.#setting.real) * this.#setting.scale);
  get scale(): number {
    return this.#setting.scale;
  }
  /** From `game` at `real`, game time runs `scale` times faster. */
  set(setting: { game: number; real: number; scale: number }): void {
    this.#setting = setting;
  }
}
