import { copyFileSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoachEvent, DoneExercise, GameSummary, Mistake, NewGame, ReviewUpdate, StudiedPlayer } from '../shared/types.ts';
import { createApi } from '../server/api.ts';
import { readEvents } from '../server/chatgpt/ask.ts';
import { readConnection, updateConnection } from '../server/chatgpt/store.ts';
import { Database } from '../server/db.ts';

const PORT = 4999;
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://${HOST}`;

let db: Database;
let api: ReturnType<typeof createApi>;
let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'tabiya-'));
  process.env['TABIYA_DATA_DIR'] = directory;
  db = new Database(':memory:');
  api = createApi(db, PORT);
});
afterEach(() => {
  vi.unstubAllGlobals();
  db.close();
});

const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  api.request(`${ORIGIN}${path}`, {
    method,
    headers: { host: HOST, origin: ORIGIN, 'Content-Type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const json = async <T>(response: Response | Promise<Response>) => (await (await response).json()) as T;

const game = (identity = 'a|b|1'): NewGame => ({
  source: 'imported',
  white: 'me',
  black: 'them',
  result: '0-1',
  playedOn: '2026-12-01',
  opening: 'Italian Game',
  plies: 20,
  side: 'white',
  pgn: '1. e4 *',
  identity,
});
const review = (plies: number[]): ReviewUpdate => ({
  review: { version: 1 },
  strength: 700,
  accuracy: { white: 70, black: 80 },
  counts: { missedMates: 1, blunders: 0, misses: 0 },
  mistakes: plies.map((ply) => ({
    ply,
    kind: 'missed-mate',
    fen: `fen ${ply}`,
    played: 'g1f3',
    best: 'h5f7',
    line: ['h5f7'],
    mateIn: 1,
  })),
});

describe('access', () => {
  it('refuses other hosts and other origins', async () => {
    expect((await call('GET', '/api/games', undefined, { host: 'evil.example' })).status).toBe(403);
    expect((await call('POST', '/api/games', game(), { origin: 'https://evil.example' })).status).toBe(403);
    const without = await api.request(`${ORIGIN}/api/chatgpt/disconnect`, { method: 'POST', headers: { host: HOST } });
    expect(without.status).toBe(403);
    expect((await call('GET', '/api/games')).status).toBe(200);
  });

  it('does nothing for a page elsewhere, except for the way back from signing in', async () => {
    const fetched = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetched);
    const from = (site: string) => ({ 'sec-fetch-site': site });
    // An image or a link on any website could ask for these.
    for (const path of ['/api/games', '/api/chesscom/somebody', '/api/tournaments']) expect((await call('GET', path, undefined, from('cross-site'))).status).toBe(403);
    expect(fetched).not.toHaveBeenCalled();
    expect((await call('GET', '/api/games', undefined, from('same-origin'))).status).toBe(200);
    expect((await call('GET', '/api/games', undefined, from('none'))).status).toBe(200);
    expect((await call('GET', '/api/chatgpt/callback?state=x', undefined, from('cross-site'))).status).not.toBe(403);
  });

  it('answers bad input with a 400 and unknown paths with a 404', async () => {
    expect((await call('POST', '/api/games', { white: 1 })).status).toBe(400);
    expect((await call('GET', '/api/nothing')).status).toBe(404);
    expect((await call('GET', '/api/games/unknown')).status).toBe(404);
  });
});

describe('games and practice', () => {
  it('remembers a game once', async () => {
    const first = await json<{ id: string; existed: boolean }>(call('POST', '/api/games', game()));
    const again = await json<{ id: string; existed: boolean }>(call('POST', '/api/games', game()));
    expect(first.existed).toBe(false);
    expect(again).toEqual({ id: first.id, existed: true });
    await call('POST', '/api/games', game('another'));
    expect(await json<GameSummary[]>(call('GET', '/api/games'))).toHaveLength(2);
  });

  it('turns mistakes into exercises that come back later once solved', async () => {
    const { id } = await json<{ id: string }>(call('POST', '/api/games', game()));
    await call('PUT', `/api/games/${id}/review`, review([4, 8]));
    const [first] = await json<Mistake[]>(call('GET', '/api/mistakes'));
    expect(first).toMatchObject({ gameId: id, ply: 4, box: 0, mateIn: 1, line: ['h5f7'] });

    const solved = await json<{ box: number; dueAt: number }>(
      call('POST', `/api/mistakes/${first!.id}/attempt`, { solved: true }),
    );
    expect(solved.box).toBe(1);
    expect(solved.dueAt).toBeGreaterThan(Date.now() + 3_600_000);

    // A new analysis keeps the progress of positions that are still mistakes and drops the rest.
    await call('PUT', `/api/games/${id}/review`, review([4]));
    const after = await json<Mistake[]>(call('GET', '/api/mistakes'));
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: first!.id, box: 1 });

    const missed = await json<{ box: number }>(call('POST', `/api/mistakes/${first!.id}/attempt`, { solved: false }));
    expect(missed.box).toBe(0);

    await call('DELETE', `/api/games/${id}`);
    expect(await json<Mistake[]>(call('GET', '/api/mistakes'))).toHaveLength(0);
  });

  it('remembers finished exercises, also when their game is gone', async () => {
    const card = { from: 'game', mistake: { fen: 'fen 4' } };
    await call('POST', '/api/done', { key: 'a', card, outcome: 'shown' });
    await call('POST', '/api/done', { key: 'b', card, outcome: 'clean' });
    const again = await json<DoneExercise>(call('POST', '/api/done', { key: 'a', card, outcome: 'helped' }));
    expect(again).toMatchObject({ key: 'a', times: 2, outcome: 'helped', card });
    const all = await json<DoneExercise[]>(call('GET', '/api/done'));
    expect(all.map((d) => [d.key, d.times]).sort()).toEqual([['a', 2], ['b', 1]]);
    expect((await call('POST', '/api/done', { key: 'c', card, outcome: 'maybe' })).status).toBe(400);
  });

  it('brings a database from the first version up to date, with the exercises done until then', async () => {
    const path = join(directory, 'old.db');
    const old = new DatabaseSync(path);
    old.exec(`
      CREATE TABLE games (id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL UNIQUE, source TEXT NOT NULL,
        added_at INTEGER NOT NULL, white TEXT NOT NULL, black TEXT NOT NULL, result TEXT NOT NULL, played_on TEXT,
        opening TEXT, plies INTEGER NOT NULL, side TEXT, pgn TEXT NOT NULL, review TEXT, accuracy TEXT, counts TEXT);
      CREATE TABLE mistakes (id TEXT PRIMARY KEY, game_id TEXT NOT NULL REFERENCES games (id) ON DELETE CASCADE,
        ply INTEGER NOT NULL, kind TEXT NOT NULL, fen TEXT NOT NULL, played TEXT NOT NULL, best TEXT NOT NULL,
        line TEXT NOT NULL, mate_in INTEGER, box INTEGER NOT NULL DEFAULT 0, due_at INTEGER NOT NULL DEFAULT 0,
        UNIQUE (game_id, ply));
      INSERT INTO games VALUES ('g', 'f', 'imported', 1, 'me', 'them', '1-0', NULL, NULL, 9, 'white', '1. e4 *', '{}', NULL, NULL);
      INSERT INTO mistakes VALUES ('solved', 'g', 2, 'missed-mate', 'fen 2', 'a1a2', 'a1a8', '["a1a8"]', 1, 1, 14400500);
      INSERT INTO mistakes VALUES ('missed', 'g', 4, 'blunder', 'fen 4', 'a1a2', 'a1a8', '["a1a8"]', NULL, 0, 900);
      INSERT INTO mistakes VALUES ('new', 'g', 6, 'blunder', 'fen 6', 'a1a2', 'a1a8', '["a1a8"]', NULL, 0, 0);`);
    old.close();
    for (let i = 0; i < 2; i++) {
      const upgraded = new Database(path);
      expect(upgraded.listGames()).toMatchObject([{ id: 'g', reviewed: true, strength: 0 }]);
      expect(upgraded.listMistakes()).toHaveLength(3);
      expect(upgraded.listDone()).toMatchObject([
        { key: 'blunder|fen 4', at: 900, outcome: 'helped' },
        { key: 'missed-mate|fen 2', at: 500, outcome: 'clean', card: { from: 'game', mistake: { id: 'solved', white: 'me' } } },
      ]);
      upgraded.close();
    }
  });

  it('keeps games on the board until they are deleted', async () => {
    const about = { opening: 'Italian Game', user: 'white', elo: 500, fen: 'fen', plies: 6, parallels: 2, end: null };
    await call('PUT', '/api/sessions/one', { about, session: { order: ['one'], active: 'one' } });
    const { savedAt } = await json<{ savedAt: number }>(
      call('PUT', '/api/sessions/one', { about: { ...about, plies: 8 }, session: { order: ['one', 'two'] } }),
    );
    expect(await json(call('GET', '/api/sessions'))).toEqual([{ id: 'one', savedAt, about: { ...about, plies: 8 } }]);
    expect(await json(call('GET', '/api/sessions/one'))).toEqual({ savedAt, session: { order: ['one', 'two'] } });
    await call('DELETE', '/api/sessions/one');
    expect((await call('GET', '/api/sessions/one')).status).toBe(404);
  });

  it('asks about a position once, however many stored games went through it', async () => {
    const first = await json<{ id: string }>(call('POST', '/api/games', game('one')));
    await call('PUT', `/api/games/${first.id}/review`, review([4]));
    const [mistake] = await json<Mistake[]>(call('GET', '/api/mistakes'));
    await call('POST', `/api/mistakes/${mistake!.id}/attempt`, { solved: true });
    const second = await json<{ id: string }>(call('POST', '/api/games', game('two')));
    await call('PUT', `/api/games/${second.id}/review`, review([4, 8]));
    expect((await json<Mistake[]>(call('GET', '/api/mistakes'))).map((m) => [m.ply, m.box])).toEqual([[8, 0], [4, 1]]);
    // The progress outlives the game it was made in.
    await call('DELETE', `/api/games/${first.id}`);
    const left = await json<Mistake[]>(call('GET', '/api/mistakes'));
    expect(left.find((m) => m.ply === 4)).toMatchObject({ gameId: second.id, box: 1 });
  });

  it('keeps everything in one file, so a copy is a backup', () => {
    const path = join(directory, 'tabiya.db');
    const live = new Database(path);
    live.addGame(game());
    copyFileSync(path, join(directory, 'copy.db'));
    const copy = new Database(join(directory, 'copy.db'));
    expect(copy.listGames()).toHaveLength(1);
    copy.close();
    live.close();
  });

  it('keeps settings', async () => {
    await call('PUT', '/api/memory/settings', { sound: false });
    expect(await json(call('GET', '/api/memory'))).toEqual({ settings: { sound: false } });
  });

  it('changes only what is different, so that nothing that came in from elsewhere is lost', async () => {
    await call('PUT', '/api/memory/openings', { italian: { runs: 1, last: 1 }, french: { runs: 1, last: 1 } });
    await call('PUT', '/api/memory/settings', { sound: true, theme: 'dark' });
    const change = (body: unknown) => call('PATCH', '/api/memory', body);
    expect((await change({ type: 'progress', key: 'openings', entries: { italian: { runs: 2, last: 9 }, french: null }, at: 9 })).status).toBe(200);
    expect((await change({ type: 'settings', values: { sound: false, chessCom: null }, at: 9 })).status).toBe(200);
    expect(await json(call('GET', '/api/memory'))).toEqual({ openings: { italian: { runs: 2, last: 9 } }, settings: { sound: false, theme: 'dark', chessCom: null } });
    expect((await change({ type: 'progress', key: 'rules', entries: {}, at: 9 })).status).toBe(400);
    expect((await change({ type: 'today', today: {}, at: 9 })).status).toBe(400);
    expect((await call('PATCH', '/api/memory', { type: 'settings', values: {}, at: 1 }, { origin: 'http://evil.example' })).status).toBe(403);
    expect(await json(call('GET', '/api/brought'))).toEqual({ at: 0 });
  });

  it('says since when it has been running, and begins again only where somebody starts it', async () => {
    expect((await json<{ since: number }>(call('GET', '/api/server'))).since).toBeLessThanOrEqual(Date.now());
    expect(await json(call('POST', '/api/server/afresh'))).toEqual({ ok: false });
    const afresh = vi.fn(() => true);
    api = createApi(db, PORT, undefined, afresh);
    expect((await call('POST', '/api/server/afresh', undefined, { origin: 'http://evil.example' })).status).toBe(403);
    expect(afresh).not.toHaveBeenCalled();
    expect(await json(call('POST', '/api/server/afresh'))).toEqual({ ok: true });
    expect(afresh).toHaveBeenCalledOnce();
  });

  it('does not let an old window undo what was done with the ten of the day since', async () => {
    const done = (results: (boolean | null)[]) => ({ day: '2026-12-26', index: results.length, results, cards: [] });
    await call('PUT', '/api/memory/today', done([true, false, true]));
    await call('PUT', '/api/memory/today', done([true]));
    expect(await json(call('GET', '/api/memory'))).toMatchObject({ today: done([true, false, true]) });
    await call('PUT', '/api/memory/today', { ...done([]), day: '2026-12-27' });
    expect(await json(call('GET', '/api/memory'))).toEqual({ today: { ...done([]), day: '2026-12-27' } });
  });
});

