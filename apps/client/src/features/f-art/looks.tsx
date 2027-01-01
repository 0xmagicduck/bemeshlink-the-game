import { type Look, LOOKS } from '@bml/shared/rules/f-art/index';
import { signal } from '@preact/signals';
import type { ClientContext } from '../../core/api.ts';
import { Button, Crease } from '../../core/kit.tsx';
import { NOBODY } from './actors.ts';
import type { Dress } from './compose.ts';
import type { Way } from './figure.ts';
import type { Sheet } from './sheet.ts';
import './style.css';

/** What a choice changes, cut in the frame of a person. */
const [HEAD, CHEST, LEGS, WHOLE] = [[19, 15, 22, 22], [19, 32, 22, 22], [19, 40, 22, 22], [5, 6, 50, 58]] as const;
const PARTS = { body: CHEST, skin: HEAD, hair: HEAD, hairTint: HEAD, top: CHEST, bottom: LEGS } as const;
/** Heads that hide the colour of the hair, or have none. */
const [CAP, SHORT, BALD] = ['cap', 'short', 'bald'].map((key) => LOOKS.hair.findIndex((h) => h.key === key)) as [number, number, number];
/** Longer than an answer takes: after that, what the server holds is shown, whether it took the choice or not. */
const ANSWER_MS = 2000;
const TURN: readonly Way[] = ['down', 'right', 'up', 'left'];

/** One's own appearance: each choice is shown on oneself, and seen by the others at once. */
export function looksPanel(ctx: ClientContext, sheet: Sheet): void {
  const { t, state } = ctx;
  const chosen = signal<Look | undefined>(undefined);
  const turned = signal(0);
  let forget: ReturnType<typeof setTimeout>;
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
          {(Object.keys(PARTS) as (keyof Look)[]).filter((part) => part !== 'hairTint' || look.hair !== BALD).map((part) => (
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
                      clearTimeout(forget);
                      forget = setTimeout(() => (chosen.value = undefined), ANSWER_MS);
                    }}
                  >
                    <Person dress={{ look: { ...look, ...(part === 'hairTint' && look.hair === CAP && { hair: SHORT }), [part]: i }, gear: [], held: 0 }} way="down" cut={PARTS[part]} />
                  </button>
                ))}
              </div>
            </Crease>
          ))}
        </div>
      </div>
    );
  };
  // No icon, so no place in the bar: the bag leads here.
  ctx.ui.panel({ id: 'looks', title: 'look.title', component: Looks, order: 50, key: 'KeyP' });
}
export const LOOK_TEXTS = {
  fr: { 'look.title': 'Allure', 'look.turn': 'Tourner', 'look.hidden': 'Ce que vous portez cache une partie de la tenue.', 'look.body': 'Silhouette', 'look.skin': 'Peau', 'look.hair': 'Coiffure', 'look.hairTint': 'Couleur des cheveux', 'look.top': 'Haut', 'look.bottom': 'Bas' },
  en: { 'look.title': 'Looks', 'look.turn': 'Turn', 'look.hidden': 'What you wear hides part of the outfit.', 'look.body': 'Silhouette', 'look.skin': 'Skin', 'look.hair': 'Hair', 'look.hairTint': 'Hair colour', 'look.top': 'Top', 'look.bottom': 'Bottom' },
};
