import { content } from '@bml/content';
import type { RadioDef, Pos } from '@bml/shared';
import { hearVoice, linkBudget } from '@bml/shared/rules/d-radio/index';
import type { Player, ServerModule } from '../../core/api.ts';

declare module '@bml/shared/registry' {
  interface RadioMethods {
    /** A receiver worn by a player: where it is and what it listens to. Repeated while it is on. */
    listen: [Receiver, void];
    transmit: [Receiver & { ref: number; callsign: string; text: string; txPower: number }, void];
  }
}
type Receiver = { player: number; pos: Pos; freq: number; sensitivity: number; gain: number };

const CALLING_FREQ = 145_000;
/** The public channel everybody has. */
const PUBLIC_CHANNEL = 1;
const HANDHELD_HEIGHT = 1.5;
const LISTEN_MS = 2000;
const EXPIRY_MS = 15_000;
const clamp = (v: number, min: number, max: number): number => Math.round(Math.min(Math.max(v, min), max));

const notBuilt = (): never => {
  throw new Error('built by lot D');
};

/**
 * Provisional path through a global service: a handheld transmits, every receiver on the same frequency gets the
 * message if the link budget allows it. Lot D replaces this module, and implements the methods that other lots call.
 */
export const module: ServerModule = {
  setup(ctx) {
    const carried = (p: Player, transmitter: boolean): RadioDef | undefined => {
      for (const c of p.containers) {
        for (const s of c.slots) {
          const radio = s && content.items.byId(s.item)?.radio;
          if (radio && (radio.canTransmit || !transmitter)) return radio;
        }
      }
      return undefined;
    };
    const tuning = (p: Player): { freq: number } => ctx.data(p, () => ({ freq: CALLING_FREQ }));
    const receiver = (p: Player, radio: RadioDef): Receiver => ({ player: p.id, pos: p.pos, freq: tuning(p).freq, sensitivity: radio.sensitivity, gain: radio.gain });

    /** What each client was last told about its radio. */
    const shown = new Map<number, string>();
    const showNode = (p: Player): void => {
      const radio = carried(p, true) ?? carried(p, false);
      const nodes = radio
        ? [{ id: p.id, role: radio.role, callsign: p.name, band: radio.band, freq: tuning(p).freq, on: true, relay: false, txPower: radio.txPower, azimuth: 0, height: 2, battery: 100, duty: 0, listening: true, jamming: false }]
        : [];
      const key = JSON.stringify(nodes);
      if (shown.get(p.id) === key) return;
      shown.set(p.id, key);
      ctx.send(p.id, 'radio.nodes', { nodes });
      ctx.send(p.id, 'radio.channels', { list: [{ id: PUBLIC_CHANNEL, name: 'Public', kind: 'public' }] });
    };

    const sentAt = new Map<number, number>();
    ctx.system(900, () => {
      const now = performance.now();
      for (const p of ctx.players.list()) {
        // Nobody at the set: it must not count as an ear.
        if (!p.online && sentAt.delete(p.id)) ctx.service('radio').cast('forget', { player: p.id });
        if (!p.online || now - (sentAt.get(p.id) ?? -LISTEN_MS) < LISTEN_MS) continue;
        sentAt.set(p.id, now);
        const radio = carried(p, false);
        showNode(p);
        if (radio) ctx.service('radio').cast('listen', receiver(p, radio));
      }
      for (const id of sentAt.keys()) if (!ctx.players.get(id)) for (const m of [sentAt, shown]) m.delete(id);
    });
    ctx.events.on('player.connected', ({ player }) => {
      const p = ctx.players.get(player);
      shown.delete(player);
      if (p) showNode(p);
    });
    ctx.intent('radio.tune', (p, { band, freq }) => {
      const radio = carried(p, false);
      if (!radio || radio.band !== band || freq < radio.freq[0] || freq > radio.freq[1]) return ctx.toast(p.id, 'warning', 'radio.cannotTune');
      tuning(p).freq = freq;
      ctx.touch(p);
      sentAt.delete(p.id);
      showNode(p);
    });
    ctx.intent('radio.send', (p, { ref, to, text }) => {
      const radio = carried(p, true);
      if (!radio) return ctx.toast(p.id, 'warning', 'radio.noTransmitter');
      if (to.t !== 'channel' || to.channel !== PUBLIC_CHANNEL) return ctx.toast(p.id, 'warning', 'radio.unknownChannel');
      const clean = ctx.cleanText(text);
      if (clean) ctx.service('radio').cast('transmit', { ...receiver(p, radio), ref, callsign: p.name, text: clean, txPower: radio.txPower });
    });

    ctx.onEffect('radio.fact', ({ id: player }, fact) => {
      if ('received' in fact) ctx.events.emit('radio.received', { player, ...fact.received });
      else ctx.events.emit('radio.delivered', { player, ...fact.delivered });
    });
    const receivers = new Map<number, Receiver & { at: number }>();
    ctx.defineService('radio', {
      start() {},
      stop: () => receivers.clear(),
      methods: {
        'node.set': notBuilt,
        'node.remove': notBuilt,
        'node.power': notBuilt,
        linked: notBuilt,
        person: notBuilt,
        'beacon.say': notBuilt,
        'payload.send': notBuilt,
        'channel.set': notBuilt,
        'channel.remove': notBuilt,
        'notice.send': notBuilt,
        'cable.set': notBuilt,
        'cable.remove': notBuilt,
        forget: ({ player }) => void receivers.delete(player),
        listen: (r) => void receivers.set(r.player, { ...r, at: performance.now() }),
        transmit(tx) {
          const now = ctx.clock.now();
          const id = ctx.newId();
          ctx.send(tx.player, 'radio.progress', { ref: tx.ref, hop: 0, at: now, result: 'sent' });
          let heard = 0;
          for (const [player, rx] of receivers) {
            if (performance.now() - rx.at > EXPIRY_MS) receivers.delete(player);
            else if (player !== tx.player && rx.freq === tx.freq && !ctx.allowed('hear', player, tx.player)) {
              const link = linkBudget({ from: { pos: tx.pos, height: HANDHELD_HEIGHT, gain: tx.gain, txPower: tx.txPower }, to: { pos: rx.pos, height: HANDHELD_HEIGHT, gain: rx.gain, sensitivity: rx.sensitivity }, freq: tx.freq, now });
              if (!link.ok) continue;
              heard++;
              ctx.effect(player, 'radio.fact', { received: { kind: 'voice', freq: tx.freq } });
              ctx.send(player, 'radio.message', { id, at: now, node: player, from: tx.callsign, to: { t: 'channel', channel: PUBLIC_CHANNEL }, text: hearVoice(tx.text, link.snr, () => ctx.rng.next()), signal: { snr: clamp(link.snr, -128, 127), rssi: clamp(link.rssi, -32_768, 32_767) }, hops: 0 });
            }
          }
          if (heard) ctx.effect(tx.player, 'radio.fact', { delivered: { hops: 1 } });
          ctx.send(tx.player, 'radio.progress', { ref: tx.ref, hop: 1, at: ctx.clock.now(), ...(heard ? { result: 'delivered' } : { result: 'failed', why: 'nobody' }) });
        },
      },
    });
  },
};
