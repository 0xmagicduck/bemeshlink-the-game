import type { RadioBand } from '@bml/shared';
import type { ClientFeature } from '../../core/api.ts';
import { Tabs } from '../../core/kit.tsx';
import { Network } from './chart.tsx';
import { Dial } from './dial.tsx';
import { Conversations, LastSignal, Said, Thread, ThreadTools, WayLine, read, wayText } from './messages.tsx';
import { createRadio, named } from './state.ts';
import { Book, Station } from './station.tsx';
import './style.css';
import * as i18n from './texts.ts';
import { wayOf } from './threads.ts';
import { drawWaves } from './waves-view.ts';

export const feature: ClientFeature = {
  i18n,
  setup(ctx) {
    const { t } = ctx;
    const r = createRadio(ctx);

    const Panel = () => {
      const node = r.node.value;
      if (!node) return <p>{t('radio.none')}</p>;
      const mesh = node.band === 'lora';
      const key = mesh ? r.open.value : 'air';
      // On voice, the air is the conversation.
      if (!mesh && r.open.value !== 'air') queueMicrotask(() => (r.open.value = 'air'));
      if (mesh && r.open.value === 'air') queueMicrotask(() => (r.open.value = undefined));
      const unreadOn = (lora: boolean): number => Object.entries(r.unread.value).reduce((n, [id, x]) => n + ((id === 'air') === lora ? 0 : x), 0);
      const unread = unreadOn(mesh);
      // What waits on the other kind of set: no tab of this one shows it.
      const elsewhere = unreadOn(!mesh);
      const talk = () =>
        key === undefined || (mesh && key === 'air') ? (
          <>
            <LastSignal r={r} />
            <Conversations r={r} />
          </>
        ) : (
          <>
            {mesh && (
              <div class="radio-head">
                <button type="button" class="radio-back" onClick={() => (r.open.value = undefined)}>{t('radio.back')}</button>
                <h3>{r.titleOf(key)}</h3>
              </div>
            )}
            <LastSignal r={r} />
            <Thread r={r} id={key} />
            {mesh && <ThreadTools r={r} id={key} />}
          </>
        );
      return (
        <>
          {r.nodes.value.length > 1 && (
            <label class="radio-sets">
              <span>{t('radio.sets')}</span>
              <select value={node.id} onChange={(e) => (r.chosen.value = Number(e.currentTarget.value))}>
                {r.nodes.value.map((n) => <option key={n.id} value={n.id}>{`${r.nameOf(n)}${elsewhere && (n.band === 'lora') !== mesh ? ` (${elsewhere})` : ''}`}</option>)}
              </select>
              {elsewhere > 0 && <b class="radio-unread" aria-label={t('radio.unread', { n: elsewhere })}>{elsewhere}</b>}
            </label>
          )}
          <Tabs
            label={t('radio.title')}
            value={r.tab}
            tabs={[
              { id: 'talk', title: `${t(mesh ? 'radio.tab.messages' : 'radio.tab.air')}${unread ? ` (${unread})` : ''}`, content: talk },
              ...(r.nodes.value.some((n) => n.band === 'lora') || r.has('direction-finder') ? [{ id: 'net', title: t('radio.tab.network'), content: () => <Network r={r} /> }] : []),
              { id: 'book', title: t('radio.tab.book'), content: () => <Book r={r} /> },
              { id: 'set', title: t('radio.tab.set'), content: () => <Station key={node.id} r={r} /> },
            ]}
          />
        </>
      );
    };
    ctx.ui.panel({ id: 'radio', title: 'radio.title', component: Panel, order: 20, key: 'KeyR', needs: 'dial' });

    const Ruler = () => {
      const node = r.node.value;
      if (!node) return null;
      const range: Record<RadioBand, readonly [number, number]> = { crystal: [150, 1600], vhf: [144_000, 146_000], hf: [3500, 14_350], lora: [869_400, 869_650] };
      const toggle = (): void => (ctx.ui.opened.value === 'radio' ? ctx.ui.close() : ctx.ui.open('radio'));
      const state = !node.on ? t('dial.off') : node.band === 'crystal' ? '' : t('dial.battery', { n: node.battery });
      return <Dial ctx={ctx} band={node.band} freq={node.freq} range={r.defOf(node)?.radio.freq ?? range[node.band]} peaks={r.peaks} state={state} onOpen={toggle} onTune={(freq) => ctx.send('radio.tune', { node: node.id, band: node.band, freq })} />;
    };
    ctx.ui.hud('dock', { order: 10, component: Ruler, needs: 'dial' });

    // For those who keep the set closed: the way of his last message, and the last thing heard.
    const Glance = () => {
      void r.beat.value;
      const closed = ctx.ui.opened.value !== 'radio';
      // The conversation he reads announces itself. The others are announced here, and only shown when the panel is closed.
      const f = r.followed.value && r.followed.value.thread !== r.reading.value ? r.followed.value : undefined;
      const mine = f && performance.now() < f.until ? r.threads.value[f.thread]?.find((l) => l.ref === f.ref) : undefined;
      const [key] = Object.entries(r.unread.value).findLast(([, n]) => n > 0) ?? [];
      const latest = key === undefined ? undefined : r.threads.value[key]?.findLast((l) => l.from ?? l.signal);
      const show = (thread: string): void => {
        // A voice is read on a set that talks, a message on the mesh.
        const fits = (n: { band: RadioBand }): boolean => (n.band === 'lora') === (thread !== 'air');
        const other = r.node.value && !fits(r.node.value) && r.nodes.value.find(fits);
        if (other) r.chosen.value = other.id;
        r.open.value = thread;
        r.tab.value = 'talk';
        ctx.ui.open('radio');
      };
      const end = mine && ['delivered', 'failed'].includes(wayOf(mine.steps).state) ? wayText(r, mine, f!.thread) : '';
      return (
        <div class="radio-glance">
          {/* Both regions stay: one that appears with its text is not read. */}
          <p class="radio-live" aria-live="polite">{end}</p>
          {closed && mine && (
            <button type="button" class="radio-heard" onClick={() => show(f!.thread)}>
              <b>{t('radio.sentTo', { name: r.titleOf(f!.thread) })}</b>
              <WayLine r={r} line={mine} id={f!.thread} />
            </button>
          )}
          <div class={closed ? '' : 'radio-live'} aria-live="polite">
            {latest && (
              <button type="button" class="radio-heard" tabIndex={closed ? 0 : -1} onClick={() => show(key!)}>
                <b>{latest.from ? named(t, latest.from) : t('radio.station')}</b>
                <Said r={r} text={read(r, latest)} />
              </button>
            )}
          </div>
        </div>
      );
    };
    ctx.ui.hud('topLeft', { order: 50, component: Glance });
    drawWaves(r);
  },
};
