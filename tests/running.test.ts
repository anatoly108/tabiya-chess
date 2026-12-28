import { createServer, type Server } from 'node:http';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { root } from '../server/files.ts';
import { freePort } from './ports.ts';

let port: number;
let server: Server;
/** What has the port, and what it answers when it is asked who it is and when it is to begin again. */
let status: unknown;
let afresh: () => boolean;

beforeEach(async () => {
  port = await freePort();
  vi.stubEnv('PORT', String(port));
  vi.stubEnv('TABIYA_DATA_DIR', '');
  vi.resetModules();
  status = null;
  afresh = () => false;
  server = createServer((request, response) => {
    const answer = request.url === '/api/server/afresh' && request.method === 'POST' ? { ok: afresh() } : request.url === '/api/server' ? status : null;
    response.writeHead(answer ? 200 : 404, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer ?? 'Hello'));
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
  vi.unstubAllEnvs();
});

const load = () => import('../server/running.ts');

it('says so when another program has the port, and how to start on another one', async () => {
  const { meet, running } = await load();
  for (const answer of [null, 'a text', { ok: true }]) {
    status = answer;
    expect(await running()).toBeNull();
    expect(await meet()).toEqual({ fine: false, text: `Another program uses port ${port}. Start Tabiya on another one:\n\n  PORT=${port + 60} npm start` });
  }
});

it('knows the Tabiya that is running already', async () => {
  const { meet } = await load();
  status = { since: Date.now() + 60_000, kept: null, folder: root };
  expect(await meet()).toEqual({ fine: true, text: `Tabiya is running at http://127.0.0.1:${port}` });
  // Its files say nothing about another copy.
  status = { since: 1, kept: null, folder: '/somewhere/else' };
  expect(await meet()).toEqual({ fine: false, text: expect.stringContaining('from /somewhere/else. Stop that one first') });
});

it('lets it begin again when its files are newer', async () => {
  const { meet } = await load();
  status = { since: 1, kept: null, folder: root };
  expect(await meet()).toEqual({ fine: false, text: expect.stringContaining('An older version of Tabiya is running') });
  afresh = () => {
    status = null;
    setTimeout(() => (status = { since: Date.now(), kept: null, folder: root }), 300);
    return true;
  };
  expect(await meet()).toEqual({ fine: true, text: `Tabiya has begun again with the new version, at http://127.0.0.1:${port}` });
});

it('names the command that starts it as it is started now', async () => {
  const { command } = await load();
  expect(command()).toBe(`PORT=${port} npm start`);
  vi.stubEnv('PORT', undefined);
  expect(command()).toBe('npm start');
  vi.stubEnv('TABIYA_DATA_DIR', '/tmp/tabiya');
  expect(command(4700)).toBe('PORT=4700 TABIYA_DATA_DIR=/tmp/tabiya npm start');
  vi.stubEnv('TABIYA_DATA_DIR', "/tmp/Sam's games");
  expect(command()).toBe(`TABIYA_DATA_DIR='/tmp/Sam'\\''s games' npm start`);
});
