import { content } from '@bml/content';
import { REGION_ZONES, WORLD_ZONES, type ZoneTerrain, regionOf, zoneIdAt, zoneOf } from '@bml/shared';
import type { Player, ServerContext, ServerModule, Zone } from '../../core/api.ts';
import { rollLoot } from '../a-world/index.ts';
import { breathing } from './air.ts';
import { digging } from './dig.ts';
import { hauling } from './haul.ts';
import { working } from './machines.ts';
import { OLD_LEVELS, shape } from './old.ts';
import { Store } from './store.ts';
import { centre, isOpen, occupied, tileAt } from './tools.ts';

/** One crate for so many tiles of an old gallery. */
const CRATE_EVERY = 90;
type Filled = { crates?: number[] };

export const module: ServerModule = {
  setup(ctx) {
    ctx.terrain.refine((zone, level, terrain) => shape(zone, level, terrain, ctx.config.seed, () => ctx.terrain.read(zone, 0)));
    const store = new Store(ctx);
    const machines = working(ctx, store);
    const { test } = digging(ctx, store);
    breathing(ctx, store, machines, test);
    hauling(ctx, machines);
    ctx.zones.onLevel((zone, level, terrain) => furnish(ctx, zone, level, terrain));
    renewal(ctx, store);
    if (ctx.config.testMode) commands(ctx, store);
  },
};

/** What the last shift left behind: once in the life of the zone. */
function furnish(ctx: ServerContext, zone: Zone, level: number, terrain: ZoneTerrain): void {
  const mine = terrain.pois.find((p) => p.kind === 'dungeon' && p.level === level);
  const filled = ctx.zones.data<Filled>(zone, () => ({}));
  if (!mine || level >= 0 || level < -OLD_LEVELS || filled.crates?.includes(level)) return;
  filled.crates = [...(filled.crates ?? []), level];
  ctx.touch(zone);
  const crate = content.structures.need('forgotten-crate');
  const r = Math.ceil(mine.radius);
  const t = tileAt(mine);
  for (let y = t.y - r; y <= t.y + r; y++) for (let x = t.x - r; x <= t.x + r; x++) {
    const at = { x, y, level };
    // Against a wall, out of the way of the carts.
    if (!isOpen(ctx, at) || isOpen(ctx, { ...at, y: y - 1 }) || occupied(ctx, at) || !ctx.rng.chance(3 / CRATE_EVERY)) continue;
    ctx.entities.spawn({ kind: 'structure', def: crate.id, pos: centre(at), comps: { hp: { now: crate.hp, max: crate.hp }, build: { rot: 0, tier: crate.tier ?? 1, decay: 0, access: 'everyone' } }, containers: [{ kind: 'chest', slots: rollLoot('crate-mine', crate.slots!, ctx.rng) }] });
  }
}

/** A vein that runs out opens another one, elsewhere in the region: as rich as the director keeps that region. */
function renewal(ctx: ServerContext, store: Store): void {
  ctx.events.on('mine.exhausted', ({ ore, at }) => {
    const zone = zoneIdAt(at.x, at.y);
    ctx.service('director').cast('report', { zone, counts: { [`mined:${content.items.byId(ore)!.key}`]: 1 } });
    const { x, y } = zoneOf(zone);
    const corner = (n: number): number => n - (n % REGION_ZONES);
    let to = zone;
    for (let n = 0; n < 8 && to === zone; n++) to = (corner(y) + ctx.rng.int(0, REGION_ZONES - 1)) * WORLD_ZONES + corner(x) + ctx.rng.int(0, REGION_ZONES - 1);
    ctx.mail({ zone: to }, 'mine.vein', { ore, level: at.level });
  });
  ctx.onMail('mine.vein', (to, { ore, level }) => {
    const zone = 'zone' in to && [...ctx.zones.list()].find((z) => z.id === to.zone);
    if (!zone || !content.items.byId(ore)) return;
    const wealth = ctx.replica('region').get(regionOf(zone.id))?.resources ?? 1;
    for (let n = Math.floor(wealth) + Number(ctx.rng.chance(wealth % 1)); n > 0; n--) {
      // Never under somebody: a vein opens in rock nobody has touched.
      store.of(zone, level);
      store.open(zone, level, ore);
    }
  });
}

/** Test mode only: builds without lot G, and puts ore, gas and water where a test wants them. */
function commands(ctx: ServerContext, store: Store): void {
  ctx.command('mine.test', { test: true }, (session, args) => {
    if (session.player !== undefined) ctx.effect(session.player, 'mine.test', { args });
  });
  ctx.onEffect('mine.test', (target, { args: [what = '', key = '', dx = '0', dy = '0', more = ''] }) => {
    const p = ctx.players.get(target.id) as Player | undefined;
    if (!p || !ctx.config.testMode) return;
    const at = { x: Math.floor(p.pos.x) + Number(dx), y: Math.floor(p.pos.y) + Number(dy), level: p.pos.level };
    const zone = [...ctx.zones.list()].find((z) => z.id === zoneIdAt(at.x, at.y));
    if (!zone) return;
    if (what === 'place') {
      const def = content.structures.need(key);
      const e = ctx.entities.spawn({ kind: 'structure', def: def.id, pos: centre(at), comps: { hp: { now: def.hp, max: def.hp }, build: { rot: Number(more) || 0, tier: def.tier ?? 1, decay: 0, owner: p.id, access: 'everyone' } }, ...(def.slots && { containers: [{ kind: 'chest' as const, slots: def.slots }] }) });
      if (e) ctx.events.emit('structure.built', { entity: e.id, structure: def.key, by: p.id });
    } else if (what === 'remove') {
      for (const e of ctx.entities.structuresAt(at.x, at.y, at.level)) {
        const structure = content.structures.byId(e.def)!.key;
        ctx.entities.remove(e);
        ctx.events.emit('structure.removed', { entity: e.id, structure, destroyed: false, at: e.pos });
      }
    } else if (what === 'vein') store.open(zone, at.level, content.items.need(key).id, at, Number(more) || 3);
    else if (what === 'gas') store.spot(at, { gas: 100, at: ctx.clock.now() });
    else if (what === 'spring') store.spot(at, { water: Number(more) || 0, at: ctx.clock.now() });
    // Rows of galleries, one tile out of two, without a word: for the figure of ten thousand tiles.
    else if (what === 'room') for (let y = 0; y < Number(dy); y++) for (let x = 0; x < Number(dx); x++) ctx.tiles.set({ x: Math.floor(p.pos.x) + x, y: Math.floor(p.pos.y) + y, level: at.level, ground: content.grounds.need(key).id, object: 0 });
  });
}

declare module '@bml/shared/registry' {
  interface Mail {
    /** To a zone: a vein has run out somewhere in its region. */
    'mine.vein': { ore: number; level: number };
  }
  interface Effects {
    'mine.test': { args: string[] };
  }
}
