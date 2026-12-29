import type { Book } from '../chess/book.ts';
import { legalMoves, opposite, positionFromFen, turnOf, type Color } from '../chess/core.ts';
import { endOf, epds, fenAt, type GameLine } from '../chess/game.ts';
import { moveFacts } from '../chess/tactics.ts';
import { exchange } from '../chess/trades.ts';
import type { EnginePool } from '../engine/pool.ts';
import { parseSquare } from 'chessops/util';
import { overlookedAt, type Overlooked } from './explain.ts';
import { mateFor, toWhite, walksInto, winChance, type Score } from './score.ts';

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
  /** The move lets the opponent force mate in this many moves, which they could not before, or not nearly as fast. */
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

/** To be raised whenever moves are judged differently, so that stored games get their verdicts again. */
export const RULES = 4;

export const MATE_HORIZON = 5;
const QUICK_MATE = 3;

export type Depth = 'quick' | 'normal' | 'deep';
const NODES: Record<Depth, { scan: number; confirm: number }> = {
  quick: { scan: 150_000, confirm: 500_000 },
  normal: { scan: 700_000, confirm: 3_000_000 },
  deep: { scan: 2_500_000, confirm: 10_000_000 },
};
/** How much of the time the first pass takes, as a rule. About a third of the positions get the second one. */
const FIRST_PASS = 0.4;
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

/**
 * The verdict on a move that leaves the chances nearly as they were. Far ahead or far behind they
 * hardly move at all, but walking into a short mate or leaving a piece to be taken is still a mistake.
 */
export function smallVerdict(best: Score, made: Score, side: Color, more: Overlooked | null): Label {
  const loss = winChance(best, side) - winChance(made, side);
  const mate = walksInto(best, made, side);
  const already = mateFor(best, opposite(side));
  const tooSoon = mate !== null && mate <= QUICK_MATE && (already === null || (mate === 1 && already > 2));
  if (tooSoon || (more?.lost && more.plain)) return 'mistake';
  if (loss >= 5 || mate !== null || more?.lost || more?.plain) return 'inaccuracy';
  return more || loss >= 2 ? 'good' : 'excellent';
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
  const allowedMate = isBest ? null : walksInto(here.score, next.score, side);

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
    if (isBest) {
      const other = here.second ? winChance(here.second, side) : before;
      const useful = after >= 45 && other < 95;
      if (useful && isSacrifice(fenAt(line, ply), played.uci)) return 'brilliant';
      const facts = moveFacts(positionFromFen(fenAt(line, ply)), played.uci);
      // Taking a free piece back is the only move too, but nobody needs praise for it.
      if (useful && before - other >= 15 && !(facts?.capture && facts.gain > 0)) return 'great';
      return 'best';
    }
    return smallVerdict(here.score, next.score, side, overlookedAt(line, positions, ply));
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
  const end = endOf(line);
  // The engine says what a position is worth, not that it came up for the third time.
  if (end && !end.winner) positions = [...positions.slice(0, -1), { score: { over: 'draw' }, line: [], second: null }];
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

/** What the engine said about positions of a game, by the half move and by how far it looked. */
export type Kept = Record<string, PositionEval>;

/** Evaluates every position, then looks harder at the moments that decide the verdicts. */
export async function analyseGame(
  line: GameLine,
  pool: Pick<EnginePool, 'search'>,
  options: {
    book: Book | null;
    depth?: Depth;
    signal?: AbortSignal;
    /** Told how much of it is done, from 0 to 1. */
    onProgress?: (share: number) => void;
    /** What is known already from an analysis that was cut short. What this one finds out is added to it. */
    kept?: Kept;
  },
): Promise<Review> {
  const { signal, onProgress, kept = {} } = options;
  const depth = options.depth ?? 'normal';
  const nodes = NODES[depth];
  const count = line.plies.length + 1;
  const ucis = line.plies.map((p) => p.uci);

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
  /** Looks at some positions, which takes the bar from one share of the way to another. */
  const pass = (plies: readonly number[], limit: number, from: number, to: number) => {
    let done = 0;
    return Promise.all(
      plies.map(async (ply) => {
        const result = (kept[`${ply}/${limit}`] ??= await evaluate(ply, limit));
        onProgress?.(from + ((to - from) * ++done) / plies.length);
        return result;
      }),
    );
  };

  const positions = await pass([...Array(count).keys()], nodes.scan, 0, FIRST_PASS);

  const doubtful = new Set<number>();
  judgeGame(line, positions, null).moves.forEach((move, ply) => {
    // A move that makes things better than they were shows that the scan had missed something.
    if (Math.abs(move.before - move.after) >= 4 || move.missedMate !== null || move.allowedMate !== null) {
      doubtful.add(ply);
      doubtful.add(ply + 1);
    }
  });
  const again = [...doubtful];
  (await pass(again, nodes.confirm, FIRST_PASS, 1)).forEach((position, i) => (positions[again[i]!] = position));
  onProgress?.(1);
  return { ...judgeGame(line, positions, options.book), strength: strengthOf(depth) };
}

export const isSide = (line: GameLine, ply: number, side: Color | null) =>
  side === null || turnOf(fenAt(line, ply)) === side;
