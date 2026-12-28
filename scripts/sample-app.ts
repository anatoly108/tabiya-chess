// The app with the made-up games of the demo in it, on a port of its own and far from everybody's real games:
// to try something out with games there, and for the pictures in the README.
//   node scripts/sample-app.ts          starts it and leaves it running
//   node scripts/sample-app.ts 4700     the same on another port
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';
import { Database } from '../server/db.ts';
import type { Contents } from '../src/demo/shelf.ts';

/** What the demo begins with. It puts that together in the browser, so a browser is asked. */
async function sample(folder: string): Promise<Contents> {
  await build({ mode: 'demo', logLevel: 'warn', build: { outDir: folder, emptyOutDir: true } });
  const site = await preview({ mode: 'demo', logLevel: 'warn', build: { outDir: folder }, preview: { port: 0 } });
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    await page.goto(site.resolvedUrls!.local[0]!);
    await page.getByRole('button', { name: 'Demo', exact: true }).waitFor();
    return await page.evaluate(async () => {
      const database = await new Promise<IDBDatabase>((resolve) => {
        const request = indexedDB.open('tabiya-demo');
        request.onsuccess = () => resolve(request.result);
      });
      const store = database.transaction('tabiya-demo').objectStore('tabiya-demo');
      const read = (key: string) => new Promise((resolve) => (store.get(key).onsuccess = (event) => resolve((event.target as IDBRequest).result)));
      const keys = ['games', 'mistakes', 'done', 'sessions', 'memory'];
      return Object.fromEntries(await Promise.all(keys.map(async (key) => [key, await read(key)]))) as unknown as Contents;
    });
  } finally {
    await browser.close();
    await site.close();
  }
}

/** Puts it into a database, under the same names. */
function fill(path: string, { games, mistakes, done, sessions, memory }: Contents) {
  new Database(path).close();
  const db = new DatabaseSync(path);
  const put = (table: string, row: Record<string, unknown>) => {
    const values = Object.values(row).map((value) => (value !== null && typeof value === 'object' ? JSON.stringify(value) : value) as SQLInputValue);
    db.prepare(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${values.map(() => '?').join(', ')})`).run(...values);
  };
  db.exec('BEGIN');
  for (const { id, identity, source, addedAt, white, black, result, playedOn, opening, plies, side, pgn, review, strength, accuracy, counts } of games)
    put('games', { id, fingerprint: createHash('sha256').update(identity).digest('hex'), source, added_at: addedAt, white, black, result, played_on: playedOn, opening, plies, side, pgn, review, strength, accuracy, counts });
  for (const { id, gameId, ply, kind, fen, played, best, line, mateIn, box, dueAt } of mistakes)
    put('mistakes', { id, game_id: gameId, ply, kind, fen, played, best, line, mate_in: mateIn, box, due_at: dueAt });
  for (const { key, card, times, at, outcome } of done) put('done', { key, card, times, at, outcome });
  for (const { id, savedAt, about, session } of sessions) put('sessions', { id, saved_at: savedAt, about, session });
  for (const [key, value] of Object.entries(memory)) put('memory', { key, value: JSON.stringify(value) });
  db.exec('COMMIT');
  db.close();
}

/** Starts the app that was built last. */
export async function startSampleApp(port: number): Promise<{ url: string; stop: () => void }> {
  const folder = mkdtempSync(join(tmpdir(), 'tabiya-sample-'));
  const data = join(folder, 'data');
  fill(join(data, 'tabiya.db'), await sample(join(folder, 'demo')));
  const server = spawn(process.execPath, ['server/index.ts'], {
    // Nothing is announced on the network: that is for the app with somebody's own games.
    env: { ...process.env, PORT: String(port), TABIYA_DATA_DIR: data, TABIYA_PHONE_NAME: 'localhost' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const url = `http://127.0.0.1:${port}`;
  const stop = () => {
    server.kill();
    rmSync(folder, { recursive: true, force: true });
  };
  for (let tries = 0; !(await fetch(url).then((r) => r.ok, () => false)); tries++) {
    if (tries > 100) {
      stop();
      throw new Error('The app did not start.');
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return { url, stop };
}

if (import.meta.main) {
  await build({ logLevel: 'warn' });
  const { url, stop } = await startSampleApp(Number(process.argv[2] ?? 4650));
  console.log(`\n  Tabiya with made-up games is at ${url}\n  Ctrl+C ends it and throws away what was done there.\n`);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => (stop(), process.exit(0)));
}
