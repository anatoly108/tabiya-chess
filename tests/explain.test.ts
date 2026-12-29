// What is said about a move. Every position comes from a real game, and what went wrong with it once is in the test.
import { describe, expect, it } from 'vitest';
import { extend, newLine } from '../src/chess/game.ts';
import { describe as inWords } from '../src/chess/describe.ts';
import { judgeGame, type PositionEval } from '../src/review/analyse.ts';
import { betterWas, explain, playIt, playedOut, trouble } from '../src/review/explain.ts';
import type { Score } from '../src/review/score.ts';
import { linesOf, wordsOf as words } from './helpers.ts';

/** A move with the best play after it, as the engine gives it. */
const move = (fen: string, line: string) => inWords(fen, line.split(' '));

describe('what a quiet move is for', () => {
  it('is an offer to trade, also when that costs a pawn', () => {
    expect(move('6k1/pp1qrpbp/2pp2p1/8/3P1Q2/2P3P1/PP5P/5RK1 b - - 3 24', 'd7f5 f4f5 g6f5 f1f5')).toBe('Offers to trade queens, at the cost of a pawn.');
  });

  it('is to get away, for the piece that moves, and to protect, for another one', () => {
    expect(move('r2qkb1r/ppp2ppp/3p1n2/4p3/2BnP3/2NP1Q2/PPP2PPP/R1B2RK1 w kq - 1 8', 'f3d1 c7c6 h2h3 f8e7')).toBe('Brings the queen to safety.');
    expect(move('r4rk1/pppq1pbp/2np2p1/8/4PNn1/2PP2PB/PP3P1P/R2Q1RK1 b - - 0 13', 'f7f5 e4f5 g6f5 d1f3')).toBe('Saves the knight on g4, which was in danger.');
  });

  it('is a way out for the king, but not in the middle of the board', () => {
    expect(move('r6k/4R1pp/p1b2p2/P1p5/2Pp4/3P1P2/3K1P1P/4R3 b - - 0 28', 'h7h6')).toBe('Gives the king a way out, against checkmate on the back rank.');
    expect(move('r1bq1rk1/ppp2pbp/6p1/4p2n/4P3/2N1PN1P/PP2BKP1/R1B4R b - - 4 15', 'f7f5')).toBeNull();
  });
});

describe('what is promised', () => {
  it('comes only when the engine believes in it as well', () => {
    const more = (lead: number) => inWords('r1b2rk1/ppp3bp/6p1/4Np1n/4P2q/2N1P2P/PP2B1P1/R1B2K1R b - - 2 17', 'g7e5 e2c4 g8h8 f1e2 c8e6 c4d3 h5g3 e2d1 g3h1'.split(' '), undefined, lead);
    expect(more(12.2)).toBe('Wins the knight on e5. More falls within a few moves.');
    expect(more(6.5)).toBe('Wins the knight on e5.');
  });

  it('is nothing on top of a new queen, as long as nothing else falls', () => {
    expect(move('3r2k1/P1q2ppp/8/2p1p3/8/7P/5PP1/R4RK1 w - - 1 29', 'a7a8q g7g6 a8f3 d8d4 f1b1 c7e7')).toBe('Turns the pawn into a queen.');
  });
});

describe('trades', () => {
  it('are not called rescues, wins or attacks', () => {
    expect(move('r1b1kb1r/pppqpppp/5n2/3P4/Q7/8/PP2PPPP/RNB1KBNR w KQkq - 3 6', 'a4d7 c8d7 b1c3 e7e6 d5e6 d7e6')).toBe('Trades queens on d7 with check.');
    expect(move('r2q1rk1/ppp2ppp/2n2n2/1Bp1p2b/4P3/2NP1N1P/PPP1QPP1/R4RK1 b - - 2 10', 'h5f3 e2f3 c6d4 f3d1')).toBe('Trades the bishop for the knight on f3.');
    // Both queens may take each other: that is no attack.
    expect(move('r4rk1/1pp2pp1/p2q1n1p/2Q1p3/B2pP2B/3P1P2/PP2NP1P/R5K1 w - - 2 17', 'c5d6 c7d6 h4f6 g7f6')).toBe('Trades queens on d6.');
  });

  it('are not mixed up with a queen won for a rook', () => {
    expect(move('3k1r2/2p3pp/pb2p3/1p1pN3/Pq1P4/4PQ2/1P1B1KPP/R6R b - - 2 21', 'f8f3 e5f3 b4b2 h1b1')).toBe('Wins the queen on f3 for a rook.');
  });
});

