import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/build.ts',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  workers: 4,
  fullyParallel: true,
  reporter: 'list',
  use: {
    channel: 'chrome',
    viewport: { width: 1360, height: 860 },
    permissions: ['clipboard-read', 'clipboard-write'],
    trace: 'retain-on-failure',
    actionTimeout: 8_000,
  },
});
