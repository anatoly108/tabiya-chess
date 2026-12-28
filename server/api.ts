import { Hono, type Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import { PROGRESS, further, type DayOfTen } from '../shared/changes.ts';
import { findTournaments, roundPgn, tournament, tournaments } from '../shared/lichess.ts';
import type { CoachErrorCode, GameList, NewGame, ReviewUpdate, SavedGame } from '../shared/types.ts';
import { ask } from './chatgpt/ask.ts';
import { CALLBACK_PATH, beginSignIn, finishSignIn } from './chatgpt/auth.ts';
import { asCoachError } from './chatgpt/errors.ts';
import { activeModel, chooseModel, disconnect, models, status } from './chatgpt/session.ts';
import { gamesOf, gamesWith, monthsOf } from './chesscom.ts';
import type { Database } from './db.ts';
import { maia } from './engines.ts';
import { root } from './files.ts';
import { isKept, keep } from './login.ts';
import type { PhoneAccess } from './phone/access.ts';

const LOOPBACK = new Set(['127.0.0.1', 'localhost']);

const color = z.enum(['white', 'black']);
const newGame = z.object({
  source: z.enum(['played', 'imported']),
  white: z.string().max(200),
  black: z.string().max(200),
  result: z.string().max(10),
  playedOn: z.string().max(20).nullable(),
  opening: z.string().max(200).nullable(),
  plies: z.number().int().nonnegative(),
  side: color.nullable(),
  pgn: z.string().max(1_000_000),
  identity: z.string().min(1).max(20_000),
});
const playerName = z.string().min(1).max(100);
const pair = z.object({ white: z.number(), black: z.number() });
const reviewUpdate = z.object({
  review: z.unknown(),
  strength: z.number().int().nonnegative().default(0),
  accuracy: pair.nullable(),
  counts: z.object({ missedMates: z.number(), blunders: z.number(), misses: z.number() }).nullable(),
  mistakes: z.array(
    z.object({
      ply: z.number().int().nonnegative(),
      kind: z.enum(['missed-mate', 'blunder', 'missed-chance']),
      fen: z.string().max(200),
      played: z.string().max(10),
      best: z.string().max(10),
      line: z.array(z.string().max(10)).max(60),
      mateIn: z.number().int().nullable(),
    }),
  ),
});
const doneExercise = z.object({
  key: z.string().min(1).max(300),
  card: z.record(z.string(), z.unknown()),
  outcome: z.enum(['clean', 'helped', 'shown']),
});
const savedGame = z.object({
  about: z.object({
    opening: z.string().max(200).nullable(),
    user: color,
    elo: z.number(),
    opponent: z.string().max(200).nullish(),
    fen: z.string().max(200),
    plies: z.number().int().nonnegative(),
    parallels: z.number().int().nonnegative(),
    end: z.object({ winner: color.nullable(), reason: z.string().max(40) }).nullable(),
  }),
  session: z.record(z.string(), z.unknown()),
});
const at = z.number().int().nonnegative();
const memoryChange = z.discriminatedUnion('type', [
  z.object({ type: z.literal('progress'), key: z.enum(PROGRESS), entries: z.record(z.string().min(1).max(300), z.record(z.string(), z.unknown()).nullable()), at }),
  z.object({ type: z.literal('settings'), values: z.record(z.string().max(100), z.unknown()), at }),
]);
const coachRequest = z.object({
  instructions: z.string().max(40_000),
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(40_000) }))
    .min(1)
    .max(60),
});

const HTTP_STATUS: Record<CoachErrorCode, 401 | 403 | 429 | 400 | 503> = {
  connect: 401,
  consent: 403,
  ineligible: 403,
  limit: 429,
  model: 400,
  unavailable: 503,
};

