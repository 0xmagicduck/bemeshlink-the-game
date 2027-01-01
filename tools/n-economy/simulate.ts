import { WHEEL_W, live, loops } from './economy.ts';

/** `node tools/n-economy/simulate.ts`: looks for a way around merchants and recipes that makes money, then lets 200 people trade for 30 days of the game, and longer from several starts. */
const found = loops();
console.log(found.length ? 'Ways around that make money:' : 'No way around merchants and recipes makes money.');
if (found.length) console.table(found);
const days = live();
console.table(days);
const sum = (k: 'minted' | 'paidByMerchants' | 'spentAtMerchants' | 'energyWh' | 'burnt' | 'lostInCharge' | 'buried'): number => days.reduce((n, d) => n + d[k], 0);
console.log(`Sources: ${sum('minted')} charged, ${sum('paidByMerchants')} paid by merchants. Sinks: ${sum('spentAtMerchants')} spent at merchants, ${sum('burnt')} used for current, ${sum('buried')} lost with a body. Cases lost in charge: ${sum('lostInCharge')}. Energy: ${sum('energyWh')} Wh of the ${40 * WHEEL_W * 2 * days.length} its makers produce.`);
const marks = [1, 10, 20, 30, 45, 60, 90, 180];
console.log('Cells in the world, by what each had in his bag on the first day:');
console.table(Object.fromEntries([0, 15, 30, 60].map((start) => { const w = live(200, 180, start); return [start, Object.fromEntries(marks.map((d) => [`day ${d}`, w[d - 1]!.cells]))]; })));
if (found.length) process.exitCode = 1;
