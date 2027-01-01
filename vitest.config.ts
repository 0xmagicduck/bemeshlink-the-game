import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

if (existsSync('.env')) process.loadEnvFile('.env');

const include = '{apps,packages,tools}/**/*';
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: [`${include}.test.ts`], exclude: ['**/node_modules/**', '**/*.int.test.ts'], testTimeout: 15_000 } },
      { test: { name: 'int', include: [`${include}.int.test.ts`], exclude: ['**/node_modules/**'], testTimeout: 60_000, hookTimeout: 60_000, fileParallelism: false } },
    ],
  },
});
