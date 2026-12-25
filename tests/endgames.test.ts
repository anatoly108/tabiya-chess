import { describe, expect, it } from 'vitest';
import { makeSquare } from 'chessops/util';
import { fenAfter, legalMoves, positionFromFen } from '../src/chess/core.ts';
import { movesToWin } from '../src/chess/tables.ts';
import { ENDINGS, adviceFor, boxOf, finishAfter, finishAfterReply, keySquares, replyTo, type Ending } from '../src/learn/endgames.ts';

const seeded = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const ending = (id: Ending['id']) => ENDINGS.find((e) => e.id === id)!;

/** Follows the hints against the toughest defence. */
function follow(lesson: Ending, seed: number) {
  const random = seeded(seed);
  let fen = lesson.deal(random);
  const start = fen;
  const before: string[] = [];
  for (let moves = 1; ; moves++) {
    const advice = adviceFor(lesson, fen, before);
    if (!advice) return { start, moves, won: false, text: `no advice in ${fen}` };
    before.push(fen);
    fen = fenAfter(fen, [advice.uci]);
    const done = finishAfter(lesson, fen, moves);
    if (done) return { start, moves, ...done };
    before.push(fen);
    fen = fenAfter(fen, [replyTo(lesson, fen, before, random)]);
    const after = finishAfterReply(lesson, fen);
    if (after) return { start, moves, ...after };
  }
}

describe('small endings, solved', () => {
  it('knows the textbook positions', () => {
    // King on the sixth in front of the pawn wins with either side to move.
    expect(movesToWin('4k3/8/4K3/4P3/8/8/8/8 w - - 0 1')).not.toBeNull();
    expect(movesToWin('4k3/8/4K3/4P3/8/8/8/8 b - - 0 1')).not.toBeNull();
    // Face to face, whoever has to move gives way.
    expect(movesToWin('8/4k3/8/4K3/4P3/8/8/8 w - - 0 1')).toBeNull();
    expect(movesToWin('8/4k3/8/4K3/4P3/8/8/8 b - - 0 1')).not.toBeNull();
    // A pawn on the edge does not win against a king in the corner.
    expect(movesToWin('k7/8/K7/P7/8/8/8/8 w - - 0 1')).toBeNull();
    // The same for Black, with the board turned over.
    expect(movesToWin('8/8/8/8/4p3/4k3/8/4K3 b - - 0 1')).not.toBeNull();
    expect(movesToWin('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1')).toBe(1);
  });

  it('sees the box and the squares to reach', () => {
    // Four rows, without the two files the rooks look up along.
    expect(boxOf('8/8/8/4k3/R7/1R6/8/6K1 w - - 0 1')).toHaveLength(24);
    expect(keySquares('8/8/8/8/4P3/8/8/4K2k w - - 0 1').map(makeSquare).sort()).toEqual(['d6', 'e6', 'f6']);
    expect(keySquares('8/8/8/4P3/8/8/8/4K2k w - - 0 1')).toHaveLength(6);
  });
});

describe('endgame lessons', () => {
  it.each(ENDINGS.map((e) => [e.name, e] as const))('%s: following the hints works from any start', (_, lesson) => {
    const longest = { ladder: 14, queen: 14, rook: 22, pawn: 30, hold: 12 }[lesson.id];
    for (let seed = 1; seed <= 60; seed++) {
      const game = follow(lesson, seed * 7919);
      expect(game.won, `${game.start}: ${game.text}`).toBe(true);
      expect(game.moves, game.start).toBeLessThanOrEqual(longest);
    }
  });

  it('starts from positions that ask for care', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const random = seeded(seed * 101);
      const win = ending('pawn').deal(random);
      expect(movesToWin(win)).not.toBeNull();
      const hold = ending('hold').deal(random);
      expect(movesToWin(hold)).toBeNull();
      expect(legalMoves(positionFromFen(hold)).some(({ uci }) => movesToWin(fenAfter(hold, [uci])) !== null)).toBe(true);
    }
  });

  it('names the slip', () => {
    expect(finishAfter(ending('queen'), '7k/8/5KQ1/8/8/8/8/8 b - - 0 1', 9)?.text).toMatch(/^Stalemate/);
    expect(finishAfter(ending('rook'), '8/8/8/4k3/3R4/8/8/K7 b - - 0 1', 3)?.text).toBe('The king takes the rook on d4. Nothing protected it.');
    expect(finishAfter(ending('pawn'), '8/4k3/8/4K3/4P3/8/8/8 b - - 0 1', 3)).toBeNull();
    expect(finishAfter(ending('pawn'), '4k3/8/8/4K3/4P3/8/8/8 b - - 0 1', 3)?.text).toMatch(/^The win is gone/);
    expect(finishAfter(ending('hold'), '8/3k4/8/4K3/4P3/8/8/8 w - - 0 1', 3)?.won).toBe(false);
  });
});
