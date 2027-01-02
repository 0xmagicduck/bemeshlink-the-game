import { expect, test } from 'vitest';
import { CLAN_PERMISSION, can } from '../permissions.ts';
import { RADIO_RED } from '../f-art/index.ts';
import { CLAN_COLORS, DAY, FIRST_ROLES, bound, clanKey, cleanTag, leastPact, nextRaid, opposed, personVeto, shareOut, validName, wallVeto, warOutcome } from './index.ts';

const HOUR = 3_600_000;
const war = { id: 1, a: 10, b: 20, startsAt: DAY, endsAt: 8 * DAY, slot: { startMinute: 1380, minutes: 120 } };

test('names that read alike are the same name, and a tag is two to five letters or figures', () => {
  expect(clanKey('Les Trois-Ponts')).toBe(clanKey('les trois ponts'));
  expect(clanKey('Crête')).toBe(clanKey('crete'));
  expect([validName('Ab'), validName('- - -'), validName('Gué'), validName('x'.repeat(25))]).toEqual([false, false, true, false]);
  expect(['pnt', 'A', 'TROPLONG', 'É1', ' gué', 'B2'].map(cleanTag)).toEqual(['PNT', undefined, undefined, undefined, undefined, 'B2']);
});
test('no pennant takes the red of the radio', () => {
  for (const { color } of CLAN_COLORS) expect(color).not.toBe(RADIO_RED);
});
test('the first roles: an officer runs the day, war and the purse stay with the leader', () => {
  const [leader, officer, member] = FIRST_ROLES;
  for (const what of Object.keys(CLAN_PERMISSION) as (keyof typeof CLAN_PERMISSION)[]) expect(can(leader.permissions, what)).toBe(true);
  expect([can(officer.permissions, 'kick'), can(officer.permissions, 'war'), can(officer.permissions, 'economy')]).toEqual([true, false, false]);
  expect([can(member.permissions, 'treasuryDeposit'), can(member.permissions, 'treasuryWithdraw')]).toEqual([true, false]);
});
test('a payout gives and keeps every item', () => {
  expect(shareOut(10, [1, 1, 1])).toEqual({ parts: [3, 3, 3], left: 1 });
  expect(shareOut(10, [3, 0, 1])).toEqual({ parts: [7, 0, 2], left: 1 });
  expect(shareOut(10, [0, 0])).toEqual({ parts: [0, 0], left: 10 });
  for (let qty = 0; qty < 50; qty++) for (const w of [[1], [1, 2, 3], [255, 1, 7, 9]]) {
    const { parts, left } = shareOut(qty, w);
    expect(parts.reduce((a, b) => a + b, left)).toBe(qty);
  }
});
test('sides are those of the day of the war, and hold only while it lasts', () => {
  const [ours, theirs] = [[{ war: 1, clan: 10 }], [{ war: 1, clan: 20 }]];
  expect(opposed([war], ours, theirs, 2 * DAY)).toBe(war);
  expect(opposed([war], ours, theirs, DAY - 1)).toBeUndefined();
  expect(opposed([war], ours, theirs, 8 * DAY)).toBeUndefined();
  expect(opposed([war], ours, ours, 2 * DAY)).toBeUndefined();
  expect(opposed([war], ours, [], 2 * DAY)).toBeUndefined();
});
test('a friend is not struck, an enemy is, even one who shared the table', () => {
  expect(personVeto(undefined, 'clan')).toBe('protection.clan');
  expect(personVeto(undefined, 'alliance')).toBe('protection.ally');
  expect(personVeto(undefined, 'pact')).toBe('protection.pact');
  expect(personVeto(undefined, undefined)).toBeUndefined();
  expect(personVeto(war, 'clan')).toBeUndefined();
});
test('a wall falls only at war, in the window, which may run past midnight', () => {
  expect(wallVeto(undefined, 2 * DAY, false, undefined)).toBe('protection.noWar');
  expect(wallVeto(war, 2 * DAY + 12 * HOUR, false, undefined)).toBe('protection.outsideSlot');
  expect(wallVeto(war, 2 * DAY + 23.5 * HOUR, false, undefined)).toBeUndefined();
  expect(wallVeto(war, 2 * DAY + 0.5 * HOUR, false, undefined)).toBeUndefined();
  expect(wallVeto(undefined, 0, true, 'clan')).toBeUndefined();
  expect(wallVeto(war, 2 * DAY + 23.5 * HOUR, false, 'clan')).toBe('protection.clan');
});
test('a war ends by its score, or dies out without a winner', () => {
  const w = { attackerScore: 0, defenderScore: 0, target: 30, endsAt: 100 };
  expect(warOutcome(w, 99)).toBeUndefined();
  expect(warOutcome({ ...w, attackerScore: 30 }, 1)).toBe('attacker');
  expect(warOutcome({ ...w, defenderScore: 31 }, 1)).toBe('defender');
  expect(warOutcome({ ...w, attackerScore: 29 }, 100)).toBe('spent');
});
test('one does not go to war on a given word, unless it lapses before the first raid', () => {
  expect(bound(undefined, 0)).toBe(false);
  expect(bound({ kind: 'alliance' }, 0)).toBe(true);
  expect(bound({ kind: 'pact' }, 0)).toBe(true);
  expect(bound({ kind: 'pact', until: 2 * DAY }, 0)).toBe(true);
  expect(bound({ kind: 'pact', until: DAY }, 0)).toBe(false);
});
test('the next window: the one that is open, the next day, none after the war', () => {
  expect(nextRaid(war.slot, war, 2 * DAY + 12 * HOUR)).toEqual({ opens: 2 * DAY + 23 * HOUR, closes: 3 * DAY + HOUR });
  expect(nextRaid(war.slot, war, 3 * DAY)).toEqual({ opens: 2 * DAY + 23 * HOUR, closes: 3 * DAY + HOUR });
  // Declared yesterday at midnight: the first window is already half over when the notice ends.
  expect(nextRaid(war.slot, war, 0)).toEqual({ opens: DAY, closes: DAY + HOUR });
  expect(nextRaid(war.slot, war, 7 * DAY + 23.5 * HOUR)).toEqual({ opens: 7 * DAY + 23 * HOUR, closes: 8 * DAY });
  expect(nextRaid(war.slot, war, 8 * DAY)).toBeUndefined();
});

test('a pact offered during another lasts longer than it', () => {
  expect(leastPact(undefined, 5 * DAY)).toBe(1);
  expect(leastPact(12 * DAY, 5 * DAY)).toBe(8);
  expect(leastPact(12 * DAY, 5 * DAY + HOUR)).toBe(7);
});
