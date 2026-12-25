import type { Color, GameSummary, MistakeKind, NewMistake, ReviewUpdate } from '../../shared/types.ts';
import { positionFromFen, turnOf } from '../chess/core.ts';
import { fenAt, moveNumber, type GameLine } from '../chess/game.ts';
import { VALUE, balance, moveFacts } from '../chess/tactics.ts';
import { fenAfter } from '../chess/core.ts';
import { isSide, type Label, type MoveReview, type Review } from './analyse.ts';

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

  // A gift: the opponent's best answer simply takes material.
  const gifts = mine.filter((ply) => {
    const answer = review.positions[ply + 1]?.line[0];
    const move = review.moves[ply]!;
    if (!answer || move.before - move.after < 5) return false;
    const facts = moveFacts(positionFromFen(fenAt(line, ply + 1)), answer);
    return !!facts?.capture && facts.gain >= 2;
  });
  habits.push({
    id: 'gifts',
    good: gifts.length === 0,
    text: gifts.length ? `Left ${gifts.length} ${gifts.length === 1 ? 'piece' : 'pieces'} to be taken` : 'Left no pieces hanging',
    ply: gifts[0] ?? null,
  });

  const missed = mine.filter((ply) => {
    const best = review.positions[ply]!.line[0];
    const move = review.moves[ply]!;
    if (!best || best === line.plies[ply]!.uci || move.before - move.after < 5) return false;
    const facts = moveFacts(positionFromFen(fenAt(line, ply)), best);
    return !!facts?.capture && facts.gain >= 2;
  });
  habits.push({
    id: 'free',
    good: missed.length === 0,
    text: missed.length ? `Missed ${missed.length} free ${missed.length === 1 ? 'piece' : 'pieces'}` : 'Took every free piece',
    ply: missed[0] ?? null,
  });
  return habits;
}

/** Material the side to move wins or loses along a line, in pawns. */
export function materialSwing(fen: string, line: readonly string[], plies = 6): number {
  const side = turnOf(fen);
  const before = balance(positionFromFen(fen));
  const after = balance(positionFromFen(fenAfter(fen, line.slice(0, plies))));
  return side === 'white' ? after - before : before - after;
}

export { VALUE };
