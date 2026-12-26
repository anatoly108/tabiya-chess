import type { Color, GameSummary, MistakeKind, NewMistake, ReviewUpdate } from '../../shared/types.ts';
import { INITIAL_FEN, turnOf } from '../chess/core.ts';
import { fenAt, moveNumber, type GameLine } from '../chess/game.ts';
import { leavesFree, losesPiece } from '../chess/tactics.ts';
import { isSide, type Label, type MoveReview, type Review } from './analyse.ts';
import { overlookedAt } from './explain.ts';

export const kindOf = (move: MoveReview): MistakeKind | null =>
  move.missedMate !== null
    ? 'missed-mate'
    : move.label === 'missed-chance'
      ? 'missed-chance'
      : move.label === 'blunder'
        ? 'blunder'
        : null;

export function countsFor(line: GameLine, review: Review, side: Color | null): NonNullable<GameSummary['counts']> {
  const counts = { missedMates: 0, blunders: 0, misses: 0 };
  review.moves.forEach((move, ply) => {
    if (!isSide(line, ply, side)) return;
    const kind = kindOf(move);
    if (kind === 'missed-mate') counts.missedMates++;
    else if (kind === 'blunder') counts.blunders++;
    else if (kind === 'missed-chance') counts.misses++;
  });
  return counts;
}

/** Exercises from the user's own mistakes. Without a known side there is nobody to teach. */
export function mistakesFor(line: GameLine, review: Review, side: Color | null): NewMistake[] {
  if (!side) return [];
  return review.moves.flatMap((move, ply) => {
    const kind = kindOf(move);
    const best = review.positions[ply]!.line;
    if (!kind || !isSide(line, ply, side) || !best.length) return [];
    return [
      {
        ply,
        kind,
        fen: fenAt(line, ply),
        played: line.plies[ply]!.uci,
        best: best[0]!,
        line: best,
        mateIn: move.missedMate,
      },
    ];
  });
}

export const reviewUpdate = (line: GameLine, review: Review, side: Color | null): ReviewUpdate => ({
  review,
  strength: review.strength ?? 0,
  accuracy: review.accuracy,
  counts: countsFor(line, review, side),
  mistakes: mistakesFor(line, review, side),
});

export function labelCounts(line: GameLine, review: Review): Record<Color, Partial<Record<Label, number>>> {
  const out: Record<Color, Partial<Record<Label, number>>> = { white: {}, black: {} };
  review.moves.forEach((move, ply) => {
    const side = out[turnOf(fenAt(line, ply))];
    side[move.label] = (side[move.label] ?? 0) + 1;
  });
  return out;
}

export type Habit = { id: string; good: boolean; text: string; ply: number | null };

const WRONG: ReadonlySet<Label> = new Set<Label>(['inaccuracy', 'mistake', 'blunder', 'missed-chance', 'missed-mate']);

const HOMES: Record<Color, string[]> = {
  white: ['b1', 'g1', 'c1', 'f1'],
  black: ['b8', 'g8', 'c8', 'f8'],
};

/**
 * The habits beginner coaches repeat most: castle early, bring the pieces out, do not hang
 * pieces, take what is free. Each comes with the move where it went wrong.
 */
export function habitsFor(line: GameLine, review: Review, side: Color): Habit[] {
  if (line.plies.length < 12) return [];
  const mine = line.plies.map((_, ply) => ply).filter((ply) => isSide(line, ply, side));
  const habits: Habit[] = [];

  // A game that starts from a set position has no opening to judge.
  if (line.startFen === INITIAL_FEN) {
    const castled = mine.find((ply) => line.plies[ply]!.san.startsWith('O-O'));
    const castledAt = castled === undefined ? null : moveNumber(line, castled);
    habits.push({
      id: 'castle',
      good: castledAt !== null && castledAt <= 10,
      text: castledAt === null ? 'You never castled' : `Castled on move ${castledAt}`,
      ply: castled ?? null,
    });

    const moved = new Set(mine.filter((ply) => moveNumber(line, ply) <= 10).map((ply) => line.plies[ply]!.uci.slice(0, 2)));
    const out = HOMES[side].filter((square) => moved.has(square)).length;
    habits.push({ id: 'develop', good: out >= 3, text: `${out} of 4 knights and bishops out by move 10`, ply: null });
  }

  const wrong = (ply: number) => WRONG.has(review.moves[ply]!.label);
  // A gift: the opponent's best answer simply takes a piece.
  const gifts = mine.filter((ply) => wrong(ply) && losesPiece(fenAt(line, ply), line.plies[ply]!.uci, review.positions[ply + 1]?.line[0]));
  habits.push({
    id: 'gifts',
    good: gifts.length === 0,
    text: gifts.length ? `Left ${gifts.length} ${gifts.length === 1 ? 'piece' : 'pieces'} to be taken` : 'Left no pieces hanging',
    ply: gifts[0] ?? null,
  });

  const missed = mine.filter((ply) => leavesFree(fenAt(line, ply), line.plies[ply]!.uci, review.positions[ply]!.line[0]) && (wrong(ply) || overlookedAt(line, review.positions, ply)));
  habits.push({
    id: 'free',
    good: missed.length === 0,
    text: missed.length ? `Missed ${missed.length} free ${missed.length === 1 ? 'piece' : 'pieces'}` : 'Took every free piece',
    ply: missed[0] ?? null,
  });
  return habits;
}
