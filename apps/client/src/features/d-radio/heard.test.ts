import { expect, test } from 'vitest';
import { heard } from './heard.ts';

const words = 'Ici le relais du nord, je vous reçois';
const line = (whole: boolean) => heard([{ t: 'line', text: { key: 'a', params: [] }, whole }], () => words, 7, -5);

test('the packet of a character is read whole, however weak', () => expect(line(true)).toEqual([{ t: 'said', v: words }]));
test('the voice of a character has the gaps of its reception', () => expect(line(false)).toEqual([{ t: 'lost', words: 8 }]));
