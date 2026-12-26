// One position to solve, and how a move in it is judged. The same rules serve the user's own
// mistakes, the pattern puzzles and "try it yourself" in a review.
import type { Mistake } from '../../shared/types.ts';
import { fenAfter, opposite, positionFromFen, turnOf } from '../chess/core.ts';
import { makePly } from '../chess/game.ts';
import type { EnginePool } from '../engine/pool.ts';
import { overlooked } from '../review/explain.ts';
import { mateFor, toWhite, winChance, type Score } from '../review/score.ts';
import type { Trick } from './trick.ts';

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
   * best: any single move about as good as the best one. When that forces checkmate, only moves that do.
   */
  rule: 'line' | 'mate' | 'best';
  mateIn: number | null;
  /** What the user played in the game, which is never the answer. */
  played?: string;
  /** What there is to see on the board once the right move has been found. */
  trick?: Trick | null;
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
  /** In how many moves that answer is checkmate, when it forces one. */
  mated: number | null;
  /** What the move and the right one come to. */
  scores: { tried: Score; best: Score } | null;
};

const NO: Verdict = { ok: false, done: false, rest: [], left: null, slow: null, answer: [], mated: null, scores: null };
const YES: Verdict = { ...NO, ok: true, done: true };

/**
 * How many moves longer than the quickest checkmate another one may take. Far ahead, almost any
 * move mates in the end, so without a limit there would be nothing to find.
 */
const DETOUR = 2;

type Judged = { score: Score; chance: number; mated: number | null; line: string[] };

/** What a move comes to for the side that plays it. */
async function evaluate(engine: Pick<EnginePool, 'search'>, fen: string, move: string, options: { signal?: AbortSignal } = {}): Promise<Judged> {
  const side = turnOf(fen);
  const { lines } = await engine.search({ fen, limit: { nodes: 600_000 }, searchMoves: [move], ...options });
  const score = toWhite(lines[0]!.score, side);
  return { score, chance: winChance(score, side), mated: mateFor(score, opposite(side)), line: lines[0]!.pv };
}

/** What the right moves come to, for exercises where another move is compared with it. */
const targets = new WeakMap<Exercise, Promise<Judged | null>>();

/** Looks at the right move while the user is still thinking, so that the answer to another one comes sooner. */
export function prepare(exercise: Exercise, engine: Pick<EnginePool, 'search'>) {
  if (exercise.rule === 'mate' || exercise.mateIn !== null || targets.has(exercise)) return;
  targets.set(exercise, evaluate(engine, exercise.fen, exercise.solution[0]!).catch(() => null));
}

/** Judges the user's move after `played`, the moves of the exercise so far. */
export async function judgeMove(
  exercise: Exercise,
  played: readonly string[],
  uci: string,
  engine: Pick<EnginePool, 'search'>,
  signal?: AbortSignal,
): Promise<Verdict> {
  const { solution, rule, mateIn } = exercise;
  const fen = fenAfter(exercise.fen, played);
  const after = makePly(fen, uci);
  if (!after) return NO;
  const side = turnOf(fen);
  const step = played.length;
  const exact = solution[step] === after.uci && played.every((move, i) => move === solution[i]);
  /** The same mistake again. */
  const again = !step && !exact && after.uci === exercise.played;
  if (positionFromFen(after.fen).isCheckmate()) return YES;
  const options = signal ? { signal } : {};

  if (rule === 'mate' || mateIn !== null) {
    const quickest = mateIn ?? Math.ceil(solution.length / 2);
    const moves = step / 2 + 1;
    // Of a checkmate too long to be played out, only the first move is asked.
    const goOn = rule === 'mate';
    if (exact && (!goOn || step + 1 < solution.length)) return { ...YES, done: !goOn, rest: goOn ? solution.slice(step + 1) : [], left: quickest - moves };
    const { lines } = await engine.search({ fen: after.fen, limit: { nodes: 1_000_000 }, ...options });
    if (!lines[0]) return NO;
    const tried = toWhite(lines[0].score, opposite(side));
    const left = mateFor(tried, side);
    if (left === null) {
      const best: Score = { mate: side === 'white' ? quickest : -quickest };
      return { ...NO, answer: lines[0].pv, mated: mateFor(tried, opposite(side)), scores: { tried, best } };
    }
    return moves + left <= quickest + DETOUR && !again ? { ...YES, done: !goOn, rest: goOn ? lines[0].pv : [], left } : { ...NO, slow: moves + left };
  }

  if (exact) {
    const rest = rule === 'line' ? solution.slice(step + 1) : [];
    // A last reply with nothing to play after it is left out.
    return { ...YES, rest, done: rest.length < 2 };
  }
  const target = (step ? null : await targets.get(exercise)) ?? (await evaluate(engine, fen, solution[step]!, options));
  signal?.throwIfAborted();
  const tried = await evaluate(engine, fen, after.uci, options);
  const previous = step ? { fen: fenAfter(exercise.fen, played.slice(0, -1)), uci: played[step - 1]! } : exercise.lead;
  // Far ahead or far behind the chances stay the same with a piece less, so that is looked at too.
  const good = target.chance - tried.chance < 5 && (tried.mated === null || target.mated !== null) && !overlooked(fen, target, tried, previous);
  return good && !again ? YES : { ...NO, answer: tried.line.slice(1), mated: tried.mated, scores: { tried: tried.score, best: target.score } };
}

/** `longest` is the longest checkmate the user wants to play out; of a longer one only the first move is asked. */
export const mistakeExercise = (
  mistake: Pick<Mistake, 'fen' | 'line' | 'kind' | 'mateIn' | 'played'> & { id: string },
  longest: number,
  lead?: Exercise['lead'],
): Exercise => ({
  id: mistake.id,
  fen: mistake.fen,
  lead,
  solution: mistake.line,
  rule: mistake.kind === 'missed-mate' && (mistake.mateIn ?? 1) <= longest ? 'mate' : 'best',
  mateIn: mistake.mateIn,
  played: mistake.played,
});

/** How many moves of the solution make up the answer: all of a checkmate or a puzzle, otherwise one. */
export const answerLength = ({ rule, mateIn, solution }: Exercise) =>
  mateIn ? mateIn * 2 - 1 : rule === 'best' ? 1 : solution.length;
