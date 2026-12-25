import { afterAll, describe, expect, it } from 'vitest';
import { gatherFacts, questionFor, type CoachContext } from '../src/coach/facts.ts';
import { moveReader, type LinkedMove } from '../src/coach/links.ts';
import { INITIAL_FEN, fenAfter, legalMoves, positionFromFen } from '../src/chess/core.ts';
import { lastFen } from '../src/chess/game.ts';
import { nodeEngine } from '../src/engine/node.ts';
import { lineFromSan } from './helpers.ts';

const engine = nodeEngine();
afterAll(() => engine.dispose());
const mateThreat = lastFen(lineFromSan('e4 e5 Qh5 Nc6 Bc4 Nf6'));
const moves = (text: string, starts: string[]) =>
  text.split('\n').flatMap(moveReader(starts)).filter((p): p is LinkedMove => typeof p !== 'string');

describe('coach facts', () => {
  it('covers the best move, the move played and every alternative', { timeout: 30_000 }, async () => {
    const context: CoachContext = {
      fen: mateThreat,
      history: ['Bc4', 'Nf6'],
      user: 'white',
      opening: 'Wayward Queen Attack',
      played: 'd2d3',
      best: { line: ['h5f7'], score: { mate: 1 } },
    };
    const facts = await gatherFacts(context, engine, new AbortController().signal);
    expect(facts).toContain('Best move: Qxf7#');
    expect(facts).toContain('It is checkmate.');
    expect(facts).toContain('Move played instead: d3.');
    expect(facts).toContain('The student plays White.');
    // The queen on h5 is attacked by the knight.
    expect(facts).toMatch(/could lose if Black were to move: queen h5/);
    const listed = facts.split('legal moves, best first')[1]!.trim().split('\n').slice(1);
    expect(listed).toHaveLength(legalMoves(positionFromFen(mateThreat)).length);
    expect(questionFor(context)).toBe('Why is Qxf7# the best move, and what is wrong with d3?');
  });
});

describe('move links', () => {
  it('keeps the text intact', () => {
    const text = 'Play Qxf7#. After 1.e4 e5 2.Nf3 Black defends, and h5 is a square. Not Qa9 or Nxz4!';
    expect(moveReader([mateThreat, INITIAL_FEN])(text).map((p) => (typeof p === 'string' ? p : p.text)).join('')).toBe(text);
  });

  it('follows a line of moves from the right position', () => {
    const [a, b, c] = moves('Try 1.e4 e5 2.Nf3 next.', [INITIAL_FEN]);
    expect([a!.uci, b!.uci, c!.uci]).toEqual(['e2e4', 'e7e5', 'g1f3']);
    expect(c!.before).toBe(b!.after);
  });

  it('keeps its place from one paragraph to the next', () => {
    // A real answer. The second paragraph goes on from 8...Bg4 in the first.
    const fen = 'r1bq1rk1/ppp2pp1/2np1n1p/2b1p1N1/2B1P3/2NP4/PPP2PPP/R1BQ1RK1 w - - 0 8';
    const after = (...line: string[]) => fenAfter(fen, line);
    const answer =
      'You can play 8.Nh3, but 8...Bg4 attacks both your queen on d1 and your knight on h3.\n' +
      'Your g2-pawn guards the knight. But after 9.Qd2 Nd4 10.Nb5 Nf3+ 11.gxf3 Bxh3, the bishop takes your knight. With 8.Nf3 instead, you have time.';
    const linked = moves(answer, [fen, after('g5h3'), after('g5f3')]);
    expect(linked.map((m) => m.text)).toEqual(['8.Nh3', '8...Bg4', '9.Qd2', 'Nd4', '10.Nb5', 'Nf3+', '11.gxf3', 'Bxh3', '8.Nf3']);
    expect(linked[7]!.line).toHaveLength(7);
    expect(linked[8]!.before).toBe(fen);
  });

  it('puts a reply after the move it answers', () => {
    const fen = 'r1bq1rk1/ppp2pp1/2np1n1p/2b1p1N1/2B1P3/2NP4/PPP2PPP/R1BQ1RK1 w - - 0 8';
    const [best, played] = [fenAfter(fen, ['g5f3']), fenAfter(fen, ['g5h3'])];
    const [, reply] = moves('After Nf3, if Black plays ...Bg4, you can chase the bishop.', [fen, played, best]);
    expect(reply!.before).toBe(best);
  });

  it('does not place a move that follows one it could not place', () => {
    expect(moves('Later 9.Qd2 Nd4 is annoying.', [lastFen(lineFromSan('e4 e5 Nf3 Nc6 Bc4'))])).toEqual([]);
  });

  it('links black moves by number and ignores plain squares and illegal moves', () => {
    const after = lastFen(lineFromSan('e4'));
    expect(moves('Black answers 1...e5 here.', [INITIAL_FEN, after]).map((m) => m.uci)).toEqual(['e7e5']);
    expect(moves('The pawn on e5 looks at d4.', [INITIAL_FEN])).toEqual([]);
    expect(moves('Qxf7# is not possible yet.', [INITIAL_FEN])).toEqual([]);
  });
});
