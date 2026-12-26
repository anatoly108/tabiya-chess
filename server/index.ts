import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRequestListener } from '@hono/node-server';
import { createApi } from './api.ts';
import { Database } from './db.ts';
import { maia } from './engines.ts';
import { dataDirectory } from './paths.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const { resolve } = createRequire(import.meta.url);
const stockfish = dirname(resolve('stockfish/bin/stockfish-19-lite-single.js'));
/** Runs Maia's network in the browser. */
const onnx = dirname(resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm'));
const port = Number(process.env['PORT'] ?? 4640);
const dev = process.argv.includes('--dev');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/** With `no-cache` a browser may keep the file, but asks every time whether it is still the right one. */
function sendFile(request: IncomingMessage, response: ServerResponse, path: string, cache: string) {
  const { size, mtimeMs } = statSync(path);
  const tag = `"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`;
  const headers = { 'Cache-Control': cache, ETag: tag };
  if (request.headers['if-none-match'] === tag) return void response.writeHead(304, headers).end();
  response.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Content-Length': size });
  createReadStream(path).pipe(response);
}

/** Resolves a URL path inside a directory, or null when it escapes or is not a file. */
function fileWithin(directory: string, urlPath: string): string | null {
  const path = normalize(join(directory, urlPath));
  if (!path.startsWith(directory + sep)) return null;
  return existsSync(path) && statSync(path).isFile() ? path : null;
}

function engineFile(name: string): string | null {
  if (name === 'maia3.onnx') return maia.status().state === 'ready' ? maia.path : null;
  return name.startsWith('onnx/') ? fileWithin(onnx, name.slice('onnx/'.length)) : fileWithin(stockfish, name);
}

const db = new Database(join(dataDirectory(), 'tabiya.db'));
const api = getRequestListener(createApi(db, port).fetch, { overrideGlobalObjects: false });

type Next = (request: IncomingMessage, response: ServerResponse) => void;
let app: Next;

const server = createServer((request, response) => {
  // Cut off from other websites, the page may use several cores for one position.
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  response.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  let path: string;
  try {
    path = decodeURIComponent(new URL(request.url ?? '/', 'http://local').pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }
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
    const { pathname } = new URL(request.url ?? '/', 'http://local');
    const file = fileWithin(dist, decodeURIComponent(pathname));
    if (file)
      return sendFile(
        request,
        response,
        file,
        pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      );
    if (extname(pathname)) return void response.writeHead(404).end();
    sendFile(request, response, join(dist, 'index.html'), 'no-cache');
  };
}

server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${port} is taken. Tabiya may already be running at http://127.0.0.1:${port}`);
    process.exit(1);
  }
  throw error;
});
// Loopback only: this server holds the user's ChatGPT session.
server.listen(port, '127.0.0.1', () => {
  console.log(`\n  Tabiya is ready at http://127.0.0.1:${port}\n`);
  process.send?.('ready');
});

for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    server.close();
    server.closeAllConnections();
    db.close();
    process.exit(0);
  });
