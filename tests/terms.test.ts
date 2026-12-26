import { attacks } from 'chessops/attacks';
import { SquareSet } from 'chessops/squareSet';
import { parseSquare } from 'chessops/util';
import { describe, expect, it } from 'vitest';
import { fenAfter, legalMoves, opposite, positionFromFen, problemWith, turnOf } from '../src/chess/core.ts';
import { describe as say } from '../src/chess/describe.ts';
import { TERM_GROUPS, termById, termsIn, withTerms } from '../src/data/terms.ts';
import { ENDINGS } from '../src/learn/endgames.ts';
import { LABELS } from '../src/ui/labels.tsx';
import { scenesOf } from '../src/ui/useScene.ts';
import { EXERCISES } from '../src/you/coach.ts';

const TERMS = TERM_GROUPS.flatMap((group) => group.terms);
const pictured = TERMS.filter((term) => term.show).map((term) => [term.name, term.show!] as const);
const at = (square: string) => parseSquare(square)!;

describe('chess words', () => {
  it.each(pictured)('%s: the example can be played', (_, example) => {
    expect(problemWith(example.fen)).toBe(null);
    let fen = example.fen;
    for (const uci of example.moves?.split(' ') ?? []) {
      expect(legalMoves(positionFromFen(fen)).map((move) => move.uci)).toContain(uci);
      fen = fenAfter(fen, [uci]);
    }
  });

  it.each(pictured)('%s: arrows start at a piece and follow a line it moves on', (_, example) => {
    for (const { fen, arrows } of scenesOf(example))
      for (const arrow of arrows) {
        const { board } = positionFromFen(fen);
        const [from, to] = [at(arrow.slice(0, 2)), at(arrow.slice(2, 4))];
        const piece = board.get(from)!;
        expect(piece, arrow).toBeDefined();
        // On an empty board, because a pin looks through the piece that is pinned. A pawn may also show its way forward.
        expect(piece.role === 'pawn' || attacks(piece, from, SquareSet.empty()).has(to), arrow).toBe(true);
      }
  });

  const after = (id: string, moves = 1) => {
    const { fen, moves: all = '' } = termById(id)!.show!;
    return fenAfter(fen, all.split(' ').filter(Boolean).slice(0, moves));
  };
  const said = (id: string) => {
    const { fen, moves } = termById(id)!.show!;
    return say(fen, [moves!.split(' ')[0]!], null);
  };

  it('shows what each word means', () => {
    expect(said('fork')).toMatch(/fork/i);
    expect(said('pin')).toMatch(/^Pins the knight/);
    expect(said('skewer')).toMatch(/skewer/i);
    expect(said('discovered-check')).toMatch(/discovered check/i);
    expect(said('double-check')).toMatch(/double check/i);
    for (const id of ['back-rank', 'smothered-mate']) expect(positionFromFen(after(id)).isCheckmate(), id).toBe(true);
    expect(positionFromFen(after('sacrifice', 3)).isCheckmate()).toBe(true);
    expect(positionFromFen(after('stalemate')).isStalemate()).toBe(true);
    // In zugzwang and in a double check there is nothing but the king to move.
    expect(legalMoves(positionFromFen(after('zugzwang', 3))).map((move) => move.uci)).toEqual(['e8f7']);
    const king = positionFromFen(after('double-check'));
    expect(legalMoves(king).every(({ uci }) => king.board.getRole(at(uci.slice(0, 2))) === 'king')).toBe(true);
    // The checks go round in a circle.
    expect(after('perpetual-check', 5).split(' ')[0]).toBe(after('perpetual-check', 1).split(' ')[0]);
  });

  it('takes what it says it wins', () => {
    for (const [id, square] of [['fork', 'a8'], ['skewer', 'e8'], ['discovered-attack', 'd8'], ['discovered-check', 'd8'], ['loose', 'h4']] as const) {
      const { fen, moves } = termById(id)!.show!;
      const all = moves!.split(' ');
      expect(all.at(-1)!.slice(2, 4), id).toBe(square);
      const before = positionFromFen(fenAfter(fen, all.slice(0, -1)));
      expect(before.board.get(at(square))?.color, id).toBe(opposite(turnOf(fen)));
    }
  });

  it('leads to exercises that exist', () => {
    const open = new Set([...EXERCISES.map(({ to }) => to), ...ENDINGS.map(({ id }) => `/learn/endgames/${id}`), '/learn/moves']);
    for (const { to } of TERMS) if (to) expect(open.has(to), to).toBe(true);
  });

  it('has every word once', () => {
    const ids = TERMS.map((term) => term.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.values(LABELS).every(({ about }) => about.endsWith('.'))).toBe(true);
  });
});

describe('chess words in a sentence', () => {
  it('finds them, each one once', () => {
    expect(withTerms('A fork: check, and it attacks the queen.')).toEqual(['A ', { term: 'fork', text: 'fork' }, ': check, and it attacks the queen.']);
    expect(termsIn('Pins the knight to the king. A pinned piece on the back rank.')).toEqual(['pin', 'back-rank']);
    expect(termsIn('A discovered check is not a double check.')).toEqual(['discovered-check', 'double-check']);
    expect(termsIn('Every tempo counts, and a passed pawn on an open file.')).toEqual(['tempo', 'passed-pawn', 'open-file']);
  });

  it('leaves names and other words alone', () => {
    expect(termsIn('This is the King’s Gambit.')).toEqual([]);
    expect(termsIn('White accepts the gambit.')).toEqual(['gambit']);
    expect(termsIn('Spinning, forklift, opinion, tempted.')).toEqual([]);
    expect(termsIn('After the exchange on d5 the game is even.')).toEqual([]);
    expect(termsIn('Black wins the exchange.')).toEqual(['exchange']);
  });
});
