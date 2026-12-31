import { spawnSync } from 'node:child_process';
import { ports } from './ports.ts';

const env = {
  COMPOSE_PROJECT_NAME: 'bemeshlink',
  ...process.env,
  BML_PG_PORT: String(ports.postgres),
  BML_VALKEY_PORT: String(ports.valkey),
};
const run = spawnSync('docker', ['compose', '-f', 'infra/compose.dev.yaml', ...process.argv.slice(2)], { stdio: 'inherit', env });
process.exit(run.status ?? 1);
