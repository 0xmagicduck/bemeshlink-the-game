import { type ClanPermission, type ServerMessages, can, reaches, zoneIdAt } from '@bml/shared';
import { VOICE_TILES, nextRaid } from '@bml/shared/rules/i-clans/index';
import { computed, signal } from '@preact/signals';
import type { ClientContext, ClientEntity } from '../../core/api.ts';

export type Clan = NonNullable<ServerMessages['clan.state']['clan']>;
export type Role = Clan['roles'][number];
export type War = ServerMessages['diplomacy.state']['wars'][number];
export type Badge = { clan: War['clan']; name: string };
type Entry = ServerMessages['clan.log']['entries'][number];
/** A sheet over the tabs; none is the tabs. */
export type Page = { is: 'invite' | 'roles' | 'flag' | 'talk' | 'found' } | { is: 'member' | 'clan' | 'war'; id: number } | { is: 'role'; id?: number };
export type Clans = ReturnType<typeof createClans>;

/** How long the name of a land stays on the map. */
const LAND_MS = 6000;

/** All this client knows of the clans: his own, its neighbours, and who holds the ground. */
export function createClans(ctx: ClientContext) {
  const clan = signal<Clan | undefined>(undefined);
  const ties = signal<ServerMessages['diplomacy.state']>({ relations: [], proposals: [], wars: [], dues: [] });
  const invites = signal<ServerMessages['clan.invited'][]>([]);
  const lands = signal<ServerMessages['clan.territories']['list']>([]);
  const contacts = signal<string[]>([]);
  const ledger = signal<Record<'clan.log' | 'diplomacy.log', { entries: Entry[]; more: boolean } | undefined>>({ 'clan.log': undefined, 'diplomacy.log': undefined });
  const page = signal<Page | undefined>(undefined);
  const tab = signal('people');
  /** For what depends on the time that passes and on the steps he takes. */
  const beat = signal(0);
  const entered = signal<{ badge: Badge; until: number } | undefined>(undefined);
  const older = new Set<string>();
  /** Every clan seen since the page opened: one that walks away keeps its name. */
  const met = new Map<number, Badge>();
  const meet = (...all: readonly Badge[][]): void => all.flat().forEach((b) => met.set(b.clan.id, { clan: b.clan, name: b.name }));
  let under: number | undefined;

  const me = (): ClientEntity | undefined => ctx.state.entities.get(ctx.state.me.peek()?.id ?? -1);
  const holder = (cell: number): Badge | undefined => lands.value.find((l) => l.cells.includes(cell));
  ctx.on('clan.state', (s) => {
    if (!s.clan || s.clan.id !== clan.peek()?.id) page.value = undefined;
    clan.value = s.clan;
    if (s.clan) invites.value = [];
  });
  ctx.on('diplomacy.state', (s) => {
    meet(s.relations, s.proposals, s.wars, s.dues);
    ties.value = s;
  });
  ctx.on('clan.territories', (s) => {
    meet(s.list);
    lands.value = s.list;
  });
  ctx.on('radio.contacts', (s) => void (contacts.value = s.list.map((c) => c.callsign)));
  ctx.on('clan.invited', (i) => {
    const known = invites.peek().some((x) => x.clan === i.clan);
    invites.value = [...invites.peek().filter((x) => x.clan !== i.clan), i];
    if (!known) ctx.ui.toast('info', 'clan.heard', { by: i.by, clan: i.name });
  });
  for (const name of ['clan.log', 'diplomacy.log'] as const) ctx.on(name, (s) => {
    const old = ledger.peek()[name];
    const next = older.delete(name) && old ? { entries: [...old.entries, ...s.entries], more: s.more } : s;
    // Read again while it is open: the pages already turned stay under the new lines.
    const ids = new Set(next.entries.map((e) => e.id));
    const kept = next === s && old?.entries.some((e) => ids.has(e.id)) ? old.entries.slice(old.entries.findLastIndex((e) => ids.has(e.id)) + 1) : [];
    ledger.value = { ...ledger.peek(), [name]: kept.length ? { entries: [...next.entries, ...kept], more: old!.more } : next };
  });
  setInterval(() => {
    beat.value++;
    const at = me()?.shown;
    if (!at) return;
    const land = at.level === 0 ? holder(zoneIdAt(at.x, at.y)) : undefined;
    if (land?.clan.id !== under) entered.value = land && { badge: land, until: performance.now() + LAND_MS };
    under = land?.clan.id;
  }, 1000);

  return {
    ctx, clan, ties, invites, lands, contacts, ledger, page, tab, beat, me, entered,
    may: (what: ClanPermission): boolean => can(clan.value?.permissions ?? 0, what),
    mine: computed(() => clan.value?.roles.find((r) => r.id === clan.value!.role)),
    roleName: (r: Role | undefined): string => (r?.name.startsWith('clan.role.') ? ctx.t(r.name) : (r?.name ?? '')),
    /** People within voice. */
    near(): ClientEntity[] {
      void beat.value;
      void ctx.state.revision.value;
      const at = me();
      return at ? [...ctx.state.entities.values()].filter((e) => e.kind === 'player' && e.id !== at.id && reaches(at.shown, e.shown, VOICE_TILES)) : [];
    },
    /** The other clans he has heard of: bound to his, seen, or with a land. */
    known(): Badge[] {
      const all = new Map<number, Badge>();
      for (const b of [...ties.value.wars, ...ties.value.relations, ...ties.value.proposals, ...lands.value]) all.set(b.clan.id, { clan: b.clan, name: b.name });
      for (const { comps } of this.near()) if (comps.clan && !all.has(comps.clan.id)) all.set(comps.clan.id, { clan: comps.clan, name: met.get(comps.clan.id)?.name ?? comps.clan.tag });
      meet([...all.values()]);
      all.delete(clan.value?.id ?? -1);
      return [...all.values()].toSorted((a, b) => a.name.localeCompare(b.name));
    },
    /** Who a sheet is about. `here`: still one of those he can name; otherwise it is what he remembers. */
    about(id: number): { b: Badge | undefined; here: boolean } {
      const b = this.known().find((x) => x.clan.id === id);
      return { b: b ?? met.get(id), here: b !== undefined };
    },
    raids: (w: War) => nextRaid(w.slot, w, ctx.state.now()),
    read(name: 'clan.log' | 'diplomacy.log', before?: number): void {
      if (before !== undefined) older.add(name);
      ctx.send(name, before === undefined ? {} : { before });
    },
    /** "demain à 20:00" */
    when(at: number): string {
      const lang = ctx.lang.value;
      const day = (t: number): number => Math.floor((t - new Date(t).getTimezoneOffset() * 60_000) / 86_400_000);
      const days = day(at) - day(ctx.state.now());
      const name = Math.abs(days) < 2 ? new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(days, 'day') : new Date(at).toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' });
      return `${name} ${lang === 'fr' ? 'à' : 'at'} ${hour(at, lang)}`;
    },
    /** "9 janvier à 20:00" */
    date: (at: number): string => `${new Date(at).toLocaleDateString(ctx.lang.value, { day: 'numeric', month: 'long' })} ${ctx.lang.value === 'fr' ? 'à' : 'at'} ${hour(at, ctx.lang.value)}`,
    /** "2 h 05": how long, which no clock can contradict. */
    left(ms: number): string {
      const minutes = Math.max(Math.ceil(ms / 60_000), 1);
      return minutes < 60 ? ctx.t('clan.left.minutes', { m: minutes }) : ctx.t('clan.left.hours', { h: Math.floor(minutes / 60), m: String(minutes % 60).padStart(2, '0') });
    },
  };
}
/** Real time, where the player lives: not the time of his watch, twelve times faster. */
export const hour = (at: number, lang: string): string => new Date(at).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
