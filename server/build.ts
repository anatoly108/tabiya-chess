// Builds the app that the browser gets, when its sources have changed since the last time.
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { dist, root } from './files.ts';

const newest = (path: string): number =>
  statSync(path).isDirectory()
    ? Math.max(0, ...readdirSync(path).map((name) => newest(join(path, name))))
    : statSync(path).mtimeMs;
/** When the last of these files and folders was changed. */
export const changed = (paths: string[]) => Math.max(...paths.map((path) => newest(join(root, path))));

/** Returns whether there is an app to show. */
export function build(): boolean {
  const built = statSync(join(dist, 'index.html'), { throwIfNoEntry: false })?.mtimeMs ?? 0;
  if (changed(['src', 'shared', 'public', 'index.html', 'vite.config.ts', 'package.json', 'package-lock.json']) <= built) return true;
  console.log('Building Tabiya…');
  const { status } = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });
  if (status === 0) return true;
  if (built) console.error('That did not work. Tabiya goes on as it was built the last time.');
  return built > 0;
}
