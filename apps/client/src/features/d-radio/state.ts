import { content } from '@bml/content';
import { RADIO_PARTS } from '@bml/content/e-content/radio';
import type { HopFailure, ItemDef, RadioDef, ServerMessages, StructureDef } from '@bml/shared';
import { type Signal, computed, effect, signal } from '@preact/signals';
import type { ClientContext } from '../../core/api.ts';
import { clockText } from '../../core/time.ts';
import { type Peak, alive } from './dial.tsx';
import type { Plan } from './site.ts';
import { type Line, type Target, type Threads, addLine, addStep, restore, save, threadOf } from './threads.ts';

export type NodeView = ServerMessages['radio.nodes']['nodes'][number];
export type Channel = ServerMessages['radio.channels']['list'][number];
export type Contact = ServerMessages['radio.contacts']['list'][number];
export type Bearing = ServerMessages['radio.bearing'];
type Def = (ItemDef | StructureDef) & { radio: RadioDef };
export type Radio = ReturnType<typeof createRadio>;

/** 0 to 1, from the noise floor to a perfect copy. */
export const quality = (snr: number): number => Math.min(Math.max((snr + 10) / 40, 0), 1);
export const strength = (snr: number): 'good' | 'fair' | 'weak' => (snr >= 12 ? 'good' : snr >= 0 ? 'fair' : 'weak');
/** What to do about it is told with the reason. */
export const why = (w: HopFailure | undefined): string => `radio.why.${w ?? 'nobody'}`;