// ---- ChatGPT, with OpenAI played by a stub ------------------------------------------------------

const AUTH = 'https://auth.openai.com';
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
beforeAll(async () => {
  keys = await generateKeyPair('RS256');
});

const idToken = (nonce: string, sub = 'user-1') =>
  new SignJWT({ nonce, email: 'player@example.com' })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(AUTH)
    .setAudience('client-1')
    .setSubject(sub)
    .setExpirationTime('1h')
    .sign(keys.privateKey);

const MODELS = {
  models: [
    {
      slug: 'model-a',
      display_name: 'Model A',
      visibility: 'list',
      description: 'Fast',
      supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }],
      default_reasoning_level: 'low',
    },
    { slug: 'hidden', visibility: 'hide' },
    { slug: 'model-b', display_name: 'Model B', visibility: 'list' },
  ],
};
const stream = (events: unknown[]) =>
  new Response(events.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join(''), {
    headers: { 'Content-Type': 'text/event-stream' },
  });

type Stub = { models?: unknown[]; scope?: string; nonce?: string; sub?: string; responses?: () => Response; refresh?: () => Response };
const seen: { url: string; init: RequestInit | undefined }[] = [];

function stubOpenAI(options: Stub = {}) {
  seen.length = 0;
  const scope = options.scope ?? 'openid chatgpt.tokens.use.direct';
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    seen.push({ url, init });
    if (url === `${AUTH}/api/accounts/oauth/token`) {
      const body = init!.body as URLSearchParams;
      if (body.get('grant_type') === 'refresh_token' && options.refresh) return options.refresh();
      return Response.json({
        access_token: `access-${body.get('grant_type')}`,
        refresh_token: 'refresh-1',
        id_token: await idToken(options.nonce!, options.sub),
        expires_in: 3600,
        scope,
      });
    }
    if (url === `${AUTH}/.well-known/openid-configuration`)
      return Response.json({ issuer: AUTH, jwks_uri: `${AUTH}/jwks`, revocation_endpoint: `${AUTH}/revoke` });
    if (url === `${AUTH}/jwks`)
      return Response.json({ keys: [{ ...(await exportJWK(keys.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }] });
    if (url === `${AUTH}/revoke`) return new Response(null, { status: 200 });
    if (url === 'https://api.openai.com/v1/models') return Response.json(options.models ? { models: options.models } : MODELS);
    if (url === 'https://api.openai.com/v1/responses')
      return (
        options.responses?.() ??
        stream([
          { type: 'response.created' },
          { type: 'response.output_text.delta', delta: 'The knight ' },
          { type: 'response.output_text.delta', delta: 'forks.' },
          { type: 'response.completed', response: { status: 'completed' } },
        ])
      );
    throw new Error(`Unexpected request to ${url}`);
  });
}

