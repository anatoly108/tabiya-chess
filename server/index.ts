import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { getRequestListener } from '@hono/node-server';
import { createApi } from './api.ts';
import { Database } from './db.ts';
import { AFRESH, TAKEN, cacheFor, dist, engineFile, fileWithin, isPage, pathOf, root, sendFile } from './files.ts';
import { dataDirectory } from './paths.ts';
import { PhoneAccess } from './phone/access.ts';

const port = Number(process.env['PORT'] ?? 4640);
const dev = process.argv.includes('--dev');

const db = new Database(join(dataDirectory(), 'tabiya.db'));
const phone = new PhoneAccess(db, port);
/** Only start.ts begins again after that, so it has to be there still. */
const afresh = () => {
  if (dev || !process.connected) return false;
  setTimeout(() => end(AFRESH), 50);
  return true;
};
const api = getRequestListener(createApi(db, port, phone, afresh).fetch, { overrideGlobalObjects: false });

type Next = (request: IncomingMessage, response: ServerResponse) => void;
let app: Next;

const server = createServer((request, response) => {
  // Cut off from other websites, the page may use several cores for one position.
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  response.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  // No other page shows this one inside itself, where somebody might click on it without knowing.
  response.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
  const path = pathOf(request);
  if (path === null) return void response.writeHead(400).end();
  if (path.startsWith('/api/')) return void api(request, response);
  if (path.startsWith('/engine/')) {
    const file = engineFile(path.slice('/engine/'.length));
    if (file) return sendFile(request, response, file, 'no-cache');
    response.writeHead(404).end();
    return;
  }
  app(request, response);
});

if (dev) {
  const { createServer: createVite } = await import('vite');
  const vite = await createVite({
    root,
    appType: 'spa',
    server: { middlewareMode: true, hmr: { server } },
  });
  app = (request, response) => vite.middlewares(request, response);
} else {
  if (!existsSync(join(dist, 'index.html'))) throw new Error('Run "npm run build" first.');
  app = (request, response) => {
    const path = pathOf(request)!;
    const file = fileWithin(dist, path);
    if (file) return sendFile(request, response, file, cacheFor(path));
    if (!isPage(request, path)) return void response.writeHead(404).end();
    sendFile(request, response, join(dist, 'index.html'), 'no-cache');
  };
}

server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Tabiya seems to be running already at http://127.0.0.1:${port}`);
    process.exit(TAKEN);
  }
  throw error;
});
// Loopback only: this server holds the user's ChatGPT session. A phone comes in at a door of its own.
server.listen(port, '127.0.0.1', () => {
  console.log(`\n  Tabiya is ready at http://127.0.0.1:${port}\n`);
  process.send?.('ready');
  void phone.resume();
});

function end(code: number) {
  server.close();
  server.closeAllConnections();
  void phone.end();
  db.close();
  process.exit(code);
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => end(0));
