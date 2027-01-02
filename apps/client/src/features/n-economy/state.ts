import { content } from '@bml/content';
import { type Goods, type ItemStack, type ServerMessages, type Vec, WORLD_ZONES, distance, zoneIdAt, zoneOf } from '@bml/shared';
import { MONEY, holds, lopsided, worthOf } from '@bml/shared/rules/n-economy/index';
import { type Place, placeOfTown, townsAround } from '@bml/shared/rules/n-economy/places';
import { computed, effect, signal } from '@preact/signals';
import type { ClientContext, ClientEntity } from '../../core/api.ts';

export type Notice = ServerMessages['notice.list']['list'][number];
export type Contract = ServerMessages['contract.state'];
export type Stall = ServerMessages['stall.state'];
export type Market = ReturnType<typeof createMarket>;
export const CELL = content.items.need(MONEY).id;
/** In cells, as the server counts. */
export const worth = (list: readonly (Goods | ItemStack)[]): number => worthOf(list, (item) => content.items.byId(item));
/** False when something there has no price: nobody may say that it is worth nothing. */
export const priced = (list: readonly (Goods | ItemStack)[]): boolean => list.every((s) => content.items.byId(s.item)?.value !== undefined);
/** A stall is three tiles away at most: one more, for the time of the network. */
const STALL_TILES = 4.5;
/** Towns to choose from. */
const TOWNS_NEAR = 16;

/** All the trade of a player, as this client knows it. */
export function createMarket(ctx: ClientContext) {
  const notices = signal<Notice[]>([]);
  const contracts = signal<Contract[]>([]);
  const fresh = signal(0);
  const stall = signal<Stall | undefined>(undefined);
  const sales = signal<ServerMessages['stall.log'] | undefined>(undefined);
  const deal = signal<ServerMessages['trade.state'] | undefined>(undefined);
  const asked = signal<(ServerMessages['trade.asked'] & { at: number }) | undefined>(undefined);
  /** What he laid on the table: the server only gives back the things. */
  const laid = signal<{ container: number; slot: number; qty: number }[]>([]);
  const nodes = signal<ServerMessages['radio.nodes']['nodes']>([]);
  const channels = signal<ServerMessages['radio.channels']['list']>([]);
  const contacts = signal<ServerMessages['radio.contacts']['list']>([]);
  ctx.on('radio.nodes', (m) => (nodes.value = m.nodes));
  ctx.on('radio.channels', (m) => (channels.value = m.list));
  ctx.on('radio.contacts', (m) => (contacts.value = m.list));

  const own = computed(() => [...ctx.state.containers.value.values()].filter((c) => (c.kind === 'bag' || c.kind === 'hotbar') && (c.entity === undefined || c.entity === ctx.state.me.value?.id)));
  const has = (item: number): number => holds(own.value, item);
  /** The set that speaks for him: what carries a notice is the mesh. */
  const set = computed(() => nodes.value.find((n) => n.band === 'lora' && n.txPower > 0 && n.on));
  const here = (): Vec | undefined => ctx.state.entities.get(ctx.state.me.peek()?.id ?? -1)?.shown;
  const places = (): Place[] => townsAround(here() ?? { x: 0, y: 0 }).slice(0, TOWNS_NEAR).map(placeOfTown);

  // ---- Notices ----
  const keep = (n: Notice): void => void (notices.value = [n, ...notices.value.filter((x) => x.id !== n.id)]);
  ctx.on('notice.list', ({ list }) => (notices.value = list));
  ctx.on('notice.heard', ({ notice, signal: s }) => {
    keep(notice);
    if (ctx.ui.opened.value !== 'economy') fresh.value++;
    ctx.sound.cue('radio.receive', { signal: Math.min(Math.max((s.snr + 10) / 40, 0), 1) });
    ctx.ui.toast('info', 'economy.notice.heard', { name: notice.from });
  });
  ctx.on('notice.end', ({ notice }) => (notices.value = notices.value.filter((n) => n.id !== notice)));

  // ---- Contracts ----
  ctx.on('contract.list', ({ list }) => (contracts.value = list));
  ctx.on('contract.state', (c) => (contracts.value = [c, ...contracts.value.filter((x) => x.id !== c.id)]));

  // ---- Stall ----
  ctx.on('stall.state', (s) => (stall.value = s));
  ctx.on('stall.log', (l) => {
    const before = sales.peek();
    const older = before?.entity === l.entity && before.sales.length > 0 && l.sales.every((x) => x.id < before.sales.at(-1)!.id);
    sales.value = older ? { ...l, sales: [...before.sales, ...l.sales] } : l;
  });
  const openStall = (entity: number): void => {
    stall.value = undefined;
    sales.value = undefined;
    ctx.send('stall.open', { entity });
    ctx.send('contract.list', {});
    ctx.ui.open('stall');
  };
  // He walks away, or it is taken down: the slate stays where it is.
  setInterval(() => {
    if (ctx.ui.opened.peek() !== 'stall' || !stall.peek()) return;
    const [e, me] = [ctx.state.entities.get(stall.peek()!.entity), here()];
    if (!e || !me || distance(e.shown, me) > STALL_TILES) ctx.ui.close();
  }, 400);

  // ---- Barter ----
  const lay = (list: { container: number; slot: number; qty: number }[]): void => {
    laid.value = list;
    ctx.send('trade.offer', { items: list });
  };
  ctx.on('trade.asked', (m) => {
    asked.value = { ...m, at: performance.now() };
    setTimeout(() => asked.value?.player === m.player && performance.now() - asked.value.at > 29_000 && (asked.value = undefined), 30_000);
  });
  ctx.on('trade.state', (s) => {
    if (!deal.value) {
      laid.value = [];
      asked.value = undefined;
    }
    deal.value = s;
    // What has left the bag meanwhile has left the table.
    laid.value = laid.value.filter(({ container, slot }) => ctx.state.containers.value.get(container)?.slots[slot]);
    if (ctx.ui.opened.value !== 'trade') ctx.ui.open('trade');
  });
  ctx.on('trade.end', ({ done, text }) => {
    deal.value = undefined;
    if (ctx.ui.opened.value === 'trade') ctx.ui.close();
    if (done) ctx.ui.toast('success', 'trade.done');
    else if (text) ctx.ui.toast('info', text.key);
  });
  // To fold the sheet is to leave the table.
  effect(() => {
    if (ctx.ui.opened.value !== 'trade' && deal.peek()) ctx.send('trade.cancel', {});
  });
  effect(() => {
    if (ctx.ui.opened.value === 'economy') fresh.value = 0;
  });
  // Another connection: what the server was showing is over.
  effect(() => {
    if (ctx.state.connection.value !== 'online') deal.value = undefined;
  });

  /** `insisted`: he was shown that he loses by it, and wants it all the same. Undefined when he backs out. */
  const agreed = async (gives: readonly (Goods | ItemStack)[], gets: readonly (Goods | ItemStack)[]): Promise<'fair' | 'insisted' | undefined> => {
    if (!lopsided(worth(gives), worth(gets))) return 'fair';
    const [n, m] = [worth(gives), worth(gets)].map(Math.round) as [number, number];
    const text = priced(gets) ? ctx.t('trade.unfairText', { n, m }) : ctx.t('trade.unpricedText', { n });
    return (await ctx.ui.confirm({ title: ctx.t('trade.unfair'), text, confirm: ctx.t('trade.unfairYes'), danger: true })) ? 'insisted' : undefined;
  };
  /** Papers he carries: they are read anywhere, with or without a radio. */
  const party = computed(() => contracts.value.some((c) => c.role !== 'reader'));
  return { ctx, notices, contracts, fresh, stall, sales, deal, asked, laid, channels, contacts, own, has, set, here, places, openStall, lay, agreed, party };
}

