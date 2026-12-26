import type { Book } from '../chess/book.ts';
import { legalMoves, opposite, positionFromFen, turnOf, type Color } from '../chess/core.ts';
import { epds, fenAt, type GameLine } from '../chess/game.ts';
import { moveFacts } from '../chess/tactics.ts';
import { exchange } from '../chess/trades.ts';
import type { EnginePool } from '../engine/pool.ts';
import { parseSquare } from 'chessops/util';
import { overlookedAt } from './explain.ts';
import { mateFor, toWhite, winChance, type Score } from './score.ts';

export type PositionEval = {
  score: Score;
  /** Best line in UCI; empty when the game is over. */
  line: string[];
  /** Score after the second-best move, when there is one. */
  second: Score | null;
};

export type Label =
  | 'book'
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'forced'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'missed-chance'
  | 'missed-mate';

export type MoveReview = {
  label: Label;
  /** Winning chances for the player who moved, before and after. */
  before: number;
  after: number;
  /** There was a forced mate in this many moves, and the move played was slower or let it go. */
  missedMate: number | null;
  /** The move lets the opponent force mate in this many moves. */
  allowedMate: number | null;
};

export type Review = {
  version: 1;
  /** The strength it was made with; missing in the first ones. */
  strength?: number;
  positions: PositionEval[];
  moves: MoveReview[];
  accuracy: { white: number; black: number };
};

export const MATE_HORIZON = 5;
const QUICK_MATE = 3;

export type Depth = 'quick' | 'normal' | 'deep';
const NODES: Record<Depth, { scan: number; confirm: number }> = {
  quick: { scan: 150_000, confirm: 500_000 },
  normal: { scan: 700_000, confirm: 3_000_000 },
  deep: { scan: 2_500_000, confirm: 10_000_000 },
};
/** Positions looked at for every move, in thousands: tells whether another analysis would see more. */
export const strengthOf = (depth: Depth) => NODES[depth].scan / 1000;

/** The result when a position ends the game by itself. */
export function finished(fen: string): Score | null {
  const pos = positionFromFen(fen);
  if (pos.isCheckmate()) return { over: opposite(pos.turn) };
  if (pos.isStalemate() || pos.isInsufficientMaterial()) return { over: 'draw' };
  return null;
}

/** Gives up a piece on purpose: the moved piece, or another one, can be taken at a real loss. */
function isSacrifice(fen: string, uci: string): boolean {
  const pos = positionFromFen(fen);
  const facts = moveFacts(pos, uci);
  if (!facts || facts.mate || facts.piece === 'pawn' || facts.piece === 'king') return false;
  if (facts.risky < 2) return false;
  // Moving a piece that was already lost anyway is not a sacrifice.
  return exchange(pos, parseSquare(facts.from)!, opposite(pos.turn)) < 2;
}

function judge(
  line: GameLine,
  positions: PositionEval[],
  ply: number,
  book: { inBook: boolean },
  previous: MoveReview | undefined,
): MoveReview {
  const side = turnOf(fenAt(line, ply));
  const here = positions[ply]!;
  const next = positions[ply + 1]!;
  const played = line.plies[ply]!;
  const isBest = here.line[0] === played.uci;
  const before = winChance(here.score, side);
  // The best move cannot lose anything; a difference would only be search noise.
  const after = isBest ? Math.max(before, winChance(next.score, side)) : winChance(next.score, side);
  const loss = Math.max(0, before - after);

  const hadMate = mateFor(here.score, side);
  const mates = 'over' in next.score && next.score.over === side;
  const hasMate = mates ? 0 : mateFor(next.score, side);
  let missedMate: number | null = null;
  if (hadMate !== null && !isBest) {
    if (hasMate === null && hadMate <= MATE_HORIZON) missedMate = hadMate;
    else if (hasMate !== null && hadMate <= QUICK_MATE && hasMate > hadMate - 1) missedMate = hadMate;
  }
  const faces = mateFor(next.score, opposite(side));
  const allowedMate =
    faces !== null && mateFor(here.score, opposite(side)) === null && !isBest ? faces : null;

  const base = { before, after, missedMate, allowedMate };
  const label = ((): Label => {
    if (missedMate !== null) return 'missed-mate';
    if (book.inBook && loss < 10) return 'book';
    if (legalMoves(positionFromFen(fenAt(line, ply))).length === 1) return 'forced';
    if (loss >= 10) {
      const gifted = previous !== undefined && previous.before - previous.after >= 10;
      if (gifted && before >= 60 && after >= 45) return 'missed-chance';
      return loss >= 20 || (allowedMate !== null && before > 10) ? 'blunder' : 'mistake';
    }
    // Already losing, so the numbers hardly move, but walking into a short mate is still a mistake.
    if (allowedMate !== null && allowedMate <= QUICK_MATE && !isBest) return 'mistake';
    if (loss >= 5 || allowedMate !== null) return 'inaccuracy';
    if (isBest) {
      const other = here.second ? winChance(here.second, side) : before;
      const useful = after >= 45 && other < 95;
      if (useful && isSacrifice(fenAt(line, ply), played.uci)) return 'brilliant';
      const facts = moveFacts(positionFromFen(fenAt(line, ply)), played.uci);
      // Taking a free piece back is the only move too, but nobody needs praise for it.
      if (useful && before - other >= 15 && !(facts?.capture && facts.gain > 0)) return 'great';
      return 'best';
    }
    // Far ahead or far behind, the numbers hardly notice a piece.
    const more = overlookedAt(line, positions, ply);
    return more ? (more.lost ? 'inaccuracy' : 'good') : loss < 2 ? 'excellent' : 'good';
  })();
  return { label, ...base };
}

