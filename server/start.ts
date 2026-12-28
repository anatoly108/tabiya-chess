// `npm start`: builds the app when the sources changed, starts it and opens the browser.
import './installed.ts';
import { spawn, type ChildProcess } from 'node:child_process';
import { connect } from 'node:net';
import { build } from './build.ts';
import { AFRESH, TAKEN } from './files.ts';
import { KEPT } from './login.ts';
import { address, meet, port } from './running.ts';

const show = () => {
  if (process.env['NO_OPEN']) return;
  const opener = { darwin: 'open', win32: 'explorer' }[process.platform as string] ?? 'xdg-open';
  spawn(opener, [address], { stdio: 'ignore', detached: true })
    .on('error', () => undefined)
    .unref();
};

/** Waits until the port is free, however long the other one runs. */
async function untilFree() {
  const busy = () =>
    new Promise<boolean>((resolve) => {
      const socket = connect(port, '127.0.0.1', () => resolve(true)).on('error', () => resolve(false));
      socket.on('connect', () => socket.destroy());
    });
  while (await busy()) await new Promise((resolve) => setTimeout(resolve, 3000));
}

let server: ChildProcess;
function run(first: boolean) {
  if (!build()) process.exit(1);
  server = spawn(process.execPath, ['server/index.ts'], { stdio: ['inherit', 'inherit', 'inherit', 'ipc'] });
  if (first) server.once('message', show);
  server.on('exit', async (code) => {
    if (code === AFRESH) return run(false);
    if (code !== TAKEN) process.exit(code ?? 0);
    // The one that macOS keeps takes over from one that was started by hand.
    if (process.env[KEPT]) {
      console.log(`Port ${port} is in use. Tabiya waits until it is free.`);
      return void untilFree().then(() => run(false));
    }
    const { fine, text } = await meet();
    if (!fine) {
      console.error(text);
      process.exit(1);
    }
    console.log(text);
    show();
    process.exit(0);
  });
}
run(true);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.kill(signal));
