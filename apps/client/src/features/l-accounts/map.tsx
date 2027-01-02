import { type Vec, WORLD_TILES, ZONE_TILES, clampY, wrapX, zoneIdAt, zoneOrigin } from '@bml/shared';
import { type Signal, useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import type { ClientContext } from '../../core/api.ts';
import { Button } from '../../core/kit.tsx';
import { ATTRIBUTION, type PlaceName, lettering, tilesAround } from '../a-world/atlas.ts';
import { Picture } from '../a-world/index.tsx';

/** Farther, a cell would be a speck; closer, the map says no more than the cell. */
const ZOOM = { min: 4, max: 13 };
const STEP_PX = 64;
/** Wider than that, the sheet stays dark at its edges: the server draws a picture only once, but it has to draw it. */
const WIDEST = { x: 760, y: 560 };

/** One aims with the map: the cell in the middle is lit, and it is all that will be known. */
export function Chart({ ctx, centre, zoom }: { ctx: ClientContext; centre: Signal<Vec>; zoom: Signal<number> }) {
  const { t } = ctx;
  const ref = useRef<HTMLDivElement>(null);
  const size = useSignal<Vec>({ x: 200, y: 200 });
  const names = useSignal<Readonly<Record<string, readonly PlaceName[]>>>({});
  const asked = useRef(new Set<string>());
  const drag = useRef<{ x: number; y: number; moved: boolean } | undefined>(undefined);
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => (size.value = { x: Math.min(e!.contentRect.width / 2, WIDEST.x), y: Math.min(e!.contentRect.height / 2, WIDEST.y) }));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);

  const perPx = WORLD_TILES / 256 / 2 ** zoom.value;
  const pan = (dx: number, dy: number): void => void (centre.value = { x: wrapX(centre.value.x + dx * perPx), y: clampY(centre.value.y + dy * perPx) });
  const scale = (by: number): void => void (zoom.value = Math.min(Math.max(zoom.value + by, ZOOM.min), ZOOM.max));
  const keys: Record<string, () => void> = { ArrowLeft: () => pan(-STEP_PX, 0), ArrowRight: () => pan(STEP_PX, 0), ArrowUp: () => pan(0, -STEP_PX), ArrowDown: () => pan(0, STEP_PX), '+': () => scale(1), '-': () => scale(-1) };
  const tiles = tilesAround(centre.value, zoom.value, size.value);
  useEffect(() => {
    for (const { key, src } of tiles) {
      if (asked.current.has(key)) continue;
      asked.current.add(key);
      fetch(src.replace('.png', '.json'))
        .then((r) => (r.ok ? (r.json() as Promise<PlaceName[]>) : []))
        .then((found) => (names.value = { ...names.value, [key]: found }))
        // The list of cities is there for who sees no map.
        .catch(() => asked.current.delete(key));
    }
  });
  const cell = zoneOrigin(zoneIdAt(centre.value.x, centre.value.y));
  const px = ZONE_TILES / perPx;
  const at = { x: (cell.x - centre.value.x) / perPx, y: (cell.y - centre.value.y) / perPx };
  return (
    <div class="aim">
      <div
        ref={ref}
        class="atlas"
        role="application"
        aria-label={t('arrival.map')}
        tabIndex={0}
        onKeyDown={(e) => {
          if (!keys[e.key]) return;
          e.preventDefault();
          keys[e.key]!();
        }}
        onWheel={(e) => scale(e.deltaY < 0 ? 1 : -1)}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, moved: false };
        }}
        onPointerMove={(e) => {
          const from = drag.current;
          if (!from || (!from.moved && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6)) return;
          pan(from.x - e.clientX, from.y - e.clientY);
          drag.current = { x: e.clientX, y: e.clientY, moved: true };
        }}
        onPointerUp={(e) => {
          // A tap brings the place to the middle.
          const box = e.currentTarget.getBoundingClientRect();
          if (drag.current && !drag.current.moved) pan(e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2);
          drag.current = undefined;
        }}
        onPointerCancel={() => (drag.current = undefined)}
      >
        {tiles.map(({ key, ...picture }) => (
          <Picture key={key} {...picture} />
        ))}
        {lettering(tiles, (key) => names.value[key] ?? [], (name) => name[ctx.lang.value]).map(({ key, text, kind, x, y }) => (
          <span key={key} class={`atlas-name atlas-${kind}`} style={{ transform: `translate(${x}px, ${y}px) translate(-50%, -50%)` }}>
            {text}
          </span>
        ))}
        <i class="aim-cell" style={{ width: `${px}px`, height: `${px}px`, transform: `translate(${at.x}px, ${at.y}px)` }} />
      </div>
      <div class="aim-tools">
        <Button aria-label={t('atlas.closer')} disabled={zoom.value === ZOOM.max} onClick={() => scale(1)}>
          +
        </Button>
        <Button aria-label={t('atlas.farther')} disabled={zoom.value === ZOOM.min} onClick={() => scale(-1)}>
          −
        </Button>
      </div>
      <a class="osm" href={ATTRIBUTION.url} target="_blank" rel="noreferrer">
        {ATTRIBUTION.text}
      </a>
    </div>
  );
}
