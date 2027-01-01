import { live, loops } from './economy.ts';

/** `node tools/n-economy/simulate.ts`: looks for a way around merchants and recipes that makes money, then lets 200 people trade for 30 days of the game. */
const found = loops();
console.log(found.length ? 'Ways around that make money:' : 'No way around merchants and recipes makes money.');
if (found.length) console.table(found);
const days = live();
console.table(days);
const sum = (k: 'minted' | 'paidByMerchants' | 'spentAtMerchants' | 'burnt' | 'lostInCharge' | 'buried'): number => days.reduce((n, d) => n + d[k], 0);
console.log(`Sources: ${sum('minted')} charged, ${sum('paidByMerchants')} paid by merchants. Sinks: ${sum('spentAtMerchants')} spent at merchants, ${sum('burnt')} used for current, ${sum('buried')} lost with a body. Cases lost in charge: ${sum('lostInCharge')}.`);
if (found.length) process.exitCode = 1;
