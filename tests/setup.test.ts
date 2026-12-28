import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { problemWith, remember } from '../scripts/setup.ts';
import { Database } from '../server/db.ts';

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'tabiya-setup-'));
  vi.stubEnv('TABIYA_DATA_DIR', folder);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(folder, { recursive: true, force: true });
});

const settings = () => {
  const db = new Database(join(folder, 'tabiya.db'));
  const { settings } = db.readMemory();
  db.close();
  return settings;
};
const run = (...options: string[]) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, ['scripts/setup.ts', ...options], { encoding: 'utf8', stdio: 'pipe' });
  return { status, stdout, stderr };
};

test('a name on chess.com is remembered as if it had been typed into the app', () => {
  remember('Somebody');
  expect(settings()).toEqual({ chessCom: { name: 'Somebody', since: 0 }, names: ['Somebody'] });
});

test('setting up once more keeps what there is', () => {
  remember('Somebody');
  const db = new Database(join(folder, 'tabiya.db'));
  db.changeMemory({ type: 'settings', values: { chessCom: { name: 'Somebody', since: 1_790_000_000 }, names: ['Somebody', 'sb'], sound: false }, at: 1 });
  db.close();
  remember('somebody');
  expect(settings()).toEqual({ chessCom: { name: 'Somebody', since: 1_790_000_000 }, names: ['Somebody', 'sb'], sound: false });
  // Another player's games all have to come first.
  remember('else');
  expect(settings()).toEqual({ chessCom: { name: 'else', since: 0 }, names: ['Somebody', 'sb', 'else'], sound: false });
});

test('a name that was mistyped leaves nothing behind', () => {
  expect(remember(null)).toBeNull();
  remember('Sombody');
  expect(remember('Somebody')).toBe('Somebody');
  expect(settings()).toEqual({ chessCom: { name: 'Somebody', since: 0 }, names: ['Somebody'] });
  expect(remember(null)).toBe('Somebody');
  // Another way to write it is the same player.
  remember('SOMEBODY');
  expect(settings()).toEqual({ chessCom: { name: 'Somebody', since: 0 }, names: ['Somebody'] });
});

test('a name that nobody has is noticed before anything is changed', async () => {
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }));
  expect(await problemWith('nobody')).toContain('no player called “nobody”');
  vi.stubGlobal('fetch', async () => Response.json({ archives: [] }));
  expect(await problemWith('somebody')).toBeNull();
});

test('it says what it can be told, and what it does not understand', () => {
  expect(run('--help')).toMatchObject({ status: 0, stdout: expect.stringContaining('--chess-com NAME') });
  expect(run('--chesscom', 'x')).toMatchObject({ status: 1, stderr: expect.stringContaining('--chess-com NAME') });
  // npm keeps for itself what comes without the two dashes.
  vi.stubEnv('npm_config_chess_com', 'somebody');
  expect(run()).toMatchObject({ status: 1, stderr: expect.stringContaining('npm run setup -- --chess-com NAME') });
});

test('it does not promise to keep running what macOS would not find', () => {
  expect(run('--keep-running')).toMatchObject({ status: 1, stderr: expect.stringContaining('Leave out --keep-running') });
  expect(existsSync(join(folder, 'tabiya.db'))).toBe(false);
});
