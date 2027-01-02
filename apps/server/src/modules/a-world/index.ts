import { content, stackSize } from '@bml/content';
import { type ItemStack, type Pos, type Rng, type Vec, ZONE_TILES, type ZoneTerrain, indexInZone, lonLatToTile, wrapX, zoneIdAt, zoneOrigin } from '@bml/shared';
import type { ServerContext, ServerModule, Zone } from '../../core/api.ts';
import type { Surface } from './generate.ts';
import { type Hidden, drawHidden, levelOf } from './hidden.ts';
import { MAP_FILES, mapPrint } from './map.ts';
import { MAX_ZOOM } from './overview.ts';
import { Generator } from './pool.ts';

/** Surfaces kept, 0.8 MB each: every level of a zone starts from its surface. */
const KEPT = 12;
const KEPT_PICTURES = 400;
const ATTRIBUTION = { text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' };

type Source = { surface: Surface; hidden: Hidden };
/** `landing`: he has not stood on dry open ground yet. */
type Arrival = { landing?: true };
type Filled = { /** Levels whose crates and furniture have been put there */ levels: number[] };

/** The world: what the map and the seed show, what the draw hides, and the overview map. */
export const module: ServerModule = {
  async setup(ctx) {
    const files = MAP_FILES(ctx.config.env);
    const generator = new Generator({ files, seed: ctx.config.seed }, (message, fields) => ctx.log('warn', message, fields));
    ctx.gauge('terrain_ms', () => generator.lastMs);

    // ---- Zones ----------------------------------------------------------------------------------------------------
    const sources = new Kept<number, Source>(KEPT);
    const hiddenOf = async (zone: number, surface: Surface): Promise<Hidden> => {
      const read = async (): Promise<Hidden | undefined> => (await ctx.db.query<{ hidden: Hidden }>('SELECT hidden FROM world_hidden WHERE zone_id = $1', [zone])).rows[0]?.hidden;
      const known = await read();
      if (known) return known;
      // A neighbour may be drawing the same zone: the first one saved is the world.
      await ctx.db.query('INSERT INTO world_hidden (zone_id, hidden) VALUES ($1, $2) ON CONFLICT (zone_id) DO NOTHING', [zone, drawHidden(ctx.rng, zone, surface)]);
      return (await read())!;
    };
    const source = (zone: number): Promise<Source> =>
      sources.get(zone, async () => {
        const surface = await generator.zone(zone);
        return { surface, hidden: await hiddenOf(zone, surface) };
      });
    /** False while another generator gives the ground: a test. */
    let ours = false;
    ctx.terrain.provide(async (zone, level) => {
      ours = true;
      const { surface, hidden } = await source(zone);
      return levelOf(zone, level, surface, hidden);
    });

    // Crates, and the furniture that is a structure: once in the life of the zone.
    const fill = async (zone: Zone, level: number, terrain: ZoneTerrain): Promise<void> => {
      if (!ours) return;
      if (ctx.zones.data<Filled>(zone, () => ({ levels: [] })).levels.includes(level)) return;
      const { surface, hidden } = await source(zone.id);
      // It may have gone, or been dropped and read again, during the wait.
      if (![...ctx.zones.list()].includes(zone)) return;
      const filled = ctx.zones.data<Filled>(zone, () => ({ levels: [] }));
      if (filled.levels.includes(level)) return;
      filled.levels.push(level);
      ctx.touch(zone);
      const origin = zoneOrigin(zone.id);
      const put = (key: string, x: number, y: number, rot: number, loot: string | undefined): boolean => {
        const def = content.structures.get(key);
        // The map may have changed since the draw.
        if (!def || ctx.tiles.blocked(origin.x + x, origin.y + y, level) || terrain.ground[indexInZone(x, y)] === 0) return false;
        const slots = def.slots ? rollLoot(loot, def.slots, ctx.rng) : undefined;
        ctx.entities.spawn({ kind: 'structure', def: def.id, pos: { x: origin.x + x + 0.5, y: origin.y + y + 0.5, level }, comps: { hp: { now: def.hp, max: def.hp }, build: { rot, tier: def.tier ?? 1, decay: 0, access: 'everyone' } }, ...(slots && { containers: [{ kind: 'chest', slots }] }) });
        return true;
      };
      // The plants came after the draw, and one may stand on the crate of a camp: it keeps its neighbours free.
      for (const [l, x, y, loot] of hidden.crates) if (l === level && !put('forgotten-crate', x, y, 0, loot)) put('forgotten-crate', x, y + 1, 0, loot);
      for (const f of surface.furniture) if (f.level === level) put(f.key, f.x, f.y, f.rot, f.loot);
    };
    ctx.zones.onLevel((zone, level, terrain) => void fill(zone, level, terrain).catch((e: Error) => ctx.log('warn', 'zone not furnished', { error: e.message })));

    // ---- Arrival --------------------------------------------------------------------------------------------------
    // The point drawn in a cell may be in a canal, or the cell all sea. Whoever leaves before he is on dry ground finds the same help when he returns.
    ctx.events.on('player.entered', ({ player, firstTime }) => {
      const p = ctx.players.get(player);
      if (p && firstTime) {
        ctx.data<Arrival>(p, () => ({})).landing = true;
        ctx.touch(p);
      }
      void settle(player).catch((e: Error) => ctx.log('warn', 'no ground to stand on', { error: e.message }));
    });
    const settle = async (player: number): Promise<void> => {
      // Once to leave the water, once more if somebody has built on that very place.
      for (let n = 0; n < 3; n++) {
        const p = ctx.players.get(player);
        if (!p || p.frozen || p.pos.level !== 0) return;
        const arrival = ctx.data<Arrival>(p, () => ({}));
        const fits = (x: number, y: number): boolean => {
          // Never into a closed room: it may be the base of somebody else.
          if (ctx.tiles.blocked(x, y, 0) || ctx.roomOf({ x, y, level: 0 })) return false;
          const ground = content.grounds.byId(ctx.tiles.get(x, y, 0)!.ground)!;
          if (!arrival.landing) return true;
          // Nor between houses that meet at the edge of two zones, with no way out. Asked once: on an islet, the best there is will do.
          return !ground.water && !ground.cover && (n > 0 || leads({ x, y }, (x, y) => !ctx.tiles.blocked(x, y, 0)));
        };
        // Whoever returns to his own closed room stays there.
        const stands = (): boolean => {
          const [x, y] = [Math.floor(p.pos.x), Math.floor(p.pos.y)];
          return arrival.landing ? fits(x, y) : !ctx.tiles.blocked(x, y, 0);
        };
        if (stands()) {
          if (arrival.landing) {
            delete arrival.landing;
            ctx.touch(p);
          }
          return;
        }
        const near = nearest({ x: Math.floor(p.pos.x), y: Math.floor(p.pos.y) }, NEAR, fits);
        const to = near ? { x: near.x + 0.5, y: near.y + 0.5, level: 0 } : await nearestGround(p.pos);
        // He may have left during the wait, or walked out of the ford.
        if (ctx.players.get(player) === p && !p.frozen && !stands()) await ctx.players.teleport(p, to);
      }
    };
    const searches = new Map<number, Promise<Pos>>();
    /** Open ground of the zone, or of one of the nearest that the map of the world shows out of the water. One search for all those of a zone. */
    const nearestGround = (from: Pos): Promise<Pos> => {
      const start = zoneIdAt(from.x, from.y);
      const search = async (): Promise<Pos> => {
        const here = zoneOrigin(start);
        for (const zone of [start, ...(await generator.land(start))]) {
          const spot = openTile(await ctx.terrain.read(zone, 0), zone === start ? { x: Math.floor(from.x - here.x), y: Math.floor(from.y - here.y) } : undefined);
          if (spot) return { x: zoneOrigin(zone).x + spot.x + 0.5, y: zoneOrigin(zone).y + spot.y + 0.5, level: 0 };
        }
        // Far from any coast: where the game starts.
        return { ...lonLatToTile({ lon: 4.3517, lat: 50.8466 }), level: 0 };
      };
      const found = searches.get(start) ?? search().finally(() => searches.delete(start));
      searches.set(start, found);
      return found;
    };

    // ---- Overview map -----------------------------------------------------------------------------------------------
    const print = mapPrint(files, ctx.config.seed);
    if (!(await sameMap(ctx.db, print))) ctx.log('error', 'not the map or the seed this world began with: walls and roads have moved under what its players built. See tools/a-world/README.md');
    const pictures = new Kept<string, Uint8Array>(KEPT_PICTURES);
    ctx.route('GET', '/api/a-world/map', (_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' }).end(JSON.stringify({ tiles: '/api/a-world/map/{z}/{x}/{y}.png', names: '/api/a-world/map/{z}/{x}/{y}.json', tileSize: 256, minzoom: 0, maxzoom: MAX_ZOOM, attribution: ATTRIBUTION }));
    });
    ctx.route('GET', '/api/a-world/map/', async (req, res, url) => {
      const [, place = '', type] = /\/map\/(\d{1,2}\/\d{1,5}\/\d{1,5})\.(png|json)$/.exec(url.pathname) ?? [];
      const [z, x, y] = place.split('/').map(Number);
      if (!type || z === undefined || x === undefined || y === undefined || z > MAX_ZOOM || x >= 2 ** z || y >= 2 ** z) return void res.writeHead(404).end();
      const key = `${place}.${type}`;
      const etag = `"${print}/${key}"`;
      const headers = { 'cache-control': 'public, max-age=604800', etag };
      if (req.headers['if-none-match'] === etag) return void res.writeHead(304, headers).end();
      try {
        const body = await pictures.get(key, () => generator.picture(z, x, y, type === 'json'));
        res.writeHead(200, { ...headers, 'content-type': type === 'json' ? 'application/json' : 'image/png', 'content-length': body.length }).end(body);
      } catch {
        // Too many wait, or the thread has died, which it says itself. The path is where somebody looks, perhaps his own cell: not in the log.
        res.writeHead(503, { 'retry-after': '2' }).end();
      }
    });

    // ---- Tests -------------------------------------------------------------------------------------------------------
    // What the generator hides cannot be computed by a test: it asks where the nearest one is, zone after zone to the east.
    ctx.command('find', { test: true }, async (_session, [kind, level, x, y]) => {
      for (let k = 0; k < 60; k++) {
        const zone = zoneIdAt(wrapX(Number(x) + k * ZONE_TILES), Number(y));
        const poi = (await source(zone)).hidden.pois.find((p) => p.kind === kind && p.level === Number(level));
        if (poi) return [zoneOrigin(zone).x + poi.x, zoneOrigin(zone).y + poi.y].map(String);
      }
      throw new Error(`no ${kind} around`);
    });
  },
};

/** Shares what is being made and keeps the last ones made. A failure is not kept. */
export class Kept<K, V> {
  #max: number;
  #running = new Map<K, Promise<V>>();
  #made = new Map<K, V>();
  constructor(max: number) {
    this.#max = max;
  }
  get(key: K, make: () => Promise<V>): Promise<V> {
    const made = this.#made.get(key);
    if (made !== undefined) {
      this.#keep(key, made);
      return Promise.resolve(made);
    }
    const running = this.#running.get(key) ?? make().then((v) => (this.#keep(key, v), v)).finally(() => this.#running.delete(key));
    this.#running.set(key, running);
    return running;
  }
  #keep(key: K, value: V): void {
    this.#made.delete(key);
    this.#made.set(key, value);
    if (this.#made.size > this.#max) this.#made.delete(this.#made.keys().next().value!);
  }
}

/** Remembers the map and the seed of the world, until a first zone is drawn from them. False when they are not those any more. */
export async function sameMap(db: Pick<ServerContext['db'], 'query'>, print: string): Promise<boolean> {
  await db.query('INSERT INTO world_map (id, print) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET print = $1 WHERE NOT EXISTS (SELECT 1 FROM world_hidden)', [print]);
  return (await db.query<{ print: string }>('SELECT print FROM world_map')).rows[0]!.print === print;
}

/** Tiles around a newcomer searched in the world as it is, buildings of players included. Further, in the ground as generated. */
const NEAR = 64;

/** Nearest tile that fits, ring after ring. */
function nearest({ x, y }: Vec, reach: number, fits: (x: number, y: number) => boolean): Vec | undefined {
  for (let r = 0; r <= reach; r++) for (let k = -r; k <= r; k++) for (const [tx, ty] of [[x + k, y - r], [x + k, y + r], [x - r, y + k], [x + r, y + k]] as const) if (fits(tx, ty)) return { x: tx, y: ty };
  return undefined;
}

/** Tiles one must be able to walk on from where the game begins. */
const ROOM_TO_WALK = 100;
/** From here, one gets somewhere. */
function leads(from: Vec, free: (x: number, y: number) => boolean): boolean {
  const seen = new Set([`${from.x},${from.y}`]);
  const queue = [from];
  for (const { x, y } of queue) {
    if (queue.length >= ROOM_TO_WALK) return true;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
      if (seen.has(`${nx},${ny}`) || !free(nx, ny)) continue;
      seen.add(`${nx},${ny}`);
      queue.push({ x: nx, y: ny });
    }
  }
  return false;
}