/** What a contract of his can have noted in front of this thing: [contract, entity]. */
export function provable(m: Market, e: ClientEntity): Contract | undefined {
  const me = m.ctx.state.me.value?.id;
  const def = e.kind === 'structure' ? content.structures.byId(e.def) : undefined;
  const owner = e.comps.build?.owner;
  return m.contracts.value.find(({ role, state, terms: t }) => {
    if (role !== 'signer' || state !== 'signed') return false;
    if (t.t === 'escort') return e.kind === 'player' && e.id !== me;
    // His own, or one of the other party that he has repaired: the server knows whose it is.
    if (t.t === 'relay') return def?.radio?.role === 'repeater' && zoneIdAt(e.shown.x, e.shown.y) === t.cell;
    return owner !== me && owner !== undefined && (e.kind === 'vehicle' || !!def?.slots || !!def?.workshop || (t.t === 'energy' && !!def));
  });
}

const WAYS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
/** A cell of the map told from where one stands: no coordinates are ever shown. */
export function wayTo(at: Vec, cell: number): { n: number; way: (typeof WAYS)[number] } {
  const [a, b] = [zoneOf(zoneIdAt(at.x, at.y)), zoneOf(cell)];
  const dx = ((((b.x - a.x + WORLD_ZONES / 2) % WORLD_ZONES) + WORLD_ZONES) % WORLD_ZONES) - WORLD_ZONES / 2;
  const dy = b.y - a.y;
  return { n: Math.max(Math.abs(dx), Math.abs(dy)), way: WAYS[(Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) + 8) % 8]! };
}
