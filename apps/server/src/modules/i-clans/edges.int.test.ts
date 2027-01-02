import { content } from '@bml/content';
import type { ClientMessages } from '@bml/shared';
import { DAY, LEDGER_LINES } from '@bml/shared/rules/i-clans/index';
import { beforeAll, expect, test } from 'vitest';
import type { Core } from '../../core/core.ts';
import type { TestClient } from '../../core/testing.ts';
import { build, clanOf, ctx, game, gather, home, item, last, poll, refused, secret, skip, slot, sql, ties, wait, who } from './clans.fixture.ts';

/** What happens when a chest is full, when a process dies at the worst moment, and when people play with the rules. */
gather('clans_edges');
const STACK = content.items.need('plank').stack;
const plank = (stacks: number): { item: number; qty: number }[] => Array.from({ length: stacks }, () => ({ item: item('plank'), qty: STACK }));
/** A process that dies loses what it has not saved: this one saves nothing by itself any more. */
const hush = (core: Core, on = true): void => void Object.assign(core.config, { flushMs: on ? Infinity : 500 });
const running = (name: string): Core | undefined => game.cores.find((c) => c.services.running().some((s) => s.name === name));
let [a, b] = [0, 0];
/** Zone of the ford, and the other process, which runs the clans. The radio runs with the zone. */
let [zones, service] = [] as unknown as [Core, Core];

async function found(c: TestClient, name: string, tag: string, friend?: TestClient): Promise<number> {
  c.send('clan.create', { name, tag, color: 0x86a656 });
  const { id } = await clanOf(c, 'founded', (s) => s.name === name);
  if (friend) {
    c.send('clan.invite', { who: { t: 'near', player: friend.id } });
    await friend.next('clan.invited', (i) => i.clan === id);
    friend.send('clan.answer', { clan: id, accept: true });
    await clanOf(friend, 'joined', (s) => s.id === id);
  }
  return id;
}
const offer = async (from: TestClient, to: TestClient, data: ClientMessages['diplomacy.propose']): Promise<number> => {
  from.send('diplomacy.propose', data);
  return (await ties(to, `offered ${data.kind}`, (s) => s.proposals.some((p) => !p.mine && p.kind === data.kind))).proposals.find((p) => !p.mine && p.kind === data.kind)!.id;
};
/** All the planks there are: in the chest, on the ground, on their way. */
async function planks(): Promise<{ kept: number; ground: number; total: number }> {
  const sum = (x: unknown): number => {
    if (typeof x !== 'object' || x === null) return 0;
    return 'item' in x && 'qty' in x ? (x.item === item('plank') ? Number(x.qty) : 0) : Object.values(x).reduce<number>((n, y) => n + sum(y), 0);
  };
  const kept = sum((await sql<{ data: { stock: unknown; owed: object; dues: { slots: unknown }[] } }>('SELECT data FROM clans')).map(({ data }) => [data.stock, Object.values(data.owed ?? {}), (data.dues ?? []).map((d) => d.slots)]));
  const ground = sum((await sql(`SELECT comps->'stack' AS s FROM entities WHERE kind = 'item'`)));
  return { kept, ground, total: kept + ground + sum(await sql('SELECT payload FROM mail')) };
}

beforeAll(async () => {
  zones = game.cores.find((c) => c.world.players.has(who.ada.id))!;
  service = game.cores.find((c) => c !== zones)!;
  const place: Record<string, Core> = { 'service:clans': service, 'service:radio': zones };
  for (const core of game.cores) {
    const acquire = core.bus.acquire.bind(core.bus);
    core.bus.acquire = async (key, ...rest) => (place[key] ?? core) === core && (await acquire(key, ...rest));
  }
  await Promise.all(game.cores.map((c) => c.services.stop()));
  await who.ada.until('each in its place', () => running('clans') === service && running('radio') === zones, 30_000);
  a = await found(who.ada, 'Veilleurs du Gué', 'GUE', who.bob);
  b = await found(who.cara, 'La Compagnie', 'CIE', who.dan);
}, 60_000);

