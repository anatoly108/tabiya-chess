// `npm start`: builds the app when the sources changed, starts it and opens the browser.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const newest = (path: string): number =>
  statSync(path).isDirectory()
    ? Math.max(0, ...readdirSync(path).map((name) => newest(join(path, name))))
    : statSync(path).mtimeMs;

const built = existsSync('dist/index.html') ? statSync('dist/index.html').mtimeMs : 0;
const sources = ['src', 'shared', 'public', 'index.html', 'vite.config.ts', 'package-lock.json'];
if (Math.max(...sources.map(newest)) > built) {
  console.log('Building Tabiya…');
  const { status } = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn'], {
    stdio: 'inherit',
  });
  if (status) process.exit(status);
}

const port = process.env['PORT'] ?? '4640';
const server = spawn(process.execPath, ['server/index.ts'], {
  stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
});
server.once('message', () => {
  if (process.env['NO_OPEN']) return;
  const opener = { darwin: 'open', win32: 'explorer' }[process.platform as string] ?? 'xdg-open';
  spawn(opener, [`http://127.0.0.1:${port}`], { stdio: 'ignore', detached: true })
    .on('error', () => undefined)
    .unref();
});
server.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.kill(signal));
