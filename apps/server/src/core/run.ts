import { readConfig } from './config.ts';
import { Core } from './core.ts';

/** One process of the game, until it is asked to stop. */
export async function run(setup: (core: Core) => Promise<void>): Promise<void> {
  const core = new Core(readConfig(process.env));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    // Not `once`: the same signal a second time would kill the process in the middle of its save.
    process.on(signal, () => void core.stop().then(() => process.exit(0), () => process.exit(1)));
  }
  try {
    await core.start(setup);
  } catch (e) {
    // Asked to stop before it was ready: `stop` has closed what the start was waiting for, and says how it ends.
    if (core.stopping) await new Promise(() => undefined);
    core.log('error', 'cannot start', { error: String((e as Error).stack) });
    process.exit(1);
  }
}