test('a treasury that a crash erased is not waited for: the next one is theirs', async () => {
  const { ada } = who;
  hush(zones);
  const lost = await build(ada, 'clan-treasury', 1, 1);
  await wait(1500);
  await service.persistence.flush();
  zones.reset('crash');
  hush(zones, false);
  await ada.until('she is back, the chest is not', () => zones.world.players.has(ada.id) && !zones.world.entities.has(lost));
  await ada.until('she sees it too', () => !ada.entities.has(lost));
  const chest = await build(ada, 'clan-treasury', 1, 1);
  await poll(() => ctx.replica('clan').get(a)?.treasury?.entity).toBe(chest);
}, 60_000);

test('a claim that falls frees its land, even if the service dies before it saves', async () => {
  const { ada } = who;
  const claim = await build(ada, 'claim-post', -2, 0);
  ada.send('clan.territory', { claim, on: true });
  await clanOf(ada, 'a land', (s) => s.territory.length === 1);
  expect(await sql('SELECT 1 FROM clan_territories')).toHaveLength(1);
  hush(service);
  await ada.command('radio.test', 'destroy', claim);
  await ada.until('it falls', () => !ada.entities.has(claim));
  await zones.persistence.flush();
  await service.mailbox.poll();
  await clanOf(ada, 'no land', (s) => !s.territory.length);
  service.reset('crash');
  hush(service, false);
  await poll(() => running('clans')).toBe(service);
  await wait(1000);
  expect(await sql('SELECT 1 FROM clan_territories')).toHaveLength(0);
}, 60_000);

test('the map goes to everybody, but not each time somebody touches a post', async () => {
  const { ada, dan } = who;
  const claim = await build(ada, 'claim-post', -2, 0);
  const lines = async (): Promise<number> => (await sql(`SELECT 1 FROM clan_log WHERE text->>'key' LIKE 'clan.log.land%'`)).length;
  const before = await lines();
  dan.log = dan.log.filter((m) => m.name !== 'clan.territories');
  for (let i = 0; i < 60; i++) {
    ada.send('clan.territory', { claim, on: i % 2 === 0 });
    await wait(50);
  }
  await wait(500);
  expect(dan.log.filter((m) => m.name === 'clan.territories').length).toBeLessThanOrEqual(2);
  expect((await lines()) - before).toBeLessThanOrEqual(2);
  await ada.command('radio.test', 'destroy', claim);
  await clanOf(ada, 'no land', (s) => !s.territory.length);
});

test('a war called off before its first day is no war: no truce, and not another one at once', async () => {
  const { ada, cara } = who;
  const declare = { clan: b, slot: slot(), goal: 'raids' } as const;
  ada.send('war.declare', declare);
  const war = (await ties(cara, 'declared', (s) => s.wars.length)).wars[0]!;
  ada.send('war.surrender', { war: war.id });
  await cara.next('toast', (t) => t.text.key === 'war.over.calledOff');
  await ties(cara, 'nothing binds her', (s) => !s.wars.length && !s.relations.length);
  expect(home(ada.id).allowed('attack', { id: cara.id, player: cara.id }, home(ada.id).entities.get(ada.id)!)).toBeUndefined();
  expect(await refused(ada, 'war.declare', declare)).toBe('war.no.calledOff');
  expect(await refused(ada, 'war.surrender', { war: war.id })).toBe('diplo.no.atPeace');
  // She is free to answer with a war of her own.
  cara.send('war.declare', { ...declare, clan: a });
  const answer = (await ties(ada, 'her turn', (s) => s.wars.length)).wars[0]!;
  cara.send('war.surrender', { war: answer.id });
  await ties(ada, 'called off too', (s) => !s.wars.length);
});

