import { content } from '@bml/content';
import { CLAN_PERMISSION as P, type ClientMessages, type RaidSlot, type ServerMessageName, type ServerMessages, type Vec, zoneIdAt } from '@bml/shared';
import { DAY } from '@bml/shared/rules/i-clans/index';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { ServerContext } from '../../core/api.ts';
import { createContext } from '../../core/context.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';
import { chain } from '../d-radio/air.fixture.ts';

/** Two clans at the same ford, and one of their people far away with a radio: everything that happens to them, in order. */
let game: Game;
let ctx: ServerContext;
let both: ServerContext[] = [];
let ground: number | undefined;
let ford: Vec | undefined;
const who = {} as Record<'ada' | 'bob' | 'cara' | 'dan' | 'eve', TestClient>;
const item = (key: string): number => content.items.need(key).id;
/** Where it is simulated: the players may be in one process or the other. */
const home = (id: number): ServerContext => both.find((c) => c.entities.get(id)?.ghost === false)!;
const strikes = (by: TestClient, target: number): string | undefined => home(target).allowed('attack', { id: by.id, player: by.id }, home(target).entities.get(target)!);
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const last = <K extends ServerMessageName>(c: TestClient, name: K): ServerMessages[K] | undefined => c.log.findLast((m) => m.name === name)?.data as ServerMessages[K] | undefined;
type State = NonNullable<ServerMessages['clan.state']['clan']>;
const clanOf = (c: TestClient, what: string, test_: (s: State) => unknown = () => true): Promise<State> => c.until(`clan: ${what}`, () => ((s) => s && (test_(s) ? s : undefined))(last(c, 'clan.state')?.clan));
const ties = (c: TestClient, what: string, test_: (s: ServerMessages['diplomacy.state']) => unknown): Promise<ServerMessages['diplomacy.state']> => c.until(`diplomacy: ${what}`, () => ((s) => s && (test_(s) ? s : undefined))(last(c, 'diplomacy.state')));
/** The refusal of what was just asked: whatever was said before does not count. */
async function refused<K extends keyof ClientMessages>(c: TestClient, name: K, data: ClientMessages[K]): Promise<string> {
  c.log = c.log.filter((m) => m.name !== 'toast');
  c.send(name, data);
  return (await c.next('toast', (t) => t.level === 'warning')).text.key;
}
const poll = <T>(read: () => T): ReturnType<typeof expect.poll<T>> => expect.poll(read, { timeout: 15_000 });
async function go(c: TestClient, to: Vec): Promise<void> {
  await c.command('tp', to.x, to.y);
  await c.until('there', () => Math.hypot(c.pos.x - to.x, c.pos.y - to.y) < 2);
  // What is around him now, as the service was told.
  await wait(300);
}
const flush = async (): Promise<void> => void (await Promise.all(game.cores.map((core) => core.persistence.flush())));
const sql = async <T>(query: string, ...args: unknown[]): Promise<T[]> => (await flush(), (await ctx.db.query(query, args)).rows as T[]);
/** Secret of a channel, as the radio keeps it. */
const secret = async (name: string): Promise<{ key: string; members: number[] }> => {
  const [row] = await sql<{ key_hex: string; members: string[] | null }>('SELECT c.key_hex, array_agg(m.player_id) AS members FROM radio_channels c LEFT JOIN radio_channel_members m ON m.channel_id = c.id WHERE c.name = $1 GROUP BY c.id', name);
  return { key: row?.key_hex ?? '', members: (row?.members ?? []).map(Number).toSorted((a, b) => a - b) };
};
const ids = (...c: TestClient[]): number[] => c.map((x) => x.id).toSorted((a, b) => a - b);
async function person(name: string, at: Vec, ...items: [string, number][]): Promise<TestClient> {
  const c = await TestClient.guest(game.ports[1]!, at, name);
  for (const [key, qty] of items) await c.command('give', item(key), qty);
  return c;
}
async function build(c: TestClient, key: string, dx = 1, dy = 0): Promise<number> {
  const before = new Set(c.entities.keys());
  await c.command('radio.test', 'place', key, dx, dy);
  return c.until(key, () => [...c.entities].find(([id, e]) => !before.has(id) && e.kind === 'structure')?.[0]);
}
const slotOf = (c: TestClient, key: string): { container: number; slot: number } => [...c.containers].flatMap(([container, b]) => b.slots.flatMap((s, slot) => (s?.item === item(key) ? [{ container, slot }] : [])))[0]!;
const held = (stacks: { item: number; qty: number }[], key: string): number => stacks.reduce((n, s) => n + (s.item === item(key) ? s.qty : 0), 0);
/** The day as it is now in the game, so that the daily window is open when we want. */
const slot = (shift = -60): RaidSlot => ({ startMinute: (((Math.floor(ctx.clock.now() / 60_000) + shift) % 1440) + 1440) % 1440, minutes: 240 });
const skip = (days: number): Promise<string[]> => who.ada.command('clock', 1, Math.round(days * 1440));
/** Restarts the service from the database, in one process or the other. */
async function restart(): Promise<void> {
  await flush();
  await game.cores.find((core) => core.services.held().includes('clans'))!.services.stop();
  await who.ada.until('the clans run again', () => game.cores.some((core) => core.services.running().some((r) => r.name === 'clans')), 30_000);
}
let [watch, guild] = [0, 0];

