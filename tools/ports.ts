/** Every local port derives from BML_PORT_BASE so that several checkouts can run at once. */
const base = Number(process.env.BML_PORT_BASE ?? 7400);
if (!Number.isInteger(base) || base < 1024 || base > 65_000) throw new Error('BML_PORT_BASE must be a port number');

export const ports = { postgres: base, valkey: base + 1, server: (index: number) => base + 10 + index, client: base + 20 };

/** Services started by `npm run infra:up`. */
export const databaseUrl = (name = 'bml'): string => `postgres://bml:bml@127.0.0.1:${ports.postgres}/${name}`;
export const valkeyUrl = `redis://127.0.0.1:${ports.valkey}`;

/** Empty database for a test run. */
export async function freshDatabase(name: string): Promise<string> {
  const { default: pg } = await import('pg');
  const admin = new pg.Client({ connectionString: databaseUrl() });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  return databaseUrl(name);
}
