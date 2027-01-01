import { content } from '@bml/content';
import { BOSS_GROUP } from '@bml/content/e-content/creatures';
import { climb } from '@bml/content/e-content/progression';
import { SOURCES } from '@bml/content/e-content/sources';
import { BIOME_KEYS } from '@bml/shared';
import { awayFrom, measured } from './cities.ts';

/** `node tools/e-content/simulate.ts`: hours someone alone needs for each step of the radio, by landscape of departure, then from each starting city with its own distances. Fails when the first receiver takes more than one. */
const named = (key: string): string => (content.items.get(key) ?? content.structures.get(key) ?? content.bosses.need(key)).name.en;
let late = 0;
for (const start of BIOME_KEYS.filter((b) => b !== 'underground')) {
  const steps = climb(start);
  if (steps[0]!.hours > 1) late++;
  console.log(`\nFrom ${start}`);
  console.table(steps.map((s) => ({ step: s.key, goal: named(s.goal), 'total h': +s.hours.toFixed(2), gather: +s.gatherHours.toFixed(2), craft: +s.craftHours.toFixed(2), practice: +s.practiceHours.toFixed(2), travel: +s.travelHours.toFixed(2), 'new landscapes': s.biomes.join(', '), alone: s.boss ? `no: ${named(s.boss)}, ${BOSS_GROUP} people` : 'yes' })));
}
const cities = Object.entries(measured()).map(([name, city]) => {
  const steps = climb(city.start, awayFrom(city));
  if (steps[0]!.hours > 1) late++;
  return { city: name, ...Object.fromEntries(steps.map((s) => [s.key, +s.hours.toFixed(2)])) };
});
console.log('\nFrom each starting city, total h');
console.table(cities);
const missing = SOURCES.filter((s) => !content.objects.get(s.key)?.gather).map((s) => s.key);
if (missing.length) console.log(`\nCounted here, but without an object to gather on the map of this branch: ${missing.join(', ')}`);
if (late) {
  console.error(`${late} departures need more than an hour for the crystal receiver`);
  process.exitCode = 1;
}