beforeAll(async () => {
  [ford] = chain(1, 1);
  game = await startGame('clans', 2, { BML_LINGER_MS: '0' });
  both = game.cores.map((core) => createContext(core, 'l-accounts'));
  ctx = both[1]!;
  for (const c of both) c.answer('claim', () => (ground === undefined ? undefined : { entity: 0, owner: ground }));
  who.ada = await person('Ada', ford!, ['plank', 40], ['rope', 10]);
  await who.ada.command('weather', 'clear', 0);
  who.bob = await person('Bob', { x: ford!.x + 2, y: ford!.y });
  who.cara = await person('Cara', { x: ford!.x, y: ford!.y + 4 }, ['candle', 30]);
  who.dan = await person('Dan', { x: ford!.x + 2, y: ford!.y + 4 });
}, 120_000);
afterAll(async () => {
  await Promise.all(Object.values(who).map((c) => c.close()));
  await game.stop();
});

test('a clan is founded, its name is its own, and who joins it has its flag and its channel', async () => {
  const { ada, bob, cara } = who;
  expect(await refused(ada, 'clan.leave', {})).toBe('clan.no.clan');
  expect(await refused(ada, 'clan.create', { name: 'Veilleurs du Gué', tag: 'GUE', color: 0xe11d48 })).toBe('clan.no.color');
  ada.send('clan.create', { name: 'Veilleurs du Gué', tag: 'gue', color: 0x86a656 });
  watch = (await clanOf(ada, 'founded')).id;
  expect(await refused(cara, 'clan.create', { name: 'veilleurs du gue', tag: 'VDG', color: 0x86a656 })).toBe('clan.no.nameTaken');
  expect(await refused(cara, 'clan.create', { name: 'La Compagnie', tag: 'GUE', color: 0x86a656 })).toBe('clan.no.tagTaken');
  expect(await refused(ada, 'clan.create', { name: 'Un autre', tag: 'AUT', color: 0x86a656 })).toBe('clan.no.already');

  // Nobody joins without having been asked.
  expect(await refused(bob, 'clan.answer', { clan: watch, accept: true })).toBe('clan.no.invite');
  ada.send('clan.invite', { who: { t: 'near', player: bob.id } });
  expect(await bob.next('clan.invited')).toMatchObject({ clan: watch, tag: 'GUE', by: 'Ada' });
  bob.send('clan.answer', { clan: watch, accept: true });
  const state = await clanOf(bob, 'joined', (s) => s.members.length === 2);
  expect(state).toMatchObject({ leader: ada.id, members: [{ name: 'Ada' }, { name: 'Bob' }] });
  await cara.until('the flag over both heads', () => [ada, bob].every((c) => cara.entities.get(c.id)?.comps.clan?.tag === 'GUE'));
  await bob.until('the channel', () => last(bob, 'radio.channels')?.list.some((c) => c.kind === 'clan' && c.name === 'Veilleurs du Gué' && !('key' in c && c.key)));
  await poll(async () => (await secret('Veilleurs du Gué')).members).toEqual(ids(ada, bob));
});

