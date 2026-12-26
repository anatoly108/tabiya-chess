// What a phone gets from this Mac: the app, and its own copy of what there is to practise. The coach, the
// ChatGPT sign-in and everything else that only belongs to the Mac cannot be reached from here.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import { getRequestListener } from '@hono/node-server';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { PROGRESS, PROTOCOL, type Numbered, type SyncAnswer } from '../../shared/changes.ts';
import type { Database } from '../db.ts';
import { cacheFor, dist, engineFile, fileWithin, pathOf, sendFile } from '../files.ts';
import { codeIn, type Pairing } from './pairing.ts';

/** The small engine. The others are too much for a phone. */
const ENGINE = ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm'];

const MANIFEST = '/manifest.webmanifest';

const stamp = (text: string | Buffer) => createHash('sha256').update(text).digest('base64url').slice(0, 16);

// ---- The app ------------------------------------------------------------------------------------

/** What an iPhone shows on the Home Screen. A code goes into the address the app starts with, so that it can connect itself when it is first opened. */
const manifest = (code: string) =>
  JSON.stringify({
    id: '/',
    name: 'Tabiya',
    short_name: 'Tabiya',
    description: 'Your chess exercises, on the way.',
    start_url: code ? `/?c=${code}` : '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0f1f1f',
    icons: [192, 512].map((size) => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' })),
  });

/** Everything the app needs without the Mac. */
function files(): string[] {
  const list = (directory: string): string[] =>
    readdirSync(join(dist, directory), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? list(`${directory}/${entry.name}`) : [`${directory}/${entry.name}`]));
  return ['/', MANIFEST, ...list('').filter((file) => file !== '/index.html'), ...ENGINE.map((name) => `/engine/${name}`)].sort();
}

const fileFor = (path: string) =>
  path === '/' ? join(dist, 'index.html') : path.startsWith('/engine/') ? (ENGINE.includes(path.slice('/engine/'.length)) ? engineFile(path.slice('/engine/'.length)) : null) : fileWithin(dist, path);

let known: { built: number; version: string; files: string[] } | null = null;

/** The app as it is built now. The version changes with any of its files, and is empty before the first build. */
export function build(): { version: string; files: string[] } {
  const built = statSync(join(dist, 'index.html'), { throwIfNoEntry: false })?.mtimeMs;
  if (!built) return { version: '', files: [] };
  if (known?.built !== built) {
    const all = files();
    const hash = createHash('sha256').update(readFileSync(new URL('./sw.js', import.meta.url)));
    for (const file of all) hash.update(file).update(file === MANIFEST ? manifest('') : readFileSync(fileFor(file)!));
    known = { built, version: hash.digest('base64url').slice(0, 16), files: all };
  }
  return known;
}

const worker = () => {
  const { version, files } = build();
  return readFileSync(new URL('./sw.js', import.meta.url), 'utf8').replace('%VERSION%', version).replace("['%FILES%']", JSON.stringify(files));
};

/** The page of the app, told that it is on a phone. */
function page(code: string): string {
  const { version } = build();
  return readFileSync(join(dist, 'index.html'), 'utf8')
    .replace('<html lang="en"', `<html lang="en" data-phone="${version}"`)
    .replace('</head>', `  <link rel="manifest" href="${MANIFEST}${code && `?c=${code}`}" />\n  </head>`);
}

// ---- The copy of what there is to practise ------------------------------------------------------

const time = z.number().int().nonnegative();
const text = z.string().min(1).max(300);
const day = z.object({
  day: z.string().max(20),
  round: z.number().int().nonnegative().optional(),
  at: time.optional(),
  index: z.number().int().nonnegative(),
  results: z.array(z.boolean().nullable()).max(100),
  cards: z.array(z.record(z.string(), z.unknown())).max(100),
  ended: z.array(z.unknown()).max(100).optional(),
  slipped: z.boolean().optional(),
});
const base = { n: z.number().int().positive(), at: time };
const change = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('attempt'), kind: z.enum(['missed-mate', 'blunder', 'missed-chance']), fen: text, solved: z.boolean() }),
  z.object({ ...base, type: z.literal('done'), key: text, card: z.record(z.string(), z.unknown()), outcome: z.enum(['clean', 'helped', 'shown']) }),
  z.object({
    ...base,
    type: z.literal('progress'),
    key: z.enum(PROGRESS),
    entries: z.record(text, z.object({ last: time.optional(), clean: z.number().optional(), runs: z.number().optional(), right: z.number().optional(), of: z.number().optional(), streak: z.number().optional(), solved: z.array(text).max(2000).optional(), tries: z.number().optional() }).nullable()),
  }),
  z.object({ ...base, type: z.literal('settings'), values: z.object({ mateLimit: z.number().int().min(1).max(5).optional() }) }),
  z.object({ ...base, type: z.literal('today'), today: day }),
]);
const syncRequest = z.object({
  protocol: z.number(),
  changes: z.array(z.looseObject({ n: z.number().int().positive() })).max(20_000),
  have: z.record(z.string().max(100), z.string().max(40)),
});

