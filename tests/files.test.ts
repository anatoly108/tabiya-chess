import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, get, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isPage, sendFile } from '../server/files.ts';

let directory: string;
let server: Server;
const url = (path: string) => `http://127.0.0.1:${(server.address() as AddressInfo).port}/${path}`;
beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'tabiya-files-test-'));
  writeFileSync(join(directory, 'small.html'), 'hello');
  writeFileSync(join(directory, 'big.wasm'), Buffer.alloc(4_000_000, 1));
  server = createServer((request, response) => sendFile(request, response, join(directory, request.url!), 'no-cache'));
  await new Promise<void>((resolve) => void server.listen(0, '127.0.0.1', resolve));
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  rmSync(directory, { recursive: true, force: true });
});

it('sends a file once, and then only says that it is still the same', async () => {
  const first = await fetch(url('small.html'));
  expect([first.status, first.headers.get('content-type'), await first.text()]).toEqual([200, 'text/html; charset=utf-8', 'hello']);
  expect((await fetch(url('small.html'), { headers: { 'If-None-Match': first.headers.get('etag')! } })).status).toBe(304);
  const only = await fetch(url('big.wasm'), { method: 'HEAD' });
  expect([only.status, only.headers.get('content-length')]).toEqual([200, '4000000']);
});

it('knows a page from a file that is missing', () => {
  const [browser, script] = [{ headers: { accept: 'text/html,application/xhtml+xml,*/*;q=0.8' } }, { headers: { accept: '*/*' } }];
  expect([isPage(browser, '/rivals/Jonas W.'), isPage(browser, '/practice'), isPage(script, '/practice')]).toEqual([true, true, true]);
  expect(isPage(script, '/assets/index-12345678.js')).toBe(false);
});

it('goes on after a file that is missing for a moment, as while the app is being built', async () => {
  expect((await fetch(url('index.html'))).status).toBe(503);
  writeFileSync(join(directory, 'index.html'), 'built');
  expect(await (await fetch(url('index.html'))).text()).toBe('built');
});

it('leaves no file open when somebody breaks off in the middle', async () => {
  const open = () => readdirSync('/dev/fd').length;
  const before = open();
  await Promise.all(
    Array.from({ length: 40 }, async () => {
      const response = await new Promise<IncomingMessage>((resolve, reject) => get(url('big.wasm'), { agent: false }, resolve).on('error', reject));
      await new Promise((resolve) => response.once('data', resolve));
      response.on('error', () => undefined).destroy();
    }),
  );
  await vi.waitFor(() => expect(open()).toBeLessThan(before + 10), { timeout: 5000 });
  expect(await (await fetch(url('small.html'))).text()).toBe('hello');
});
