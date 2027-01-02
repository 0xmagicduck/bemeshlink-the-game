import { expect, test } from 'vitest';
import { CODE_LENGTH, codeGroups, nameKey, nameProblem, passwordProblem, readCode, recoveryCode } from './index.ts';

test('a name is refused when it imitates another, the game, or mixes alphabets', () => {
  for (const good of ['Léa', 'Anne-Sophie', "L'Ours", 'Nomad-12345', 'Мария', '山田さん', 'Jean_9', 'Stafford', 'Staffan', 'Supporter', 'Systematik', 'Serverin']) expect(nameProblem(good), good).toBeUndefined();
  for (const [bad, why] of [['Al', 'Length'], ['---', 'Length'], ['a'.repeat(21), 'Length'], ['Zo<b>é', 'Signs'], ['Pаul', 'Signs'], ['A😀BC', 'Signs'], ['Admin', 'Refused'], ['A.d.m', 'Signs'], ['a d m i n 2', 'Refused'], ['Modérateur', 'Refused'], ['BeMeshLink', 'Refused'], ['Staff', 'Refused'], ['staff 2', 'Refused'], ['S.T.A.F.F', 'Signs'], ['S-t-a-f-f', 'Refused'], ['StaffBML', 'Refused'], ['Support Bob', 'Refused'], ['Système', 'Refused'], ['Le Serveur', 'Refused']] as const) expect(nameProblem(bad), bad).toBe(`error.name${why}`);
  expect(nameKey('  Éric_le-Grand ')).toBe(nameKey('eric le grand'));
});

test('a password is refused when it is short, obvious, or the name', () => {
  for (const good of ['trois relais sur la crête', 'k7!mPq-29xZ', 'correct horse']) expect(passwordProblem(good, 'Léa'), good).toBeUndefined();
  expect(passwordProblem('court', 'Léa')).toBe('error.passwordShort');
  for (const bad of ['aaaaaaaaaaaa', 'azertyuiop', 'motdepasse1', '1234567890', 'Password123!', 'ermeline77']) expect(passwordProblem(bad, 'Ermeline77'), bad).toBe('error.passwordKnown');
  expect(passwordProblem('ermeline7712', 'Ermeline77')).toBe('error.passwordKnown');
});

test('a recovery code is read back however it was copied', () => {
  const code = recoveryCode(Uint8Array.from({ length: 32 }, (_, i) => i * 7));
  expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{24}$/);
  expect(codeGroups(code)).toHaveLength(CODE_LENGTH / 4);
  expect(readCode(codeGroups(code).join(' - ').toLowerCase())).toBe(code);
  expect(readCode('o1iL')).toBe('0111');
});
