import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base } from '@playwright/test';

export { expect, type Page } from '@playwright/test';

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

/**
 * Every worker has the app to itself, with an empty data folder: tests never touch the user's own
 * games, and never spend time analysing each other's.
 */
export const test = base.extend<{ empty: void }, { app: string }>({
  app: [
    async ({}, use) => {
      const data = mkdtempSync(join(tmpdir(), 'tabiya-e2e-'));
      const port = await freePort();
      const url = `http://127.0.0.1:${port}`;
      const server = spawn(process.execPath, ['server/index.ts'], {
        env: { ...process.env, PORT: String(port), TABIYA_DATA_DIR: data },
        stdio: ['ignore', 'ignore', 'inherit'],
      });
      for (let tries = 0; !(await fetch(url).then((r) => r.ok, () => false)); tries++) {
        if (tries > 100) throw new Error('The test server did not start.');
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      // The second, longer look at every game would only slow the tests down.
      await fetch(`${url}/api/memory/settings`, { method: 'PUT', headers: { origin: url }, body: JSON.stringify({ depth: 'quick' }) });
      await use(url);
      server.kill();
      rmSync(data, { recursive: true, force: true });
    },
    { scope: 'worker' },
  ],
  // The games of the test before would turn up in this one.
  empty: [
    async ({ app }, use) => {
      const games = (await fetch(`${app}/api/games`).then((r) => r.json())) as { id: string }[];
      for (const { id } of games) await fetch(`${app}/api/games/${id}`, { method: 'DELETE', headers: { origin: app } });
      await use();
    },
    { auto: true },
  ],
  baseURL: async ({ app }, use) => use(app),
  // Several tests run at once. If each of them took half of the computer, all would wait for each other.
  page: async ({ page }, use) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4 }));
    await use(page);
  },
});
