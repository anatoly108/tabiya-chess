// Games with a review that says exactly what a test needs, without an engine.
import type { Color, StoredGame } from '../shared/types.ts';
import { parseSanLine } from '../src/chess/core.ts';
import { fenAt } from '../src/chess/game.ts';
import { exportPgn } from '../src/chess/pgn.ts';
import { judgeGame, type PositionEval } from '../src/review/analyse.ts';
import type { Score } from '../src/review/score.ts';
import { lineFromSan } from './helpers.ts';

/** What the engine thinks of a position: the score from White's side, and the best line in SAN. */
export type Thought = { cp?: number; mate?: number; line?: string };
type About = { opponent?: string; result?: string; day?: string; time?: string; rating?: number; opening?: string | null; clocks?: number[]; control?: string };

let made = 0;

/** `thoughts` are by the number of moves made so far. Without one, the score stays and the move played was the best. */
export function reviewedGame(moves: string, side: Color, thoughts: Record<number, Thought> = {}, about: About = {}): StoredGame {
  const { opponent = 'rival', result = '1-0', day = '2026-12-20', time = '10:00:00', rating = 600, opening = null, clocks, control = '600' } = about;
  const line = lineFromSan(moves);
  if (clocks) line.plies.forEach((ply, i) => (ply.clock = clocks[i]));
  let score: Score = { cp: 20 };
  const positions = Array.from({ length: line.plies.length + 1 }, (_, i): PositionEval => {
    const { cp, mate, line: best } = thoughts[i] ?? {};
    if (cp !== undefined) score = { cp };
    if (mate !== undefined) score = { mate };
    const played = line.plies.slice(i, i + 4).map(({ uci }) => uci);
    const parsed = best ? parseSanLine(fenAt(line, i), best.split(' ')) : null;
    if (best && !parsed) throw new Error(`Not legal after ${i} moves: ${best}`);
    return { score, line: parsed?.map(({ uci }) => uci) ?? played, second: null };
  });
  const review = { ...judgeGame(line, positions, null), strength: 9000 };
  const [white, black] = side === 'white' ? ['me', opponent] : [opponent, 'me'];
  const headers = {
    Event: 'Live Chess', White: white!, Black: black!, Result: result, UTCDate: day.replaceAll('-', '.'), UTCTime: time,
    WhiteElo: String(side === 'white' ? rating : 700), BlackElo: String(side === 'black' ? rating : 700), TimeControl: control,
  };
  return {
    id: `game-${++made}`,
    source: 'imported',
    addedAt: made,
    white: white!,
    black: black!,
    result,
    playedOn: day,
    opening,
    plies: line.plies.length,
    side,
    ratings: { white: side === 'white' ? rating : 700, black: side === 'black' ? rating : 700 },
    control,
    reviewed: true,
    strength: 9000,
    accuracy: review.accuracy,
    counts: null,
    pgn: exportPgn(headers, line),
    review,
  };
}

/** One of each kind of mistake, all made by White unless it says otherwise. */
export const MISTAKES = {
  /** The knight takes a protected pawn. */
  hang: (about?: About) => reviewedGame('e4 e5 Nf3 d6 Nxe5 dxe5', 'white', { 4: { line: 'd4 exd4' }, 5: { cp: -350, line: 'dxe5 Qh5' } }, about),
  /** The bishop was attacked, and stayed. */
  left: (about?: About) => reviewedGame('e4 e5 Bc4 b5 a3 bxc4', 'white', { 4: { line: 'Bxb5 c6' }, 5: { cp: -250, line: 'bxc4 Nf3' } }, about),
  /** Black lets the knight take on f7, where it attacks the queen and the rook. */
  trick: (about?: About) => reviewedGame('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 h6 Nxf7 Qe7 Nxh8', 'black', { 7: { cp: 20, line: 'd5 exd5' }, 8: { cp: 450, line: 'Nxf7 Qe7 Nxh8 d5' } }, about),
  mated: (about?: About) => reviewedGame('f3 e5 g4 Qh4#', 'white', { 2: { cp: -60, line: 'e4 Nc6' }, 3: { mate: -1, line: 'Qh4#' } }, { result: '0-1', ...about }),
  /** The knight on g4 has no protection. */
  free: (about?: About) => reviewedGame('e4 Nf6 e5 Ng4 d4 d6', 'white', { 4: { cp: 350, line: 'Qxg4 d6' }, 5: { cp: 60, line: 'd6 exd6' } }, about),
  /** The fork from above, not played. */
  chance: (about?: About) =>
    reviewedGame('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 h6 Nf3 Nxe4', 'white', { 8: { cp: 450, line: 'Nxf7 Qe7 Nxh8 d5' }, 9: { cp: -10, line: 'Nxe4 d3' } }, about),
  mate: (about?: About) => reviewedGame('e4 e5 Qh5 Nc6 Bc4 Nf6 d3 Nxh5', 'white', { 6: { mate: 1, line: 'Qxf7#' }, 7: { cp: -900, line: 'Nxh5 Nf3' } }, about),
  other: (about?: About) => reviewedGame('e4 e5 Ke2 Nf6', 'white', { 2: { line: 'Nf3 Nc6' }, 3: { cp: -150, line: 'Nf6 d3' } }, about),
};