/** Lichess's accuracy: per-move accuracy, weighted towards the tense parts of the game. */
function accuracyOf(chances: number[], startsWhite: boolean): { white: number; black: number } {
  const moveAccuracy = (before: number, after: number) =>
    after >= before
      ? 100
      : Math.max(0, Math.min(100, 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411 + 1));
  const moves = chances.length - 1;
  const size = Math.max(2, Math.min(8, Math.round(moves / 10)));
  const spread = (values: number[]) => {
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
  };
  const sides = { white: [] as [number, number][], black: [] as [number, number][] };
  for (let i = 0; i < moves; i++) {
    const white = (i % 2 === 0) === startsWhite;
    const pov = (value: number) => (white ? value : 100 - value);
    const from = Math.max(0, Math.min(chances.length - size, i + 2 - size));
    const weight = Math.max(0.5, Math.min(12, spread(chances.slice(from, from + size))));
    sides[white ? 'white' : 'black'].push([moveAccuracy(pov(chances[i]!), pov(chances[i + 1]!)), weight]);
  }
  const total = (entries: [number, number][]) => {
    if (!entries.length) return 100;
    const weighted = entries.reduce((a, [v, w]) => a + v * w, 0) / entries.reduce((a, [, w]) => a + w, 0);
    const harmonic = entries.length / entries.reduce((a, [v]) => a + 1 / Math.max(1, v), 0);
    return Math.round(((weighted + harmonic) / 2) * 10) / 10;
  };
  return { white: total(sides.white), black: total(sides.black) };
}

export function judgeGame(line: GameLine, positions: PositionEval[], book: Book | null): Review {
  const keys = epds(line);
  let inBook = true;
  const moves: MoveReview[] = [];
  line.plies.forEach((_, ply) => {
    inBook &&= book?.find(keys[ply + 1]!) !== undefined;
    moves.push(judge(line, positions, ply, { inBook }, moves[ply - 1]));
  });
  return {
    version: 1,
    positions,
    moves,
    accuracy: accuracyOf(
      positions.map((p) => winChance(p.score, 'white')),
      turnOf(line.startFen) === 'white',
    ),
  };
}

/** Evaluates every position, then looks harder at the moments that decide the verdicts. */
export async function analyseGame(
  line: GameLine,
  pool: Pick<EnginePool, 'search'>,
  options: {
    book: Book | null;
    depth?: Depth;
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<Review> {
  const { signal, onProgress } = options;
  const depth = options.depth ?? 'normal';
  const nodes = NODES[depth];
  const count = line.plies.length + 1;
  const ucis = line.plies.map((p) => p.uci);
  let done = 0;
  // The second pass is not known yet; assume a quarter of the game needs another look.
  let total = Math.ceil(count * 1.25);

  const evaluate = async (ply: number, limit: number): Promise<PositionEval> => {
    const fen = fenAt(line, ply);
    const over = finished(fen);
    if (over) return { score: over, line: [], second: null };
    const { lines } = await pool.search({
      fen: line.startFen,
      moves: ucis.slice(0, ply),
      limit: { nodes: limit },
      multipv: 2,
      ...(signal ? { signal } : {}),
    });
    const [first, second] = lines;
    if (!first) throw new Error('The engine returned no evaluation.');
    const turn = turnOf(fen);
    return {
      score: toWhite(first.score, turn),
      line: first.pv.slice(0, 12),
      second: second ? toWhite(second.score, turn) : null,
    };
  };
  const step = async (ply: number, limit: number) => {
    const result = await evaluate(ply, limit);
    onProgress?.(++done, total);
    return result;
  };

  const positions = await Promise.all(Array.from({ length: count }, (_, ply) => step(ply, nodes.scan)));

  const doubtful = new Set<number>();
  judgeGame(line, positions, null).moves.forEach((move, ply) => {
    // A move that makes things better than they were shows that the scan had missed something.
    if (Math.abs(move.before - move.after) >= 4 || move.missedMate !== null || move.allowedMate !== null) {
      doubtful.add(ply);
      doubtful.add(ply + 1);
    }
  });
  total = count + doubtful.size;
  await Promise.all(
    [...doubtful].map(async (ply) => {
      positions[ply] = await step(ply, nodes.confirm);
    }),
  );
  onProgress?.(total, total);
  return { ...judgeGame(line, positions, options.book), strength: strengthOf(depth) };
}

export const isSide = (line: GameLine, ply: number, side: Color | null) =>
  side === null || turnOf(fenAt(line, ply)) === side;