test('roles: nobody acts on his equal, nor gives what he does not have', async () => {
  const { ada, bob, dan } = who;
  const state = await clanOf(ada, 'roles', (s) => s.members.length === 2);
  const [leader, officer, member] = state.roles as [State['roles'][0], State['roles'][0], State['roles'][0]];
  expect(await refused(bob, 'clan.kick', { player: ada.id })).toBe('clan.no.right');
  expect(await refused(bob, 'clan.invite', { who: { t: 'near', player: dan.id } })).toBe('clan.no.right');
  ada.send('clan.role.assign', { player: bob.id, role: officer.id });
  await clanOf(bob, 'officer', (s) => s.role === officer.id);
  expect(await refused(bob, 'clan.kick', { player: ada.id })).toBe('clan.no.rank');
  expect(await refused(bob, 'clan.role.save', { name: 'Pillard', permissions: P.war, rank: 15 })).toBe('clan.no.rank');
  expect(await refused(bob, 'clan.role.save', { role: leader.id, name: 'Rien', permissions: 0, rank: 30 })).toBe('clan.no.rank');
  expect(await refused(ada, 'clan.role.save', { role: leader.id, name: 'Rien', permissions: 0, rank: 0 })).toBe('clan.no.rank');
  bob.send('clan.role.save', { name: 'Passeur', permissions: P.treasuryDeposit, rank: 15 });
  const passer = (await clanOf(ada, 'a new role', (s) => s.roles.length === 4)).roles.find((r) => r.name === 'Passeur')!;
  expect(passer).toMatchObject({ permissions: P.treasuryDeposit, rank: 15 });
  expect(await refused(ada, 'clan.role.delete', { role: officer.id })).toBe('clan.no.roleUsed');

  // Who may no longer speak on the channel must not be able to listen either: another key, without him.
  const before = await secret('Veilleurs du Gué');
  ada.send('clan.role.assign', { player: bob.id, role: passer.id });
  await poll(async () => (await secret('Veilleurs du Gué')).members).toEqual([ada.id]);
  await poll(async () => (await secret('Veilleurs du Gué')).key).not.toBe(before.key);
  ada.send('clan.role.assign', { player: bob.id, role: member.id });
  ada.send('clan.role.delete', { role: passer.id });
  await clanOf(ada, 'the role is gone', (s) => s.roles.length === 3);
  await poll(async () => (await secret('Veilleurs du Gué')).members).toEqual(ids(ada, bob));
});

