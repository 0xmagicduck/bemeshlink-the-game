import { ORES, type Ore } from '@bml/content/p-mines/rocks';
import { content } from '@bml/content';
import { type Pos, ZONE_TILES, distance, heightAt, tileKey, tileOf, zoneIdAt, zoneOrigin } from '@bml/shared';
import { type Vein, VEIN_REACH, inVein, oreWeight, veinContent, veinTiles } from '@bml/shared/rules/p-mines/index';
import type { ServerContext, Zone } from '../../core/api.ts';
import { isOpen } from './tools.ts';

/**
 * What is known of one tile of a mine and is not in the ground itself: a roof about to fall, a pocket of gas, a spring. `gas` and
 * `water` are percents at `at`, both integrated from there. A spring that has given nothing yet keeps `water` at 0 and exists.
 */
export type Spot = Pos & { key: number; zone: number; /** Strain of the roof, 0 when it holds */ roof: number; gas: number; water: number | undefined; at: number };
/** What this lot keeps on a zone. */
export type ZoneData = { /** Levels whose veins were drawn */ levels?: number[]; /** Levels whose crates were filled */ crates?: number[]; /** Veins to open once their level is awake, and what is dug there known */ orders?: { ore: number; level: number }[] };
const ORE_ID = new Map<string, number>(ORES.map((o) => [o.item, content.items.need(o.item).id]));
const ORE_BY_ID = new Map<number, Ore>(ORES.map((o) => [ORE_ID.get(o.item)!, o]));
export const oreOf = (item: number): Ore => ORE_BY_ID.get(item)!;
/** Veins of a level: a walker with a hammer crosses one every few minutes. */
const VEINS = [34, 26] as const;
const MARGIN = VEIN_REACH + 2;

/** Hidden things of the zones of this process. Nothing of it comes from the seed: what is not dug yet cannot be computed by a player. */
export class Store {
  readonly spots = new Map<number, Spot>();
  readonly veins = new Map<number, Vein[]>();
  #dirtySpots = new Set<number>();
  #dirtyVeins = new Set<Vein & { zone: number }>();
  #ctx: ServerContext;