test('an offer says how long, its refusal is read by who made it, and it dies with what replaces it', async () => {
  const { ada, cara } = who;
  const pact = await offer(ada, cara, { clan: b, kind: 'pact', days: 2 });
  expect(last(cara, 'diplomacy.state')!.proposals[0]).toMatchObject({ days: 2, refused: false });
  cara.send('diplomacy.answer', { proposal: pact, accept: false });
  await ties(cara, 'off her table', (s) => !s.proposals.length);
  await ties(ada, 'refused, in so many words', (s) => s.proposals[0]?.refused);
  cara.send('diplomacy.answer', { proposal: pact, accept: true });
  await wait(300);
  expect(last(ada, 'diplomacy.state')!.relations).toEqual([]);
  ada.send('diplomacy.answer', { proposal: pact, accept: false });
  await ties(ada, 'put away', (s) => !s.proposals.length);

  // A day of pact, still on the table once they are allies, must not end the alliance.
  const day = await offer(ada, cara, { clan: b, kind: 'pact', days: 1 });
  const alliance = await offer(cara, ada, { clan: a, kind: 'alliance', days: 0 });
  ada.send('diplomacy.answer', { proposal: alliance, accept: true });
  await ties(cara, 'allied, and nothing left to sign', (s) => s.relations[0]?.kind === 'alliance' && !s.proposals.length);
  cara.send('diplomacy.answer', { proposal: day, accept: true });
  await wait(300);
  expect(last(cara, 'diplomacy.state')!.relations[0]?.kind).toBe('alliance');
  ada.send('diplomacy.break', { clan: b });
  await ties(ada, 'a day left', (s) => s.relations[0]?.kind === 'pact');
  await skip(1.01);
  await ties(ada, 'free again', (s) => !s.relations.length);
});

test('who left for another clan follows his old war to its end, without a say in it', async () => {
  const { ada, bob, cara } = who;
  expect(await refused(ada, 'war.declare', { clan: b, slot: slot(), goal: 'raids' })).toBe('war.no.calledOff');
  await skip(7.1);
  cara.send('war.declare', { clan: a, slot: slot(), goal: 'tribute', tribute: [{ item: item('plank'), qty: 20 * STACK }] });
  const war = (await ties(bob, 'declared', (s) => s.wars.length)).wars[0]!;
  expect(war.under).toBeUndefined();
  bob.send('clan.leave', {});
  await bob.until('out', () => last(bob, 'clan.state')?.clan === undefined);
  const c = await found(bob, 'Ceux du Pont', 'PONT');
  expect((await ties(bob, 'still in it', (s) => s.wars.length)).wars[0]!.under).toBe('Veilleurs du Gué');
  expect(await refused(bob, 'war.surrender', { war: war.id })).toBe('diplo.no.atPeace');
  await skip(1.01);
  await ctx.service('clans').call('war.score', { by: b, against: a, points: 4, reason: 'test' });
  await ties(bob, 'the score', (s) => s.wars[0]?.theirScore === 4);

  // The chest is full, and twenty stacks of it are for the winner.
  ctx.mail({ service: 'clans' }, 'treasury', { clan: a, stacks: plank(120), player: ada.id });
  await clanOf(ada, 'a full chest', (s) => s.treasury.length === 120);
  ada.send('war.surrender', { war: war.id });
  await ties(bob, 'over for him too', (s) => !s.wars.length);
  expect(ctx.replica('clan').get(c)).toBeDefined();
  expect((await cara.next('toast', (t) => t.text.key.startsWith('war.over') && t.text.key !== 'war.over.calledOff')).text.key).toBe('war.over.tribute');
});