describe('what a wrong move allows', () => {
  const allows = (fen: string, uci: string, next: string, mate: number | null = null) => words(trouble(fen, uci, next.split(' '), mate));

  it('is a checkmate, with every move of it', () => {
    expect(allows('r1R3k1/pp3ppp/1q1p4/3bp3/3bP3/8/5PPP/2R3K1 b - - 1 21', 'a8c8', 'c1c8 b6d8 c8d8', 2)).toBe('It lets White force checkmate in 2: Rxc8+ Qd8 Rxd8#.');
    expect(allows('5R2/pp3B2/nkp4r/7q/3Pb3/2P5/PP2KP2/3R4 w - - 2 44', 'e2e3', 'h5f3 e3d2 f3f2 d2c1 f2c2', 3)).toBe('It lets Black force checkmate in 3: Qf3+ Kd2 Qxf2+ Kc1 Qc2#.');
  });

  it('or a piece that can be taken', () => {
    expect(allows('r2q1rk1/ppp3pp/4p1p1/1P1pP3/2nP2Pb/P1N2P1B/2P1Q2P/R1BK3R b - - 5 17', 'f8f4', 'c1f4 h4g5 f4g5 d8g5')).toBe('White can answer Bxf4. Wins the rook on f4.');
  });
});

describe('lines that can be played on the board', () => {
  const out = (fen: string, line: string) => linesOf(playedOut(fen, line.split(' '), 'best'));

  it('go on to where everything has been won, and no further', () => {
    // The knight forks the king and the rook, takes the rook, and is taken back: the castling after it is another story.
    const fork = 'r3k2r/ppp2ppp/8/3N4/8/8/PPP2PPP/R3K2R w KQkq - 0 1';
    expect(out(fork, 'd5c7 e8d7 c7a8 h8a8 e1c1')).toEqual(['Nxc7+ Kd7 Nxa8 Rxa8']);
    // The same when the engine stopped looking before that.
    expect(out(fork, 'd5c7 e8d7 c7a8')).toEqual(['Nxc7+ Kd7 Nxa8 Rxa8']);
    // The first move takes the queen, and nothing more is won.
    expect(out('3qk3/8/8/8/8/8/8/3RK3 w - - 0 1', 'd1d8 e8d8 e1d2 d8d7')).toEqual([]);
    expect(out('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e2e4 e8e7 e1e2')).toEqual([]);
  });

  it('do not stop while the piece that won it is still in the corner', () => {
    expect(out('r2qkb1r/ppp2ppp/3p1n2/4p3/2BnP3/2NPQ3/PPP2PPP/R1B2RK1 b kq - 2 8', 'd4c2 e3e2 c2a1 c1e3 c7c6 d3d4 f8e7 f1a1 e8g8 c4b3 b7b5 a1d1')).toEqual(['Nxc2 Qe2 Nxa1 Be3 c6 d4 Be7 Rxa1']);
  });

  it('do not stop in the middle of a trade', () => {
    // The knight takes the bishop, the queen takes it back, and then the queens go too: nothing has been won.
    const fen = 'rnbqk2r/pp3ppp/3b3n/2p1N3/2B1P3/8/PPP2PPP/RNBQK2R w KQkq - 1 7';
    const best = 'c4b5 e8e7 e5c4 a7a6 c4d6 d8d6 d1d6 e7d6';
    expect(out(fen, best)).toEqual([]);
    expect(linesOf(playIt(fen, best.split(' '), 'best', 5))).toEqual(['Bb5+ Ke7 Nc4 a6 Nxd6 Qxd6 Qxd6+ Kxd6']);
    // The same when the engine did not look any further.
    expect(linesOf(playIt(fen, best.split(' ').slice(0, 5), 'best'))).toEqual(['Bb5+ Ke7 Nc4 a6 Nxd6 Qxd6']);
    // Without anything to take it is over where it was meant to be.
    expect(linesOf(playIt(fen, best.split(' '), 'best', 3))).toEqual(['Bb5+ Ke7 Nc4']);
  });

  it('or to the checkmate', () => {
    expect(out('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 'h5f7')).toEqual([]);
    expect(linesOf(trouble('r1R3k1/pp3ppp/1q1p4/3bp3/3bP3/8/5PPP/2R3K1 b - - 1 21', 'a8c8', ['c1c8', 'b6d8', 'c8d8'], 2))).toEqual(['Rxc8+ Qd8 Rxd8#']);
    // However long it takes.
    expect(out('8/p1p4p/8/1pkP4/5B2/P1N5/1PP2K1P/3R4 w - - 0 30', 'f4c7 b5b4 a3b4 c5b4 d1d4 b4c5 d4g4 a7a5 b2b3 h7h5 g4c4')).toEqual(['Bxc7 b4 axb4+ Kxb4 Rd4+ Kc5 Rg4 a5 b3 h5 Rc4#']);
    // One that the other side gives is nothing to look forward to.
    expect(out('r1bk3r/pppn1Q1p/6pb/3Np3/4P3/8/PPP2PPP/R1B1K2R b KQ - 0 15', 'h6d2 c1d2 h8e8 d2g5 d7f6 f7c7')).toEqual([]);
  });

  it('go on until what is promised has come true', () => {
    const better = (fen: string, best: string) => {
      const said = betterWas(fen, best.split(' '), null);
      return [words(said), ...linesOf(said)];
    };
    expect(better('r1b2rk1/ppp3bp/6p1/4Np1n/4P2q/2N1P2P/PP2B1P1/R1B2K1R b - - 2 17', 'g7e5 e2c4 g8h8 f1e2 c8e6 c4d3 h5g3 e2d1 g3h1 d3e2'))
      .toEqual(['Better was Bxe5. Wins the knight on e5. More falls within a few moves.', 'Bxe5 Bc4+ Kh8 Ke2 Be6 Bd3 Ng3+ Kd1 Nxh1']);
    expect(better('r1bqk1nr/pppp1ppp/2n5/2b1p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 4', 'f3e5 c6e5 d2d4 c5d6 d4e5 d6e5 f1d3 d7d6 h2h3 e5c3 b2c3 g8e7'))
      .toEqual(['Better was Nxe5. Gives up the knight for the pawn on e5. The material comes back within a few moves.', 'Nxe5 Nxe5 d4 Bd6 dxe5 Bxe5']);
  });

  it('come after what is said about the better move', () => {
    const said = betterWas('r3k2r/ppp2ppp/8/3N4/8/8/PPP2PPP/R3K2R w KQkq - 0 1', ['d5c7', 'e8d7', 'c7a8'], null);
    expect(words(said)).toBe('Better was Nxc7+. Wins the pawn on c7 with check. It also attacks the rook on a8.');
    expect(linesOf(said)).toEqual(['Nxc7+ Kd7 Nxa8 Rxa8']);
  });
});

describe('a move that hardly changes who is winning', () => {
  const said = (fen: string, uci: string, before: [Score, string], after: [Score, string]) => {
    const line = extend(newLine(fen), [uci]);
    const evals = [before, after].map(([score, best]): PositionEval => ({ score, line: best.split(' '), second: null }));
    const review = judgeGame(line, evals, null);
    return `${review.moves[0]!.label}: ${words(explain(line, { ...review, strength: 1 }, 0))}`;
  };

  it('still says that it gives the queen away', () => {
    expect(said('r2k1Q2/ppp3p1/2nn2Np/2q1p3/2p5/1P6/P1PP1PPP/RNB2RK1 b - - 0 13', 'd6e8', [{ cp: 1104 }, 'd8d7 f8g7 d7c8 c1a3'], [{ cp: 1440 }, 'f8c5 e8d6 c1a3 e5e4']))
      .toBe('mistake: White can answer Qxc5. Wins the queen on c5. It hardly changes who is winning, but it was avoidable. Better was Kd7. Uncovers an attack on the queen on f8.');
  });

  it('and that a piece was left to be taken, unless the best move loses the same one', () => {
    expect(said('5rk1/ppp3pp/4b3/1N2B3/QbPnP3/3P4/PP4PP/R6K b - - 4 19', 'd4c2', [{ cp: 754 }, 'd4c6 b5c7 e6d7 e5g3 f8f7 c4c5'], [{ cp: 1148 }, 'a4c2 c7c6 b5d4 e6f7 c4c5 f8e8']))
      .toMatch(/^mistake: White can answer Qxc2\. Wins the knight on c2\. It hardly changes who is winning, but it was avoidable\. Better was Nc6\./);
    // The knight on d5 falls whatever the king does.
    expect(said('r4rk1/pppq1pp1/3p1n1p/3Np3/1bB1P3/3P2QP/PPP1nP1P/R1B2RK1 w - - 7 13', 'g1h1', [{ cp: -619 }, 'g1g2 f6d5 c4d5 e2g3 f2g3 c7c6'], [{ cp: -628 }, 'e2g3 f2g3 f6d5 c4d5 c7c6 d5b3']))
      .toBe('excellent: Gets out of check.');
  });

  it('and that there was a queen to take', () => {
    // The knight that takes the queen is taken back on a5, and the bishop takes the queen on f4.
    expect(said('5k2/r7/p1np3p/3Np1p1/4Pqb1/1P1P4/1PPQ1PP1/R1B2RK1 w - - 3 21', 'd2a5', [{ cp: 1002 }, 'd5f4 g5f4 f2f3 g4e6 c2c3 e6b3 g1f2 f8g7'], [{ cp: 821 }, 'c6a5 c1f4 g5f4 f2f3 g4h3 a1a5 a7g7 f1f2']))
      .toBe('inaccuracy: Offers the queen on a5. The material comes back within a few moves. There was more: Nxf4. Wins the queen on f4 for a knight.');
  });

  it('and that a checkmate comes much sooner', () => {
    expect(said('2k1r3/p4ppp/2Q5/2P5/1p4P1/n4P1P/P7/R1K3R1 b - - 0 27', 'c8d8', [{ mate: 6 }, 'c8b8 c6e8 b8b7 g1e1 a3c4 e1e7 b7a6 e8c6 c4b6 c5b6 a7b6 c6a4'], [{ mate: 2 }, 'g1d1 d8e7 c6d6']))
      .toBe('inaccuracy: It lets White force checkmate in 2: Rd1+ Ke7 Qd6#. Better was Kb8. Gets out of check.');
  });

  it('and that nothing comes back for a piece', () => {
    expect(said('2bq1rk1/4bpp1/7p/3nP3/3B4/3P3P/6P1/Q4RK1 w - - 1 26', 'd4c5', [{ cp: -826 }, 'a1d1 c8d7 d1e2 d7e6 e2h5 d8b8 f1f6 b8b1 g1h2 d5f6 e5f6'], [{ cp: -976 }, 'e7c5 g1h1 c5b6 a1b1 d5e3 f1f3 c8e6 b1g1 d8h4 f3e3']))
      .toBe('excellent: The bishop on c5 can be taken.');
  });
});

describe('a position that comes up for the third time', () => {
  // The king goes to and fro. Black is winning, but allows it.
  const line = extend(newLine('8/8/5p1p/4k1bP/6P1/6K1/8/8 b - - 0 60'), 'g5f4 g3f3 f4g5 f3g3 g5f4 g3f3 f4g5 f3g3'.split(' '));
  const scores = [-1148, -1148, -1148, -1148, -1148, -1148, -1148, 0, -1148].map((cp): PositionEval => ({ score: { cp }, line: [], second: null }));
  scores[6]!.line = ['e5d5', 'g3g2'];
  scores[7]!.line = ['f3g3', 'e5d5'];
  const review = { ...judgeGame(line, scores, null), strength: 1 };

  it('ends the game, and the review says so', () => {
    expect(review.positions.at(-1)!.score).toEqual({ over: 'draw' });
    expect(words(explain(line, review, 7))).toBe('The same position came up for the third time. That is a draw.');
  });

  it('is what was wrong with the move before', () => {
    expect(review.moves[6]!.label).toBe('blunder');
    expect(words(explain(line, review, 6))).toMatch(/^Before this move Black was winning\. Now the game is level\. White can answer Kg3\. Then the same position is on the board for the third time, and that is a draw\. Better was Kd5\./);
  });
});