test('the treasury is a place: its goods are seen, left and taken there alone', async () => {
  const { ada, bob, cara } = who;
  expect(await refused(ada, 'clan.deposit', { ...slotOf(ada, 'plank'), qty: 10 })).toBe('clan.no.treasuryYet');
  const chest = await build(ada, 'clan-treasury', 1, 1);
  await poll(() => ctx.replica('clan').get(watch)?.treasury).toEqual({ entity: chest, empty: true });
  ada.send('clan.deposit', { ...slotOf(ada, 'plank'), qty: 10 });
  expect(held((await clanOf(ada, 'ten planks', (s) => s.treasury.length)).treasury, 'plank')).toBe(10);
  expect(ada.count(item('plank'))).toBe(30);
  expect(home(chest).allowed('structure.remove', home(ada.id).players.get(ada.id)!, home(chest).entities.get(chest)!)).toBe('clan.no.full');
  expect(await refused(cara, 'clan.deposit', { ...slotOf(cara, 'candle'), qty: 1 })).toBe('clan.no.clan');
  expect(await refused(bob, 'clan.withdraw', { item: item('plank'), qty: 1 })).toBe('clan.no.right');
  expect(await refused(ada, 'clan.withdraw', { item: item('plank'), qty: 11 })).toBe('clan.no.goods');

  // Shares wait in the treasury until each comes for his own.
  ada.send('clan.share', { player: bob.id, weight: 2 });
  ada.send('clan.payout', { goods: [{ item: item('plank'), qty: 10 }] });
  const paid = await clanOf(ada, 'shared out', (s) => s.owed.length);
  expect([held(paid.treasury, 'plank'), held(paid.owed, 'plank')]).toEqual([1, 3]);
  bob.send('clan.collect', {});
  await bob.until('his six planks', () => bob.count(item('plank')) === 6);

  // Ten steps away, it is out of reach and nobody says what it holds.
  await go(ada, { x: ford!.x + 12, y: ford!.y });
  await clanOf(ada, 'nothing to see from here', (s) => !s.treasury.length && !s.owed.length);
  expect(await refused(ada, 'clan.withdraw', { item: item('plank'), qty: 1 })).toBe('clan.no.treasury');
  expect(await refused(ada, 'clan.collect', {})).toBe('clan.no.treasury');
  expect(await refused(ada, 'clan.deposit', { ...slotOf(ada, 'plank'), qty: 1 })).toBe('clan.no.treasury');
  await go(ada, { x: ford!.x, y: ford!.y });
  await clanOf(ada, 'back at it', (s) => held(s.treasury, 'plank') === 1);
});

test('the ledger is read at the treasury, and holds who did what', async () => {
  const { ada } = who;
  ada.send('clan.log', {});
  const { entries } = await ada.next('clan.log');
  expect(entries.map((e) => e.text.key)).toEqual(expect.arrayContaining(['clan.log.founded', 'clan.log.joined', 'clan.log.deposit', 'clan.log.payout', 'clan.log.collect']));
  expect(entries.at(-1)?.text.key).toBe('clan.log.founded');
  await go(ada, { x: ford!.x + 12, y: ford!.y });
  await wait(300);
  ada.send('clan.log', {});
  expect(await ada.next('clan.log')).toEqual({ entries: [], more: false });
  await go(ada, { x: ford!.x, y: ford!.y });
});

test('everything is there again after a restart of the service', async () => {
  const { ada, bob } = who;
  const before = await secret('Veilleurs du Gué');
  await restart();
  ada.log = ada.log.filter((m) => m.name !== 'clan.state');
  const state = await clanOf(ada, 'told again at the treasury', (s) => held(s.treasury, 'plank') === 1);
  expect(held(state.owed, 'plank')).toBe(3);
  expect(state.members.map((m) => [m.id, m.share])).toEqual([[ada.id, 1], [bob.id, 2]]);
  expect(await secret('Veilleurs du Gué')).toEqual(before);
  ada.send('clan.collect', {});
  await ada.until('her share', () => ada.count(item('plank')) === 33);
});

test('an invitation by radio exists only once it is heard', async () => {
  const { ada } = who;
  // A fresh pair of sets, each in view of the other.
  who.eve = await person('Eve', { x: ford!.x + 90, y: ford!.y }, ['mesh-companion', 1]);
  const { eve } = who;
  await ada.command('give', item('mesh-companion'), 1);
  const set = (c: TestClient): Promise<ServerMessages['radio.nodes']['nodes'][number]> => c.until('a set', () => last(c, 'radio.nodes')?.nodes.find((n) => n.role === 'companion'));
  const [from, to] = [await set(ada), await set(eve)];
  expect(await refused(ada, 'clan.invite', { who: { t: 'radio', callsign: to.callsign } })).toBe('clan.no.callsign');
  expect(await refused(ada, 'clan.invite', { who: { t: 'near', player: eve.id } })).toBe('clan.no.voice');
  eve.send('radio.send', { node: to.id, ref: 1, to: { t: 'channel', channel: 1 }, text: 'ici Eve' });
  await ada.next('radio.message', (m) => m.from === to.callsign);
  ada.send('clan.invite', { who: { t: 'radio', callsign: to.callsign } });
  const heard = await eve.until('the invitation', () => last(eve, 'clan.invited'), 60_000);
  expect(heard).toMatchObject({ clan: watch, by: 'Ada' });
  expect(from.callsign).toBeTruthy();
  eve.send('clan.answer', { clan: watch, accept: true });
  await clanOf(eve, 'she is in', (s) => s.members.length === 3);
}, 90_000);