async function signIn(options: Stub = {}): Promise<string> {
  const { url } = await json<{ url: string }>(call('POST', '/api/chatgpt/sign-in', { returnTo: '/review/7' }));
  const query = new URL(url).searchParams;
  stubOpenAI({ ...options, nonce: query.get('nonce')! });
  const back = await call('GET', `/api/chatgpt/callback?state=${query.get('state')}&code=abc&client_id=client-1`);
  return back.headers.get('location') ?? '';
}
const ask = async () => {
  const response = await call('POST', '/api/coach/ask', { instructions: 'Coach.', messages: [{ role: 'user', text: 'Why?' }] });
  const text = await response.text();
  return text.split('\n').filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5)) as CoachEvent);
};

describe('sign in with ChatGPT', () => {
  it('asks for plan use on the loopback address with PKCE', async () => {
    const { url } = await json<{ url: string }>(call('POST', '/api/chatgpt/sign-in', { returnTo: '//evil.example' }));
    const target = new URL(url);
    expect(target.origin + target.pathname).toBe(`${AUTH}/api/accounts/authorize`);
    const query = target.searchParams;
    expect(query.get('client_id')).toBe('dynamic_agent_client');
    expect(query.get('redirect_uri')).toBe(`http://127.0.0.1:${PORT}/api/chatgpt/callback`);
    expect(query.get('code_challenge_method')).toBe('S256');
    expect(query.get('scope')).toContain('chatgpt.tokens.use.direct');
    expect(query.get('resource')).toBe('https://api.openai.com/v1');
    expect(query.get('ext_agent_host_id')).toMatch(/^urn:uuid:/);
    // A return address outside the app is ignored.
    const declined = await call('GET', `/api/chatgpt/callback?state=${query.get('state')}&error=access_denied`);
    expect(declined.headers.get('location')).toBe(`${ORIGIN}/settings?chatgpt=declined`);
  });

  it('connects, goes back to the same page and keeps the tokens in an owner-only file', async () => {
    expect(await signIn()).toBe(`${ORIGIN}/review/7?chatgpt=connected`);
    const status = await (await call('GET', '/api/coach')).text();
    expect(JSON.parse(status)).toMatchObject({ state: 'connected', email: 'player@example.com' });
    expect(status).not.toContain('access-');
    const file = join(directory, 'chatgpt.json');
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readFileSync(file, 'utf8')).toContain('access-authorization_code');
  });

  it('refuses a callback it did not start, and one that is used twice', async () => {
    expect((await call('GET', '/api/chatgpt/callback?state=nope&code=abc')).status).toBe(400);
    await signIn();
    const { url } = await json<{ url: string }>(call('POST', '/api/chatgpt/sign-in', {}));
    const again = `/api/chatgpt/callback?state=${new URL(url).searchParams.get('state')}&error=access_denied`;
    expect((await call('GET', again)).status).toBe(302);
    expect((await call('GET', again)).status).toBe(400);
  });

  it('refuses an identity token made for another attempt', async () => {
    const { url } = await json<{ url: string }>(call('POST', '/api/chatgpt/sign-in', {}));
    const state = new URL(url).searchParams.get('state');
    stubOpenAI({ nonce: 'another' });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const back = await call('GET', `/api/chatgpt/callback?state=${state}&code=abc&client_id=client-1`);
    expect(back.headers.get('location')).toContain('chatgpt=error');
    expect((await readConnection()).tokens).toBeUndefined();
  });

  it('says so when plan use was not allowed', async () => {
    expect(await signIn({ scope: 'openid email' })).toContain('chatgpt=consent');
    expect(await json(call('GET', '/api/coach'))).toMatchObject({ state: 'consent_required' });
    expect(await ask()).toEqual([{ type: 'error', code: 'consent' }]);
  });

  it('disconnects and revokes', async () => {
    await signIn();
    expect(await json(call('POST', '/api/chatgpt/disconnect', {}))).toEqual({ revoked: true });
    expect(seen.at(-1)!.url).toBe(`${AUTH}/revoke`);
    expect(await json(call('GET', '/api/coach'))).toMatchObject({ state: 'disconnected', email: null });
    // The next sign-in starts afresh, so it may be another account.
    const { url } = await json<{ url: string }>(call('POST', '/api/chatgpt/sign-in', {}));
    expect(new URL(url).searchParams.get('client_id')).toBe('dynamic_agent_client');
  });
});

