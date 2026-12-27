// `npm start`: builds the app when the sources changed, starts it and opens the browser.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { AFRESH, TAKEN } from './files.ts';
import { KEPT } from './login.ts';

const newest = (path: string): number =>
  statSync(path).isDirectory()
    ? Math.max(0, ...readdirSync(path).map((name) => newest(join(path, name))))
    : statSync(path).mtimeMs;
const changed = (paths: string[]) => Math.max(...paths.map(newest));

const port = process.env['PORT'] ?? '4640';
const address = `http://127.0.0.1:${port}`;

function build() {
  const built = existsSync('dist/index.html') ? statSync('dist/index.html').mtimeMs : 0;
  if (changed(['src', 'shared', 'public', 'index.html', 'vite.config.ts', 'package-lock.json']) <= built) return;
  console.log('Building Tabiya…');
  const { status } = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn'], {
    stdio: 'inherit',
  });
  if (!status) return;
  if (!built) process.exit(status ?? 1);
  console.error('That did not work. Tabiya goes on as it was built the last time.');
}

const show = () => {
  if (process.env['NO_OPEN']) return;
  const opener = { darwin: 'open', win32: 'explorer' }[process.platform as string] ?? 'xdg-open';
  spawn(opener, [address], { stdio: 'ignore', detached: true })
    .on('error', () => undefined)
    .unref();
};

/** What the one that is running answers, or null when it does not. */
const asked = async <T>(path: string, method = 'GET'): Promise<T | null> => {
  try {
    const response = await fetch(address + path, { method, headers: { Origin: address }, signal: AbortSignal.timeout(3000) });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
};
/** When it was started, or 0 when it does not say. */
const runningSince = async () => (await asked<{ since: number }>('/api/server'))?.since ?? 0;

/** Another one is running, perhaps since the login. If its files have changed since, it has to begin again. */
async function renewed(): Promise<boolean> {
  const before = await runningSince();
  if (changed(['server', 'shared', 'package-lock.json']) <= before) return true;
  if (!before || !(await asked<{ ok: boolean }>('/api/server/afresh', 'POST'))?.ok) return false;
  for (let tries = 0; tries < 100; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    if ((await runningSince()) > before) return true;
  }
  return false;
}

/** Waits until the port is free, however long the other one runs. */
async function untilFree() {
  const busy = () =>
    new Promise<boolean>((resolve) => {
      const socket = connect(Number(port), '127.0.0.1', () => resolve(true)).on('error', () => resolve(false));
      socket.on('connect', () => socket.destroy());
    });
  while (await busy()) await new Promise((resolve) => setTimeout(resolve, 3000));
}

let server: ChildProcess;
function run(first: boolean) {
  build();
  server = spawn(process.execPath, ['server/index.ts'], { stdio: ['inherit', 'inherit', 'inherit', 'ipc'] });
  if (first) server.once('message', show);
  server.on('exit', async (code) => {
    if (code === AFRESH) return run(false);
    if (code !== TAKEN) process.exit(code ?? 0);
    // The one that macOS keeps takes over from one that was started by hand.
    if (process.env[KEPT]) return void untilFree().then(() => run(false));
    if (await renewed()) {
      show();
      process.exit(0);
    }
    console.error('What runs there is older than these files, or not Tabiya. Stop it with Ctrl+C where it was started, or restart the computer, and then start Tabiya again.');
    process.exit(1);
  });
}
run(true);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.kill(signal));
