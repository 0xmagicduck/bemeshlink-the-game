import { content } from '@bml/content';
import { type CarrierDef, DRIVER, type Pos, carrierSpeed, reaches } from '@bml/shared';
import type { Veto } from './api.ts';
import type { Core } from './core.ts';
import { REACH } from './inventory.ts';
import { Ent, PlayerEnt } from './world.ts';

const MAX_TOWED = 1;

/**
 * Vehicles and mounts are the same thing: an entity with seats, a speed per ground and its containers. Riders and carts
 * share its position, so the whole group changes level, zone and process in one go.
 */
export class Riding {
  #core: Core;
  constructor(core: Core) {
    this.#core = core;
  }

  def(e: Ent): CarrierDef | undefined {
    return e.kind === 'vehicle' ? content.vehicles.byId(e.def) : e.kind === 'animal' ? content.animals.byId(e.def)?.carrier : undefined;
  }
  /** What the player sits on. */
  carrierOf(p: Ent): Ent | undefined {
    const { ride } = p.comps;
    const carrier = ride && this.#core.world.entities.get(ride.carrier);
    return carrier?.comps.carrier?.riders[ride!.seat] === p.id ? carrier : undefined;
  }
  /** Everyone and everything that moves with this entity, itself included. */
  group(e: Ent): Ent[] {
    const { entities } = this.#core.world;
    let head = this.carrierOf(e) ?? (e.comps.carrier ? e : undefined);
    if (!head) return [e];
    while (head.comps.carrier?.towedBy) {
      const puller = entities.get(head.comps.carrier.towedBy);
      if (puller?.comps.carrier?.tows !== head.id) break;
      head = puller;
    }
    const out: Ent[] = [];
    for (let c: Ent | undefined = head; c; c = c.comps.carrier?.tows ? entities.get(c.comps.carrier.tows) : undefined) {
      out.push(c);
      for (const id of c.comps.carrier?.riders ?? []) {
        const rider = entities.get(id);
        if (rider && this.carrierOf(rider) === c) out.push(rider);
      }
    }
    return out;
  }
  speed(carrier: Ent, at: Pos): number {
    const def = this.def(carrier);
    const ground = this.#core.world.tile(Math.floor(at.x), Math.floor(at.y), at.level)?.ground;
    return def ? carrierSpeed(def, content.grounds.byId(ground ?? 0)) * carrier.speedFactor : 0;
  }

  #near = (p: Ent, e: Ent): Veto => (e.ghost ? 'error.acrossBorder' : !reaches(p.pos, e.pos, REACH) || !this.#core.world.canPerceive(p, e) ? 'error.tooFar' : undefined);
  /** The body, or the cart, goes there: a look through a window or over a fence is not enough. */
  #way = (from: Ent, to: Ent): Veto => (this.#core.world.sight(from.pos, to.pos, 'blocked') ? undefined : 'error.wayBlocked');
  #comps = (e: Ent): NonNullable<Ent['comps']['carrier']> => e.comps.carrier ?? { riders: [], energy: 100 };

  mount(p: PlayerEnt, e: Ent): Veto {
    const { world } = this.#core;
    const def = this.def(e);
    if (!def || !e.persistent || p.frozen || e.frozen) return 'error.notRideable';
    const veto = this.#near(p, e) ?? this.#way(p, e) ?? this.#core.allowed('ride.mount', p, e);
    if (veto) return veto;
    const own = this.#comps(e);
    const riders = Array.from({ length: def.seats }, (_, i) => own.riders[i] ?? 0);
    const seat = riders.findIndex((id) => this.carrierOf(world.entities.get(id) ?? e) !== e);
    if (seat < DRIVER) return 'error.noSeat';
    this.dismount(p);
    riders[seat] = p.id;
    world.set(e, { carrier: { ...own, riders } });
    world.set(p, { ride: { carrier: e.id, seat } });
    world.place(p, e.pos);
    return undefined;
  }
  /** Back in the saddle after a reload, if he had not left it and the carrier is still there. */
  remount(p: PlayerEnt): void {
    if (!p.saddle) return;
    const { carrier, seat, reach } = p.saddle;
    const e = this.#core.world.entities.get(carrier);
    const def = e && this.def(e);
    if (!e || !def || p.comps.ride || seat >= def.seats || e.ghost || e.frozen || !reaches(p.pos, e.pos, reach)) return;
    const riders = Array.from({ length: def.seats }, (_, i) => this.#comps(e).riders[i] ?? 0);
    p.saddle = undefined;
    if (riders[seat]) return;
    riders[seat] = p.id;
    this.#core.world.set(e, { carrier: { ...this.#comps(e), riders } });
    this.#core.world.set(p, { ride: { carrier: e.id, seat } });
    this.#core.world.place(p, e.pos);
  }
  dismount(p: Ent): void {
    if (!p.comps.ride) return;
    const { world } = this.#core;
    const carrier = this.carrierOf(p);
    if (carrier) world.set(carrier, { carrier: { ...this.#comps(carrier), riders: this.#comps(carrier).riders.map((id) => (id === p.id ? 0 : id)) } });
    world.set(p, { ride: undefined });
  }
  hitch(p: PlayerEnt, carrier: Ent, cart?: Ent): Veto {
    const { world } = this.#core;
    const own = this.#comps(carrier);
    const veto = this.#near(p, carrier) ?? (cart && (this.#near(p, cart) ?? this.#way(cart, carrier))) ?? this.#core.allowed('ride.mount', p, carrier) ?? (cart && this.#core.allowed('ride.mount', p, cart));
    if (veto) return veto;
    if (carrier.frozen || cart?.frozen) return 'error.cannotHitch';
    if (!cart) {
      const old = own.tows && world.entities.get(own.tows);
      if (old) world.set(old, { carrier: { ...this.#comps(old), towedBy: undefined } });
      world.set(carrier, { carrier: { ...own, tows: undefined } });
      return undefined;
    }
    // shortcut: one cart, which pulls nothing; a train when lot G or P lays rails.
    if (!this.def(carrier)?.tows || !this.def(cart) || !cart.persistent || cart === carrier || this.group(carrier).filter((e) => e.comps.carrier).length > MAX_TOWED || this.group(cart).length > 1) return 'error.cannotHitch';
    world.set(carrier, { carrier: { ...own, tows: cart.id } });
    world.set(cart, { carrier: { ...this.#comps(cart), towedBy: carrier.id } });
    world.place(cart, carrier.pos);
    return undefined;
  }
}
