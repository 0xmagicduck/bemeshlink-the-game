import { readConfig } from './core/config.ts';
import { loadModules } from './core/context.ts';
import { Core } from './core/core.ts';

const core = new Core(readConfig(process.env));
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void core.stop().then(() => process.exit(0), () => process.exit(1)));
}
try {
  await core.start(loadModules);
} catch (e) {
  // Asked to stop before it was ready: `stop` has closed what the start was waiting for, and says how it ends.
  if (core.stopping) await new Promise(() => undefined);
  core.log('error', 'cannot start', { error: String((e as Error).stack) });
  process.exit(1);
}
