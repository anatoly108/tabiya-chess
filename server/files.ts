// The files of the app: what was built, and the engines next to it.
import { createReadStream, existsSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { maia } from './engines.ts';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const dist = join(root, 'dist');
const { resolve } = createRequire(import.meta.url);
const stockfish = dirname(resolve('stockfish/bin/stockfish-19-lite-single.js'));
/** Runs Maia's network in the browser. */
const onnx = dirname(resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm'));

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/** With `no-cache` a browser may keep the file, but asks every time whether it is still the right one. */
export function sendFile(request: IncomingMessage, response: ServerResponse, path: string, cache: string) {
  // The files are missing for a moment while the app is being built.
  const found = statSync(path, { throwIfNoEntry: false });
  if (!found) return void response.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '2' }).end('Tabiya is being built. Try again in a moment.');
  const { size, mtimeMs } = found;
  const tag = `"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`;
  const headers = { 'Cache-Control': cache, ETag: tag };
  if (request.headers['if-none-match'] === tag) return void response.writeHead(304, headers).end();
  response.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Content-Length': size });
  if (request.method === 'HEAD') return void response.end();
  // Whoever breaks off in the middle leaves no file open behind them, and no error can end the server.
  pipeline(createReadStream(path), response, () => undefined);
}

/** Resolves a URL path inside a directory, or null when it escapes or is not a file. */
export function fileWithin(directory: string, urlPath: string): string | null {
  const path = normalize(join(directory, urlPath));
  if (!path.startsWith(directory + sep)) return null;
  return existsSync(path) && statSync(path).isFile() ? path : null;
}

export function engineFile(name: string): string | null {
  if (name === 'maia3.onnx') return maia.status().state === 'ready' ? maia.path : null;
  return name.startsWith('onnx/') ? fileWithin(onnx, name.slice('onnx/'.length)) : fileWithin(stockfish, name);
}

/** Whether an address is a page of the app, and not a file that is missing. The name of an opponent can have a dot in it. */
export const isPage = ({ headers }: Pick<IncomingMessage, 'headers'>, path: string) => !extname(path) || (headers.accept ?? '').includes('text/html');

/** What was built keeps its name for as long as it stays the same. Everything else is asked for every time. */
export const cacheFor = (path: string) => (path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');

/** How the server ends when its port is in use, most likely by another one of its kind. */
export const TAKEN = 3;
/** And when it is to begin again, with the files as they are now. */
export const AFRESH = 4;

/** The path a request asks for, or null when it makes no sense. */
export function pathOf(request: IncomingMessage): string | null {
  try {
    return decodeURIComponent(new URL(request.url ?? '/', 'http://local').pathname);
  } catch {
    return null;
  }
}
