import type { Signal } from '@preact/signals';
import type { ClientContext } from '../../core/api.ts';
import { Button, Crease, Field } from '../../core/kit.tsx';
import type { SoundBus } from '../../core/sound.ts';

/** From what carries the game to what one would miss least, and what lets each be judged while the thumb is on it. */
const ROWS: readonly (readonly [bus: SoundBus, sample: string])[] = [
  ['radio', 'radio.receive'],
  ['effects', 'gather.hit'],
  ['ambience', 'life.blackbird'],
  ['music', 'music.call'],
  ['interface', 'ui.press'],
];

/** For the key: a letter that is written is not an order. */
export const typing = (target: EventTarget | null): boolean => target instanceof Element && target.matches('input, textarea, select');

/** Shown over the full screens only: nobody may be held by a music he cannot stop. */
export const Mute = ({ ctx: { t, sound } }: { ctx: ClientContext }) => {
  const { muted } = sound.volumes.value;
  return (
    <Button tone="quiet" class="sound-quick" aria-keyshortcuts="N" onClick={() => (sound.volumes.value = { ...sound.volumes.peek(), muted: !muted })}>
      {t(muted ? 'sound.back' : 'sound.cut')}
    </Button>
  );
};

export function SoundPanel({ ctx, captions }: { ctx: ClientContext; captions: Signal<boolean> }) {
  const { t, sound } = ctx;
  const volumes = sound.volumes.value;
  return (
    <div class="sound-form">
      <label class="sound-check">
        <input type="checkbox" checked={volumes.muted} onChange={(e) => (sound.volumes.value = { ...volumes, muted: e.currentTarget.checked })} />
        {t('sound.mute')}
      </label>
      {ROWS.map(([bus, sample]) => {
        const said = t('sound.percent', { n: Math.round(volumes[bus] * 100) });
        return (
          <div key={bus} class="sound-row">
            <Field label={t(`sound.bus.${bus}`)} hint={t(`sound.bus.${bus}.hint`)}>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={volumes[bus] * 100}
                style={{ '--set': `${volumes[bus] * 100}%` }}
                aria-valuetext={said}
                onInput={(e) => (sound.volumes.value = { ...sound.volumes.peek(), [bus]: Number(e.currentTarget.value) / 100 })}
                onChange={() => sound.cue(sample, { material: 'tree', signal: 0.8 })}
              />
            </Field>
            <output aria-hidden="true">{said}</output>
          </div>
        );
      })}
      <Crease>
        <label class="sound-check">
          <input type="checkbox" checked={captions.value} aria-describedby="sound-captions" onChange={(e) => (captions.value = e.currentTarget.checked)} />
          {t('sound.captions')}
        </label>
        <p id="sound-captions" class="sound-hint">{t('sound.captions.hint')}</p>
      </Crease>
    </div>
  );
}
