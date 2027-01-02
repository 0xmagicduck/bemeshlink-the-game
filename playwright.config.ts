import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');
// Imported after the environment is read: every port derives from it.
const { ports } = await import('./tools/ports.ts');
/** An instance that already runs, in test mode or not (`BML_E2E_URL=http://localhost:8080`). */
const external = process.env.BML_E2E_URL;
const baseURL = external ?? `http://127.0.0.1:${ports.client}`;

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: 90_000,
  workers: 1,
  reporter: 'list',
  // A page whose processor draws a place for the first time answers nothing for up to five seconds: the default would leave a single try.
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  use: {
    baseURL,
    // Filming every frame, and copying the page at each action, cost more than the game itself where the graphics card is software.
    trace: { mode: 'retain-on-failure', screenshots: false, snapshots: false },
    screenshot: 'only-on-failure',
    locale: 'fr-BE',
    viewport: { width: 800, height: 600 },
  },
  ...(!external && {
    webServer: { command: 'node node_modules/vite/bin/vite.js build apps/client --logLevel warn && exec node tools/dev.ts --test', url: `${baseURL}`, timeout: 60_000, reuseExistingServer: false, gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 5000 } },
  }),
});