describe('models and answers', () => {
  it('offers what the account offers and remembers the choice', async () => {
    await signIn();
    const offer = await json<{ models: { slug: string; efforts: string[] }[]; model: string; effort: string }>(
      call('GET', '/api/coach/models'),
    );
    expect(offer.models.map((m) => m.slug)).toEqual(['model-a', 'model-b']);
    expect(offer).toMatchObject({ model: 'model-a', effort: 'low' });
    expect((await call('PUT', '/api/coach/model', { model: 'model-a', effort: 'high' })).status).toBe(200);
    expect((await call('PUT', '/api/coach/model', { model: 'made-up', effort: 'high' })).status).toBe(400);
    expect(await json(call('GET', '/api/coach/models'))).toMatchObject({ model: 'model-a', effort: 'high' });
  });

  it('starts with GPT-6.2 Sol at high effort where the account has it', async () => {
    const sol = {
      slug: 'gpt-6.2-sol', display_name: 'GPT-6.2 Sol', visibility: 'list',
      supported_reasoning_levels: [{ effort: 'low' }, { effort: 'medium' }, { effort: 'high' }], default_reasoning_level: 'medium',
    };
    await signIn({ models: [...MODELS.models, sol], sub: 'user-sol' });
    expect(await json(call('GET', '/api/coach/models'))).toMatchObject({ model: 'gpt-6.2-sol', effort: 'high' });
    await call('PUT', '/api/coach/model', { model: 'gpt-6.2-sol', effort: 'low' });
    expect(await json(call('GET', '/api/coach/models'))).toMatchObject({ model: 'gpt-6.2-sol', effort: 'low' });
  });

  it('streams an answer with the chosen model and effort, in the shape plan use needs', async () => {
    await signIn();
    await call('PUT', '/api/coach/model', { model: 'model-a', effort: 'high' });
    expect(await ask()).toEqual([
      { type: 'thinking' },
      { type: 'delta', text: 'The knight ' },
      { type: 'delta', text: 'forks.' },
      { type: 'done' },
    ]);
    const { init } = seen.find((r) => r.url.endsWith('/responses'))!;
    expect(new Headers(init!.headers).get('authorization')).toBe('Bearer access-authorization_code');
    expect(JSON.parse(init!.body as string)).toEqual({
      model: 'model-a',
      instructions: 'Coach.',
      input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Why?' }] }],
      reasoning: { effort: 'high' },
      store: false,
      stream: true,
    });
  });

  it.each([
    [429, 'subscription_sharing_usage_limit_exceeded', 'limit'],
    [403, 'subscription_sharing_user_not_eligible', 'ineligible'],
    [401, 'subscription_sharing_invalid_user', 'connect'],
    [404, 'model_not_found', 'model'],
    [500, 'server_error', 'unavailable'],
  ])('explains a %i %s as %s', async (status, code, expected) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await signIn({ responses: () => Response.json({ error: { code } }, { status }) });
    expect((await ask()).at(-1)).toEqual({ type: 'error', code: expected });
  });

  it('treats a stream that stops early as a failure', async () => {
    await signIn({ responses: () => stream([{ type: 'response.output_text.delta', delta: 'The' }]) });
    expect((await ask()).at(-1)).toEqual({ type: 'error', code: 'unavailable' });
  });

  it('refreshes an expired token once for several questions', async () => {
    await signIn({
      refresh: () => Response.json({ access_token: 'fresh', expires_in: 3600, scope: 'openid chatgpt.tokens.use.direct' }),
    });
    await updateConnection((c) => {
      c.tokens!.expiresAt = Date.now() - 1;
    });
    seen.length = 0;
    await Promise.all([ask(), ask()]);
    expect(seen.filter((r) => r.url.endsWith('/oauth/token'))).toHaveLength(1);
    const { tokens } = await readConnection();
    expect(tokens).toMatchObject({ accessToken: 'fresh', refreshToken: 'refresh-1' });
  });

  it('gets a new token when the old one was withdrawn early', async () => {
    let refused = 0;
    await signIn({
      responses: () =>
        refused++ ? stream([{ type: 'response.completed' }]) : Response.json({ error: { code: 'invalid_token' } }, { status: 401 }),
      // No scope in the reply means the scopes stay the same.
      refresh: () => Response.json({ access_token: 'fresh', expires_in: 3600 }),
    });
    expect((await ask()).at(-1)).toEqual({ type: 'done' });
    expect(new Headers(seen.at(-1)!.init!.headers).get('authorization')).toBe('Bearer fresh');
  });

  it('says it is disconnected once OpenAI refuses for good', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await signIn({ responses: () => Response.json({}, { status: 401 }) });
    expect((await ask()).at(-1)).toEqual({ type: 'error', code: 'connect' });
    expect(await json(call('GET', '/api/coach'))).toMatchObject({ state: 'disconnected', email: 'player@example.com' });
  });

  it.each([[{ error: 'invalid_grant' }], [{ error: { code: 'refresh_token_expired' } }]])('asks to connect again when the refresh token is dead: %j', async (body) => {
    await signIn({ refresh: () => Response.json(body, { status: 400 }) });
    await updateConnection((c) => {
      c.tokens!.expiresAt = Date.now() - 1;
    });
    expect(await ask()).toEqual([{ type: 'error', code: 'connect' }]);
    expect(await json(call('GET', '/api/coach'))).toMatchObject({ state: 'disconnected' });
  });

  it('reads events that are split across chunks', async () => {
    const bytes = new TextEncoder().encode('data: {"type":"a","delta":"é"}\r\n\r\ndata: {"type":"b"}\n\ndata: [DONE]\n\n');
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
        controller.close();
      },
    });
    const events = [];
    for await (const event of readEvents(body)) events.push(event);
    expect(events).toEqual([{ type: 'a', delta: 'é' }, { type: 'b' }]);
  });
});

