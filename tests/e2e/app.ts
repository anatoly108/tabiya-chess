import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base } from '@playwright/test';

export { expect, type Page } from '@playwright/test';

const free = (port: number) =>
  new Promise<boolean>((resolve) => {
    const probe = createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
  });

/** The first of three, as a phone comes in at the two ports after it. The system never hands out any of these by itself. */
async function freePort(): Promise<number> {
  for (;;) {
    const port = 20_000 + 10 * Math.floor(Math.random() * 2800);
    if ((await free(port)) && (await free(port + 1)) && (await free(port + 2))) return port;
  }
}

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
        // Nothing is ever announced on the network that these tests happen to run in.
        env: { ...process.env, PORT: String(port), TABIYA_DATA_DIR: data, TABIYA_PHONE_NAME: 'localhost' },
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
  // The games of the test before would turn up in this one, those that are over and those that are not.
  empty: [
    async ({ app }, use) => {
      for (const kind of ['games', 'sessions']) {
        const all = (await fetch(`${app}/api/${kind}`).then((r) => r.json())) as { id: string }[];
        for (const { id } of all) await fetch(`${app}/api/${kind}/${id}`, { method: 'DELETE', headers: { origin: app } });
      }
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
