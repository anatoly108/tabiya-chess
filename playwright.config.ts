import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/build.ts',
  // Analysing a game takes a while on a computer that is busy with something else.
  timeout: 100_000,
  expect: { timeout: 10_000 },
  workers: 3,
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
