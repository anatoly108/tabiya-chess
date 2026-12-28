import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base } from '@playwright/test';
import { RULES } from '../../src/review/analyse.ts';
import { freePort } from '../ports.ts';

export { expect, type Page } from '@playwright/test';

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
      const remember = (key: string, value: unknown) => fetch(`${url}/api/memory/${key}`, { method: 'PUT', headers: { origin: url }, body: JSON.stringify(value) });
      // The second, longer look at every game would only slow the tests down.
      await remember('settings', { depth: 'quick' });
      // The very first start would judge the games again that a test has just made up.
      await remember('rules', RULES);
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
      // Nobody has asked the next one whether only the first try counts, or for shorter checkmates.
      const change = { type: 'settings', values: { hardcore: false, mateLimit: 3 }, at: Date.now() };
      await fetch(`${app}/api/memory`, { method: 'PATCH', headers: { origin: app, 'content-type': 'application/json' }, body: JSON.stringify(change) });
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
