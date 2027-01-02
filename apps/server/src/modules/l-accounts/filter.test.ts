import { expect, test } from 'vitest';
import { filterText } from './filter.ts';
import { Limit, lineOf } from './limits.ts';
import { checkPassword, hashPassword } from './secrets.ts';

test('hate goes, whatever its disguise, and ordinary talk stays', () => {
  for (const [said, heard] of [
    ['sale nègre', 'sale …'], ['N1GG3R!', '…!'], ['n!gger', '…'], ['niggggger', '…'], ['espèce d’enculés', 'espèce d’…'], ['e n c u l é va', '… va'], ['f.d.p', '…'], ['nique ta mère', '…'], ['kill yourself now', '… now'], ['sale pédale', '…'], ['espèce de mongolien !', '… !'], ['you dyke', '…'],
  ] as const) expect(filterText(said), said).toBe(heard);
  for (const fine of [
    'Je suis en retard, le raton laveur a mangé le pain.', 'Le Niger est loin. Merde, il pleut.', 'J’arrive par l’est avec deux batteries.', 'a b c d', 'Scunthorpe, Essex', 'This is a late raccoon, damn it.', 'Un saut de puce', 'Du pain : un bâtard bien cuit.',
    'Le canot a une pédale cassée, prends une paire de pédales.', 'Meet me at the dyke near the canal', 'kit spic and span', 'Un cheval mongolien', 'Give me a fag', 'The tranny of this truck is dead',
  ]) expect(filterText(fine)).toBe(fine);
});

test('what would find somebody outside the game does not pass, a channel key and figures of the game do', () => {
  for (const said of ['lea@example.org', '0470 12 34 56', '+32 470/12.34.56', '06.12.34.56.78', '02 123 45 67', '50.8467, 4.3525', '50,84672 N 4,35234 E']) expect(filterText(`voilà ${said}`), said).toMatch(/^voilà …( E)?$/);
  expect(filterText('le 01/02/2027 0470 12 34 56')).toBe('le 01/02/2027 …');
  for (const fine of ['la clé 0612 3456 7890 abcd ef01 2345 6789 0123', '145,500 MHz puis 7,100', 'canal 869.525', '10000 pierres', 'rendez-vous à 21 h 40', 'Arrivé le 01/02/2027 18:30', 'Rendez-vous le 02.01.2027 21h', 'RDV 05-02-2027 18:30', 'le 02/01/2027 18 30 45 au relais', '0123456789abcdef0123456789abcdef']) expect(filterText(fine)).toBe(fine);
});

test('a bucket lets a burst through, then one at a time, and forgets a try that was good', () => {
  let now = 0;
  const limit = new Limit(3, 1000, () => now);
  expect([1, 2, 3, 4].map(() => limit.take('a'))).toEqual([true, true, true, false]);
  expect(limit.take('b')).toBe(true);
  now = 1000;
  expect([limit.take('a'), limit.take('a')]).toEqual([true, false]);
  limit.giveBack('a');
  expect(limit.take('a')).toBe(true);
});

test('a subscriber has one line, whatever the address he takes in it', () => {
  expect(lineOf('203.0.113.9')).toBe('203.0.113.9');
  expect(lineOf('::ffff:203.0.113.9')).toBe('203.0.113.9');
  expect(lineOf('2001:db8:1:2:aaaa::1')).toBe(lineOf('2001:0DB8:0001:0002:bbbb:cccc:dddd:eeee'));
  expect(lineOf('2001:db8::1')).toBe('2001:db8:0:0');
  expect(lineOf('2001:db8:1:3::1')).not.toBe(lineOf('2001:db8:1:2::1'));
});

test('a password is checked outside the event loop, and never stored', async () => {
  const stored = await hashPassword('trois relais');
  expect(stored).not.toContain('trois');
  expect(await hashPassword('trois relais')).not.toBe(stored);
  expect(await checkPassword('trois relais', stored)).toBe(true);
  expect(await checkPassword('trois relaiS', stored)).toBe(false);
  expect(await checkPassword('trois relais', null)).toBe(false);
  // While twenty are checked, the loop goes on turning.
  let longest = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    longest = Math.max(longest, performance.now() - last);
    last = performance.now();
  }, 1);
  const began = performance.now();
  await Promise.all(Array.from({ length: 40 }, () => checkPassword('x'.repeat(20), stored)));
  const all = performance.now() - began;
  clearInterval(timer);
  expect(longest).toBeLessThan(all / 3);
});
