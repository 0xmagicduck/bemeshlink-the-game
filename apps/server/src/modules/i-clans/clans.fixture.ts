import { content } from '@bml/content';
import type { ClientMessages, RaidSlot, ServerMessageName, ServerMessages, Vec } from '@bml/shared';
import { afterAll, beforeAll, expect } from 'vitest';
import type { ServerContext } from '../../core/api.ts';
import { createContext } from '../../core/context.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';
import { chain } from '../d-radio/air.fixture.ts';

/** Two processes, and a ford where people meet. One game for each file of tests. */
export let game: Game;
export let ctx: ServerContext;
let both: ServerContext[] = [];
export let ford: Vec;
/** Whose ground it is, everywhere: lot G will say it. */
export const ground: { of: number | undefined } = { of: undefined };
export const who = {} as Record<'ada' | 'bob' | 'cara' | 'dan' | 'eve', TestClient>;
export const item = (key: string): number => content.items.need(key).id;
/** Where it is simulated: the players may be in one process or the other. */
export const home = (id: number): ServerContext => both.find((c) => c.entities.get(id)?.ghost === false)!;
export const strikes = (by: TestClient, target: number): string | undefined => home(target).allowed('attack', { id: by.id, player: by.id }, home(target).entities.get(target)!);
export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const last = <K extends ServerMessageName>(c: TestClient, name: K): ServerMessages[K] | undefined => c.log.findLast((m) => m.name === name)?.data as ServerMessages[K] | undefined;
export type State = NonNullable<ServerMessages['clan.state']['clan']>;
export const clanOf = (c: TestClient, what: string, test_: (s: State) => unknown = () => true): Promise<State> => c.until(`clan: ${what}`, () => ((s) => s && (test_(s) ? s : undefined))(last(c, 'clan.state')?.clan));
export const ties = (c: TestClient, what: string, test_: (s: ServerMessages['diplomacy.state']) => unknown): Promise<ServerMessages['diplomacy.state']> => c.until(`diplomacy: ${what}`, () => ((s) => s && (test_(s) ? s : undefined))(last(c, 'diplomacy.state')));
/** The refusal of what was just asked: whatever was said before does not count. */
export async function refused<K extends keyof ClientMessages>(c: TestClient, name: K, data: ClientMessages[K]): Promise<string> {
  c.log = c.log.filter((m) => m.name !== 'toast');
  c.send(name, data);
  return (await c.next('toast', (t) => t.level === 'warning')).text.key;
}
export const poll = <T>(read: () => T): ReturnType<typeof expect.poll<T>> => expect.poll(read, { timeout: 15_000 });
export async function go(c: TestClient, to: Vec): Promise<void> {
  await c.command('tp', to.x, to.y);
  await c.until('there', () => Math.hypot(c.pos.x - to.x, c.pos.y - to.y) < 2);
  // What is around him now, as the service was told.
  await wait(300);
}
export const flush = async (): Promise<void> => void (await Promise.all(game.cores.map((core) => core.persistence.flush())));
export const sql = async <T>(query: string, ...args: unknown[]): Promise<T[]> => (await flush(), (await ctx.db.query(query, args)).rows as T[]);
/** Secret of a channel, as the radio keeps it. */
export const secret = async (name: string): Promise<{ key: string; members: number[] }> => {
  const [row] = await sql<{ key_hex: string; members: string[] | null }>('SELECT c.key_hex, array_agg(m.player_id) AS members FROM radio_channels c LEFT JOIN radio_channel_members m ON m.channel_id = c.id WHERE c.name = $1 GROUP BY c.id', name);
  return { key: row?.key_hex ?? '', members: (row?.members ?? []).map(Number).toSorted((a, b) => a - b) };
};
export const ids = (...c: TestClient[]): number[] => c.map((x) => x.id).toSorted((a, b) => a - b);
export async function person(name: string, at: Vec, ...items: [string, number][]): Promise<TestClient> {
  const c = await TestClient.guest(game.ports[1]!, at, name);
  // Nobody begins with a receiver, and a channel is heard with one.
  for (const [key, qty] of [['crystal-receiver', 1], ...items] as [string, number][]) await c.command('give', item(key), qty);
  return c;
}
export async function build(c: TestClient, key: string, dx = 1, dy = 0): Promise<number> {
  const before = new Set(c.entities.keys());
  await c.command('radio.test', 'place', key, dx, dy);
  return c.until(key, () => [...c.entities].find(([id, e]) => !before.has(id) && e.kind === 'structure')?.[0]);
}
export const slotOf = (c: TestClient, key: string): { container: number; slot: number } => [...c.containers].flatMap(([container, b]) => b.slots.flatMap((s, slot) => (s?.item === item(key) ? [{ container, slot }] : [])))[0]!;
export const held = (stacks: { item: number; qty: number }[], key: string): number => stacks.reduce((n, s) => n + (s.item === item(key) ? s.qty : 0), 0);
/** The day as it is now in the game, so that the daily window is open when we want. */
export const slot = (shift = -60): RaidSlot => ({ startMinute: (((Math.floor(ctx.clock.now() / 60_000) + shift) % 1440) + 1440) % 1440, minutes: 240 });
export const skip = (days: number): Promise<string[]> => who.ada.command('clock', 1, Math.round(days * 1440));
/** Restarts the service from the database, in one process or the other. */
export async function restart(): Promise<void> {
  await flush();
  await game.cores.find((core) => core.services.held().includes('clans'))!.services.stop();
  await who.ada.until('the clans run again', () => game.cores.some((core) => core.services.running().some((r) => r.name === 'clans')), 30_000);
}

/** Ada and Bob on one side of the ford, Cara and Dan on the other. */
export function gather(name: string, adaBrings: [string, number][] = [], caraBrings: [string, number][] = []): void {
  beforeAll(async () => {
    ford = chain(1, 1)[0]!;
    game = await startGame(name, 2, { BML_LINGER_MS: '0' });
    both = game.cores.map((core) => createContext(core, 'l-accounts'));
    ctx = both[1]!;
    // In the place of the claims of lot G: these tests say themselves whose land it is.
    for (const core of game.cores) core.hooks.answers.set('claim', () => (ground.of === undefined ? undefined : { entity: 0, owner: ground.of }));
    who.ada = await person('Ada', ford, ...adaBrings);
    await who.ada.command('weather', 'clear', 0);
    who.bob = await person('Bob', { x: ford.x + 2, y: ford.y });
    who.cara = await person('Cara', { x: ford.x, y: ford.y + 4 }, ...caraBrings);
    who.dan = await person('Dan', { x: ford.x + 2, y: ford.y + 4 });
  }, 120_000);
  afterAll(async () => {
    await Promise.all(Object.values(who).map((c) => c.close()));
    await game.stop();
  });
}