test('land follows the claims of its people, and its limit', async () => {
  const { ada, cara, bob } = who;
  const claim = await build(ada, 'claim-post', -2, 0);
  expect(await refused(bob, 'clan.territory', { claim, on: true })).toBe('clan.no.right');
  ada.send('clan.territory', { claim, on: true });
  const cell = zoneIdAt(ford!.x, ford!.y);
  // Land is public, like a flag: everybody sees it.
  const told = await cara.next('clan.territories', (t) => t.list.some((l) => l.clan.id === watch));
  expect(told.list[0]).toMatchObject({ name: 'Veilleurs du Gué', cells: [cell] });
  expect(await refused(ada, 'clan.territory', { claim, on: true })).toBe('clan.no.landOurs');
  await ada.command('radio.test', 'destroy', claim);
  await cara.next('clan.territories', (t) => !t.list.length);
  await clanOf(ada, 'no land left', (s) => !s.territory.length);
});

test('two clans become allies by voice, share a channel, and take their word back with a notice', async () => {
  const { ada, cara, dan } = who;
  cara.send('clan.create', { name: 'La Compagnie', tag: 'CIE', color: 0xc98058 });
  guild = (await clanOf(cara, 'founded')).id;
  cara.send('clan.invite', { who: { t: 'near', player: dan.id } });
  await dan.next('clan.invited');
  dan.send('clan.answer', { clan: guild, accept: true });
  await clanOf(dan, 'joined');
  // Nobody of the other clan within voice, no radio path to them: a name on a list is not somebody.
  await go(ada, { x: ford!.x + 60, y: ford!.y });
  expect(await refused(ada, 'diplomacy.propose', { clan: guild, kind: 'alliance', days: 0 })).toBe('diplo.no.reach');
  await go(ada, { x: ford!.x, y: ford!.y });
  ada.send('diplomacy.propose', { clan: guild, kind: 'alliance', days: 0 });
  const offer = (await ties(cara, 'an offer', (s) => s.proposals.length)).proposals[0]!;
  expect(offer).toMatchObject({ kind: 'alliance', mine: false, name: 'Veilleurs du Gué' });
  // Only for who may answer.
  expect(last(dan, 'diplomacy.state')?.proposals).toEqual([]);
  // One does not sign for the other.
  const mine = (await ties(ada, 'her own offer', (s) => s.proposals.length)).proposals[0]!;
  expect(mine).toMatchObject({ id: offer.id, mine: true });
  // Taken back and made again: their ledger keeps one line (read at the end).
  ada.send('diplomacy.answer', { proposal: offer.id, accept: false });
  await ties(cara, 'taken back', (s) => !s.proposals.length);
  ada.send('diplomacy.propose', { clan: guild, kind: 'alliance', days: 0 });
  const again = (await ties(cara, 'made again', (s) => s.proposals.length)).proposals[0]!;
  cara.send('diplomacy.answer', { proposal: again.id, accept: true });
  await ties(ada, 'allied', (s) => s.relations[0]?.kind === 'alliance');
  await poll(async () => (await secret('CIE + GUE')).members.length).toBe(5);
  expect(strikes(ada, cara.id)).toBe('protection.ally');
  expect(await refused(ada, 'war.declare', { clan: guild, slot: slot(), goal: 'raids' })).toBe('war.no.word');

  cara.send('diplomacy.break', { clan: watch });
  const broken = (await ties(ada, 'a day left', (s) => s.relations[0]?.kind === 'pact')).relations[0]!;
  expect(broken.until! - ctx.clock.now()).toBeGreaterThan(DAY - 60_000);
  await poll(async () => (await secret('CIE + GUE')).key).toBe('');
  expect(strikes(ada, cara.id)).toBe('protection.pact');
  await skip(1.01);
  await ties(ada, 'the word has lapsed', (s) => !s.relations.length);
});