/** All the radio of a player, as this client knows it. */
export function createRadio(ctx: ClientContext) {
  const nodes = signal<NodeView[]>([]);
  const channels = signal<Channel[]>([]);
  const contacts = signal<Contact[]>([]);
  const map = signal<ServerMessages['radio.map']>({ repeaters: [], links: [] });
  const cards = signal<ServerMessages['radio.cards']>({ cards: [], more: false });
  const storm = signal<ServerMessages['radio.weather'] | undefined>(undefined);
  const signals = signal<ReadonlyMap<number, ServerMessages['radio.signal']>>(new Map());
  const bearings = signal<Bearing[]>([]);
  const plan = signal<(Plan & { from: { x: number; y: number } }) | undefined>(undefined);
  const threads = signal<Threads>({});
  /** By conversation. */
  const unread = signal<Record<string, number>>({});
  const peaks = signal<Peak[]>([]);
  const chosen = signal<number | undefined>(undefined);
  /** Conversation on the screen; none is the list. */
  const open = signal<string | undefined>(undefined);
  /** The last message he sent: the one the map follows. */
  const followed = signal<{ ref: number; thread: string; until: number } | undefined>(undefined);
  /** Mean loss of the land around him, chunk by chunk. */
  const land = new Map<number, number>();
  let ref = Date.now() % 1_000_000;
  let player = 0;

  const node = computed(() => nodes.value.find((n) => n.id === chosen.value) ?? nodes.value.find((n) => n.txPower > 0 && n.on) ?? nodes.value.find((n) => n.on) ?? nodes.value[0]);
  const carried = computed(() => [...ctx.state.containers.value.values()].filter((c) => c.entity === undefined || c.entity === ctx.state.me.value?.id).flatMap((c) => c.slots).flatMap((s) => (s && content.items.byId(s.item)) ?? []));
  /** The object behind a node. Its view does not say: those he carries come in the order of the catalogue. */
  const defOf = (n: NodeView): Def | undefined => {
    const builtOf = (x: NodeView): StructureDef | undefined => content.structures.byId(ctx.state.entities.get(x.id)?.def ?? -1);
    const built = builtOf(n);
    if (built?.radio) return built as Def;
    const alike = nodes.value.filter((x) => x.band === n.band && x.role === n.role && x.txPower > 0 === n.txPower > 0 && !builtOf(x)?.radio).indexOf(n);
    return [...new Set(carried.value)].filter((d) => d.radio?.band === n.band && d.radio.role === n.role && d.radio.canTransmit === n.txPower > 0).toSorted((a, b) => a.id - b.id)[alike] as Def | undefined;
  };
  const nameOf = (n: NodeView): string => {
    const def = defOf(n);
    return def ? ctx.name(def) : ctx.t(`radio.role.${n.role}`);
  };
  const has = (tag: string): boolean => carried.value.some((d) => d.tags?.includes(tag) || (tag === 'direction-finder' && Boolean((RADIO_PARTS[d.key] as { beam?: number } | undefined)?.beam)));

  const peak = (freq: number, snr: number): void => void (peaks.value = [...alive(peaks.value).filter((p) => p.freq !== freq), { freq, quality: quality(snr), at: performance.now() }]);
  const add = (key: string, line: Line): void => {
    threads.value = addLine(threads.value, key, line);
    save(player, threads.value);
  };
  const arrive = (key: string, line: Line, snr: number): void => {
    const before = threads.value;
    add(key, line);
    if (threads.value === before) return;
    if (ctx.ui.opened.peek() !== 'radio' || open.peek() !== key) unread.value = { ...unread.value, [key]: (unread.value[key] ?? 0) + 1 };
    ctx.sound.cue('radio.receive', { signal: quality(snr) });
    ctx.sound.describe({ radioContact: true });
    setTimeout(() => ctx.sound.describe({ radioContact: false }), 30_000);
  };

  ctx.on('welcome', (m) => {
    if (player === m.player) return;
    player = m.player;
    threads.value = restore(player);
    for (const s of [nodes, contacts, bearings, peaks] as Signal<unknown[]>[]) s.value = [];
    plan.value = undefined;
  });
  ctx.on('chunk', (m) => {
    land.set(m.chunk, content.biomes.byId(m.biome)?.radioLoss ?? 0);
    if (land.size > 400) land.delete(land.keys().next().value!);
  });
  ctx.on('radio.nodes', (m) => (nodes.value = m.nodes));
  ctx.on('radio.channels', (m) => (channels.value = m.list));
  ctx.on('radio.contacts', (m) => (contacts.value = m.list));
  ctx.on('radio.map', (m) => (map.value = m));
  ctx.on('radio.weather', (m) => (storm.value = m));
  ctx.on('radio.signal', (m) => (signals.value = new Map(signals.value).set(m.node, m)));
  ctx.on('radio.cards', (m) => (cards.value = { more: m.more, cards: [...cards.value.cards.filter((c) => !m.cards.some((x) => x.id === c.id)), ...m.cards].toSorted((a, b) => b.id - a.id) }));
  ctx.on('radio.card', (m) => {
    cards.value = { ...cards.value, cards: [m, ...cards.value.cards] };
    ctx.ui.toast('success', 'radio.card.new', { name: m.callsign });
  });
  ctx.on('radio.bearing', (m) => {
    bearings.value = [...bearings.value.filter((b) => b.heard !== m.heard), m].slice(-8);
    ctx.ui.toast('info', m.spread >= 128 ? 'radio.bearing.all' : 'radio.bearing.taken', { side: ctx.t(`radio.side.${Math.round(m.dir / 32) % 8}`) });
  });
  ctx.on('radio.heard', (m) => {
    peak(m.freq, m.signal.snr);
    last.set(m.freq, m.id);
    // A voice also comes as a message, with its name: here, what has none.
    if (m.text) arrive('air', { id: m.id, at: m.at, text: m.text, signal: m.signal, heard: m.id }, m.signal.snr);
    else if (m.kind === 'jam') ctx.ui.toast('warning', 'radio.jammed');
  });
  /** Last signal heard on each frequency: what a bearing is taken on. */
  const last = new Map<number, number>();
  ctx.on('radio.message', (m) => {
    const here = nodes.value.find((n) => n.id === m.node);
    if (here) peak(here.freq, m.signal.snr);
    const heardAs = here && last.get(here.freq);
    arrive(threadOf(m.to), { id: m.id, at: m.at, from: m.from, text: m.text, signal: m.signal, hops: m.hops, ...(heardAs !== undefined && { heard: heardAs }) }, m.signal.snr);
  });
  ctx.on('radio.room', (m) => {
    const key = `r:${m.room}`;
    const mine = new Set(nodes.value.map((n) => n.callsign));
    threads.value = { ...threads.value, [key]: threads.value[key] ?? [] };
    for (const post of m.messages) {
      // What he wrote himself comes back from the room: the copy of the room replaces his.
      if (mine.has(post.from)) threads.value = { ...threads.value, [key]: threads.value[key]!.filter((l) => l.from !== undefined || !l.text.some((p) => p.t === 'said' && p.v === post.text)) };
      arrive(key, { id: post.id, at: post.at, from: post.from, text: [{ t: 'said', v: post.text }] }, 20);
    }
  });
  ctx.on('radio.progress', (m) => {
    threads.value = addStep(threads.value, m);
    save(player, threads.value);
    if (followed.value?.ref === m.ref) followed.value = { ...followed.value, until: performance.now() + 9000 };
    ctx.sound.cue(`radio.${m.result}`, { variant: m.hop });
    if (m.cell !== undefined) ctx.send('radio.map', {});
  });
  // Looking at a conversation is reading it.
  effect(() => {
    const key = open.value;
    if (ctx.ui.opened.value === 'radio' && key && unread.value[key]) unread.value = { ...unread.value, [key]: 0 };
  });

  const send = (to: Target, text: string): void => {
    const n = node.peek();
    if (!n) return;
    ref++;
    const key = threadOf(to);
    add(key, { id: -ref, ref, at: ctx.state.now(), text: [{ t: 'said', v: text }], steps: [] });
    followed.value = { ref, thread: key, until: performance.now() + 15_000 };
    ctx.send('radio.send', { node: n.id, ref, to, text });
  };
  const time = (at: number): string | undefined => (ctx.state.readouts.value.has('clock') ? clockText(at, ctx.state.me.value?.shown.x ?? 0, ctx.lang.value) : undefined);
  const titleOf = (key: string): string => {
    const id = Number(key.slice(2));
    if (key === 'air') return ctx.t('radio.air');
    if (key.startsWith('c:')) return channels.value.find((c) => c.id === id)?.name ?? ctx.t('radio.channel.lost');
    return contacts.value.find((c) => c.id === id)?.callsign ?? ctx.t('radio.contact.lost');
  };
  const clutter = (): number => (land.size ? [...land.values()].reduce((a, b) => a + b, 0) / land.size : 0);
  return { ctx, nodes, node, chosen, channels, contacts, map, cards, storm, signals, bearings, plan, threads, unread, peaks, open, followed, last, defOf, nameOf, has, send, time, titleOf, clutter };
}
