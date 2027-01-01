import { content } from '@bml/content';
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { Button, Crease, Empty, Field, Progress } from '../../core/kit.tsx';
import { withUnit } from './dial.tsx';
import { type Radio, strength } from './state.ts';

/** dBm as a radio amateur would say it. */
const watts = (dbm: number, lang: string): string => {
  const mw = 10 ** (dbm / 10);
  return mw < 1000 ? `${Math.round(mw)} mW` : `${(mw / 1000).toLocaleString(lang, { maximumFractionDigits: mw < 10_000 ? 1 : 0 })} W`;
};

/** The set itself: what it is doing, and how it is adjusted. */
export function Station({ r }: { r: Radio }) {
  const { ctx } = r;
  const { t, send } = ctx;
  const node = r.node.value!;
  const def = r.defOf(node);
  const heard = r.signals.value.get(node.id);
  const lang = ctx.lang.value;
  const power = useSignal(node.txPower);
  const aim = useSignal(node.azimuth);
  const callsign = useSignal(node.callsign);
  useEffect(() => {
    [power.value, aim.value, callsign.value] = [node.txPower, node.azimuth, node.callsign];
  }, [node.id, node.txPower, node.azimuth, node.callsign]);
  const radio = def?.radio;
  const most = radio?.canTransmit ? radio.txPower : node.txPower;
  const allowance = radio?.dutyCycle ? radio.dutyCycle * 100 : 0;
  const side = aim.value === 0 ? t('radio.set.unaimed') : t('radio.set.aim', { side: t(`radio.side.${Math.round(aim.value / 32) % 8}`) });
  const turns = Boolean(radio?.beam) || r.has('direction-finder') || node.height > 4;
  const apply = (relay = node.relay): void => send('radio.configure', { node: node.id, callsign: callsign.value.trim() || node.callsign, txPower: power.value, ...(aim.value && { azimuth: aim.value }), relay });
  const storm = r.storm.value;
  return (
    <>
      <div class="radio-choice">
        <Button aria-pressed={node.on} onClick={() => send('radio.power', { node: node.id, on: !node.on })}>{t(node.on ? 'radio.set.off' : 'radio.set.on')}</Button>
        <Button aria-pressed={!node.listening} disabled={!node.on} onClick={() => send('radio.listen', { node: node.id, on: !node.listening })}>{t(node.listening ? 'radio.set.mute' : 'radio.set.unmute')}</Button>
        {(node.jamming || (r.has('jammer') && node.role === 'handheld' && def && 'tags' in def && def.tags?.includes('jammer'))) && <Button tone="danger" disabled={!node.on} onClick={() => send('radio.jam', { node: node.id, on: !node.jamming })}>{t(node.jamming ? 'radio.set.calm' : 'radio.set.jam')}</Button>}
      </div>
      {node.band !== 'crystal' && <Progress label={t('radio.set.battery')} value={node.battery} max={100} low={node.battery < 20} reading={node.battery === 0 ? t('radio.set.flat') : `${node.battery} %`} />}
      {allowance > 0 && node.txPower > 0 && <Progress label={t('radio.set.airtime')} value={Math.max(allowance - node.duty, 0)} max={allowance} low={node.duty > allowance * 0.8} reading={t('radio.set.minutes', { n: ((Math.max(allowance - node.duty, 0) * 0.36) / 60).toLocaleString(lang, { maximumFractionDigits: 1 }) })} />}
      <dl class="radio-facts">
        <div><dt>{t('dial.frequency')}</dt><dd>{withUnit(node.freq, lang)}</dd></div>
        <div><dt>{t('radio.set.antenna')}</dt><dd>{t('radio.set.height', { n: node.height })}</dd></div>
        <div><dt>{t('radio.set.air')}</dt><dd>{t(heard?.jammed ? 'radio.air.jammed' : heard?.signal ? 'radio.air.signal' : 'radio.air.free')}</dd></div>
        {storm && node.band === 'hf' && <div><dt>{t('radio.set.sun')}</dt><dd>{t(storm.storm > 160 ? 'radio.sun.blackout' : storm.storm > 40 ? 'radio.sun.storm' : 'radio.sun.calm')}</dd></div>}
      </dl>
      <Crease>
        <form
          class="radio-form"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          <Field label={t('radio.set.callsign')} hint={t(r.ctx.state.entities.has(node.id) ? 'radio.set.stationHint' : 'radio.set.callsignHint')}>
            <input value={callsign.value} maxLength={24} autoComplete="off" onInput={(e) => (callsign.value = e.currentTarget.value)} />
          </Field>
          {node.txPower > 0 && (
            <Field label={t('radio.set.power', { watts: watts(power.value, lang) })} hint={t('radio.set.powerHint')}>
              <input type="range" min={Math.min(5, most)} max={most} value={power.value} aria-valuetext={watts(power.value, lang)} onInput={(e) => (power.value = e.currentTarget.valueAsNumber)} />
            </Field>
          )}
          {turns && (
            <Field label={side} hint={t('radio.set.aimHint')}>
              <input type="range" min={1} max={255} step={4} value={aim.value} aria-valuetext={side} onInput={(e) => (aim.value = e.currentTarget.valueAsNumber)} />
            </Field>
          )}
          <Button type="submit">{t('radio.set.apply')}</Button>
        </form>
      </Crease>
      {node.role === 'repeater' && (
        <div class="radio-plan">
          <p>{t(node.relay ? 'radio.set.relaying' : 'radio.set.notRelaying')}</p>
          <Button onClick={() => apply(!node.relay)}>{t(node.relay ? 'radio.set.relayOff' : 'radio.set.relayOn')}</Button>
        </div>
      )}
      {node.role === 'room' && (
        <form
          class="radio-form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget.elements;
            send('radio.room.configure', { room: node.id, password: (f.namedItem('password') as HTMLInputElement).value, guests: (f.namedItem('guests') as HTMLInputElement).checked });
          }}
        >
          <Field label={t('radio.room.newPassword')} hint={t('radio.room.newHint')}>
            <input name="password" type="password" maxLength={32} autoComplete="new-password" />
          </Field>
          <label class="radio-check"><input type="checkbox" name="guests" /> {t('radio.room.guests')}</label>
          <Button type="submit">{t('radio.room.apply')}</Button>
        </form>
      )}
    </>
  );
}

/** People, not loot: a card for each person heard and answered. */
export function Book({ r }: { r: Radio }) {
  const { ctx } = r;
  const { t } = ctx;
  const { cards, more } = r.cards.value;
  useEffect(() => ctx.send('radio.cards', {}), []);
  if (!cards.length) return <Empty title={t('radio.book.empty')} text={t('radio.book.hint')} />;
  return (
    <>
      <ul class="cards" aria-label={t('radio.book')}>
        {cards.map((c) => {
          const item = content.items.byId(c.equipment);
          const def = item ?? content.structures.byId(c.equipment);
          return (
            <li key={c.id} class="card">
              <canvas class="card-set" aria-hidden="true" ref={(el) => void (el && def && ctx.sprites.paint(el, `${item ? 'items' : 'structures'}.${def.key}`))} />
              <b>{c.callsign}</b>
              <span>{t(`radio.distance.${c.distance}`)}</span>
              <small>{t('radio.book.line', { set: ctx.name(def), quality: t(`radio.quality.${strength(c.signal.snr)}`) })}</small>
            </li>
          );
        })}
      </ul>
      {more && <Button onClick={() => ctx.send('radio.cards', { before: cards.at(-1)!.id })}>{t('radio.book.more')}</Button>}
    </>
  );
}