test('a war: notice, daily window, raid, and leaving the clan is not leaving the war', async () => {
  const { ada, bob, cara, dan } = who;
  const shed = await build(cara, 'plank-chest', 1, 2);
  expect(strikes(ada, shed)).toBe('protection.noWar');
  expect(await refused(bob, 'war.declare', { clan: guild, slot: slot(), goal: 'raids' })).toBe('clan.no.right');
  expect(await refused(ada, 'war.declare', { clan: guild, slot: { startMinute: 0, minutes: 30 }, goal: 'raids' })).toBe('war.no.slot');
  expect(await refused(ada, 'war.declare', { clan: guild, slot: slot(), goal: 'territory' })).toBe('war.no.land');
  expect(await refused(ada, 'war.declare', { clan: guild, slot: slot(), goal: 'tribute', tribute: [] })).toBe('war.no.tribute');
  ada.send('war.declare', { clan: guild, slot: slot(), goal: 'tribute', tribute: [{ item: item('candle'), qty: 12 }] });
  const war = (await ties(dan, 'war is declared', (s) => s.wars.length)).wars[0]!;
  expect(war).toMatchObject({ attacker: false, goal: 'tribute', ourScore: 0 });
  // Notice is given: nothing may be struck yet, except what stands on one's own ground (lot G says whose it is).
  ground = ada.id;
  expect(strikes(ada, shed)).toBeUndefined();
  ground = undefined;
  expect(strikes(ada, shed)).toBe('protection.noWar');
  // She leaves, and the war keeps her.
  dan.send('clan.leave', {});
  await dan.until('no clan any more', () => last(dan, 'clan.state')?.clan === undefined);
  await skip(1.01);
  await ada.next('toast', (t) => t.text.key === 'war.begins');
  expect(strikes(ada, shed)).toBeUndefined();
  expect(last(dan, 'diplomacy.state')?.wars).toHaveLength(1);
  expect(strikes(ada, dan.id)).toBeUndefined();
  // And he finds no shelter under the flag he fights.
  ada.send('clan.invite', { who: { t: 'near', player: dan.id } });
  await dan.next('clan.invited');
  expect(await refused(dan, 'clan.answer', { clan: watch, accept: true })).toBe('clan.no.enemy');

  // Outside the window, walls hold.
  await skip(5 / 24);
  await poll(() => strikes(ada, shed)).toBe('protection.outsideSlot');
  await skip(19 / 24);
  await poll(() => strikes(ada, shed)).toBeUndefined();
  await ada.command('clan.raid', shed);
  await ties(ada, 'three points', (s) => s.wars[0]?.ourScore === 3);
  // The same victim pays once in half an hour.
  for (let i = 0; i < 2; i++) home(dan.id).events.emit('player.died', { player: dan.id, killer: bob.id, cause: { key: 'x', params: [] } });
  await ties(cara, 'two more, once', (s) => s.wars[0]?.theirScore === 5);
  // Lot H tells its points too: what the events already said counts once.
  for (const reason of ['kill', 'structure']) await ctx.service('clans').call('war.score', { by: watch, against: guild, points: 5, reason });
  await wait(300);
  expect(last(cara, 'diplomacy.state')?.wars[0]?.theirScore).toBe(5);
});

