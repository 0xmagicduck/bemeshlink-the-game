import { ZONE_TILES, clampY, wrapX } from '@bml/shared';
import { useSignal } from '@preact/signals';
import type { ClientFeature } from '../../core/api.ts';
import { Button } from '../../core/kit.tsx';
import { ATTRIBUTION, MAX_ZOOM, MIN_ZOOM, tilesAround } from './atlas.ts';
import { drawing } from './sprites.ts';
import './style.css';

const ATLAS_ICON = 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14';
const STEP_PX = 120;

/** Drawings of the ground, and the printed atlas: the overview map, for whoever owns one. */
export const feature: ClientFeature = {
  i18n: {
    fr: { 'atlas.title': 'Atlas', 'atlas.map': 'Carte du pays. Les flèches la déplacent, plus et moins changent l’échelle.', 'atlas.closer': 'Plus près', 'atlas.farther': 'Plus loin', 'atlas.here': 'Revenir ici', 'atlas.old': 'Imprimé avant le Silence.' },
    en: { 'atlas.title': 'Atlas', 'atlas.map': 'Map of the country. Arrow keys move it, plus and minus change the scale.', 'atlas.closer': 'Closer', 'atlas.farther': 'Farther', 'atlas.here': 'Back to here', 'atlas.old': 'Printed before the Silence.' },
  },
  setup(ctx) {
    const { t } = ctx;
    ctx.sprites.provide(drawing);

    const Attribution = () => (
      <a class="osm" href={ATTRIBUTION.url} target="_blank" rel="noreferrer">
        {ATTRIBUTION.text}
      </a>
    );

    /** The reader finds his cell, not his tile: an atlas has no needle. */
    const here = () => {
      const pos = ctx.state.me.peek()?.comps.pos ?? { x: 0, y: 0 };
      return { x: (Math.floor(pos.x / ZONE_TILES) + 0.5) * ZONE_TILES, y: (Math.floor(pos.y / ZONE_TILES) + 0.5) * ZONE_TILES };
    };
    const Atlas = () => {
      const centre = useSignal(here());
      const zoom = useSignal(11);
      const drag = useSignal<{ x: number; y: number } | undefined>(undefined);
      const pan = (dx: number, dy: number): void => {
        const tiles = 2 ** (23 - zoom.value) / 256;
        centre.value = { x: wrapX(centre.value.x + dx * tiles), y: clampY(centre.value.y + dy * tiles) };
      };
      const scale = (by: number): void => void (zoom.value = Math.min(Math.max(zoom.value + by, MIN_ZOOM), MAX_ZOOM));
      const keys: Record<string, () => void> = { ArrowLeft: () => pan(-STEP_PX, 0), ArrowRight: () => pan(STEP_PX, 0), ArrowUp: () => pan(0, -STEP_PX), ArrowDown: () => pan(0, STEP_PX), '+': () => scale(1), '-': () => scale(-1) };
      return (
        <>
          <div
            class="atlas"
            role="application"
            aria-label={t('atlas.map')}
            tabIndex={0}
            onKeyDown={(e) => {
              if (!keys[e.key]) return;
              e.preventDefault();
              // The avatar must not walk while one reads.
              e.stopPropagation();
              keys[e.key]!();
            }}
            onWheel={(e) => scale(e.deltaY < 0 ? 1 : -1)}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.value = { x: e.clientX, y: e.clientY };
            }}
            onPointerMove={(e) => {
              if (!drag.value) return;
              pan(drag.value.x - e.clientX, drag.value.y - e.clientY);
              drag.value = { x: e.clientX, y: e.clientY };
            }}
            onPointerUp={() => (drag.value = undefined)}
            onPointerCancel={() => (drag.value = undefined)}
          >
            {tilesAround(centre.value, zoom.value).map(({ key, src, x, y }) => (
              <img key={key} src={src} alt="" draggable={false} width={256} height={256} style={{ transform: `translate(${x}px, ${y}px)` }} />
            ))}
          </div>
          <div class="atlas-tools">
            <Button aria-label={t('atlas.farther')} onClick={() => scale(-1)} disabled={zoom.value === MIN_ZOOM}>
              −
            </Button>
            <Button aria-label={t('atlas.closer')} onClick={() => scale(1)} disabled={zoom.value === MAX_ZOOM}>
              +
            </Button>
            <Button onClick={() => (centre.value = here())}>{t('atlas.here')}</Button>
          </div>
          <p class="atlas-note">
            {t('atlas.old')} <Attribution />
          </p>
        </>
      );
    };
    ctx.ui.panel({ id: 'atlas', title: 'atlas.title', component: Atlas, icon: ATLAS_ICON, order: 40, key: 'KeyM', needs: 'sheets' });
    // The ground itself comes from there: credited on the screen, atlas or not.
    ctx.ui.hud('topLeft', { order: 900, component: Attribution });
  },
};
