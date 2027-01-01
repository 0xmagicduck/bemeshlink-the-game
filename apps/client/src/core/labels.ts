import { type Container, Text } from 'pixi.js';

/** A name above somebody: where it would like to be (bottom centre), and how large it is, in pixels. */
export type Wanted = { id: number; x: number; y: number; width: number; height: number };
type Box = { left: number; right: number; top: number; bottom: number };
const GAP = 2;
/** Higher than this above its owner, nobody knows whose name it is. */
const ROWS = 4;

/**
 * Names never overlap: one that would is moved up, above the others. The order is that of the ids, so two people who
 * walk around each other do not see their names swap. What does not fit is left out.
 */
export function placeLabels(wanted: Wanted[]): Map<number, number> {
  const placed: (Wanted & { top: number })[] = [];
  const out = new Map<number, number>();
  for (const w of wanted.toSorted((a, b) => a.id - b.id)) {
    let y = w.y;
    const near = placed.filter((p) => Math.abs(p.x - w.x) < (p.width + w.width) / 2 + GAP * 2).toSorted((a, b) => b.y - a.y);
    for (const p of near) if (y > p.top - GAP && y - w.height < p.y + GAP) y = p.top - GAP;
    if (w.y - y > ROWS * (w.height + GAP)) continue;
    placed.push({ ...w, y, top: y - w.height });
    out.set(w.id, y);
  }
  return out;
}

/** A name must not hide one's own character: that of somebody who stands just below goes under his feet. */
export const hides = ({ x, y, width, height }: Wanted, body: Box, margin: number): boolean => x + width / 2 > body.left - margin && x - width / 2 < body.right + margin && y > body.top - margin && y - height < body.bottom + margin;
/** So that it does not hesitate between the two places. */
const SURE_PX = 6;

/** Follows the text size chosen in the browser, as the rest of the interface. */
export const nameStyle = { fontFamily: 'B612, sans-serif', fontSize: 13 * (typeof document === 'undefined' ? 1 : parseFloat(getComputedStyle(document.documentElement).fontSize) / 16), fill: '#e0eee6', stroke: { color: '#08212a', width: 4, join: 'round' } } as const;

/** The names of those who are near, above the night. */
export class Labels {
  #layer: Container;
  #texts = new Map<number, { view: Text; lift: number; under: boolean }>();
  constructor(layer: Container) {
    this.#layer = layer;
  }
  /** `body`: one's own character. `feet`: where a name under somebody starts. */
  frame(ms: number, all: { id: number; text: string; x: number; y: number; feet: number; faded: boolean }[], body: Box): void {
    const seen = new Set(all.map((l) => l.id));
    for (const [id, { view }] of this.#texts) {
      if (seen.has(id)) continue;
      view.destroy();
      this.#texts.delete(id);
    }
    const wanted = all.map(({ id, text, x, y, feet, faded }) => {
      let t = this.#texts.get(id);
      if (!t) {
        t = { view: new Text({ text, resolution: Math.max(devicePixelRatio, 2), style: nameStyle, anchor: { x: 0.5, y: 1 } }), lift: 0, under: false };
        this.#layer.addChild(t.view);
        this.#texts.set(id, t);
      } else if (t.view.text !== text) t.view.text = text;
      t.view.alpha = faded ? 0.6 : 1;
      const above = { id, x, y, width: t.view.width, height: t.view.height - 4 };
      t.under = hides(above, body, t.under ? SURE_PX : 0);
      return t.under ? { ...above, y: feet + above.height } : above;
    });
    const places = placeLabels(wanted);
    for (const w of wanted) {
      const t = this.#texts.get(w.id)!;
      const y = places.get(w.id);
      t.view.visible = y !== undefined;
      // Up at once, so that two names never cross; down gently.
      const lift = y === undefined ? 0 : w.y - y;
      t.lift = lift >= t.lift ? lift : Math.max(lift, t.lift - ms * 0.06);
      t.view.position.set(Math.round(w.x), Math.round(w.y - t.lift));
    }
  }
}
