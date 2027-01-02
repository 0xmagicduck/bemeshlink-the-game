import { content } from '@bml/content';
import { WATER } from '@bml/shared/rules/p-mines/index';
import { computed } from '@preact/signals';
import type { ClientFeature } from '../../core/api.ts';
import { handle } from './actions.ts';
import { mine } from './state.ts';
import './style.css';
import { texts } from './texts.ts';
import { draw } from './view.ts';

/** Oxygen of the air one breathes outside, in percent: what the lamp is compared with. */
const OPEN_AIR = 20.9;

/** Lot P: what one does, sees and breathes under the ground. */
export const feature: ClientFeature = {
  i18n: texts,
  setup(ctx) {
    const { t } = ctx;
    const m = mine(ctx);
    handle(m);
    draw(m);
    const figure = (n: number): string => n.toLocaleString(ctx.lang.value, { maximumFractionDigits: 1 });
    const safety = computed(() => m.carried().some((c) => c.key === 'safety-lamp'));
    /** The body first, in words. Figures take a lamp that measures. */
    const Breath = () => {
      if (m.level() >= 0) return null;
      const { oxygen, gas, water } = m.air.value;
      const feeling = m.feeling();
      const wet = water >= WATER.swim ? 'swim' : water >= WATER.slow ? 'slow' : water > 3 ? 'low' : undefined;
      return (
        <div class="mine-breath" role="status">
          {safety.value && (
            <p class="mine-lamp">
              <svg viewBox="0 0 12 20" aria-hidden="true" class={gas > 4 ? 'mine-flame mine-flame-gas' : 'mine-flame'}>
                <path d="M3 1h6v2H3zM1 17h10v2H1z" class="mine-brass" />
                <path d="M5 16V8h2v8zM4 16v-5h4v5z" style={{ transformOrigin: '50% 80%', transform: `scaleY(${0.35 + (oxygen / 100) * 0.95 + gas / 80})` }} />
              </svg>
              <span>
                {t('mines.lamp.read', { oxygen: figure((oxygen / 100) * OPEN_AIR) })}
                {gas > 0 && <b class="mine-bad">{t('mines.lamp.gas', { gas: figure(gas / 5) })}</b>}
              </span>
            </p>
          )}
          {!m.lamp() && <p>{t('mines.air.dark')}</p>}
          {feeling && <p class={feeling === 'heavy' ? undefined : 'mine-bad'}>{t(`mines.air.${feeling}`)}</p>}
          {wet && <p class={wet === 'swim' ? 'mine-bad' : undefined}>{t(`mines.water.${wet}`)}</p>}
        </div>
      );
    };
    ctx.ui.hud('topRight', { order: 30, component: Breath });
    /** The plate of a drill is painted in the world: here are its words, for whoever listens to the page. */
    ctx.ui.hud('topLeft', { order: 41, component: () => <p class="mine-plate" role="status">{m.plate.value}</p> });
    /** What the hammer, the auger or the detector said: a way, a depth, how much. Gone with the echo. */
    const Echo = () => {
      const heard = m.echo.value;
      if (!heard) return null;
      return (
        <div class="mine-echo" role="status">
          <h3>{t('mines.echo')}</h3>
          {heard.readings.length === 0 && <p>{t('mines.echo.none')}</p>}
          <ul>
            {heard.readings.map((r, n) => {
              const def = content.items.byId(r.ore);
              return (
                <li key={n}>
                  <canvas aria-hidden="true" ref={(c) => void (c && ctx.sprites.paint(c, `items.${def?.key}`))} />
                  <span>
                    <b>{ctx.name(def)}</b>
                    <small>{`${t(`mines.to.${Math.round(r.dir / 32) % 8}`)}, ${t(`mines.echo.${r.depth}`)}, ${t(`mines.rich.${r.richness}`)}`}</small>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      );
    };
    ctx.ui.hud('topLeft', { order: 40, component: Echo });
  },
};
