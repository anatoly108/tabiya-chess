// The demo keeps things by itself. It has to do so exactly as the database of the app does.
import { describe, expect, it } from 'vitest';
import type { NewGame, ReviewUpdate, SavedGame } from '../shared/types.ts';
import { Database } from '../server/db.ts';
import { EMPTY, Shelf, type Contents } from '../src/demo/shelf.ts';

const game = (identity: string, about: Partial<NewGame> = {}): NewGame => ({
  source: 'imported', white: 'Sam', black: 'Nora', result: '0-1', playedOn: '2026-12-01', opening: 'Italian Game', plies: 20, side: 'white',
  pgn: '[White "Sam"]\n[Black "Nora"]\n[WhiteElo "640"]\n[BlackElo "?"]\n[TimeControl "600+5"]\n\n1. e4 *', identity, ...about,
});
const review = (plies: number[], fens: (ply: number) => string = (ply) => `fen ${ply}`): ReviewUpdate => ({
  review: { version: 1, plies }, strength: 150, accuracy: { white: 70, black: 80 }, counts: { missedMates: 1, blunders: 0, misses: 0 },
  mistakes: plies.map((ply) => ({ ply, kind: ply % 3 ? 'blunder' : 'missed-mate', fen: fens(ply), played: 'g1f3', best: 'h5f7', line: ['h5f7'], mateIn: ply % 3 ? null : 1 })),
});
const about: SavedGame['about'] = { opening: null, user: 'white', elo: 500, opponent: null, fen: 'x', plies: 3, parallels: 1, end: null };

/** The same story for both. What is given a name of its own by chance goes by the order it came in, and times that are now become 0. */
function tell(keeper: Shelf | Database) {
  const names = new Map<string, string>();
  const plain = (value: unknown): unknown =>
    JSON.parse(JSON.stringify(value ?? null, (key, part: unknown) => {
      if (typeof part === 'string' && /^[0-9a-f]{8}-/.test(part)) return names.get(part) ?? (names.set(part, `#${names.size}`), names.get(part));
      if (typeof part === 'number' && ['addedAt', 'savedAt', 'at', 'dueAt'].includes(key) && part > 1e12) return Math.round((part - Date.now()) / 60_000);
      return part;
    }));
  const [of, db] = keeper instanceof Shelf ? [keeper, null] : [null, keeper];
  const all = () => plain({ games: of?.games() ?? db?.listGames(), mistakes: of?.mistakes() ?? db?.listMistakes(), done: of?.done() ?? db?.listDone(), sessions: of?.sessions() ?? db?.listSessions(), memory: of?.memory() ?? db?.readMemory() });
  const mistakes = () => of?.mistakes() ?? db!.listMistakes();
  const attempt = (id: string, solved: boolean) => plain(of ? of.attempt(id, solved) : db!.recordAttempt(id, solved));
  const story: unknown[] = [];
  const next = (...said: unknown[]) => story.push(...said.map(plain), all());

  next();
  const first = keeper.addGame(game('a'));
  next(first, keeper.addGame(game('a')));
  const second = keeper.addGame(game('b', { white: 'Theo', black: 'Sam', side: null, pgn: '1. d4 *' }));
  next(second);
  keeper.saveReview(first.id, review([4, 9, 12]));
  next(of?.game(first.id) ?? db?.getGame(first.id), of?.game('nobody') ?? (db ? db.getGame('nobody') : null));
  // Two games went through the same position.
  next(attempt(mistakes()[0]!.id, true), attempt('nobody', true));
  keeper.setSide(second.id, 'black');
  keeper.saveReview(second.id, review([4, 6], (ply) => (ply === 4 ? 'fen 4' : 'another')));
  next();
  next(attempt(mistakes().at(-1)!.id, true), attempt(mistakes().at(-1)!.id, false));
  // Another look at the first game: one mistake is none any more, and a new one has turned up.
  keeper.saveReview(first.id, review([4, 12, 15]));
  next();
  next(keeper.recordDone('one', { card: 1 }, 'shown'), keeper.recordDone('two', { card: 2 }, 'clean'), keeper.recordDone('one', { card: 3 }, 'helped'));
  keeper.saveSession('game', about, { moves: 1 });
  keeper.saveSession('game', { ...about, plies: 4 }, { moves: 2 });
  next(of?.session('game') ?? db?.getSession('game'), of?.session('nobody') ?? (db ? db.getSession('nobody') : null));
  keeper.changeMemory({ type: 'settings', values: { board: 'slate', names: ['Sam'] }, at: 1 });
  keeper.changeMemory({ type: 'progress', key: 'openings', entries: { italian: { runs: 1, clean: 1, last: 5 } }, at: 5 });
  keeper.changeMemory({ type: 'progress', key: 'openings', entries: { italian: { runs: 1, clean: 0, last: 3 }, caro: { runs: 1, clean: 0, last: 3 } }, at: 6 });
  next();
  keeper.deleteGame(first.id);
  keeper.deleteSession('game');
  next();
  return story;
}

describe('what the demo remembers', () => {
  it('is what the app would remember', () => {
    const db = new Database(':memory:');
    expect(tell(new Shelf(structuredClone(EMPTY)))).toEqual(tell(db));
    db.close();
  });

  it('is stored part by part', () => {
    const told: (keyof Contents)[] = [];
    const contents = structuredClone(EMPTY);
    const shelf = new Shelf(contents, (part) => told.push(part));
    const { id } = shelf.addGame(game('a'));
    shelf.saveReview(id, review([4]));
    shelf.remember('rules', 3);
    expect(told).toEqual(['games', 'games', 'mistakes', 'memory']);
    expect(new Shelf(structuredClone(contents)).mistakes()).toEqual(shelf.mistakes());
  });
});
