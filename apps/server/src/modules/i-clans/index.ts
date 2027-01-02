import { content } from '@bml/content';
import { type ClanPermission, can, distance, reaches, zoneIdAt } from '@bml/shared';
import { type Tie, VOICE_TILES, opposed, personVeto, wallVeto } from '@bml/shared/rules/i-clans/index';
import type { Entity, Player, ServerModule, Veto } from '../../core/api.ts';
import { REACH } from '../../core/inventory.ts';
import { type Act, FORWARDED, type Stand, clansService } from './service.ts';

declare module '@bml/shared/registry' {
  interface Effects {
    /** Test mode: what an attack would do to a structure, without a weapon. */
    'clan.test': { raid: number };
  }
}

/** Real time. */
const LOOK_MS = 1000;
const REPEAT_LOOKS = 5;

export const module: ServerModule = {
  setup(ctx) {
    clansService(ctx);
    const clans = ctx.service('clans');
    const [clan, member, pact, war, warSide] = [ctx.replica('clan'), ctx.replica('member'), ctx.replica('pact'), ctx.replica('war'), ctx.replica('warSide')];
    const now = (): number => ctx.clock.now();
    const clanOf = (player: number | undefined): number | undefined => (player === undefined ? undefined : member.get(player)?.clan);
    const category = (e: Entity | undefined): string | undefined => (e?.kind === 'structure' ? content.structures.byId(e.def)?.category : undefined);
    const atHand = (p: Player, e: Entity | undefined): e is Entity => e !== undefined && reaches(p.pos, e.pos, REACH) && ctx.canPerceive(p, e);
    const no = (p: Player, key: string): void => ctx.toast(p.id, 'warning', key);
    /** Quick refusal; the service, which knows first, asks again. */
    const may = (p: Player, what: ClanPermission): boolean => {
      const m = member.get(p.id);
      if (m && can(m.permissions, what)) return true;
      no(p, m ? 'clan.no.right' : 'clan.no.clan');
      return false;
    };

    // ---- Who stands where ---------------------------------------------------------------------------------------------
    const treasuryAt = (p: Player): Entity | undefined => ctx.entities.near(p.pos, REACH, 'structure').filter((e) => category(e) === 'treasury' && !e.ghost && ctx.canPerceive(p, e)).toSorted((a, b) => distance(p.pos, a.pos) - distance(p.pos, b.pos))[0];
    const standOf = (p: Player): Stand => {
      const around = ctx.entities.near(p.pos, VOICE_TILES, 'player').flatMap((o) => (o.id !== p.id && ctx.canPerceive(p, o) && !ctx.allowed('hear', o.id, p.id) ? (clanOf(o.id) ?? []) : []));
      const cell = zoneIdAt(p.pos.x, p.pos.y);
      const at = treasuryAt(p)?.id;
      return { player: p.id, name: p.name, ...(at !== undefined && { at }), near: [...new Set([...around, ...[...clan.values()].filter((c) => c.cells.includes(cell)).map((c) => c.id)])] };
    };
    const seen = new Map<number, { at: number | undefined; looks: number }>();
    let next = 0;
    ctx.system(950, () => {
      const t = performance.now();
      if (t < next) return;
      next = t + LOOK_MS;
      for (const p of ctx.players.list()) {
        if (!p.online) continue;
        const e = treasuryAt(p);
        const before = seen.get(p.id);
        const looks = before && before.at === e?.id ? before.looks + 1 : 0;
        seen.set(p.id, { at: e?.id, looks });
        if (!before && !e) continue;
        if (looks === 0 || (e && looks % REPEAT_LOOKS === 0)) clans.cast('stand', { player: p.id, name: p.name, ...(e && { at: e.id }), near: [] });
        // Built before his clan was, or moved: it is theirs the day he comes back to it.
        const c = clanOf(p.id);
        if (e && c !== undefined && e.comps.build?.owner === p.id && looks % REPEAT_LOOKS === 0 && !clan.get(c)?.treasury) ctx.mail({ service: 'clans' }, 'clan.built', { entity: e.id, at: e.pos, by: p.id });
      }
    });
    for (const name of ['player.left', 'player.departed'] as const) ctx.events.on(name, ({ player }) => void seen.delete(player));
    ctx.onReset(() => seen.clear());
    ctx.events.on('player.connected', ({ player }) => {
      const p = ctx.players.get(player);
      if (p) clans.cast('stand', { player, name: p.name, near: [], greet: true });
    });
    for (const name of FORWARDED) ctx.intent(name, (p, data) => clans.cast('act', { ...standOf(p), act: { name, data } as Act }));

    // ---- The flag over a head -----------------------------------------------------------------------------------------
    function badge(p: Player): void {
      const c = clan.get(clanOf(p.id) ?? -1);
      const was = p.comps.clan;
      if (c?.id !== was?.id || c?.tag !== was?.tag || c?.color !== was?.color) ctx.entities.set(p, { clan: c && { id: c.id, tag: c.tag, color: c.color } });
    }
    const badgeOf = ({ player }: { player: number }): void => {
      const p = ctx.players.get(player);
      if (p) badge(p);
    };
    ctx.events.on('player.entered', badgeOf);
    ctx.events.on('player.arrived', badgeOf);
    member.onChange((key) => badgeOf({ player: Number(key) }));
    clan.onChange(() => {
      for (const p of ctx.players.list()) badge(p);
    });

    // ---- What needs a place or a hand -----------------------------------------------------------------------------------
    ctx.intent('clan.invite', (p, { who }) => {
      if (!may(p, 'invite')) return;
      if (who.t === 'radio') return clans.cast('invite', { player: p.id, name: p.name, callsign: who.callsign });
      const other = ctx.entities.get(who.player);
      if (other?.kind !== 'player' || other.id === p.id || !reaches(p.pos, other.pos, VOICE_TILES) || !ctx.canPerceive(p, other) || ctx.allowed('hear', other.id, p.id)) return no(p, 'clan.no.voice');
      clans.cast('invite', { player: p.id, name: p.name, who: other.id });
    });
    ctx.onEffect('radio.payload', ({ id }, { payload }) => {
      if ('clanInvite' in payload) clans.cast('invite.heard', { letter: payload.clanInvite, player: id });
    });
    ctx.intent('clan.deposit', (p, { container, slot, qty }) => {
      if (!may(p, 'treasuryDeposit')) return;
      const box = ctx.inventory.container(container);
      const own = clanOf(p.id)!;
      const e = treasuryAt(p);
      if (!e || clan.get(own)?.treasury?.entity !== e.id) return no(p, clan.get(own)?.treasury ? 'clan.no.treasury' : 'clan.no.treasuryYet');
      const has = box?.slots[slot];
      if (box?.owner !== p.id || (box.kind !== 'bag' && box.kind !== 'hotbar') || !has || !qty) return;
      const stack = ctx.inventory.takeSlot(box, slot, Math.min(qty, has.qty));
      if (!stack) return;
      // In the same transaction as what left his bag.
      ctx.mail({ service: 'clans' }, 'treasury', { clan: own, stacks: [stack], player: p.id, entity: e.id });
      ctx.events.emit('goods.moved', { how: 'deposit', from: { player: p.id }, to: { clan: own }, stacks: [stack] });
    });
    /** Claims being saved. */
    const marking = new Set<number>();
    ctx.intent('clan.territory', async (p, { claim, on }) => {
      if (!may(p, 'territory') || marking.has(claim)) return;
      const e = ctx.entities.get(claim);
      if (category(e) !== 'claim' || !atHand(p, e)) return no(p, 'clan.no.claim');
      const owner = e.comps.build?.owner;
      const at = zoneIdAt(e.pos.x, e.pos.y);
      marking.add(claim);
      // The claim first: the service must never keep a land whose claim a crash of this zone would erase.
      await ctx.flush().finally(() => marking.delete(claim));
      clans.cast('land', { player: p.id, claim, on, zone: at, ...(owner !== undefined && { owner }) });
    });

    // ---- What is built, what falls --------------------------------------------------------------------------------------
    ctx.events.on('structure.built', ({ entity, by }) => {
      const e = ctx.entities.get(entity);
      if (e && by !== undefined && category(e) === 'treasury') ctx.mail({ service: 'clans' }, 'clan.built', { entity, at: e.pos, by });
    });
    ctx.events.on('structure.removed', ({ entity, structure, at }) => {
      const what = content.structures.get(structure)?.category;
      if (what === 'treasury' || what === 'claim') ctx.mail({ service: 'clans' }, 'clan.fallen', { entity, at });
    });
    ctx.guard('structure.remove', (_p, e) => (category(e) === 'treasury' && [...clan.values()].some((c) => c.treasury?.entity === e.id && !c.treasury.empty) ? 'clan.no.full' : undefined));

    // ---- War ------------------------------------------------------------------------------------------------------------
    const tieOf = (a: number | undefined, b: number | undefined): Tie => {
      if (a === undefined || b === undefined) return undefined;
      if (a === b) return 'clan';
      const tie = pact.get(`${Math.min(a, b)}:${Math.max(a, b)}`);
      return tie && (tie.until ?? Infinity) > now() ? tie.kind : undefined;
    };
    const front = (a: number, b: number | undefined): ReturnType<typeof opposed> => {
      const [x, y] = [warSide.get(a), b === undefined ? undefined : warSide.get(b)];
      return x && y && opposed(war.values(), x, y, now());
    };
    /** A treasury that holds goods answers for its clan, whoever built it: he may have left since, and it is not his to break. */
    const keeper = (e: Entity): number | undefined => [...clan.values()].find((c) => c.treasury?.entity === e.id && !c.treasury.empty)?.leader;
    /** Who built it, and who the ground belongs to. */
    const owners = (e: Entity): number[] => {
      const leader = keeper(e);
      return leader === undefined ? [...new Set([e.comps.build?.owner, ctx.ask('claim', e.pos)?.owner].filter((o) => o !== undefined))] : [leader];
    };
    /** The animals of the world are nobody's side: only what a player does is judged here. */
    ctx.guard('attack', ({ player }, target): Veto => {
      if (player === undefined || target.id === player) return undefined;
      if (target.kind === 'structure') {
        const of = owners(target);
        // A ruin, a crate of the map: nobody answers for it.
        if (!of.length) return undefined;
        const fought = of.map((o) => front(player, o)).find((w) => w);
        const leader = keeper(target);
        const builder = leader ?? target.comps.build?.owner;
        const mine = clanOf(player);
        const ours = mine !== undefined && clanOf(builder) === mine;
        const ground = ctx.ask('claim', target.pos)?.owner;
        // What a stranger put up on one's own ground is one's to take down, but not the goods of a clan.
        const own = builder === player || (leader === undefined && !ours && ground !== undefined && (ground === player || (mine !== undefined && clanOf(ground) === mine)));
        return wallVeto(fought, now(), own, ours ? 'clan' : undefined);
      }
      const person = target.kind === 'player' ? target.id : (target.comps.animal?.keeper ?? (target.kind === 'vehicle' ? target.comps.build?.owner : undefined));
      return person === undefined || person === player ? undefined : personVeto(front(player, person), tieOf(clanOf(player), clanOf(person)));
    });
    ctx.events.on('player.died', ({ player, killer }) => {
      if (killer !== undefined && killer !== player && warSide.get(killer) && warSide.get(player)) clans.cast('war.fact', { by: killer, victim: player });
    });
    ctx.events.on('structure.destroyed', ({ entity, structure, by }) => {
      const e = ctx.entities.get(entity);
      if (e && by !== undefined && warSide.get(by)) clans.cast('war.fact', { by, owners: owners(e), structure });
    });

    /** `clan.raid <entity>`: tears down what stands there if the `attack` guard allows it, as lot H would after enough blows, and lot G after it. */
    ctx.command('clan.raid', { test: true }, (session, [entity]) => {
      if (session.player !== undefined) ctx.effect(session.player, 'clan.test', { raid: Number(entity) });
    });
    ctx.onEffect('clan.test', ({ id }, { raid }) => {
      const [p, e] = [ctx.players.get(id), ctx.entities.get(raid)];
      const def = e && content.structures.byId(e.def);
      if (!ctx.config.testMode || !p || !def || e.ghost || e.kind !== 'structure') return;
      const veto = ctx.allowed('attack', { id, player: id }, e);
      if (veto) return no(p, veto);
      ctx.events.emit('structure.destroyed', { entity: e.id, structure: def.key, by: id });
      // Lot G removes it, once it is there.
      if (!ctx.entities.get(raid)) return;
      ctx.events.emit('structure.removed', { entity: e.id, structure: def.key, by: id, destroyed: true, at: e.pos });
      ctx.entities.remove(e);
    });
  },
};
