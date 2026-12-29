import type { Color, GameSummary, MistakeKind, NewMistake, ReviewUpdate } from '../../shared/types.ts';
import { INITIAL_FEN, sanOf, turnOf } from '../chess/core.ts';
import { fenAt, moveLabel, moveNumber, type GameLine } from '../chess/game.ts';
import type { MoveRef } from '../ui/MoveName.tsx';
import { isSide, type Label, type MoveReview, type Review } from './analyse.ts';
import { winChance } from './score.ts';
import { slipAt, type CauseId } from './slips.ts';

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

/** What a mistake weighs among those of one game. A missed checkmate costs nothing where everything wins, and is worth keeping all the same. */
const weigh = (cost: number) => Math.max(10, cost);
/** Two moments this many half moves apart were the same chance, if the same move was better both times. */
const SAME = 4;

/** The moments to keep as pictures: the most expensive ones, in the order they were played. */
export function picturesOf({ moves, positions }: Review, moments: readonly number[], most: number): number[] {
  const better = (ply: number) => positions[ply]!.line[0];
  const cost = (ply: number) => weigh(moves[ply]!.before - moves[ply]!.after);
  const dearer = (a: number, b: number) => cost(b) - cost(a) || (moves[a]!.missedMate ?? 99) - (moves[b]!.missedMate ?? 99);
  const chances: number[][] = [];
  for (const ply of moments) {
    if (!better(ply)) continue;
    const same = chances.find((chance) => better(chance[0]!) === better(ply) && ply - chance.at(-1)! <= SAME);
    if (same) same.push(ply);
    else chances.push([ply]);
  }
  return chances.map((chance) => chance.sort(dearer)[0]!).sort(dearer).slice(0, most).sort((a, b) => a - b);
}

/** The kind of mistake that cost the most in one game. */
export function costliest(line: GameLine, review: Review, moments: readonly number[]): CauseId | null {
  const costs = new Map<CauseId, number>();
  for (const slip of moments.flatMap((ply) => slipAt(line, review, ply) ?? [])) costs.set(slip.cause, (costs.get(slip.cause) ?? 0) + weigh(slip.cost));
  return [...costs].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** `moves` are where it went wrong: what to show when pointed at, and where in the game to go. */
export type Habit = { id: string; good: boolean; text: string; moves: { ply: number; name: string; move: MoveRef }[] };

const HOMES: Record<Color, string[]> = {
  white: ['b1', 'g1', 'c1', 'f1'],
  black: ['b8', 'g8', 'c8', 'f8'],
};

/**
 * The habits beginner coaches repeat most: castle early, bring the pieces out, do not hang
 * pieces, take what is free. Each comes with the moves where it went wrong.
 */
export function habitsFor(line: GameLine, review: Review, side: Color): Habit[] {
  if (line.plies.length < 12) return [];
  const mine = line.plies.map((_, ply) => ply).filter((ply) => isSide(line, ply, side));
  const habits: Habit[] = [];

  // A game that starts from a set position has no opening to judge.
  if (line.startFen === INITIAL_FEN) {
    // Whoever has won by then did not need the rest.
    const won = moveNumber(line, mine.at(-1)!) <= 10 && winChance(review.positions.at(-1)!.score, side) > 90;
    const castled = mine.find((ply) => line.plies[ply]!.san.startsWith('O-O'));
    const castledAt = castled === undefined ? null : moveNumber(line, castled);
    if (!won || castledAt !== null) habits.push({
      id: 'castle',
      good: castledAt !== null && castledAt <= 10,
      text: castledAt === null ? 'You never castled' : `Castled on move ${castledAt}`,
      moves: [],
    });

    const moved = new Set(mine.filter((ply) => moveNumber(line, ply) <= 10).map((ply) => line.plies[ply]!.uci.slice(0, 2)));
    const out = HOMES[side].filter((square) => moved.has(square)).length;
    if (!won || out >= 3) habits.push({ id: 'develop', good: out >= 3, text: `${out} of 4 knights and bishops out by move 10`, moves: [] });
  }

  const slips = mine.flatMap((ply) => slipAt(line, review, ply) ?? []);
  const of = (cause: CauseId) => slips.filter((slip) => slip.cause === cause);
  // A gift: the opponent's best answer simply takes a piece.
  const gifts = of('hang');
  habits.push({
    id: 'gifts',
    good: gifts.length === 0,
    text: gifts.length ? `Left ${gifts.length} ${gifts.length === 1 ? 'piece' : 'pieces'} to be taken` : 'Left no pieces hanging',
    moves: gifts.map(({ ply, fen, uci, reply }) => ({
      ply,
      name: moveLabel(line, ply) + line.plies[ply]!.san,
      move: { fen, uci, kind: 'played', shapes: [{ from: reply[0]!.slice(0, 2), to: reply[0]!.slice(2, 4), kind: 'threat' }] },
    })),
  });

  const missed = of('free');
  habits.push({
    id: 'free',
    good: missed.length === 0,
    text: missed.length ? `Missed ${missed.length} free ${missed.length === 1 ? 'piece' : 'pieces'}` : 'Took every free piece',
    moves: missed.map(({ ply, fen, better }) => ({ ply, name: moveLabel(line, ply) + sanOf(fen, better!), move: { fen, uci: better!, kind: 'best' } })),
  });
  return habits;
}
