import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

// The tests never touch the user's own games: they run on another port with a fresh data folder.
const PORT = 4650 + (process.pid % 200);
process.env['E2E_PORT'] ??= String(PORT);
const port = process.env['E2E_PORT'];

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  workers: 3,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    channel: 'chrome',
    viewport: { width: 1360, height: 860 },
    permissions: ['clipboard-read', 'clipboard-write'],
    trace: 'retain-on-failure',
    actionTimeout: 8_000,
  },
  webServer: {
    command: 'npm run build && node server/index.ts',
    url: `http://127.0.0.1:${port}`,
    env: { PORT: port, TABIYA_DATA_DIR: mkdtempSync(join(tmpdir(), 'tabiya-e2e-')) },
  },
});
