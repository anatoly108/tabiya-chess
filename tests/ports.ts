import { createServer } from 'node:net';

const free = (port: number) =>
  new Promise<boolean>((resolve) => {
    const probe = createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
  });

/**
 * The first of three, as a phone comes in at the two ports after it. The system never hands out any
 * of these by itself, so they stay free while a test closes and opens them.
 */
export async function freePort(): Promise<number> {
  for (;;) {
    const port = 20_000 + 10 * Math.floor(Math.random() * 2800);
    if ((await free(port)) && (await free(port + 1)) && (await free(port + 2))) return port;
  }
}
