import { describe, expect, it } from 'vitest';
import { makeSquare, parseSquare } from 'chessops/util';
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
    // From there the king would leave its pawn to the other one.
    expect(keySquares('8/1K6/8/2P5/2k5/8/8/8 w - - 0 1').map(makeSquare).sort()).toEqual(['b6', 'c6', 'd6']);
    expect(keySquares('8/8/7K/6P1/6k1/8/8/8 w - - 0 1').map(makeSquare).sort()).toEqual(['f6', 'g6', 'h6']);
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

  it('says nothing about a move that is not so', () => {
    const said = (id: Ending['id'], fen: string) => adviceFor(ending(id), fen)!.text;
    // A move to the side, kings next to each other on a row, and a king that is still behind its pawn.
    expect(said('hold', '8/k7/8/8/8/KP6/8/8 b - - 0 1')).not.toContain('Straight back');
    expect(said('hold', '8/6k1/3K4/5P2/8/8/8/8 b - - 0 1')).not.toContain('cannot step forward');
    expect(said('pawn', '8/k7/8/8/8/8/3P4/7K w - - 0 1')).toBe('Your king comes closer. It has to get in front of the pawn.');
    // The rook could make the box smaller here.
    expect(said('rook', '8/8/8/7R/3k4/8/1K6/8 w - - 6 4')).not.toContain('cannot get smaller safely');
    expect(said('queen', '8/8/8/3Q4/k7/8/8/2K5 w - - 6 4')).not.toContain('knight’s jump');

    for (const lesson of ENDINGS)
      for (let seed = 1; seed <= 25; seed++) {
        const random = seeded(seed * 2671);
        const fen = lesson.deal(random);
        const { uci, text } = adviceFor(lesson, fen)!;
        const [from, to] = [parseSquare(uci.slice(0, 2))!, parseSquare(uci.slice(2, 4))!];
        const { board } = positionFromFen(fen);
        const lone = board.kingOf(lesson.id === 'hold' ? 'white' : 'black')!;
        if (text.startsWith('Straight back')) expect([to & 7, to > from], fen).toEqual([from & 7, true]);
        if (text.includes('cannot step forward')) expect(to & 7, fen).toBe(lone & 7);
        if (text.startsWith('The king goes ahead')) expect(to >> 3, fen).toBeGreaterThan(board.pawn.first()! >> 3);
        if (text.includes('knight’s jump')) expect(board.getRole(from), fen).toBe('queen');
      }
  });

  it('wants a piece that can give checkmate', () => {
    const last = '8/2P5/2K5/8/8/8/8/k7 w - - 0 1';
    const turned = (piece: string) => finishAfter(ending('pawn'), fenAfter(last, [`c7c8${piece}`]), 1);
    expect(turned('q')).toEqual({ won: true, text: 'A new queen. You know how to win from here.' });
    expect(turned('r')).toMatchObject({ won: true });
    expect(turned('n')).toEqual({ won: false, text: 'A king and a knight cannot give checkmate. Turn the pawn into a queen.' });
  });

  it('names the slip', () => {
    expect(finishAfter(ending('queen'), '7k/8/5KQ1/8/8/8/8/8 b - - 0 1', 9)?.text).toMatch(/^Stalemate/);
    expect(finishAfter(ending('rook'), '8/8/8/4k3/3R4/8/8/K7 b - - 0 1', 3)?.text).toBe('The king takes the rook on d4. Nothing protected it.');
    expect(finishAfter(ending('pawn'), '8/4k3/8/4K3/4P3/8/8/8 b - - 0 1', 3)).toBeNull();
    expect(finishAfter(ending('pawn'), '4k3/8/8/4K3/4P3/8/8/8 b - - 0 1', 3)?.text).toMatch(/^The win is gone/);
    expect(finishAfter(ending('hold'), '8/3k4/8/4K3/4P3/8/8/8 w - - 0 1', 3)?.won).toBe(false);
  });
});
