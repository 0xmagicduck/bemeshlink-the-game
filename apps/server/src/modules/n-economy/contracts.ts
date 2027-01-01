import { content } from '@bml/content';
import { type Goods, type ItemStack, type ServerMessages, reaches, zoneIdAt } from '@bml/shared';
import { CELL_WH, CONTRACT, HOUR_MS, NOTICE, type Terms, ended, holds, merged, missing, owed, pick } from '@bml/shared/rules/n-economy/index';
import type { Container, Entity, Player, ServerContext } from '../../core/api.ts';
import { REACH } from '../../core/inventory.ts';
import type { beginners } from './beginner.ts';
import { CELL, KEEPS, clanOf, dead, hands, isIn, placeAt, placeNamed, receives, sees, sound, valid, worth } from './goods.ts';
import type { Contract, Proof } from './service.ts';
import type { Stalls } from './stall.ts';

type View = ServerMessages['contract.state'];
/** Tiles around the one who escorts. */
const SIDE_BY_SIDE = 12;
/** Largest time between a proof and the moment every process knows it. */
const BUSY_MS = 10_000;

/** What happens at a stall or at a delivery, in the process where the people are. The service keeps the rest. */
export function contracts(ctx: ServerContext, stalls: Stalls, fresh: ReturnType<typeof beginners>): void {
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
    const state = here ? c.state : known!;
    return {
      id: c.id, terms: c.terms, pay: c.pay, deposit: c.deposit, at: c.at, by: c.by, state, role, until: c.until,
      ...(c.signedBy && state !== 'open' && { signedBy: c.signedBy }),
      // What he brought himself, he knows; whether a relay answers is read at the stall.
      ...(c.signedBy && (here || role === 'signer') && { progress: { done: c.done, wh: Math.min(c.wh, CONTRACT.wh), started: c.started ?? c.node !== undefined, ...(here && { hours: Math.floor(c.hours) }) } }),
      ...(here && { due: owed(c, p.id).some((part) => c.held.includes(part)) }),
    };
  }
  const read = (p: Player, c: Contract): void => {
    if (c.seen[p.id] !== c.state && (p.id === c.author || p.id === c.signer || p.id === c.to)) service.cast('contract.seen', { contract: c.id, player: p.id });
  };
  ctx.intent('contract.list', (p) => {
    // shortcut: a walk through every contract of the world; an index by stall and by player from ten thousand on.
    const list: View[] = [];
    const around = new Set(stalls.near(p).map((e) => e.id));
    for (const c of all.values()) {
      const here = around.has(c.stall);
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
    warn(p, c && view(p, c, false) ? 'economy.contract.atStall' : 'error.gone');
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
    const stand = stalls.at(p, entity);
    if (!stand) return;
    // At the stall itself, what is brought waits with the pay: nobody needs a chest there, and none can be full.
    const home = 'to' in terms && terms.t !== 'escort' && isIn(ctx, stand.pos, terms.to);
    if ((terms.t === 'delivery' || terms.t === 'energy') && !home) {
      // The chest he has just put down may not be saved yet.
      await ctx.flush();
      if (!(await receives(ctx, p.id, terms.to))) return warn(p, 'economy.contract.noChest');
    }
    const person = to?.t === 'near' ? to.player : to && (await ctx.service('radio').call('person', { by: p.id, callsign: to.callsign }));
    if (to && (person === undefined || person === p.id || (to.t === 'near' && !(ctx.entities.get(person)?.kind === 'player' && sees(ctx, p, ctx.entities.get(person)))))) return warn(p, 'economy.contract.nobody');
    // He may have left during the question.
    if (ctx.players.get(p.id) !== p || p.frozen || dead(p)) return;
    const e = stalls.at(p, entity);
    if (!e) return;
    const owner = e.comps.build?.owner;
    const clan = clanOf(ctx, p.id);
    if (owner !== p.id && (clan === undefined || clan !== clanOf(ctx, owner))) return warn(p, 'stall.notYours');
    if ([...all.values()].filter((c) => c.stall === e.id && !ended(c.state)).length >= CONTRACT.most) return warn(p, 'economy.contract.most');
    // The time of somebody has no price here: a pay for it is weighed by the limit alone.
    const [gives, gets] = [worth(pay), terms.t === 'delivery' ? worth(terms.goods) : terms.t === 'energy' ? terms.wh / CELL_WH : undefined];
    if (!fresh.mayLose(p, gives - (gets ?? 0))) return warn(p, 'trade.giftLimit');
    if (gets !== undefined && fresh.warns(p, `contract:${JSON.stringify([terms, pay])}`, gives, gets)) return;
    const id = ctx.newId();
    const stacks = take(p, pay, id);
    if (!stacks) return warn(p, 'stall.cannotPay');
    fresh.lost(p, gives - (gets ?? 0));
    post({ service: 'economy' }, 'economy.offer', { contract: { id, stall: e.id, author: p.id, by: p.name, home, ...(person !== undefined && { to: person }), terms, pay, deposit, at: placeAt(ctx, e.pos), until: now() + hours * HOUR_MS }, stacks });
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
    // What he leaves may never come back. The client has shown it to him, whoever he is.
    const risk = worth(c.deposit);
    if (!fresh.mayLose(p, risk)) return warn(p, 'trade.giftLimit');
    const stacks = take(p, c.deposit, c.id);
    if (!stacks) return warn(p, 'economy.contract.noDeposit');
    fresh.lost(p, risk);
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
  /** Out of his hands, into the box or, without one, into the escrow. Only what went in counts: the rest stays with him. */
  function carry(p: Player, c: Contract, goods: Goods[], e: Entity, box?: Container): ItemStack[] {
    const stacks = pick(hands(p), goods, sound)!.flatMap((x) => {
      const stack = ctx.inventory.takeSlot(x.box, x.slot, x.qty)!;
      const left = box ? ctx.inventory.add(box, stack) : 0;
      // Back where it was: the slot has just been freed.
      if (left) ctx.inventory.add(x.box, { ...stack, qty: left });
      return left < stack.qty ? [{ ...stack, qty: stack.qty - left }] : [];
    });
    if (stacks.length) ctx.events.emit('goods.moved', { how: 'contract', from: { player: p.id }, to: { entity: e.id }, stacks, ref: c.id });
    return stacks;
  }
  /** What he could take back once it is counted would be paid twice. */
  const open = (p: Player, e: Entity, box: Container, stack: ItemStack): boolean => !ctx.allowed('container.open', p, e) && !ctx.allowed('item.move', p, box, undefined, stack);
  const done = (p: Entity, c: Contract): void => ctx.toast(p.id, 'success', 'economy.contract.done', { place: c.at.name });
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
      const goods = terms.t === 'energy' ? fuelFor(p, terms.wh - c.wh) : missing(terms.goods, c.done).flatMap(({ item, qty }) => {
        const n = Math.min(qty, holds(hands(p), item, sound));
        return n ? [{ item, qty: n }] : [];
      });
      if (!goods.length) return warn(p, 'economy.contract.empty');
      // Before the stall of the contract, when that is the place: with the pay, for the author alone.
      const counter = c.home && (entity === undefined || entity === c.stall) ? stalls.near(p).find((x) => x.id === c.stall) : undefined;
      const owned = target(p, entity, (x) => x.comps.build?.owner === c.author && !!boxOf(x));
      const shut = target(p, entity, (x) => x.comps.build?.owner === c.author && !!boxOf(x) && !open(p, x, boxOf(x)!, { item: goods[0]!.item, qty: 1 }));
      const e = counter ?? shut;
      if (!e) return warn(p, owned ? 'economy.contract.openBox' : 'economy.contract.noBox');
      const stacks = carry(p, c, goods, e, counter ? undefined : boxOf(e)!);
      if (!stacks.length) {
        // He came, and it is not his fault: the end of the contract will know.
        void ctx.flush().then(() => service.cast('contract.full', { contract: c.id, player: p.id }), () => undefined);
        return warn(p, 'economy.contract.full');
      }
      const given = merged(stacks);
      const wh = given.reduce((n, g) => n + g.qty * WH(g.item), 0);
      proof({ ...(terms.t === 'energy' ? { wh } : { goods: given }), ...(counter && { stacks }) });
      const whole = terms.t === 'energy' ? c.wh + wh >= terms.wh : !missing(terms.goods, merged([...c.done, ...given])).length;
      return whole ? done(p, c) : ctx.toast(p.id, 'success', 'economy.contract.brought');
    }
    if (terms.t === 'relay') {
      const e = target(p, entity, (x) => x.comps.node?.role === 'repeater' && [p.id, c.author].includes(x.comps.build?.owner ?? 0) && zoneIdAt(x.pos.x, x.pos.y) === terms.cell);
      if (!e) return warn(p, 'economy.contract.noRepeater');
      // One of the author counts when it was silent: he pays to have it repaired, not for what already worked.
      if (e.comps.build?.owner === c.author && c.working?.includes(e.id)) return warn(p, 'economy.contract.answering');
      proof({ node: e.id });
      return ctx.toast(p.id, 'success', 'economy.contract.relaying');
    }
    const author = ctx.entities.get(c.author);
    if (!author || !reaches(p.pos, author.pos, SIDE_BY_SIDE)) return warn(p, 'economy.contract.apart');
    if (c.started && isIn(ctx, p.pos, terms.to)) {
      proof({ escort: 'to' });
      ctx.toast(author.id, 'success', 'economy.contract.arrived');
      return done(p, c);
    }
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