describe('players', () => {
  it('keeps the latest study of each, whatever the case of the name', async () => {
    expect((await call('PUT', '/api/players/Some_One', { version: 1, games: 3 })).status).toBe(200);
    await call('PUT', '/api/players/other', { version: 1, games: 9 });
    await call('PUT', '/api/players/some_one', { version: 1, games: 4 });
    const players = await json<StudiedPlayer[]>(call('GET', '/api/players'));
    expect(players.map(({ name, study }) => [name, study]).sort()).toEqual([
      ['other', { version: 1, games: 9 }],
      ['some_one', { version: 1, games: 4 }],
    ]);
    expect((await call('PUT', `/api/players/${'x'.repeat(101)}`, {})).status).toBe(400);
    expect((await call('PUT', '/api/players/other', 'text')).status).toBe(400);
  });

  it('reads the ratings from the game itself', async () => {
    const rated = '[White "me"]\n[Black "them"]\n[WhiteElo "616"]\n[BlackElo "1204"]\n[TimeControl "600+5"]\n\n1. e4 *';
    await call('POST', '/api/games', { ...game('rated'), pgn: rated });
    await call('POST', '/api/games', game('plain'));
    const games = await json<GameSummary[]>(call('GET', '/api/games'));
    expect(games.map((g) => g.ratings)).toEqual(expect.arrayContaining([{ white: 616, black: 1204 }, { white: null, black: null }]));
    expect(games.map((g) => g.control)).toEqual(expect.arrayContaining(['600+5', null]));
  });
});

