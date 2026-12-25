import { afterAll, describe, expect, it } from 'vitest';
import { gatherFacts, questionFor, type CoachContext } from '../src/coach/facts.ts';
import { linkMoves, type LinkedMove } from '../src/coach/links.ts';
import { INITIAL_FEN, legalMoves, positionFromFen } from '../src/chess/core.ts';
import { lastFen } from '../src/chess/game.ts';
import { nodeEngine } from '../src/engine/node.ts';
import { lineFromSan } from './helpers.ts';

const engine = nodeEngine();
afterAll(() => engine.dispose());
const mateThreat = lastFen(lineFromSan('e4 e5 Qh5 Nc6 Bc4 Nf6'));
const moves = (text: string, starts: string[]) =>
  linkMoves(text, starts).filter((p): p is LinkedMove => typeof p !== 'string');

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
    expect(linkMoves(text, [mateThreat, INITIAL_FEN]).map((p) => (typeof p === 'string' ? p : p.text)).join('')).toBe(text);
  });

  it('follows a line of moves from the right position', () => {
    const [a, b, c] = moves('Try 1.e4 e5 2.Nf3 next.', [INITIAL_FEN]);
    expect([a!.uci, b!.uci, c!.uci]).toEqual(['e2e4', 'e7e5', 'g1f3']);
    expect(c!.before).toBe(b!.after);
  });

  it('links black moves by number and ignores plain squares and illegal moves', () => {
    const after = lastFen(lineFromSan('e4'));
    expect(moves('Black answers 1...e5 here.', [INITIAL_FEN, after]).map((m) => m.uci)).toEqual(['e7e5']);
    expect(moves('The pawn on e5 looks at d4.', [INITIAL_FEN])).toEqual([]);
    expect(moves('Qxf7# is not possible yet.', [INITIAL_FEN])).toEqual([]);
  });
});