/** `afresh` lets the server begin again, and says whether somebody is there to start it. */
export function createApi(db: Database, port: number, phone?: PhoneAccess, afresh = () => false) {
  const api = new Hono();

  // The server holds the user's ChatGPT session, so other websites must not be able to use it:
  // refuse unknown hosts (DNS rebinding), writes that come from another origin, and requests that a
  // page elsewhere makes the browser send. Only the sign-in comes back from another site.
  api.use(async (c, next) => {
    const url = new URL(c.req.url);
    const host = c.req.header('host') ?? '';
    if (!LOOPBACK.has(url.hostname) || host !== `${url.hostname}:${port}`)
      throw new HTTPException(403, { message: 'Open the app on this computer.' });
    if (!['GET', 'HEAD'].includes(c.req.method) && c.req.header('origin') !== `http://${host}`)
      throw new HTTPException(403, { message: 'Cross-site request refused.' });
    if (c.req.header('sec-fetch-site') === 'cross-site' && url.pathname.startsWith('/api/') && url.pathname !== CALLBACK_PATH)
      throw new HTTPException(403, { message: 'Cross-site request refused.' });
    await next();
    if (!c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store');
  });

  api.onError((error, c) => {
    if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
    if (error instanceof z.ZodError) return c.json({ error: 'Invalid request.' }, 400);
    console.error(error);
    return c.json({ error: 'Something went wrong on the local server.' }, 500);
  });

  // ---- Games -------------------------------------------------------------------------------
  api.get('/api/games', (c) => c.json(db.listGames()));
  api.post('/api/games', async (c) =>
    c.json(db.addGame(newGame.parse(await c.req.json()) as NewGame)),
  );
  api.get('/api/games/:id', (c) => {
    const game = db.getGame(c.req.param('id'));
    return game ? c.json(game) : c.json({ error: 'Game not found.' }, 404);
  });
  api.put('/api/games/:id/side', async (c) => {
    const { side } = z.object({ side: color.nullable() }).parse(await c.req.json());
    return c.json({ ok: db.setSide(c.req.param('id'), side) });
  });
  api.put('/api/games/:id/review', async (c) => {
    const update = reviewUpdate.parse(await c.req.json()) as ReviewUpdate;
    return c.json({ ok: db.saveReview(c.req.param('id'), update) });
  });
  api.delete('/api/games/:id', (c) => c.json({ ok: db.deleteGame(c.req.param('id')) }));

  // ---- chess.com ---------------------------------------------------------------------------
  api.get('/api/chesscom/:name', async (c) => c.json(await monthsOf(playerName.parse(c.req.param('name')))));
  /** How old the list is goes along in the way the web has for it. */
  const listed = (c: Context, { games, made }: GameList) => c.json(games, 200, { Age: `${Math.max(0, Math.round((Date.now() - made) / 1000))}` });
  api.get('/api/chesscom/:name/:year/:month', async (c) => {
    const { name, year, month } = c.req.param();
    return listed(c, await gamesOf(playerName.parse(name), `${year}/${month}`));
  });
  api.get('/api/chesscom/:name/live/:time/:increment', async (c) => {
    const { name, time, increment } = c.req.param();
    return listed(c, await gamesWith(playerName.parse(name), `${time}/${increment}`));
  });

  api.get('/api/players', (c) => c.json(db.listPlayers()));
  api.put('/api/players/:name', async (c) =>
    c.json(db.savePlayer(playerName.parse(c.req.param('name')), z.record(z.string(), z.unknown()).parse(await c.req.json()))),
  );

  // ---- Tournaments, from Lichess --------------------------------------------------------------
  api.get('/api/tournaments', async (c) => {
    const words = z.string().max(100).parse(c.req.query('q') ?? '').trim();
    return c.json(words ? await findTournaments(words) : await tournaments());
  });
  api.get('/api/tournaments/:id', async (c) => c.json(await tournament(c.req.param('id'))));
  api.get('/api/rounds/:id', async (c) => c.json({ pgn: await roundPgn(c.req.param('id')) }));

  // ---- Maia, the engine that plays like people ------------------------------------------------
  api.get('/api/maia', (c) => c.json(maia.status()));
  api.post('/api/maia', (c) => {
    void maia.fetch();
    return c.json(maia.status());
  });

  // ---- Practice ----------------------------------------------------------------------------
  api.get('/api/mistakes', (c) => c.json(db.listMistakes()));
  api.post('/api/mistakes/:id/attempt', async (c) => {
    const { solved } = z.object({ solved: z.boolean() }).parse(await c.req.json());
    const next = db.recordAttempt(c.req.param('id'), solved);
    return next ? c.json(next) : c.json({ error: 'Exercise not found.' }, 404);
  });

  api.get('/api/done', (c) => c.json(db.listDone()));
  api.post('/api/done', async (c) => {
    const { key, card, outcome } = doneExercise.parse(await c.req.json());
    return c.json(db.recordDone(key, card, outcome));
  });

  // ---- Games on the board, to continue ------------------------------------------------------
  api.get('/api/sessions', (c) => c.json(db.listSessions()));
  api.get('/api/sessions/:id', (c) => {
    const saved = db.getSession(c.req.param('id'));
    return saved ? c.json(saved) : c.json({ error: 'This game is no longer here.' }, 404);
  });
  api.put('/api/sessions/:id', async (c) => {
    const { about, session } = savedGame.parse(await c.req.json());
    const id = z.string().max(100).parse(c.req.param('id'));
    return c.json({ savedAt: db.saveSession(id, about as SavedGame['about'], session) });
  });
  api.delete('/api/sessions/:id', (c) => c.json({ ok: db.deleteSession(c.req.param('id')) }));

  // ---- Settings and progress ---------------------------------------------------------------
  api.get('/api/memory', (c) => c.json(db.readMemory()));
  // Only what is different comes here, as a phone or another window may have changed the rest a moment ago.
  api.patch('/api/memory', async (c) => {
    db.changeMemory(memoryChange.parse(await c.req.json()));
    return c.json({ ok: true });
  });
  /** A page that is open asks now and then whether a phone has brought something. */
  api.get('/api/brought', (c) => c.json({ at: db.brought }));
  api.put('/api/memory/:key', async (c) => {
    const key = z.string().max(100).parse(c.req.param('key'));
    const value: unknown = await c.req.json();
    // A window from this morning does not undo what was done on the phone since.
    db.writeMemory(key, key === 'today' ? further(db.readMemory()[key] as DayOfTen | undefined, value as DayOfTen) : value);
    return c.json({ ok: true });
  });

  // ---- The app on a phone --------------------------------------------------------------------
  // What the phone itself asks for comes in at another door: see phone/site.ts.
  if (phone) {
    const answer = async (setup: boolean) => await phone.status(setup);
    api.get('/api/phone', async (c) => c.json(await answer(c.req.query('setup') !== undefined)));
    api.put('/api/phone', async (c) => {
      await phone.turn(z.object({ on: z.boolean() }).parse(await c.req.json()).on);
      return c.json(await answer(false));
    });
    api.delete('/api/phone/:id', async (c) => {
      phone.forget(z.coerce.number().int().parse(c.req.param('id')));
      return c.json(await answer(false));
    });
  }

  // ---- The server itself ---------------------------------------------------------------------
  // It can run for weeks. When its files are newer than itself, `npm start` asks it to begin again.
  const about = () => ({ since: Math.floor(performance.timeOrigin), kept: isKept(), folder: root });
  api.get('/api/server', (c) => c.json(about()));
  api.put('/api/server', async (c) => {
    const { kept } = z.object({ kept: z.boolean() }).parse(await c.req.json());
    try {
      keep(kept);
    } catch (error) {
      throw new HTTPException(500, { message: (error as Error).message });
    }
    return c.json(about());
  });
  api.post('/api/server/afresh', (c) => c.json({ ok: afresh() }));

  // ---- Coach -------------------------------------------------------------------------------
  api.get('/api/coach', async (c) => c.json(await status()));
  api.get('/api/coach/models', async (c) => {
    try {
      const [list, active] = await Promise.all([models(), activeModel()]);
      return c.json({ models: list, model: active.model.slug, effort: active.effort });
    } catch (error) {
      const { code } = asCoachError(error);
      return c.json({ error: code }, HTTP_STATUS[code]);
    }
  });
  api.put('/api/coach/model', async (c) => {
    const { model, effort } = z
      .object({ model: z.string().max(100), effort: z.string().max(40) })
      .parse(await c.req.json());
    try {
      await chooseModel(model, effort);
      return c.json({ ok: true });
    } catch (error) {
      const { code } = asCoachError(error);
      return c.json({ error: code }, HTTP_STATUS[code]);
    }
  });
  api.post('/api/coach/ask', async (c) => {
    const request = coachRequest.parse(await c.req.json());
    const abort = new AbortController();
    return streamSSE(c, async (stream) => {
      stream.onAbort(() => abort.abort());
      for await (const event of ask(request, abort.signal))
        await stream.writeSSE({ data: JSON.stringify(event) });
    });
  });

  // ---- Sign in with ChatGPT ----------------------------------------------------------------
  api.post('/api/chatgpt/sign-in', async (c) => {
    const body = z
      .object({ returnTo: z.string().max(500).optional(), switchAccount: z.boolean().optional() })
      .parse(await c.req.json());
    const origin = `http://${c.req.header('host')}`;
    return c.json({ url: await beginSignIn({ port, origin, ...body }) });
  });
  api.post('/api/chatgpt/disconnect', async (c) => c.json({ revoked: await disconnect() }));
  api.get(CALLBACK_PATH, async (c) => {
    const destination = await finishSignIn(new URL(c.req.url));
    c.header('Referrer-Policy', 'no-referrer');
    if (destination) return c.redirect(destination);
    return c.html(
      '<!doctype html><meta charset="utf-8"><title>Sign-in expired</title><p>This sign-in link is no longer valid. <a href="/settings">Back to settings</a></p>',
      400,
    );
  });

  api.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404));
  return api;
}
