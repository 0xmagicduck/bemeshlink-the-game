import type { Readout } from '../../content.ts';
import { type Vec, deltaX, distance } from '../../coords.ts';
import type { ServerEvents } from '../../registry.ts';
import { regionOf } from '../../world.ts';
import type { ChapterState, FragmentDef, StoryCondition } from '../../story.ts';

/** Pure rules of the stories: no clock, no world. Import it as '@bml/shared/rules/o-story/index'. */

export type Fact = Extract<StoryCondition, { fact: unknown }>;
/** The facts of a condition, in the order of the text. What a step has counted is a list in that order. */
export function factsOf(c: StoryCondition): Fact[] {
  if ('fact' in c) return [c];
  if ('all' in c) return c.all.flatMap(factsOf);
  if ('any' in c) return c.any.flatMap(factsOf);
  return 'not' in c ? factsOf(c.not) : [];
}

/** What a condition may look at, for one player, now. */
export type Seen = {
  /** By the order of `factsOf`. */
  counts: readonly number[];
  inPlace: boolean;
  companions: number;
  night: boolean;
  cities: number;
  count(item: string): number;
  readout(r: Readout): boolean;
  standing(faction: string): number;
  remembers(of: string, what: string): boolean;
  /** Held, and can be read. */
  fragment(key: string): boolean;
  chapter(key: string): { state: ChapterState; outcome?: string } | undefined;
  chose(option: string, story: string): boolean;
};
export function meets(condition: StoryCondition, seen: Seen): boolean {
  let n = 0;
  const ask = (c: StoryCondition): boolean => {
    // Every branch is read, even once the answer is known: the counts go by position.
    if ('all' in c) return c.all.map(ask).every(Boolean);
    if ('any' in c) return c.any.map(ask).some(Boolean);
    if ('not' in c) return !ask(c.not);
    if ('fact' in c) return (seen.counts[n++] ?? 0) >= (c.count ?? 1);
    if ('at' in c) return seen.inPlace;
    if ('with' in c) return seen.companions >= c.with;
    if ('has' in c) return seen.count(c.has.item) >= c.has.qty;
    if ('readout' in c) return seen.readout(c.readout);
    if ('standing' in c) return seen.standing(c.standing) >= (c.min ?? -100) && seen.standing(c.standing) <= (c.max ?? 100);
    if ('remembers' in c) return seen.remembers(c.of, c.remembers);
    if ('fragment' in c) return seen.fragment(c.fragment);
    if ('chapter' in c) return (seen.chapter(c.chapter)?.state ?? 'closed') === c.state;
    if ('citiesLinked' in c) return seen.cities >= c.citiesLinked;
    if ('chose' in c) return seen.chose(c.chose, c.in);
    return seen.night === c.night;
  };
  return ask(condition);
}

/** What is short of in the bag, when goods are all a condition asks for. Nothing when it asks for more: then it is not said. */
export function lacking(c: StoryCondition, count: (item: string) => number): { item: string; qty: number }[] {
  const parts = 'all' in c ? c.all : [c];
  return parts.every((x) => 'has' in x) ? parts.flatMap((x) => (count(x.has.item) < x.has.qty ? [{ item: x.has.item, qty: x.has.qty - count(x.has.item) }] : [])) : [];
}

/** Whom an event is about. The other events are about everybody. */
const ABOUT: { [K in keyof ServerEvents]?: (data: ServerEvents[K]) => (number | undefined)[] } = {
  'mob.killed': (d) => [d.killer], 'animal.killed': (d) => [d.killer], 'structure.built': (d) => [d.by], 'structure.destroyed': (d) => [d.by], 'vehicle.destroyed': (d) => [d.by], 'structure.removed': (d) => [d.by],
  'trade.done': (d) => [d.a, d.b], 'goods.moved': (d) => [d.from, d.to].map((p) => ('player' in p ? p.player : undefined)), 'city.linked': () => [], 'chapter.opened': () => [], 'structure.changed': () => [],
};
export function playersOf<K extends keyof ServerEvents>(name: K, data: ServerEvents[K]): number[] {
  const of = ABOUT[name];
  const ids = of ? of(data) : [(data as { player?: number }).player];
  return [...new Set(ids.filter((id) => id !== undefined))];
}
export const matches = (fact: Fact, name: string, data: object): boolean => fact.fact === name && Object.entries(fact.where ?? {}).every(([k, v]) => (data as Record<string, unknown>)[k] === v);

// ---- Words for a place -------------------------------------------------------------------------------------------------
export const WINDS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'] as const;
const FAR = [30, 100, 250, 600, 1200];
/** As the character would say it: a side of the sky and a length of walk. Keys `story.dir.<wind>` and `story.far.<n>`. */
export function bearing(from: Vec, to: Vec): { dir: string; far: string } {
  const turn = Math.atan2(to.y - from.y, deltaX(from.x, to.x)) / (Math.PI / 4);
  const d = distance(from, to);
  return { dir: `story.dir.${WINDS[(Math.round(turn) + 8) % 8]!}`, far: `story.far.${FAR.filter((f) => d >= f).length}` };
}

/**
 * Are these words worth nothing any more? `told`: tiles there were when they were said. An eighth of the sky is wrong by 22.5
 * degrees at most, so whoever walks straight on always comes within sin(22.5) = 0.383 of that: nobody can walk past without being told.
 */
export const stale = (told: number, now: number): boolean => now <= told * 0.4;

// ---- The Register ------------------------------------------------------------------------------------------------------
/**
 * Half of the Register was left in every other region, like the squares of a board: whoever stays at home only ever finds one
 * half of a page, and his neighbour across the border has the other. `half` names any of the two.
 */
export function regional(half: FragmentDef, zone: number, get: (key: string) => FragmentDef | undefined): FragmentDef {
  const other = half.needs?.[0] === undefined ? undefined : get(half.needs[0]);
  if (!other) return half;
  const region = regionOf(zone);
  const [a, b] = [half, other].toSorted((x, y) => x.id - y.id) as [FragmentDef, FragmentDef];
  // 1024 regions in a row: the parity of the row shifts the board.
  return (region + Math.floor(region / 1024)) % 2 ? b : a;
}
export const readable = (f: FragmentDef, holds: (key: string) => boolean): boolean => (f.needs ?? []).every(holds);

// ---- The collective choice ----------------------------------------------------------------------------------------------
export type Ballot = { node: number; /** Cell of the station */ zone: number; option: string; at: number };
/**
 * One voice per station, and one per cell: ten stations in one field are one place on the map. The oldest voice of a cell counts,
 * so that nobody outvotes a neighbour by building against his wall.
 */
export function tally(ballots: Iterable<Ballot>): { stations: number; shares: Map<string, number> } {
  const cells = new Map<number, Ballot>();
  for (const b of ballots) {
    const before = cells.get(b.zone);
    if (!before || b.at < before.at || (b.at === before.at && b.node < before.node)) cells.set(b.zone, b);
  }
  const shares = new Map<string, number>();
  for (const { option } of cells.values()) shares.set(option, (shares.get(option) ?? 0) + 1);
  return { stations: cells.size, shares };
}
/** The option that won, or nothing: not enough stations, or as many on both sides. The vote then goes on. */
export function verdict({ stations, shares }: ReturnType<typeof tally>, quorum: number): string | undefined {
  const [first, second] = [...shares].toSorted((a, b) => b[1] - a[1]);
  return stations >= quorum && first && first[1] > (second?.[1] ?? 0) ? first[0] : undefined;
}
