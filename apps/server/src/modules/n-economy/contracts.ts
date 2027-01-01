import { content } from '@bml/content';
import { type Goods, type ItemStack, type ServerMessages, reaches, zoneIdAt } from '@bml/shared';
import { CELL_WH, CONTRACT, HOUR_MS, NOTICE, type Terms, ended, holds, missing, pick } from '@bml/shared/rules/n-economy/index';
import type { Container, Entity, Player, ServerContext } from '../../core/api.ts';
import { REACH } from '../../core/inventory.ts';
import { CELL, clanOf, dead, hands, isIn, placeAt, placeNamed, sound, valid } from './goods.ts';
import type { Contract, Proof } from './service.ts';
import type { Stalls } from './stall.ts';

type View = ServerMessages['contract.state'];
/** Tiles around the one who escorts. */
const SIDE_BY_SIDE = 12;
/** Largest time between a proof and the moment every process knows it. */
const BUSY_MS = 10_000;

/** What happens at a stall or at a delivery, in the process where the people are. The service keeps the rest. */
export function contracts(ctx: ServerContext, stalls: Stalls): void {
  const now = (): number => ctx.clock.now();
  const all = ctx.replica('contract');
  const service = ctx.service('economy');
  const warn = (p: Player, key: string): void => ctx.toast(p.id, 'warning', key);

  /** The mail leaves with the next save, seconds away: too long for who waits at the counter. */
  const post: typeof ctx.mail = (...letter) => {
    ctx.mail(...letter);
    ctx.flush().catch(() => undefined);
  };

  // ---- Notices: this process only checks what it can see ----------------------------------------------------------------
  ctx.intent('notice.publish', (p, { node, to, kind, goods, price, place, hours }) => {
    const where = placeNamed(ctx, place);
    const target = to.t === 'channel' ? { channel: to.channel } : to.t === 'room' ? { room: to.room } : undefined;
    if (!target) return warn(p, 'economy.notice.target');
    if (!where || !valid([goods]) || !valid(price) || price.some((g) => g.item === goods.item) || hours < 1 || hours > NOTICE.hours) return warn(p, 'economy.notice.bad');
    service.cast('notice.publish', { player: p.id, node, to: target, kind, goods, price, place: where, hours });
  });
  ctx.intent('notice.withdraw', (p, { notice }) => service.cast('notice.withdraw', { notice, player: p.id }));
  ctx.intent('notice.list', (p) => service.cast('notice.list', { player: p.id }));

  // ---- Who reads what --------------------------------------------------------------------------------------------------
  const standing = (p: Player, c: Contract): boolean => stalls.near(p).some((e) => e.id === c.stall);
  function view(p: Player, c: Contract, here: boolean): View | undefined {
    const role = p.id === c.author ? 'author' : p.id === c.signer ? 'signer' : 'reader';
    const known = c.seen[p.id];
    if (role === 'reader' && (c.state !== 'open' || (c.to !== undefined && c.to !== p.id))) return undefined;
    // Far from the stall, he only knows what he last read there.
    if (!here && known === undefined) return undefined;
    return { id: c.id, terms: c.terms, pay: c.pay, deposit: c.deposit, at: c.at, by: c.by, ...(c.signedBy && { signedBy: c.signedBy }), state: here ? c.state : known!, role, until: c.until };
  }
  const read = (p: Player, c: Contract): void => {
    if (c.seen[p.id] !== c.state && (p.id === c.author || p.id === c.signer || p.id === c.to)) service.cast('contract.seen', { contract: c.id, player: p.id });
  };
  ctx.intent('contract.list', (p) => {
    // shortcut: a walk through every contract of the world; an index by stall and by player from ten thousand on.
    const list: View[] = [];
    for (const c of all.values()) {
      const here = standing(p, c);
      const v = view(p, c, here);
      if (v && list.length < 64) list.push(v);
      if (v && here) read(p, c);
    }
    ctx.send(p.id, 'contract.list', { list });
  });
  const busy = new Map<number, number>();
  all.onChange((key, c) => {
    busy.delete(Number(key));
    if (!c) return;
    for (const id of new Set([...stalls.watching(c.stall), ...(c.to !== undefined ? [c.to] : [])])) {
      const p = ctx.players.get(id);
      if (!p) continue;
      const here = standing(p, c);
      const v = view(p, c, here);
      if (v) ctx.send(p.id, 'contract.state', v);
      if (v && here) read(p, c);
    }
  });
  ctx.onReset(() => busy.clear());
  /** The contract, if he stands at its stall. */
  function at(p: Player, id: number): Contract | undefined {
    const c = all.get(id);
    if (c && standing(p, c)) return c;
    warn(p, c ? 'economy.contract.atStall' : 'error.gone');
    return undefined;
  }

  // ---- At the stall ----------------------------------------------------------------------------------------------------
  function termsOf(t: Terms): Terms | undefined {
    if (t.t === 'relay') return t.hours >= 1 && t.hours <= CONTRACT.relayHours ? t : undefined;
    if (t.t === 'escort') {
      const [from, to] = [placeNamed(ctx, t.from), placeNamed(ctx, t.to)];
      return from && to && JSON.stringify(from) !== JSON.stringify(to) ? { t: 'escort', from, to } : undefined;
    }
    const to = placeNamed(ctx, t.to);
    if (!to) return undefined;
    if (t.t === 'energy') return t.wh >= 1 && t.wh <= CONTRACT.wh ? { ...t, to } : undefined;
    return valid(t.goods) ? { ...t, to } : undefined;
  }
  /** Out of his hands, to be sent in the same save. */
  function take(p: Player, goods: Goods[], id: number): ItemStack[] | undefined {
    const picks = pick(hands(p), goods, sound);
    if (!picks) return undefined;
    const stacks = picks.map((x) => ctx.inventory.takeSlot(x.box, x.slot, x.qty)!);
    if (stacks.length) ctx.events.emit('goods.moved', { how: 'contract', from: { player: p.id }, to: { contract: id }, stacks, ref: id });
    return stacks;
  }
  ctx.intent('contract.offer', async (p, { entity, terms: asked, pay, deposit, hours, to }) => {
    const terms = termsOf(asked);
    if (!terms || !valid(pay) || !valid(deposit, 0) || (terms.t === 'escort' && deposit.length) || hours < 1 || hours > CONTRACT.hours) return warn(p, 'economy.contract.bad');
    const person = to?.t === 'near' ? to.player : to && (await ctx.service('radio').call('person', { by: p.id, callsign: to.callsign }));
    if (to && (person === undefined || person === p.id || (to.t === 'near' && ctx.entities.get(person)?.kind !== 'player'))) return warn(p, 'economy.contract.nobody');
    // He may have left during the question.
    if (ctx.players.get(p.id) !== p || p.frozen || dead(p)) return;
    const e = stalls.at(p, entity);
    if (!e) return;
    const owner = e.comps.build?.owner;
    const clan = clanOf(ctx, p.id);
    if (owner !== p.id && (clan === undefined || clan !== clanOf(ctx, owner))) return warn(p, 'stall.notYours');
    if ([...all.values()].filter((c) => c.stall === e.id && !ended(c.state)).length >= CONTRACT.most) return warn(p, 'economy.contract.most');
    const id = ctx.newId();
    const stacks = take(p, pay, id);
    if (!stacks) return warn(p, 'stall.cannotPay');
    post({ service: 'economy' }, 'economy.offer', { contract: { id, stall: e.id, author: p.id, by: p.name, ...(person !== undefined && { to: person }), terms, pay, deposit, at: placeAt(ctx, e.pos), until: now() + hours * HOUR_MS }, stacks });
    ctx.toast(p.id, 'success', 'economy.contract.posted');
    // It hangs at the stall; the air only carries the news, and may lose it.
    if (to?.t === 'radio') void ctx.flush().then(() => ctx.service('radio').cast('payload.send', { player: p.id, to: to.callsign, payload: { contract: id }, bytes: 48 }), () => undefined);
  });
  ctx.onEffect('radio.payload', (target, { payload }) => {
    if ('contract' in payload) service.cast('contract.seen', { contract: payload.contract, player: target.id });
  });
  ctx.intent('contract.sign', (p, { contract }) => {
    const c = at(p, contract);
    if (!c) return;
    if (c.state !== 'open' || c.author === p.id || (c.to !== undefined && c.to !== p.id) || now() >= c.until || (busy.get(c.id) ?? 0) > now()) return warn(p, 'economy.contract.tooLate');
    const stacks = take(p, c.deposit, c.id);
    if (!stacks) return warn(p, 'economy.contract.noDeposit');
    busy.set(c.id, now() + BUSY_MS);
    post({ service: 'economy' }, 'economy.sign', { contract: c.id, player: p.id, name: p.name, stacks });
  });
  ctx.intent('contract.collect', (p, { contract }) => {
    if (at(p, contract)) service.cast('contract.collect', { contract, player: p.id });
  });
  ctx.intent('contract.cancel', (p, { contract }) => {
    if (at(p, contract)) service.cast('contract.cancel', { contract, player: p.id });
  });

  // ---- Where it is done --------------------------------------------------------------------------------------------------
  const KEEPS = ['takings', 'chest', 'station', 'vehicle'] as const;
  const boxOf = (e: Entity): Container | undefined => KEEPS.map((k) => ctx.inventory.of(e, k)).find((c) => c);
  const withinReach = (p: Player, e: Entity): boolean => !e.ghost && !e.frozen && reaches(p.pos, e.pos, REACH) && ctx.canPerceive(p, e);
  /** The thing he points at, or the nearest one that will do. */
  const target = (p: Player, entity: number | undefined, will: (e: Entity) => boolean): Entity | undefined =>
    (entity === undefined ? [...ctx.entities.near(p.pos, REACH, 'structure'), ...ctx.entities.near(p.pos, REACH, 'vehicle')] : [ctx.entities.get(entity)]).find((e) => e && withinReach(p, e) && will(e));
  const WH = (item: number): number => (item === CELL ? CELL_WH : (content.items.byId(item)?.fuelWh ?? 0));
  /** Charged cells first, then the weakest fuel: nobody burns petrol for the last watt-hour. */
  function fuelFor(p: Player, wh: number): Goods[] {
    let left = wh;
    return [...new Set(hands(p).flatMap((c) => c.slots).flatMap((s) => (s && WH(s.item) ? [s.item] : [])))].toSorted((a, b) => WH(a) - WH(b)).flatMap((item) => {
      const qty = Math.min(holds(hands(p), item, sound), Math.ceil(left / WH(item)));
      if (left <= 0 || !qty) return [];
      left -= qty * WH(item);
      return [{ item, qty }];
    });
  }
  function carry(p: Player, c: Contract, e: Entity, goods: Goods[]): void {
    const box = boxOf(e)!;
    const stacks = pick(hands(p), goods, sound)!.map((x) => {
      const stack = ctx.inventory.takeSlot(x.box, x.slot, x.qty)!;
      const left = ctx.inventory.add(box, stack);
      // A full box is no reason not to pay: the rest waits at its foot.
      if (left) ctx.inventory.drop(p.pos, [{ ...stack, qty: left }]);
      return stack;
    });
    ctx.events.emit('goods.moved', { how: 'contract', from: { player: p.id }, to: { entity: e.id }, stacks, ref: c.id });
  }
  ctx.intent('contract.prove', (p, { contract, entity }) => {
    const c = all.get(contract);
    if (!c || c.signer !== p.id) return warn(p, 'error.gone');
    if (c.state !== 'signed' || now() >= c.until) return warn(p, 'economy.contract.over');
    if ((busy.get(c.id) ?? 0) > now()) return;
    const { terms } = c;
    const proof = (said: Omit<Proof, 'contract' | 'player'>): void => {
      busy.set(c.id, now() + BUSY_MS);
      post({ service: 'economy' }, 'economy.proof', { contract: c.id, player: p.id, ...said });
    };
    if (terms.t === 'delivery' || terms.t === 'energy') {
      if (!isIn(ctx, p.pos, terms.to)) return warn(p, 'economy.contract.elsewhere');
      const e = target(p, entity, (x) => x.comps.build?.owner === c.author && !!boxOf(x));
      if (!e) return warn(p, 'economy.contract.noBox');
      const goods = terms.t === 'energy' ? fuelFor(p, terms.wh - c.wh) : missing(terms.goods, c.done).flatMap(({ item, qty }) => {
        const n = Math.min(qty, holds(hands(p), item, sound));
        return n ? [{ item, qty: n }] : [];
      });
      if (!goods.length) return warn(p, 'economy.contract.empty');
      carry(p, c, e, goods);
      proof(terms.t === 'energy' ? { wh: goods.reduce((n, g) => n + g.qty * WH(g.item), 0) } : { goods });
      return ctx.toast(p.id, 'success', 'economy.contract.brought');
    }
    if (terms.t === 'relay') {
      const e = target(p, entity, (x) => x.comps.node?.role === 'repeater' && x.comps.build?.owner === p.id && zoneIdAt(x.pos.x, x.pos.y) === terms.cell);
      if (!e) return warn(p, 'economy.contract.noRepeater');
      proof({ node: e.id });
      return ctx.toast(p.id, 'success', 'economy.contract.relaying');
    }
    const author = ctx.entities.get(c.author);
    if (!author || !reaches(p.pos, author.pos, SIDE_BY_SIDE)) return warn(p, 'economy.contract.apart');
    if (c.started && isIn(ctx, p.pos, terms.to)) return proof({ escort: 'to' });
    if (c.started || !isIn(ctx, p.pos, terms.from)) return warn(p, 'economy.contract.elsewhere');
    proof({ escort: 'from' });
    ctx.toast(p.id, 'success', 'economy.contract.escorting');
  });
  ctx.events.on('player.died', ({ player }) => {
    for (const c of all.values()) if (c.author === player && c.started && c.state === 'signed') return service.cast('contract.fell', { player });
  });

  // ---- The stall itself --------------------------------------------------------------------------------------------------
  ctx.guard('structure.remove', (_p, e) => (stalls.defOf(e) && [...all.values()].some((c) => c.stall === e.id && c.held.length) ? 'stall.escrow' : undefined));
  ctx.events.on('structure.removed', ({ entity, structure, at: place }) => {
    if (content.structures.get(structure)?.stall) ctx.mail({ service: 'economy' }, 'economy.fallen', { stall: entity, at: place });
  });
}
