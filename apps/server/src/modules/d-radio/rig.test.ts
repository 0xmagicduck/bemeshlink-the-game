import { content } from '@bml/content';
import { expect, test } from 'vitest';
import { rig, slotOf } from './rig.ts';

const radio = (key: string) => (content.structures.get(key) ?? content.items.need(key)).radio!;
const mast = (key: string) => content.structures.need(key).mast!;

test('a mast lifts the antenna, and the line takes its share', () => {
  const alone = rig(radio('room-server'), 2, { parts: [] });
  expect(alone).toEqual({ height: 2, gain: 6 });
  const high = rig(radio('room-server'), 2, { mast: mast('lattice-mast'), parts: [] });
  const rigid = rig(radio('room-server'), 2, { mast: mast('lattice-mast'), parts: ['feed-line-rigid'] });
  expect(high.height).toBe(25);
  expect(high.gain).toBeLessThan(1);
  expect(rigid.gain).toBeGreaterThan(high.gain + 3);
  expect(rig(radio('room-server'), 2, { mast: mast('lattice-mast'), metres: 20, parts: ['feed-line-rigid'] }).gain).toBeLessThan(rigid.gain);
});
test('the best antenna of the right band is used, a beam keeps its opening, a filter costs a little', () => {
  expect(rig(radio('vhf-handheld'), 1.5, { parts: ['mesh-yagi', 'vhf-yagi'] })).toEqual({ height: 1.5, gain: 11, beam: 18 });
  expect(rig(radio('vhf-base'), 2, { parts: ['whip-antenna'] }).gain).toBe(6);
  expect(rig(radio('repeater'), 3, { parts: ['mesh-cavity', 'mast-preamplifier', 'vhf-cavity'] })).toEqual({ height: 3, gain: 4.8, rejects: 18, preamp: 4 });
  expect(rig(radio('direction-loop'), 1.5, { parts: [] }).beam).toBe(12);
  expect(slotOf('vhf-cavity', radio('repeater'))).toBeUndefined();
  expect(slotOf('field-cable')).toBeUndefined();
});