describe('chess.com', () => {
  const months = { archives: ['https://api.chess.com/pub/player/erik/games/2026/11', 'https://api.chess.com/pub/player/erik/games/2026/12'] };
  const answer = (respond: () => Response) => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      return respond();
    });
    return asked;
  };

  it('lists the months of a player', async () => {
    const asked = answer(() => Response.json(months));
    expect(await json(call('GET', '/api/chesscom/Erik'))).toEqual(['2026/11', '2026/12']);
    expect(asked).toEqual(['https://api.chess.com/pub/player/erik/games/archives']);
  });

  it('gives the games of a month in order, variants without a PGN', async () => {
    const asked = answer(() =>
      Response.json({
        games: [
          { end_time: 30, rules: 'chess', pgn: '1. e4 *', url: 'x' },
          { end_time: 10, rules: 'chess960', pgn: '1. b3 *' },
          { end_time: 20, rules: 'chess' },
        ],
      }),
    );
    expect(await json(call('GET', '/api/chesscom/erik/2026/12'))).toEqual([
      { ended: 10, pgn: null },
      { ended: 20, pgn: null },
      { ended: 30, pgn: '1. e4 *' },
    ]);
    expect(asked).toEqual(['https://api.chess.com/pub/player/erik/games/2026/12']);
  });

  it('gives the games with one time control', async () => {
    const asked = answer(() => Response.json({ games: [{ end_time: 30, rules: 'chess', pgn: '1. e4 *' }] }));
    expect(await json(call('GET', '/api/chesscom/Erik/live/600/5'))).toEqual([{ ended: 30, pgn: '1. e4 *' }]);
    expect(asked).toEqual(['https://api.chess.com/pub/player/erik/games/live/600/5']);
    expect((await call('GET', '/api/chesscom/erik/live/600/five')).status).toBe(400);
    expect(asked).toHaveLength(1);
  });

  it('knows how old a list is, also from a copy that looks younger', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const start = Date.UTC(2026, 11, 28, 8);
      /** The age that is passed on, so many seconds after the start, when chess.com says this about its answer. */
      const age = async (seconds: number, said: number | null) => {
        vi.setSystemTime(start + seconds * 1000);
        answer(() => Response.json({ games: [] }, { headers: said === null ? {} : { Age: `${said}` } }));
        return Number((await call('GET', '/api/chesscom/punctual/2026/12')).headers.get('age'));
      };
      expect(await age(0, null)).toBe(0);
      expect(await age(120, 120)).toBe(120);
      // Copied from the same list after five minutes, and only that counts for the copy.
      expect(await age(310, 10)).toBe(310);
      expect(await age(1500, 200)).toBe(1500);
      // A new one.
      expect(await age(1860, null)).toBe(0);
      // Nobody has asked for so long that it cannot be the same one any more.
      expect(await age(1860 + 3600, 40)).toBe(40);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never leaves the games service, whatever the name', async () => {
    const asked = answer(() => Response.json({ archives: [] }));
    await call('GET', `/api/chesscom/${encodeURIComponent('../../x?y#z')}`);
    expect(asked).toEqual(['https://api.chess.com/pub/player/..%2F..%2Fx%3Fy%23z/games/archives']);
    expect((await call('GET', '/api/chesscom/erik/2026/latest')).status).toBe(400);
    expect(asked).toHaveLength(1);
  });

  it('tells a wrong name from a chess.com that is away', async () => {
    answer(() => Response.json({ code: 0 }, { status: 404 }));
    const unknown = await call('GET', '/api/chesscom/nobody');
    expect([unknown.status, await json(unknown)]).toEqual([404, { error: 'chess.com has no player called “nobody”.' }]);
    answer(() => new Response('busy', { status: 429 }));
    expect((await call('GET', '/api/chesscom/erik')).status).toBe(502);
    answer(() => {
      throw new TypeError('fetch failed');
    });
    expect(await json(call('GET', '/api/chesscom/erik'))).toMatchObject({ error: expect.stringContaining('could not be reached') });
  });
});
