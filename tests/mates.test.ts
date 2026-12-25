import { describe, expect, it } from 'vitest';
import { fenAfter, legalMoves, positionFromFen } from '../src/chess/core.ts';
import { MATES } from '../src/data/mates.ts';
import puzzles from '../src/data/puzzles.json';
import { puzzleExercise, type Puzzle } from '../src/practice/patterns.ts';

const mated = (fen: string) => positionFromFen(fen).isCheckmate();
/** First moves that force checkmate in at most `moves`. */
const mating = (fen: string, moves: number): string[] =>
  legalMoves(positionFromFen(fen)).flatMap(({ uci }) => {
    const after = fenAfter(fen, [uci]);
    if (mated(after)) return [uci];
    const replies = legalMoves(positionFromFen(after));
    if (moves === 1 || !replies.length) return [];
    return replies.every((reply) => mating(fenAfter(after, [reply.uci]), moves - 1).length) ? [uci] : [];
  });

describe('checkmate patterns', () => {
  it.each(MATES.map((m) => [m.name, m] as const))('%s: the example is the only quickest checkmate', (_, { fen, solution }) => {
    expect(mated(fenAfter(fen, solution))).toBe(true);
    expect(mating(fen, (solution.length + 1) / 2)).toEqual([solution[0]]);
  });

  it.each(MATES.map((m) => [m.name, m.id] as const))('%s: has puzzles that end in checkmate', (_, id) => {
    const deck = (puzzles as unknown as Record<string, Puzzle[]>)[id];
    expect(deck?.length).toBeGreaterThanOrEqual(30);
    for (const puzzle of deck!) expect(puzzleExercise(puzzle).rule).toBe('mate');
  });
});
