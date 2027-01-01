import { type AnyCodec, ProtocolError, Reader } from '@bml/shared';

/** A codec read from dice instead of bytes: samples of every shape a message can take, without listing the messages. */
class Dice extends Reader {
  #seed: number;
  constructor(seed: number) {
    super(new Uint8Array());
    this.#seed = seed * 2654435761 + 1;
  }
  #below(n: number): number {
    this.#seed = (Math.imul(this.#seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((this.#seed / 2 ** 32) * n);
  }
  override get left(): number {
    return 1e9;
  }
  /** Small: the index of a variant, a boolean, a length. */
  override u8 = (): number => this.#below(this.#below(3) ? 2 : 20);
  override u16 = (): number => this.#below(500);
  override u32 = (): number => this.#below(1e6);
  override f32 = (): number => this.#below(100);
  override varint = (): number => 1 + this.#below(3);
  override raw = (n: number): Uint8Array => new Uint8Array(n).fill(97);
}
export function samples(codec: AnyCodec, count: number): unknown[] {
  const out: unknown[] = [];
  for (let seed = 1; out.length < count && seed < count * 60; seed++) {
    try {
      out.push(codec.read(new Dice(seed)));
    } catch (e) {
      if (!(e instanceof ProtocolError)) throw e;
    }
  }
  return out;
}
/** One sample of each shape: which variant, which optional fields, each boolean both ways. */
export function shapes(codec: AnyCodec, max: number): unknown[] {
  const found = new Map<string, unknown>();
  for (const s of samples(codec, 200)) {
    const shape = [...leaves('', s)].map(([path, v]) => (typeof v === 'boolean' || path.endsWith('.t') ? `${path}=${String(v)}` : path)).join();
    if (!found.has(shape)) found.set(shape, s);
  }
  return [...found.values()].slice(0, max);
}
/** Each value inside a message with its path: `snapshot.enter.comps.link.to`. */
export function* leaves(path: string, value: unknown): Generator<[path: string, value: unknown]> {
  if (Array.isArray(value)) for (const v of value) yield* leaves(path, v);
  else if (ArrayBuffer.isView(value)) yield [path, value];
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) yield* leaves(`${path}.${k}`, v);
  else if (value !== undefined) yield [path, value];
}

/**
 * Who may learn a place, and why. `own`: his own place, or one he named himself. `view`: what stands in his area of interest. `earned`:
 * a repeater whose advert he received or that carried his message, at zoom 14. `public`: shown to everybody by the rules of the game.
 */
export type Audience = 'own' | 'view' | 'earned' | 'public';
/** Every place the server can send. A message that gains one fails the tests until somebody has decided who may read it, here. */
export const PLACES: Readonly<Record<string, Audience>> = {
  'welcome.pos': 'own',
  'snapshot.self.pos': 'own',
  'snapshot.enter.comps.pos': 'view',
  'snapshot.change.comps.pos': 'view',
  'snapshot.enter.comps.dir': 'view',
  'snapshot.change.comps.dir': 'view',
  'comps.pos': 'view',
  'comps.dir': 'view',
  'comps.act.dir': 'view',
  // A speed, in tiles per second.
  'comps.velocity': 'view',
  // A card read on a wall, or a sheet of map: what its author had earned, and hung there.
  'comps.display.cell': 'view',
  'chunk.chunk': 'view',
  'tiles.chunk': 'view',
  'chunk.drop.chunks': 'view',
  'effect.pos': 'view',
  'effect.dir': 'view',
  'gather.state': 'own',
  'death.pos': 'own',
  'mine.warning.pos': 'view',
  'mine.collapse.pos': 'view',
  'lift.state.level': 'view',
  // From where he listened, and a wide angle: direction finding is allowed, approximate.
  'radio.bearing.from': 'own',
  'radio.bearing.dir': 'earned',
  'radio.bearing.spread': 'earned',
  // An ore, never somebody.
  'prospect.result.readings.dir': 'own',
  'prospect.result.readings.spread': 'own',
  // His own antenna, seen from it.
  'radio.nodes.nodes.azimuth': 'own',
  'radio.progress.cell': 'earned',
  'radio.map.repeaters.cell': 'earned',
  // Written in the contract by its author.
  'contract.list.list.terms.cell': 'public',
  'contract.state.terms.cell': 'public',
  'clan.state.clan.territory': 'public',
  'clan.territories.list.cells': 'public',
  'world.event.cell': 'public',
  'city.list.cities.cell': 'public',
  // Where the wind goes.
  'weather.windDir': 'public',
};
/** Every place a browser can send: a tile of the game he clicks, in reach. Only the first one comes from the real world, drawn at random in its cell. */
export const SENT_PLACES: readonly string[] = [
  'spawn.choose.pos', 'climb', 'door.toggle', 'inv.useAt', 'face.dir', 'cart.push.dir', 'rail.switch.dir', 'attack.melee.dir', 'attack.ranged.dir', 'lift.go.level', 'move', 'gather.start', 'dig.start',
  'build.place', 'home.move', 'home.cover.tiles', 'home.plan.save', 'home.plan.apply', 'radio.configure.azimuth',
  // Cells he names on a contract or on a sheet he hangs.
  'contract.offer.terms.cell', 'home.display.display.cell',
];
/** The names of a place, or of a direction to one. */
const PLACE = /^(?:x|y|z|dx|dy|pos|level|cell|cells|zone|tile|territory|chunk|chunks|dir|windDir|azimuth|bearing|spread|distance|range|lat|lon|lng|latitude|longitude|accuracy|altitude|heading)$/i;
/** Of a skill, of an effect, of a beast. */
const RANK = /(?:^|\.)(?:skills\.list|buffs\.list|comps)\.level$/;
/** Names that say nothing of a place, wherever they stand. A new one is refused until it is read, and written in one list or the other. */
const HARMLESS = new Set(
  `version t account part data player message container slot seq tick id def leave biome ground object objects at now scale intensity wind celsius from to v power item qty load tint entity wear ref hunger thirst
  fatigue warmth wetness until skill progress known startedAt endsAt station recipe times radius upkeepUntil supplyW drawW chargeWh capacityWh autonomy links chosen arrivesAt target amount loaded capacity reserve
  reloadUntil respawnAt beginnerUntil invulnerableUntil combatUntil npc merchant revision offer stock left city heardAt clan snr rssi notice wh hours freq txPower height battery duty lastHeard unread hops node
  channel words contact room hop of heard noise a b equipment storm color leader role permissions rank share tax startsAt startMinute minutes ourScore theirScore event done total character story faction
  standing fragment mine theirs chapter stations percent trust food water health hardiness yield temper bornAt dueAt readyAt tiles comfort shelter undo claim rights w h ore richness oxygen gas stored nextAt speed
  body skin hair hairTint top bottom rot pattern boss plan index structure carrier cart pigeon before base contract after weight days proposal war max flags held gear hp tier decay owner charge stage seat riders energy
  tows towedBy coat keeper led kind paint open level`.split(/\s+/),
);
/** `undefined`: no place. Otherwise its path in the lists above, or the name nobody has read yet. */
export function placeIn(path: string): { at: string } | { unknown: string } | undefined {
  const name = path.slice(path.lastIndexOf('.') + 1);
  if (!PLACE.test(name) || RANK.test(path)) return HARMLESS.has(name) ? undefined : { unknown: path };
  return { at: /^(?:x|y|z|dx|dy)$/.test(name) || (name === 'level' && /\.(?:pos|from)\.level$/.test(path)) ? path.slice(0, path.lastIndexOf('.')) : path };
}