test('the tribute is fetched at the treasury of the loser, from what he has and what comes', async () => {
  const { ada, cara } = who;
  const chest = await build(cara, 'clan-treasury', 1, -1);
  await poll(() => ctx.replica('clan').get(guild)?.treasury?.entity).toBe(chest);
  cara.send('clan.deposit', { ...slotOf(cara, 'candle'), qty: 8 });
  await clanOf(cara, 'eight candles', (s) => held(s.treasury, 'candle') === 8);
  const war = last(cara, 'diplomacy.state')!.wars[0]!;
  cara.send('war.surrender', { war: war.id });
  await ties(cara, 'a truce', (s) => !s.wars.length && s.relations[0]?.kind === 'pact');
  await clanOf(cara, 'set aside', (s) => held(s.treasury, 'candle') === 0);
  // The rest comes out of the next deposit.
  cara.send('clan.deposit', { ...slotOf(cara, 'candle'), qty: 10 });
  await clanOf(cara, 'six are left', (s) => held(s.treasury, 'candle') === 6);
  await go(ada, { x: ford!.x + 1, y: ford!.y + 5 });
  await clanOf(ada, 'hers to take', (s) => held(s.owed, 'candle') === 12);
  // This chest is not the one of her clan.
  expect(await refused(ada, 'clan.deposit', { ...slotOf(ada, 'plank'), qty: 1 })).toBe('clan.no.treasury');
  ada.send('clan.collect', {});
  await ada.until('the tribute', () => ada.count(item('candle')) === 12);
  expect(await refused(ada, 'clan.collect', {})).toBe('clan.no.owed');
  ada.send('clan.withdraw', { item: item('candle'), qty: 1 });
  expect((await ada.next('toast')).text.key).toBe('clan.no.treasury');

  // It falls: what it held falls there, and so does what was on its way.
  await cara.command('radio.test', 'destroy', chest);
  await cara.until('candles on the ground', () => [...cara.entities.values()].some((e) => e.kind === 'item' && e.comps.stack?.item === item('candle') && e.comps.stack.qty === 6));
  ctx.mail({ service: 'clans' }, 'treasury', { clan: guild, stacks: [{ item: item('candle'), qty: 2 }], player: cara.id, entity: chest });
  await cara.until('late ones too', () => [...cara.entities.values()].reduce((n, e) => n + (e.kind === 'item' && e.comps.stack?.item === item('candle') ? e.comps.stack.qty : 0), 0) === 8);
  await poll(() => ctx.replica('clan').get(guild)?.treasury).toBeUndefined();

  // The ledger of both tells it.
  const tale = (await sql<{ key: string }>(`SELECT text->>'key' AS key FROM diplomatic_log ORDER BY at, id`)).map((r) => r.key.replace(/\.\d$/, ''));
  expect(tale).toEqual(['diplo.alliance.offered', 'diplo.alliance.signed', 'diplo.alliance.broken', 'diplo.lapsed', 'diplo.war.tribute', 'diplo.war.begins', 'diplo.war.white', 'diplo.tribute.paid']);
});

test('who is excluded loses the channel, its key, his share and his land', async () => {
  const { ada, bob, eve } = who;
  const before = await secret('Veilleurs du Gué');
  expect(before.members).toEqual(ids(ada, bob, eve));
  ada.send('clan.kick', { player: bob.id });
  expect((await bob.next('toast', (t) => t.text.key === 'clan.kicked')).text.params).toEqual([{ key: 'clan', value: { t: 'text', v: 'Veilleurs du Gué' } }]);
  await poll(async () => (await secret('Veilleurs du Gué')).members).toEqual(ids(ada, eve));
  await poll(async () => (await secret('Veilleurs du Gué')).key).not.toBe(before.key);
  await bob.until('no channel any more', () => !last(bob, 'radio.channels')?.list.some((c) => c.kind === 'clan'));
  await ada.until('no flag over his head', () => !ada.entities.get(bob.id)?.comps.clan);
});

