import { expect, test } from 'vitest';
import { named } from './state.ts';

const t = (key: string): string => ({ 'callsign.Petite Ourse': 'Little Bear' })[key] ?? key;

test('a character is called by his name in the language of the player, a player by his own', () => {
  expect(named(t, 'Petite Ourse')).toBe('Little Bear');
  expect(named(t, 'Nomad-68110')).toBe('Nomad-68110');
});