/** The changes that make sense. One that does not is left out, so that it does not hold up all the others for ever. */
const sensible = (changes: { n: number }[]) =>
  changes.flatMap((one): Numbered[] => {
    const { data, error } = change.safeParse(one);
    if (error) console.error(`Change ${one.n} from a phone makes no sense and was left out.`, error.issues);
    return data ? [data as Numbered] : [];
  });

/** What the phone does not have yet, or not as it is now. */
function answer(db: Database, applied: number, have: Record<string, string>): SyncAnswer {
  const stamps: Record<string, string> = {};
  const parts: Record<string, unknown> = {};
  const add = (name: string, mark: string, value: () => unknown) => {
    stamps[name] = mark;
    if (have[name] !== mark) parts[name] = value();
  };
  for (const { id, stamp: mark } of db.gameStamps()) add(`game:${id}`, mark, () => db.getGame(id));
  for (const [name, value] of Object.entries({ games: db.listGames(), mistakes: db.listMistakes(), done: db.listDone(), memory: db.readMemory() })) add(name, stamp(JSON.stringify(value)), () => value);
  return { version: build().version, applied, stamps, parts };
}

/** How far a phone that is being set up has come: it trusts this Mac now, and then it has its key. */
export type Step = 'trusted' | 'connected';

/** Everything a phone can ask for. `pairing` decides who may connect, and `on` is told when a new one gets further. */
export function createPhoneApi(db: Database, pairing: Pairing, on: (step: Step) => void = () => undefined) {
  const api = new Hono();
  api.use(bodyLimit({ maxSize: 32 * 1024 * 1024 }));
  api.use(async (c, next) => {
    await next();
    c.res.headers.set('Cache-Control', 'no-store');
  });
  api.onError((error, c) => {
    if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
    if (error instanceof z.ZodError || error instanceof SyntaxError) return c.json({ error: 'Invalid request.' }, 400);
    console.error(error);
    return c.json({ error: 'Something went wrong on the Mac.' }, 500);
  });

  /** Answers at once, so that a phone can tell quickly whether it is at home. A new one asks from the page it begins with. */
  api.get('/api/hello', (c) => {
    if (c.req.query('new') !== undefined) on('trusted');
    return c.json({ tabiya: true });
  });

  api.post('/api/pair', async (c) => {
    const { code, name } = z.object({ code: z.string().max(40), name: z.string().min(1).max(40) }).parse(await c.req.json());
    if (!pairing.accepts(code)) return c.json({ error: 'This code is not the one on your Mac.' }, 403);
    const key = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
    db.addPhone(key, name);
    on('connected');
    return c.json({ key });
  });

  api.post('/api/sync', async (c) => {
    const key = /^Bearer (.+)$/.exec(c.req.header('authorization') ?? '')?.[1];
    const phone = key ? db.phoneWith(key) : null;
    if (phone === null) return c.json({ error: 'This phone is not connected to your Mac any more.' }, 401);
    const body = (await c.req.json()) as { protocol?: unknown };
    // An app from before an update brings its results once it is up to date itself.
    if (body.protocol !== PROTOCOL) return c.json({ error: 'The app on this phone has to be brought up to date first.', version: build().version }, 409);
    const { changes, have } = syncRequest.parse(body);
    return c.json(answer(db, db.takeChanges(phone, sensible(changes), Math.max(0, ...changes.map(({ n }) => n))), have));
  });

  api.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404));
  return api;
}

/** Answers the requests of phones. */
export function phoneSite(db: Database, pairing: Pairing, on: (step: Step) => void) {
  const api = getRequestListener(createPhoneApi(db, pairing, on).fetch, { overrideGlobalObjects: false });
  const send = (response: ServerResponse, type: string, body: string) => {
    response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'Content-Length': Buffer.byteLength(body) }).end(body);
  };
  return (request: IncomingMessage, response: ServerResponse) => {
    const path = pathOf(request);
    if (path === null) return void response.writeHead(400).end();
    if (path.startsWith('/api/')) return void api(request, response);
    if (request.method !== 'GET' && request.method !== 'HEAD') return void response.writeHead(405).end();
    if (!build().version) return void response.writeHead(503).end();
    const code = codeIn(request.url);
    // Phones that are connected already come here as well, but without the code that is being shown.
    if (pairing.shows(code)) on('trusted');
    if (path === '/sw.js') return send(response, 'text/javascript; charset=utf-8', worker());
    if (path === MANIFEST) return send(response, 'application/manifest+json', manifest(code));
    const file = path === '/' || path === '/index.html' ? null : fileFor(path);
    if (file) return sendFile(request, response, file, cacheFor(path));
    if (extname(path) && path !== '/index.html') return void response.writeHead(404).end();
    send(response, 'text/html; charset=utf-8', page(code));
  };
}
