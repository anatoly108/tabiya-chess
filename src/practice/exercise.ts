// One position to solve, and how a move in it is judged. The same rules serve the user's own
// mistakes, the pattern puzzles and "try it yourself" in a review.
import type { Mistake } from '../../shared/types.ts';
import { fenAfter, opposite, positionFromFen, turnOf } from '../chess/core.ts';
import { makePly } from '../chess/game.ts';
import type { EnginePool } from '../engine/pool.ts';
import { mateFor, toWhite, winChance } from '../review/score.ts';

export type Exercise = {
  id: string;
  /** The position to solve. */
  fen: string;
  /** The opponent's move that led here, played on the board first. */
  lead?: { fen: string; uci: string } | undefined;
  /** The user's move first, then the reply, and so on. */
  solution: string[];
  /**
   * line: the moves of the solution, in order, or a move that is as good.
   * mate: checkmate, the way the solution does it or any other way that is not much longer.
   * best: any single move about as good as the best one.
   */
  rule: 'line' | 'mate' | 'best';
  mateIn: number | null;
};

export type Verdict = {
  ok: boolean;
  done: boolean;
  /** What is expected after the move, starting with the opponent's reply. */
  rest: string[];
  /** Moves still to play until checkmate, when the exercise goes on to it. */
  left: number | null;
  /** The move does force checkmate, but only in this many moves, which is too far round. */
  slow: number | null;
  /** The best answer to a move that is not good enough, and what follows. */
  answer: string[];
};

const NO: Verdict = { ok: false, done: false, rest: [], left: null, slow: null, answer: [] };
const YES: Verdict = { ...NO, ok: true, done: true };

/**
 * How many moves longer than the quickest checkmate another one may take. Far ahead, almost any
 * move mates in the end, so without a limit there would be nothing to find.
 */
export const DETOUR = 2;

/** Judges the user's move after `played`, the moves of the exercise so far. */
export async function judgeMove(
  exercise: Exercise,
  played: readonly string[],
  uci: string,
  engine: Pick<EnginePool, 'search'>,
  signal?: AbortSignal,
): Promise<Verdict> {
  const { solution, rule } = exercise;
  const fen = fenAfter(exercise.fen, played);
  const after = makePly(fen, uci);
  if (!after) return NO;
  const side = turnOf(fen);
  const step = played.length;
  const exact = solution[step] === after.uci && played.every((move, i) => move === solution[i]);
  if (positionFromFen(after.fen).isCheckmate()) return YES;
  const options = signal ? { signal } : {};

  if (rule === 'mate') {
    const quickest = exercise.mateIn ?? Math.ceil(solution.length / 2);
    const moves = step / 2 + 1;
    const rest = exact ? solution.slice(step + 1) : [];
    if (rest.length) return { ...YES, done: false, rest, left: quickest - moves };
    const { lines } = await engine.search({ fen: after.fen, limit: { nodes: 1_000_000 }, ...options });
    const left = lines[0] ? mateFor(toWhite(lines[0].score, opposite(side)), side) : null;
    if (left === null) return { ...NO, answer: lines[0]?.pv ?? [] };
    return moves + left <= quickest + DETOUR
      ? { ...YES, done: false, rest: lines[0]!.pv, left }
      : { ...NO, slow: moves + left };
  }

  if (exact) {
    const rest = rule === 'line' ? solution.slice(step + 1) : [];
    // A last reply with nothing to play after it is left out.
    return { ...YES, rest, done: rest.length < 2 };
  }
  const evaluate = async (move: string) => {
    const { lines } = await engine.search({ fen, limit: { nodes: 600_000 }, searchMoves: [move], ...options });
    return { chance: winChance(toWhite(lines[0]!.score, side), side), pv: lines[0]!.pv };
  };
  const target = await evaluate(solution[step]!);
  const tried = await evaluate(after.uci);
  return target.chance - tried.chance < 5 ? YES : { ...NO, answer: tried.pv.slice(1) };
}

/** `longest` is the longest checkmate the user wants to play out; of a longer one only the first move is asked. */
export const mistakeExercise = (
  mistake: Pick<Mistake, 'fen' | 'line' | 'kind' | 'mateIn'> & { id: string },
  longest: number,
  lead?: Exercise['lead'],
): Exercise => ({
  id: mistake.id,
  fen: mistake.fen,
  lead,
  solution: mistake.line,
  rule: mistake.kind === 'missed-mate' && (mistake.mateIn ?? 1) <= longest ? 'mate' : 'best',
  mateIn: mistake.mateIn,
});

/** How many moves of the solution make up the answer: all of a checkmate or a puzzle, otherwise one. */
export const answerLength = ({ rule, mateIn, solution }: Exercise) =>
  mateIn ? mateIn * 2 - 1 : rule === 'best' ? 1 : solution.length;