/** Free tile closest to a place of the zone, its middle by default, with room around it and no roof above. */
export function openTile({ ground, objects }: ZoneTerrain, from: Vec = { x: ZONE_TILES / 2, y: ZONE_TILES / 2 }): Vec | undefined {
  const free = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= ZONE_TILES || y >= ZONE_TILES) return false;
    const g = content.grounds.byId(ground[y * ZONE_TILES + x]!)!;
    return !g.solid && !g.water && !g.cover && !objects[y * ZONE_TILES + x];
  };
  return nearest(from, ZONE_TILES, (x, y) => [-1, 0, 1].every((d) => free(x + d, y) && free(x, y + d)));
}

/** Draws a loot table in as many slots. A table or an item that does not exist gives nothing. */
export function rollLoot(key: string | undefined, slots: number, rng: Rng, depth = 0): (ItemStack | undefined)[] {
  const out: (ItemStack | undefined)[] = [];
  const table = key ? content.loot.get(key) : undefined;
  for (let n = table ? rng.int(...table.rolls) : 0; n > 0; n--) {
    const at = rng.weighted(Object.fromEntries(table!.entries.map((e, i) => [i, e.weight])));
    const entry = table!.entries[Number(at)];
    if (entry?.table && depth < 3) out.push(...rollLoot(entry.table, slots, rng, depth + 1).filter((s) => s !== undefined));
    const item = entry?.item ? content.items.get(entry.item) : undefined;
    if (item) out.push({ item: item.id, qty: Math.min(rng.int(...entry!.qty), stackSize(item.id)) });
  }
  return Array.from({ length: slots }, (_, i) => out[i]);
}
