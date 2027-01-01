import { content } from '@bml/content';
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

const HAND = 3;
/** How long the name of a land stays on the map. */
const LAND_MS = 6000;

/** All this client knows of the clans: his own, its neighbours, and who holds the ground. */
export function createClans(ctx: ClientContext) {
  const clan = signal<Clan | undefined>(undefined);
  const ties = signal<ServerMessages['diplomacy.state']>({ relations: [], proposals: [], wars: [] });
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
  let under: number | undefined;

  const me = (): ClientEntity | undefined => ctx.state.entities.get(ctx.state.me.peek()?.id ?? -1);
  const holder = (cell: number): Badge | undefined => lands.value.find((l) => l.cells.includes(cell));
  ctx.on('clan.state', (s) => {
    if (!s.clan || s.clan.id !== clan.peek()?.id) page.value = undefined;
    clan.value = s.clan;
    if (s.clan) invites.value = [];
  });
  ctx.on('diplomacy.state', (s) => void (ties.value = s));
  ctx.on('clan.territories', (s) => void (lands.value = s.list));
  ctx.on('radio.contacts', (s) => void (contacts.value = s.list.map((c) => c.callsign)));
  ctx.on('clan.invited', (i) => {
    const known = invites.peek().some((x) => x.clan === i.clan);
    invites.value = [...invites.peek().filter((x) => x.clan !== i.clan), i];
    if (!known) ctx.ui.toast('info', 'clan.heard', { by: i.by, clan: i.name });
  });
  for (const name of ['clan.log', 'diplomacy.log'] as const) ctx.on(name, (s) => {
    const before = older.delete(name) ? (ledger.peek()[name]?.entries ?? []) : [];
    ledger.value = { ...ledger.peek(), [name]: { entries: [...before, ...s.entries], more: s.more } };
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
    /** The chest at his feet, and whether it is the one of his clan. */
    chest(): { id: number; ours: boolean } | undefined {
      void beat.value;
      void ctx.state.revision.value;
      const at = me()?.shown;
      const c = clan.value;
      const all = at ? [...ctx.state.entities.values()].filter((e) => e.kind === 'structure' && content.structures.byId(e.def)?.category === 'treasury' && reaches(at, e.shown, HAND)) : [];
      const ours = all.find((e) => c?.members.some((m) => m.id === e.comps.build?.owner));
      const e = ours ?? all[0];
      return e && { id: e.id, ours: e === ours || Boolean(c?.treasury.length) };
    },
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
      for (const { comps } of this.near()) if (comps.clan && !all.has(comps.clan.id)) all.set(comps.clan.id, { clan: comps.clan, name: comps.clan.tag });
      all.delete(clan.value?.id ?? -1);
      return [...all.values()].toSorted((a, b) => a.name.localeCompare(b.name));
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
  };
}
export const hour = (at: number, lang: string): string => new Date(at).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
