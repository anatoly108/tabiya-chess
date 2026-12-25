// Runs the bundled engine in a child process. Used by the build scripts and the tests only.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { UciEngine } from './uci.ts';

export function nodeEngine(network: 'lite' | 'full' = 'lite'): UciEngine {
  const path = createRequire(import.meta.url).resolve(`stockfish/bin/stockfish-19-${network === 'lite' ? 'lite-' : ''}single.js`);
  const child = spawn(process.execPath, [path], { stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: child.stdout });
  return new UciEngine({
    send: (command) => child.stdin.write(command + '\n'),
    onLine: (listener) => void lines.on('line', (line) => listener(line.trim())),
    onError: (listener) => void child.on('error', listener),
    dispose: () => void child.kill(),
  });
}
