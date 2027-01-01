const number = (env: NodeJS.ProcessEnv, key: string, fallback: number): number => {
  const v = Number(env[key] ?? fallback);
  if (!Number.isFinite(v)) throw new Error(`${key} must be a number`);
  return v;
};

export type Config = ReturnType<typeof readConfig>;

export function readConfig(env: NodeJS.ProcessEnv) {
  const testMode = env.BML_TEST_MODE === '1';
  if (testMode && env.NODE_ENV === 'production') throw new Error('BML_TEST_MODE must not be used with NODE_ENV=production');
  const need = (key: string): string => env[key] || (() => { throw new Error(`${key} is required`); })();
  const index = number(env, 'BML_PROCESS_INDEX', 0);
  return {
    env,
    testMode,
    index,
    /** Unique per start: a restarted process never inherits a lease. */
    id: `p${index}-${crypto.randomUUID().slice(0, 8)}`,
    databaseUrl: need('DATABASE_URL'),
    valkeyUrl: need('VALKEY_URL'),
    /** Two games may share a Valkey. */
    prefix: env.BML_PREFIX ?? 'bml',
    host: env.BML_HOST ?? '127.0.0.1',
    port: number(env, 'BML_PORT', 0),
    metricsToken: env.BML_METRICS_TOKEN,
    parity: env.BML_ZONE_ASSIGNMENT === 'parity',
    /** Of the terrain. Cannot change once the world is inhabited. */
    seed: number(env, 'BML_SEED', 1),
    flushMs: number(env, 'BML_FLUSH_MS', 3000),
    leaseMs: number(env, 'BML_LEASE_MS', 10_000),
    /** How long an avatar waits for its player after a disconnection. */
    lingerMs: number(env, 'BML_LINGER_MS', 10_000),
    /** How long the same processes must have been there before occupied zones go to where they belong. */
    rebalanceMs: number(env, 'BML_REBALANCE_MS', 15_000),
    zoneIdleMs: number(env, 'BML_ZONE_IDLE_MS', 30_000),
  };
}
