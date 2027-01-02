import { content } from '@bml/content';
import { reaches, zoneIdAt } from '@bml/shared';
import { computed } from '@preact/signals';
import { useLayoutEffect } from 'preact/hooks';
import type { ClientFeature } from '../../core/api.ts';
import { Tabs } from '../../core/kit.tsx';
import { Ledger } from './ledger.tsx';
import { Declare, Neighbours, Other, Wars } from './neighbours.tsx';
import { Pennant } from './pennant.tsx';
import { Alone, Flag, Found, Invite, Member, People, RoleSheet, Roles } from './people.tsx';
import { type Page, createClans, hour } from './state.ts';
import { Stores } from './stores.tsx';
import './style.css';
import * as i18n from './texts.ts';

const FLAG_ICON = 'M6 21V3M6 4h14l-4 4.5L20 13H6';
const SOON_MS = 3_600_000;
const HAND = 3;

export const feature: ClientFeature = {
  i18n,
  setup(ctx) {
    const { t } = ctx;
    const c = createClans(ctx);

    const sheet = (p: Page) => {
      switch (p.is) {
        case 'found': return <Found c={c} />;
        case 'invite': return <Invite c={c} />;
        case 'member': return <Member key={p.id} c={c} id={p.id} />;
        case 'roles': return <Roles c={c} />;
        case 'role': return <RoleSheet key={p.id} c={c} id={p.id} />;
        case 'flag': return <Flag c={c} />;
        case 'clan': return <Other key={p.id} c={c} id={p.id} />;
        case 'war': return <Declare key={p.id} c={c} id={p.id} />;
      }
    };
    const Panel = () => {
      const clan = c.clan.value;
      const page = c.page.value;
      // What was pressed goes with its page: the focus stays in the sheet.
      useLayoutEffect(() => queueMicrotask(() => document.activeElement === document.body && document.querySelector<HTMLElement>('.sheet:not([inert])')?.focus()), [page, clan?.id]);
      if (page && (clan || page.is === 'found')) return sheet(page);
      if (!clan) return <><Wars c={c} /><Alone c={c} /></>;
      return (
        <>
          <header class="clan-head">
            <Pennant large tag={clan.tag} color={clan.color} />
            <div>
              <h3 class="clan-name">{clan.name}</h3>
              {clan.motto && <p>{clan.motto}</p>}
            </div>
          </header>
          <Tabs
            label={t('clan.title')}
            value={c.tab}
            tabs={[
              { id: 'people', title: t('clan.tab.people'), content: () => <People c={c} /> },
              { id: 'stores', title: t('clan.tab.treasury'), content: () => <Stores c={c} /> },
              { id: 'neighbours', title: t('clan.tab.neighbours'), content: () => <Neighbours c={c} /> },
              { id: 'ledger', title: t('clan.tab.ledger'), content: () => <Ledger c={c} /> },
            ]}
          />
        </>
      );
    };
    const waiting = computed(() => (c.clan.value ? c.ties.value.proposals.filter((p) => !p.mine).length : c.invites.value.length));
    ctx.ui.panel({ id: 'clan', title: 'clan.title', component: Panel, icon: FLAG_ICON, order: 40, key: 'KeyK', badge: waiting });
    const show = (tab: string, page?: Page): void => {
      c.tab.value = tab;
      c.page.value = page;
      ctx.ui.open('clan');
    };

    /** Whose land this is, for a moment; and when walls may fall, for as long as it concerns him. */
    const Notice = () => {
      void c.beat.value;
      const land = c.entered.value;
      const fresh = land && performance.now() < land.until ? land.badge : undefined;
      const now = ctx.state.now();
      const raids = c.ties.value.wars.flatMap((w) => {
        const r = c.raids(w);
        return r && r.opens - now < SOON_MS ? [{ w, open: r.opens <= now, at: r.opens <= now ? r.closes : r.opens, now }] : [];
      });
      return (
        <div class="clan-notice" aria-live="polite">
          {raids.map(({ w, open, at, now: from }) => (
            <p key={w.id} class={open ? 'clan-open' : ''}>
              {/* What is read aloud does not change each minute. */}
              <span aria-hidden="true">{t(open ? 'clan.hud.open' : 'clan.hud.soon', { clan: w.name, left: c.left(at - from) })}</span>
              <span class="clan-said">{t(open ? 'clan.hud.open.said' : 'clan.hud.soon.said', { clan: w.name, at: hour(at, ctx.lang.value) })}</span>
            </p>
          ))}
          {fresh && <p class="clan-land"><Pennant tag={fresh.clan.tag} color={fresh.clan.color} />{fresh.clan.id === c.clan.value?.id ? t('clan.land.home') : t('clan.land.enter', { clan: fresh.name })}</p>}
        </div>
      );
    };
    ctx.ui.hud('topLeft', { order: 950, component: Notice });

    ctx.actions((e) => {
      const clan = c.clan.value;
      const me = c.me();
      if (!clan || !me || e.id === me.id) return [];
      if (e.kind === 'player') {
        const other = e.comps.clan;
        // The first action answers to one key: it opens the sheet, and never invites a passer-by by itself.
        if (!other && c.may('invite')) return [{ label: 'clan.act.invite', run: () => show('people', { is: 'invite' }) }];
        return other && other.id !== clan.id && (c.may('diplomacy') || c.may('war')) ? [{ label: 'clan.act.talk', run: () => show('neighbours', { is: 'clan', id: other.id }) }] : [];
      }
      if (e.kind !== 'structure' || !reaches(me.shown, e.shown, HAND)) return [];
      const what = content.structures.byId(e.def)?.category;
      if (what === 'treasury') return [{ label: 'clan.act.treasury', run: () => show('stores') }];
      if (what !== 'claim' || !c.may('territory') || !clan.members.some((m) => m.id === e.comps.build?.owner)) return [];
      const on = !clan.territory.includes(zoneIdAt(e.shown.x, e.shown.y));
      const mark = async (): Promise<void> => {
        if (on || (await ctx.ui.confirm({ title: t('clan.unland.ask'), text: t('clan.unland.text'), confirm: t('clan.unland.go'), danger: true }))) ctx.send('clan.territory', { claim: e.id, on });
      };
      return [{ label: on ? 'clan.act.land' : 'clan.act.unland', run: () => void mark() }];
    });
  },
};
