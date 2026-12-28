import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.png': 'image/png' };
const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

/** Hands out a folder as GitHub Pages does: below the name of the repository, a page also without its ".html", and 404.html for everything that is not there. */
export async function servePages(folder: string, base: string): Promise<{ url: string; stop: () => void }> {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url!, 'http://localhost');
    if (!pathname.startsWith(base)) return void response.writeHead(404).end();
    const path = normalize(join(folder, decodeURIComponent(pathname.slice(base.length))));
    const file = [path, join(path, 'index.html'), `${path}.html`].find(isFile);
    const sent = file ?? join(folder, '404.html');
    response.writeHead(file ? 200 : 404, { 'Content-Type': TYPES[extname(sent)] ?? 'application/octet-stream' }).end(readFileSync(sent));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}${base}`,
    stop: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}
