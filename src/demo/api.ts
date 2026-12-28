// Answers in the demo what the server answers in the app: out of games that were made up for it, and of what
// the visitor does with them.
import { findTournaments, roundPgn, tournament, tournaments } from '../../shared/lichess.ts';
import type { Api } from '../state/api.ts';
import { ApiError } from '../state/errors.ts';
import { withShelf } from './kept.ts';
import { fetchMaia, maiaStatus } from './maia.ts';

const found = <T>(value: T | null, what: string): T => {
  if (value === null) throw new ApiError(`${what} not found.`, 404);
  return value;
};
/** What Lichess said, or why it said nothing. */
const fromLichess = <T>(asked: Promise<T>): Promise<T> =>
  asked.catch((error: Error & { status?: number }) => {
    throw new ApiError(error.message, error.status ?? 502);
  });
const onlyInTheApp = (what: string) => new ApiError(`${what} works in the app on your computer, not in this demo.`, 0);
const inTheApp = (what: string) => () => Promise.reject(onlyInTheApp(what));
const ok = async () => ({ ok: true });
/** chess.com does not answer the page of another website. What there is to know about somebody are their games against Sam. */
const gamesOf = (name: string): Promise<string[]> =>
  withShelf((shelf) => {
    const theirs = shelf.games().filter(({ white, black }) => [white, black].some((one) => one.toLowerCase() === name.toLowerCase()));
    if (!theirs.length) throw onlyInTheApp('Looking up somebody on chess.com');
    return theirs.map(({ id }) => shelf.game(id)!.pgn).reverse();
  });

export const demoApi: Api = {
  games: () => withShelf((shelf) => shelf.games()),
  game: (id) => withShelf((shelf) => found(shelf.game(id), 'Game')),
  addGame: (game) => withShelf((shelf) => shelf.addGame(game)),
  setSide: (id, side) => withShelf((shelf) => shelf.setSide(id, side)),
  saveReview: (id, update) => withShelf((shelf) => shelf.saveReview(id, update)),
  deleteGame: (id) => withShelf((shelf) => shelf.deleteGame(id)),
  mistakes: () => withShelf((shelf) => shelf.mistakes()),
  attempt: (id, solved) => withShelf((shelf) => found(shelf.attempt(id, solved), 'Exercise')),
  done: () => withShelf((shelf) => shelf.done()),
  recordDone: (key, card, outcome) => withShelf((shelf) => shelf.recordDone(key, card, outcome)),
  sessions: () => withShelf((shelf) => shelf.sessions()),
  session: (id) => withShelf((shelf) => found(shelf.session(id), 'Game')),
  saveSession: (id, about, session) => withShelf((shelf) => ({ savedAt: shelf.saveSession(id, about, session) })),
  deleteSession: (id) => withShelf((shelf) => shelf.deleteSession(id)),
  memory: () => withShelf((shelf) => shelf.memory()),
  remember: (key, value) => withShelf((shelf) => shelf.remember(key, value)),
  changeMemory: (change) => withShelf((shelf) => shelf.changeMemory(change)),
  brought: async () => ({ at: 0 }),

  tournaments: () => fromLichess(tournaments()),
  findTournaments: (words) => fromLichess(findTournaments(words)),
  tournament: (id) => fromLichess(tournament(id)),
  round: async (id) => ({ pgn: await fromLichess(roundPgn(id)) }),
  maia: maiaStatus,
  fetchMaia,

  chessComMonths: async (name) => gamesOf(name).then(() => ['all']),
  chessComGames: async (name) => ({ games: (await gamesOf(name)).map((pgn) => ({ ended: 0, pgn })), made: Date.now() }),
  players: async () => [],
  savePlayer: async (name, study) => ({ name, studiedAt: Date.now(), study }),

  coach: async () => ({ state: 'connected', email: null, model: null, effort: null }),
  coachModels: async () => ({ models: [], model: '', effort: '' }),
  chooseModel: ok,
  signIn: inTheApp('The coach'),
  disconnect: async () => ({ revoked: true }),

  server: async () => ({ since: 0, kept: null, folder: '' }),
  keepRunning: inTheApp('This'),
  phone: async () => ({ possible: false, on: false, problem: null, start: null, step: 'none', phones: [], meetings: [] }),
  changePhone: inTheApp('This'),
  forgetPhone: inTheApp('This'),
};
