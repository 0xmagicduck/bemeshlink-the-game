import { type Look, LOOKS } from '@bml/shared/rules/f-art/index';
import { signal } from '@preact/signals';
import type { ClientContext } from '../../core/api.ts';
import { Button, Crease } from '../../core/kit.tsx';
import { NOBODY } from './actors.ts';
import type { Dress } from './compose.ts';
import type { Way } from './figure.ts';
import type { Sheet } from './sheet.ts';
import './style.css';

const ICON = 'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM5 20v-2l3-3h8l3 3v2zM10 15l2 3 2-3';
/** What a choice changes, cut in the frame of a person. */
const [HEAD, CHEST, LEGS, WHOLE] = [[19, 15, 22, 22], [19, 32, 22, 22], [19, 40, 22, 22], [5, 6, 50, 58]] as const;
const PARTS = { body: CHEST, skin: HEAD, hair: HEAD, hairTint: HEAD, top: CHEST, bottom: LEGS } as const;
const TURN: readonly Way[] = ['down', 'right', 'up', 'left'];

/** One's own appearance: each choice is shown on oneself, and seen by the others at once. */
export function looksPanel(ctx: ClientContext, sheet: Sheet): void {
  const { t, state } = ctx;
  const chosen = signal<Look | undefined>(undefined);
  const turned = signal(0);
  const Person = ({ dress, way, cut }: { dress: Dress; way: Way; cut: readonly [number, number, number, number] }) => (
    <canvas key={`${JSON.stringify(dress)}${way}`} aria-hidden="true" ref={(c) => void (c && sheet.ready && sheet.paint(c, dress, way, cut))} />
  );
  const Looks = () => {
    const mine = state.me.value?.comps;
    const look = chosen.value ?? mine?.look ?? NOBODY;
    const gear = mine?.gear ?? [];
    return (
      <div class="looks">
        <div class="looks-me">
          <Person dress={{ look, gear, held: 0 }} way={TURN[turned.value]!} cut={WHOLE} />
          <Button onClick={() => void (turned.value = (turned.value + 1) % 4)}>{t('look.turn')}</Button>
        </div>
        <div>
          {gear.slice(0, 5).some((g) => g?.item) && <p class="looks-note">{t('look.hidden')}</p>}
          {(Object.keys(PARTS) as (keyof Look)[]).map((part) => (
            <Crease key={part}>
              <h3 id={`look-${part}`}>
                {t(`look.${part}`)} <b>{ctx.name(LOOKS[part][look[part]])}</b>
              </h3>
              <div class="looks-row" role="group" aria-labelledby={`look-${part}`}>
                {LOOKS[part].map((option, i) => (
                  <button
                    key={option.key}
                    type="button"
                    class="slot-cell"
                    aria-pressed={look[part] === i}
                    aria-label={ctx.name(option)}
                    onClick={() => {
                      chosen.value = { ...look, [part]: i };
                      ctx.send('look.set', { look: chosen.value });
                    }}
                  >
                    <Person dress={{ look: { ...look, [part]: i }, gear: [], held: 0 }} way="down" cut={PARTS[part]} />
                  </button>
                ))}
              </div>
            </Crease>
          ))}
        </div>
      </div>
    );
  };
  ctx.ui.panel({ id: 'looks', title: 'look.title', component: Looks, icon: ICON, order: 50, key: 'KeyP' });
}
export const LOOK_TEXTS = {
  fr: { 'look.title': 'Apparence', 'look.turn': 'Tourner', 'look.hidden': 'Ce que vous portez cache une partie de la tenue.', 'look.body': 'Carrure', 'look.skin': 'Peau', 'look.hair': 'Coiffure', 'look.hairTint': 'Couleur des cheveux', 'look.top': 'Haut', 'look.bottom': 'Bas' },
  en: { 'look.title': 'Appearance', 'look.turn': 'Turn', 'look.hidden': 'What you wear hides part of the outfit.', 'look.body': 'Build', 'look.skin': 'Skin', 'look.hair': 'Hair', 'look.hairTint': 'Hair colour', 'look.top': 'Top', 'look.bottom': 'Bottom' },
};
