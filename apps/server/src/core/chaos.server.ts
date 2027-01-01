import { run } from './run.ts';
import { plainWorld } from './testing.ts';

// The crates of the real world would add items to those the test counts, whenever a zone loads.
await run(plainWorld);