test('a tribute is told to both, and comes back whole if nobody fetches it', async () => {
  const { ada, cara } = who;
  const goods = [{ item: item('plank'), qty: 20 * STACK }];
  // What is ready is said in front of the chest only.
  expect((await ties(ada, 'she owes', (s) => s.dues.length)).dues).toMatchObject([{ name: 'La Compagnie', ours: true, goods, ready: goods }]);
  expect((await ties(cara, 'she is owed', (s) => s.dues.length)).dues).toMatchObject([{ name: 'Veilleurs du Gué', ours: false, goods }]);
  expect(await sql(`SELECT text->>'key' AS key FROM clan_log WHERE clan_id = $1 AND text->>'key' = 'clan.log.aside'`, a)).toHaveLength(1);

  // A truce holds to its end, whatever is signed meanwhile.
  const until = last(cara, 'diplomacy.state')!.relations[0]!.until!;
  expect(await refused(cara, 'diplomacy.propose', { clan: a, kind: 'pact', days: 2 })).toBe('diplo.no.shorter');
  const alliance = await offer(cara, ada, { clan: a, kind: 'alliance', days: 0 });
  ada.send('diplomacy.answer', { proposal: alliance, accept: true });
  await ties(cara, 'allied', (s) => s.relations[0]?.kind === 'alliance');
  cara.send('diplomacy.break', { clan: a });
  expect((await ties(cara, 'the truce is under it', (s) => s.relations[0]?.kind === 'pact')).relations[0]!.until).toBe(until);

  ctx.mail({ service: 'clans' }, 'treasury', { clan: a, stacks: plank(20), player: ada.id });
  await clanOf(ada, 'full again', (s) => s.treasury.length === 120);
  expect((await planks()).total).toBe(140 * STACK);
  await skip(7.1);
  await ties(ada, 'nothing owed', (s) => !s.dues.length);
  await poll(async () => await planks()).toEqual({ kept: 120 * STACK, ground: 20 * STACK, total: 140 * STACK });
  expect(until - ctx.clock.now()).toBeLessThan(DAY);
});

test('what somebody had not fetched goes back to the chest, or to its foot when it is full', async () => {
  const { ada, bob } = who;
  bob.send('clan.disband', {});
  await bob.until('no clan', () => last(bob, 'clan.state')?.clan === undefined);
  ada.send('clan.invite', { who: { t: 'near', player: bob.id } });
  await bob.next('clan.invited', (i) => i.clan === a);
  bob.send('clan.answer', { clan: a, accept: true });
  await clanOf(ada, 'two of them', (s) => s.members.length === 2);
  const before = await planks();
  ada.send('clan.payout', { goods: [{ item: item('plank'), qty: 20 * STACK }] });
  await clanOf(ada, 'shared out', (s) => s.treasury.length === 100);
  ctx.mail({ service: 'clans' }, 'treasury', { clan: a, stacks: plank(20), player: ada.id });
  await clanOf(ada, 'full', (s) => s.treasury.length === 120);
  ada.send('clan.kick', { player: bob.id });
  await clanOf(ada, 'alone', (s) => s.members.length === 1);
  await poll(async () => (await planks()).ground - before.ground).toBe(10 * STACK);
  expect((await planks()).total).toBe(before.total + 20 * STACK);
});

test('who is shown the door does not get the channel back because the radio died', async () => {
  const { ada, bob } = who;
  ada.send('clan.invite', { who: { t: 'near', player: bob.id } });
  await bob.next('clan.invited', (i) => i.clan === a);
  bob.send('clan.answer', { clan: a, accept: true });
  await poll(async () => (await secret('Veilleurs du Gué')).members.length).toBe(2);
  const before = await secret('Veilleurs du Gué');
  hush(zones);
  ada.send('clan.kick', { player: bob.id });
  await bob.until('no channel', () => last(bob, 'radio.channels')?.list.every((c) => c.kind !== 'clan'));
  await service.persistence.flush();
  zones.reset('crash');
  hush(zones, false);
  await poll(() => running('radio')).toBe(zones);
  await poll(async () => (await secret('Veilleurs du Gué')).members).toEqual([ada.id]);
  expect((await secret('Veilleurs du Gué')).key).not.toBe(before.key);
}, 60_000);

test('a ledger keeps its last pages and its first line', async () => {
  await sql(`INSERT INTO clan_log (id, at, clan_id, text) SELECT -n, $2, $1, '{"key":"clan.log.key","params":[]}' FROM generate_series(1, ${LEDGER_LINES + 50}) n`, a, Math.floor(ctx.clock.now()));
  await skip(1.1);
  await poll(async () => (await sql('SELECT 1 FROM clan_log WHERE clan_id = $1', a)).length).toBeLessThanOrEqual(LEDGER_LINES + 2);
  expect(await sql(`SELECT 1 FROM clan_log WHERE clan_id = $1 AND text->>'key' = 'clan.log.founded'`, a)).toHaveLength(1);
});
