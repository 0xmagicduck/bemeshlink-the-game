import { content } from '@bml/content';
import { CLAN_PERMISSION, HOME_RIGHT, type ItemDef, type Pos, type StructureDef, footprint, reaches, tileKey, wrapX, zoneIdAt } from '@bml/shared';
import { type Site, placing } from '@bml/shared/rules/q-homes/placing';
import type { Entity, Player, ServerContext, TextParams, Zone } from '../../core/api.ts';
import './contracts.ts';

const BREATHES = new Set(['player', 'mob', 'npc', 'animal', 'vehicle']);
/** Tiles between someone and what he moves, paints or hangs. */
export const EDIT_REACH = 7;

/** What this lot keeps of a zone. Keys are those of `tileKey`. */
export type Ground = {
  /** Floors over the roofs of players */
  upper: Record<string, 1>;
  /** Coverings laid by hand: what was under, and the item to give back */
  laid: Record<string, { under: number; item: number }>;
};
/** Kept on each structure. */
export type Piece = { /** Planter: when it was sown or picked */ since?: number };
/** Kept on each player. */
export type Memory = { bosses: number[]; /** Zones walked, the last ones */ sheets: number[] };

export const defOf = (e: Entity): StructureDef | undefined => (e.kind === 'structure' ? content.structures.byId(e.def) : undefined);
export const tilesOf = (e: Entity): { x: number; y: number }[] => footprint(Math.floor(e.pos.x), Math.floor(e.pos.y), defOf(e)?.size ?? { w: 1, h: 1 }, e.comps.build?.rot ?? 0);
export const centreOf = (def: StructureDef, at: Pos, rot: number): Pos => ({ x: at.x + (rot % 2 ? def.size.h : def.size.w) / 2, y: at.y + (rot % 2 ? def.size.w : def.size.h) / 2, level: at.level });
const PLANKS = content.grounds.need('plank-floor').id;

export type Home = ReturnType<typeof home>;
/** What the parts of the lot share. */
export function home(ctx: ServerContext) {
  const zones = new Map<number, Zone>();
  const ground = (at: { x: number; y: number }): Ground | undefined => {
    const id = zoneIdAt(at.x, at.y);
    let zone = zones.get(id);
    if (!zone) {
      for (const z of ctx.zones.list()) if (z.id === id) zones.set(id, (zone = z));
    }
    return zone && ctx.zones.data<Ground>(zone, () => ({ upper: {}, laid: {} }));
  };
  ctx.zones.onUnload((zone) => void zones.delete(zone.id));
  ctx.onReset(() => zones.clear());

  const h = {
    ctx,
    ground,
    touch: (at: { x: number; y: number }): void => {
      ground(at);
      ctx.touch(zones.get(zoneIdAt(at.x, at.y))!);
    },
    warn: (p: Player, key: string, params?: TextParams): void => ctx.toast(p.id, 'warning', key, params),
    /** `without`: the piece that is being moved. */
    site: (level: number, without?: Entity): Site => ({
      tile: (x, y, l) => {
        const t = ctx.tiles.get(wrapX(x), y, l);
        if (t) return { ground: content.grounds.byId(t.ground), object: content.objects.byId(t.object) };
        // That floor is not awake: what we built there is known all the same.
        return ground({ x: wrapX(x), y })?.upper[tileKey(wrapX(x), y, l)] ? { ground: content.grounds.byId(PLANKS), object: undefined } : undefined;
      },
      structures: (x, y, l) => ctx.entities.structuresAt(wrapX(x), y, l).flatMap((e) => (e === without ? [] : (defOf(e) ?? []))),
      occupied: (x, y) => ctx.entities.near({ x: x + 0.5, y: y + 0.5, level }, 1.2).some((e) => BREATHES.has(e.kind) && Math.abs(e.pos.x - x - 0.5) < 0.8 && Math.abs(e.pos.y - y - 0.5) < 0.8),
    }),
    /** Why it may not stand there: the house first, then whoever owns the ground. */
    refusal(p: Player, def: StructureDef, at: Pos, rot: number, without?: Entity): string | undefined {
      const tiles = footprint(at.x, at.y, def.size, rot);
      if (!tiles.every((t) => ground(t))) return 'error.acrossBorder';
      const why = placing(def, at.x, at.y, rot, at.level, h.site(at.level, without));
      if (why) return why;
      for (const t of tiles) {
        const veto = ctx.allowed('tile.change', p, { x: t.x + 0.5, y: t.y + 0.5, level: at.level });
        if (veto) return veto;
      }
      return undefined;
    },
    claimAt: (at: Pos) => ctx.ask('claim', at),
    /** He may change what stands there although somebody else put it: his house, or he was given the right. */
    decorates(p: Player, at: Pos): boolean {
      const claim = h.claimAt(at);
      if (!claim) return false;
      if (claim.owner === p.id || ((ctx.ask('homeRights', { player: p.id, at }) ?? 0) & HOME_RIGHT.decorate) !== 0) return true;
      const member = ctx.replica('member').get(p.id);
      return claim.clan !== undefined && member?.clan === claim.clan && (member.permissions & CLAN_PERMISSION.build) !== 0;
    },
    /** A structure within his reach that he may change, or the word that says why not. */
    mine(p: Player, id: number, reach = EDIT_REACH): Entity | undefined {
      const e = ctx.entities.get(id);
      const why = !e || e.kind !== 'structure' ? 'error.gone'
        : e.ghost ? 'error.acrossBorder'
        : !reaches(p.pos, e.pos, reach) || !ctx.canPerceive(p, e) ? 'error.tooFar'
        : e.comps.build?.owner === undefined ? 'home.no.map'
        : e.comps.build.owner !== p.id && !h.decorates(p, e.pos) ? 'home.no.right' : undefined;
      if (why) return h.warn(p, why), undefined;
      return e;
    },
    /** In the bag, or at his feet. */
    hand(p: Player, item: number, qty: number): void {
      const left = ctx.inventory.give(p, { item, qty });
      if (left) ctx.inventory.drop(p.pos, [{ item, qty: left }]);
    },
    short: (p: Player, item: ItemDef, n: number): void => h.warn(p, 'home.no.short', { item: { t: 'item', v: item.id }, n }),
  };
  ctx.answer('placing', ({ structure, at, rot }) => {
    const def = content.structures.byId(structure);
    if (!def || !OURS.has(def.category) || def.power?.source === 'solar' || def.power?.source === 'wind') return undefined;
    const why = placing(def, at.x, at.y, rot, at.level, h.site(at.level));
    return why ? { why } : {};
  });
  return h;
}
/** What makes a house. Claims, crops, antennas, traps and machines of the outside keep the rule of lot G. */
const OURS = new Set<StructureDef['category']>(['wall', 'door', 'window', 'roof', 'stair', 'floor', 'furniture', 'decor', 'light', 'storage', 'bed', 'workshop']);
