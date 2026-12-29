// Where the demo begins: Sam, a beginner, has played and practised for some weeks. Sam and the opponents are made up
// (scripts/sample-games.ts), and today is always the day somebody looks.
import type { Outcome, SavedGame } from '../../shared/types.ts';
import { INITIAL_FEN, parseSanLine } from '../chess/core.ts';
import { endOf, epds, extend, lastFen, newLine } from '../chess/game.ts';
import { importPgn, toNewGame } from '../chess/pgn.ts';
import { loadBook } from '../play/openings.ts';
import { today, type LiveGame, type Session } from '../play/store.ts';
import { keyOf, type Card } from '../practice/cards.ts';
import { loadPuzzles } from '../practice/patterns.ts';
import { RULES, type Review } from '../review/analyse.ts';
import { reviewUpdate } from '../review/summary.ts';
import type { OpeningProgress } from '../state/recall.ts';
import type { LessonResult, PatternProgress, Settings, Setup } from '../state/settings.ts';
import { Shelf, type Contents } from './shelf.ts';

type Sample = { today: string; me: string; games: { side: 'white' | 'black'; playedOn: string; opening: string | null; pgn: string; review: unknown }[] };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** How often openings were gone through, how many clean runs that made, and how many days ago it was. */
const OPENINGS: Record<string, [runs: number, clean: number, days: number]> = {
  italian: [6, 2, 3], 'two-knights': [4, 1, 1], 'fried-liver': [3, 0, 2], scandinavian: [5, 3, 4], philidor: [2, 1, 5],
};
/** How many puzzles of each pattern are solved. */
const PATTERNS = { hangingPiece: 14, mateIn1: 11, fork: 6, mateIn2: 3 };
const LESSONS: Record<string, [right: number, of: number, days: number]> = {
  'game:opera': [9, 11, 6], 'game:legal': [3, 4, 9], 'mate:backRankMate': [1, 1, 4], 'mate:scholarsMate': [1, 1, 8], 'mate:ladderMate': [1, 1, 8],
  'see:free': [8, 10, 2], 'see:safe': [7, 10, 5], 'see:knight': [9, 10, 5], 'see:square': [17, 60, 1], 'endgame:ladder': [3, 3, 7], 'endgame:queen': [1, 3, 3],
};
/** What became of the exercises that are done already, the first of them today. */
const DONE: Outcome[] = ['clean', 'helped', 'clean', 'clean', 'shown', 'clean', 'helped', 'clean', 'clean'];

const mapped = <A, B>(entries: Record<string, A>, to: (value: A, key: string) => B) => Object.fromEntries(Object.entries(entries).map(([key, value]) => [key, to(value, key)]));

/** A game that waits in the middle: the Two Knights, with "what if I go for f7?" next to it, and another way to do that. */
async function unfinished(): Promise<SavedGame & { session: Session }> {
  const lineOf = (moves: string) => extend(newLine(), parseSanLine(INITIAL_FEN, moves.split(' '))!.map(({ uci }) => uci));
  const game = (id: string, name: string, moves: string, parent: string | null, fork: number): LiveGame => {
    const line = lineOf(moves);
    return { id, name, parent, fork, line, end: endOf(line), clocks: null, both: false, saved: null, lesson: 'none', clean: false, counted: true, pause: null };
  };
  const root = crypto.randomUUID();
  const [attack, calm] = [crypto.randomUUID(), crypto.randomUUID()];
  const games = [
    game(root, 'Original', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 O-O d6 c3 O-O h3 a6', null, 0),
    game(attack, 'Parallel 1', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3 Nb4', root, 6),
    game(calm, 'Parallel 2', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6', attack, 9),
  ];
  const setup: Setup = { color: 'white', openings: [], guide: 'off', bot: 'stockfish', elo: 700, style: 'balanced', rating: 700, clock: null, alarm: true };
  const { line, end } = games[0]!;
  return {
    id: root,
    savedAt: Date.now() - 5 * HOUR,
    about: { opening: (await loadBook()).nameOf(epds(line))?.name ?? null, user: 'white', elo: setup.elo, opponent: null, fen: lastFen(line), plies: line.plies.length, end, parallels: games.length - 1 },
    session: {
      setup, user: 'white', target: null, origin: null,
      startedOn: today(),
      games: Object.fromEntries(games.map((one) => [one.id, one])), order: games.map(({ id }) => id), active: root,
    },
  };
}

export async function sample(): Promise<Contents> {
  const [{ today: then, me, games }, puzzles, waiting] = await Promise.all([import('./games.json').then((m) => m.default as unknown as Sample), loadPuzzles(), unfinished()]);
  const contents: Contents = { games: [], mistakes: [], done: [], sessions: [waiting], memory: {} };
  const shelf = new Shelf(contents);

  const midnight = (day: string) => Date.parse(`${day}T00:00:00Z`);
  const later = midnight(new Date().toLocaleDateString('sv')) - midnight(then);
  for (const [i, { side, playedOn, opening, pgn, review }] of games.entries()) {
    const day = new Date(midnight(playedOn) + later).toISOString().slice(0, 10);
    const game = importPgn(pgn.replaceAll(playedOn.replaceAll('-', '.'), day.replaceAll('-', '.'))).games[0]!;
    // Everybody finds the same game under the same address.
    const { id } = shelf.addGame(toNewGame(game, side, opening), midnight(day) + 19 * HOUR, `game-${String(i + 1).padStart(2, '0')}`);
    shelf.saveReview(id, reviewUpdate(game.line, review as Review, side));
  }

  const ago = (days: number) => Date.now() - days * DAY - HOUR;
  // Each from another game, the oldest first.
  const tried = [...new Map(shelf.mistakes().map((mistake) => [mistake.gameId, mistake])).values()].reverse();
  for (const [i, outcome] of DONE.entries()) {
    const mistake = tried[i]!;
    const card: Card = { from: 'game', mistake };
    // What went well has come up a few times, and rests for some days now.
    for (const before of outcome === 'clean' ? [6, 3, 0] : [0]) {
      const at = ago(DONE.length - i + before);
      shelf.recordDone(keyOf(card), card, outcome, at);
      shelf.attempt(mistake.id, outcome !== 'shown', at);
    }
  }

  // The next game begins like the one that waits, but whoever chooses an opening for it is shown the way.
  const settings: Partial<Settings> = { names: [me], depth: 'quick', setup: { ...waiting.session.setup, guide: 'show' } };
  contents.memory = {
    rules: RULES,
    settings,
    openings: mapped(OPENINGS, ([runs, clean, days]): OpeningProgress => ({ runs, clean, last: ago(days) })),
    patterns: mapped(PATTERNS, (count, id): PatternProgress => ({ solved: puzzles[id]!.slice(0, count).map(([puzzle]) => puzzle), tries: count + 3 })),
    lessons: mapped(LESSONS, ([right, of, days]): LessonResult => ({ right, of, last: ago(days) })),
  };
  return contents;
}