test('a war for land takes it, and it cannot be taken back at once; time alone gives the victory to nobody', async () => {
  const { ada, cara } = who;
  const claim = await build(cara, 'claim-post', -2, 0);
  cara.send('clan.territory', { claim, on: true });
  await clanOf(cara, 'her land', (s) => s.territory.length === 1);
  expect(await refused(ada, 'war.declare', { clan: guild, slot: slot(), goal: 'territory' })).toBe('war.no.word');
  expect(await refused(ada, 'diplomacy.break', { clan: guild })).toBe('diplo.no.truce');
  await skip(7.1);
  await ties(ada, 'the truce is over', (s) => !s.relations.length);
  await go(ada, ford!);
  ada.send('war.declare', { clan: guild, slot: slot(), goal: 'territory' });
  await ties(cara, 'war again', (s) => s.wars.length);
  // Points before the first day count for nothing.
  await ctx.service('clans').call('war.score', { by: watch, against: guild, points: 30, reason: 'test' });
  expect(last(cara, 'diplomacy.state')?.wars).toHaveLength(1);
  await skip(1.01);
  await ada.next('toast', (t) => t.text.key === 'war.begins');
  await ctx.service('clans').call('war.score', { by: watch, against: guild, points: 30, reason: 'test' });
  await clanOf(cara, 'no land any more', (s) => !s.territory.length);
  expect(await refused(cara, 'clan.territory', { claim, on: true })).toBe('clan.no.landless');

  await skip(7.1);
  await ties(ada, 'the truce is over', (s) => !s.relations.length);
  ada.send('war.declare', { clan: guild, slot: slot(), goal: 'raids' });
  await ties(cara, 'a third one', (s) => s.wars.length);
  await skip(8.1);
  expect((await ada.next('toast', (t) => t.text.key.startsWith('war.over'))).text.key).toBe('war.over.won');
  expect((await ada.next('toast', (t) => t.text.key.startsWith('war.over'))).text.key).toBe('war.over.spent');
  await ties(cara, 'a truce', (s) => s.relations[0]?.kind === 'pact');
});

test('deleting an account hands the clan over, and the ledgers forget the name', async () => {
  const { ada, eve } = who;
  expect(await refused(ada, 'clan.leave', {})).toBe('clan.no.heir');
  await ctx.service('clans').call('forget', { player: ada.id });
  await clanOf(eve, 'the last one leads', (s) => s.leader === eve.id && s.members.length === 1);
  const rows = await sql<{ text: string }>(`SELECT text::text AS text FROM clan_log UNION ALL SELECT text::text FROM diplomatic_log`);
  expect(rows.filter((r) => r.text.includes('"Ada"'))).toEqual([]);
  expect(rows.some((r) => r.text.includes('"Eve"'))).toBe(true);
  // The last one turns the light off.
  await go(eve, { x: ford!.x, y: ford!.y });
  await clanOf(eve, 'one plank', (s) => s.atTreasury && held(s.treasury, 'plank') === 1);
  // Who built it is no longer one of them: it is theirs, and not hers to break, even on her own ground.
  const chest = ctx.replica('clan').get(watch)!.treasury!.entity;
  ground = ada.id;
  expect(strikes(ada, chest)).toBe('protection.noWar');
  ground = undefined;
  expect(await refused(eve, 'clan.disband', {})).toBe('clan.no.full');
  eve.send('clan.withdraw', { item: item('plank'), qty: 1 });
  await eve.until('the last plank', () => eve.count(item('plank')) === 1);
  // Empty, it is a piece of furniture like any other, and she still knows where she stands.
  await poll(() => strikes(ada, chest)).toBeUndefined();
  await clanOf(eve, 'an empty chest', (s) => s.atTreasury && !s.treasury.length);
  eve.send('clan.disband', {});
  await eve.until('no clan', () => last(eve, 'clan.state')?.clan === undefined);
  eve.send('clan.create', { name: 'Veilleurs du Gué', tag: 'GUE', color: 0xded8bd });
  await clanOf(eve, 'the name is free', (s) => s.leader === eve.id);
});