  constructor(ctx: ServerContext) {
    this.#ctx = ctx;
    ctx.zones.preload(async (zone) => {
      const [tiles, veins] = await Promise.all([
        ctx.db.query<{ tile: string; roof: number; gas: number; water: number; at: string }>('SELECT tile, roof, gas, water, at FROM mine_tiles WHERE zone_id = $1', [zone]),
        ctx.db.query<{ id: string; level: number; x: number; y: number; ore: number; richness: number; remaining: number }>('SELECT id, level, x, y, ore, richness, remaining FROM mine_veins WHERE zone_id = $1', [zone]),
      ]);
      this.#forget(zone);
      for (const r of tiles.rows) this.spots.set(Number(r.tile), { ...tileOf(Number(r.tile)), key: Number(r.tile), zone, roof: r.roof, gas: r.gas, water: r.water > 0 ? r.water - 1 : undefined, at: Number(r.at) });
      this.veins.set(zone, veins.rows.filter((v) => ORE_BY_ID.has(v.ore)).map((v) => ({ ...v, id: Number(v.id), zone })));
    });
    ctx.zones.onUnload((zone) => void this.#leaving.add(zone.id));
    ctx.zones.onLevel((zone, level) => {
      const data = ctx.zones.data<ZoneData>(zone, () => ({}));
      const due = data.orders?.filter((o) => o.level === level) ?? [];
      if (!due.length) return;
      data.orders = data.orders!.filter((o) => o.level !== level);
      for (const { ore } of due) this.order(zone, level, ore);
    });
    ctx.onReset(() => [this.spots, this.veins, this.#dirtySpots, this.#dirtyVeins, this.#leaving].forEach((m) => m.clear()));
    ctx.persist<{ spots: (Spot | number)[]; veins: (Vein & { zone: number })[] }>({
      copy: () => {
        if (!this.#dirtySpots.size && !this.#dirtyVeins.size && !this.#leaving.size) return undefined;
        const copy = { spots: [...this.#dirtySpots].map((k) => (this.spots.has(k) ? { ...this.spots.get(k)! } : k)), veins: [...this.#dirtyVeins].map((v) => ({ ...v })) };
        this.#dirtySpots.clear();
        this.#dirtyVeins.clear();
        for (const zone of this.#leaving) this.#forget(zone);
        this.#leaving.clear();
        return copy;
      },
      write: async (tx, { spots, veins }) => {
        const gone = spots.filter((s) => typeof s === 'number');
        const kept = spots.filter((s) => typeof s !== 'number');
        if (gone.length) await tx.query('DELETE FROM mine_tiles WHERE tile = ANY($1::bigint[])', [gone]);
        if (kept.length) await tx.query(
          `INSERT INTO mine_tiles (tile, zone_id, roof, gas, water, at) SELECT * FROM unnest($1::bigint[], $2::int[], $3::smallint[], $4::smallint[], $5::smallint[], $6::bigint[])
           ON CONFLICT (tile) DO UPDATE SET roof = EXCLUDED.roof, gas = EXCLUDED.gas, water = EXCLUDED.water, at = EXCLUDED.at`,
          [kept.map((s) => s.key), kept.map((s) => s.zone), kept.map((s) => s.roof), kept.map((s) => Math.round(s.gas)), kept.map((s) => (s.water === undefined ? 0 : Math.round(s.water) + 1)), kept.map((s) => Math.round(s.at))],
        );
        // An exhausted vein is gone: the director opens others.
        const empty = veins.filter((v) => v.remaining <= 0);
        const alive = veins.filter((v) => v.remaining > 0);
        if (empty.length) await tx.query('DELETE FROM mine_veins WHERE id = ANY($1::bigint[])', [empty.map((v) => v.id)]);
        if (alive.length) await tx.query(
          `INSERT INTO mine_veins (id, zone_id, level, x, y, ore, richness, remaining) SELECT * FROM unnest($1::bigint[], $2::int[], $3::smallint[], $4::int[], $5::int[], $6::int[], $7::smallint[], $8::int[])
           ON CONFLICT (id) DO UPDATE SET remaining = EXCLUDED.remaining`,
          [alive.map((v) => v.id), alive.map((v) => v.zone), alive.map((v) => v.level), alive.map((v) => v.x), alive.map((v) => v.y), alive.map((v) => v.ore), alive.map((v) => v.richness), alive.map((v) => v.remaining)],
        );
      },
    });
  }
  /** Zones on their way out: dropped once their last state is copied. */
  #leaving = new Set<number>();
  #forget(zone: number): void {
    for (const s of this.spots.values()) if (s.zone === zone) this.spots.delete(s.key);
    this.veins.delete(zone);
  }

  /** Changes what is known of a tile; forgotten when nothing is left of it. */
  spot(at: Pos, change: Partial<Pick<Spot, 'roof' | 'gas' | 'water' | 'at'>>): Spot {
    const key = tileKey(at.x, at.y, at.level);
    const spot = this.spots.get(key) ?? { x: at.x, y: at.y, level: at.level, key, zone: zoneIdAt(at.x, at.y), roof: 0, gas: 0, water: undefined, at: this.#ctx.clock.now() };
    Object.assign(spot, change);
    if (!spot.roof && spot.gas <= 0 && spot.water === undefined) this.spots.delete(key);
    else this.spots.set(key, spot);
    this.#dirtySpots.add(key);
    return spot;
  }

  // ---- Veins ----------------------------------------------------------------------------------------------------
  /** Veins of a level of a zone of this process, drawn the first time somebody asks. */
  of(zone: Zone, level: number): Vein[] {
    const list = this.veins.get(zone.id) ?? [];
    this.veins.set(zone.id, list);
    const data = this.#ctx.zones.data<ZoneData>(zone, () => ({}));
    if (level < 0 && !data.levels?.includes(level)) {
      data.levels = [...(data.levels ?? []), level];
      this.#ctx.touch(zone);
      for (let n = VEINS[level >= -3 ? 0 : 1]; n > 0; n--) this.open(zone, level);
    }
    return list.filter((v) => v.level === level && v.remaining > 0);
  }
  /** A new vein, in full rock: neither in a cave nor where somebody has dug, as far as a few tries find some. `ore` and `near` are for the tests and the director. */
  open(zone: Zone, level: number, ore?: number, near?: { x: number; y: number }, richness?: number): Vein | undefined {
    const { rng } = this.#ctx;
    const origin = zoneOrigin(zone.id);
    const id = this.#ctx.newId();
    const rich = richness ?? Math.min(1 + Math.floor(rng.next() * rng.next() * 5.5) + (level <= -4 ? 1 : 0), 5);
    const places = Array.from({ length: 9 }, () => ({ x: origin.x + rng.int(MARGIN, ZONE_TILES - MARGIN), y: origin.y + rng.int(MARGIN, ZONE_TILES - MARGIN) }));
    const { x, y } = near ?? places.find((at) => !veinTiles({ id, ...at, richness: rich }).some((t) => isOpen(this.#ctx, { ...t, level }))) ?? places[0]!;
    const biome = this.#ctx.ask('biome', { x, y, level: 0 }) ?? 'plain';
    const height = heightAt(x, y);
    const drawn = ore ?? ORE_ID.get(rng.weighted(Object.fromEntries(ORES.map((o) => [o.item, oreWeight(o, -level, biome, height)]))) ?? '');
    if (drawn === undefined) return undefined;
    const vein = { id, level, x, y, ore: drawn, richness: rich, remaining: 0, zone: zone.id };
    vein.remaining = veinContent(vein);
    const list = this.veins.get(zone.id) ?? [];
    list.push(vein);
    this.veins.set(zone.id, list);
    this.#dirtyVeins.add(vein);
    return vein;
  }
  /** A vein asked for by the director: at once, or when somebody first comes to its level. */
  order(zone: Zone, level: number, ore: number): void {
    const { x, y } = zoneOrigin(zone.id);
    this.#ctx.touch(zone);
    if (this.#ctx.tiles.get(x, y, level)) {
      this.of(zone, level);
      this.open(zone, level, ore);
    } else (this.#ctx.zones.data<ZoneData>(zone, () => ({})).orders ??= []).push({ ore, level });
  }
  /** The vein a tile belongs to. */
  at({ x, y, level }: Pos): Vein | undefined {
    const zone = this.#zone(x, y);
    return zone && this.of(zone, level).find((v) => inVein(v, x, y));
  }
  near(at: Pos, radius: number): Vein[] {
    const found: Vein[] = [];
    for (const zone of this.#ctx.zones.list()) {
      const o = zoneOrigin(zone.id);
      if (at.x < o.x - radius || at.x > o.x + ZONE_TILES + radius || at.y < o.y - radius || at.y > o.y + ZONE_TILES + radius) continue;
      for (const v of this.of(zone, at.level)) if (distance(at, { x: v.x + 0.5, y: v.y + 0.5 }) <= radius) found.push(v);
    }
    return found;
  }
  /** Takes ore out. True when that was the last of it. */
  take(vein: Vein, qty: number): boolean {
    vein.remaining -= qty;
    this.#dirtyVeins.add(vein as Vein & { zone: number });
    if (vein.remaining > 0) return false;
    const list = this.veins.get(zoneIdAt(vein.x, vein.y));
    if (list?.includes(vein)) list.splice(list.indexOf(vein), 1);
    // The seams left in the walls were the last of it too.
    const seam = content.objects.need(oreOf(vein.ore).seam).id;
    for (const { x, y } of veinTiles(vein)) if (this.#ctx.tiles.get(x, y, vein.level)?.object === seam) this.#ctx.tiles.set({ x, y, level: vein.level, object: 0 });
    return true;
  }
  #zone(x: number, y: number): Zone | undefined {
    const id = zoneIdAt(x, y);
    for (const z of this.#ctx.zones.list()) if (z.id === id) return z;
    return undefined;
  }
}
