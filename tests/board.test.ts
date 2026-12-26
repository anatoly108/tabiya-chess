import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, problemWith } from '../src/chess/core.ts';
import { boardLink, branchesAt, fenOfSetup, freeBoard, fromLink, played, restored, saved, switched, wholeFen, type FreeBoard } from '../src/board/lines.ts';
import { kindOfText } from '../src/chess/pgn.ts';

const after = (board: FreeBoard, ...ucis: string[]) => ucis.reduce((now, uci) => played(now, uci)!, board);
const sans = ({ line }: FreeBoard) => line.plies.map((p) => p.san).join(' ');

describe('the free board', () => {
  it('keeps every line that was tried', () => {
    const first = after(freeBoard(), 'e2e4', 'e7e5', 'g1f3', 'b8c6');
    // Back to after 1.e4, and another answer.
    const second = after({ ...first, ply: 1 }, 'c7c5', 'g1f3');
    expect(sans(second)).toBe('e4 c5 Nf3');
    expect(second.others.map((plies) => plies.map((p) => p.san).join(' '))).toEqual(['e4 e5 Nf3 Nc6']);
    expect(branchesAt(second.line, second.others[0]!)).toBe(1);
    // The first line goes on where it was left when its move is played again.
    const again = after({ ...second, ply: 1 }, 'e7e5');
    expect([sans(again), again.ply, again.others.length]).toEqual(['e4 e5 Nf3 Nc6', 2, 1]);
    // A step along the line on the board changes nothing but the place in it.
    expect(after({ ...again, ply: 0 }, 'e2e4')).toMatchObject({ ply: 1, line: again.line });
    const chosen = switched(again, again.others[0]!, 2);
    expect([sans(chosen), chosen.ply, chosen.others.length]).toEqual(['e4 c5 Nf3', 2, 1]);
    expect(played(chosen, 'a1a5')).toBeNull();
  });

  it('does not keep the beginning of a line as a line of its own', () => {
    const short = after(freeBoard(), 'e2e4', 'e7e5');
    const long = { ...after({ ...short, ply: 1 }, 'c7c5'), ply: 1 };
    // 1.e4 e5 2.Nf3 takes the place of 1.e4 e5.
    const longer = after(long, 'e7e5', 'g1f3');
    expect(longer.others.map((plies) => plies.length)).toEqual([2]);
  });

  it('is the same again after a reload and through a link', () => {
    const board = { ...after({ ...after(freeBoard(), 'e2e4', 'e7e5', 'g1f3'), ply: 2 }, 'f1c4'), ply: 2 };
    expect(restored(saved(board))).toEqual(board);
    const link = new URL(boardLink(board.line, 2), 'http://x');
    expect(restored(fromLink(link.searchParams)!)).toMatchObject({ ply: 2, line: board.line });
    expect(fromLink(new URLSearchParams(''))).toBeNull();
    expect(boardLink(freeBoard().line)).toBe('/board');
    // A link somebody has changed shows the end of the moves, or as many of them as there are.
    for (const [ply, at] of [['x', 3], ['1.5', 3], ['99', 3], ['0', 0], ['-1', 3]] as const) {
      const changed = fromLink(new URLSearchParams(`moves=e2e4.e7e5.g1f3&ply=${ply}`))!;
      expect(restored(changed)!.ply, ply).toBe(at);
    }
    expect(restored({ ...saved(board), ply: Number.NaN })!.ply).toBe(0);
  });

  it('fills in what is left out of a position', () => {
    expect(fenOfSetup('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR', 'white')).toBe(INITIAL_FEN);
    expect(wholeFen('r3k3/8/8/8/8/8/8/4K2R b')).toBe('r3k3/8/8/8/8/8/8/4K2R b Kq - 0 1');
    expect(wholeFen(INITIAL_FEN)).toBe(INITIAL_FEN);
    // Nothing can be taken in passing here, whatever the text says.
    expect(wholeFen(INITIAL_FEN.replace('- 0 1', 'e3 0 1'))).toBe(INITIAL_FEN);
    expect(wholeFen('4k3/8/8/8/8/8/8/4K3 w KQkq - 4 20')).toBe('4k3/8/8/8/8/8/8/4K3 w - - 4 20');
    // Rooks and kings away from home do not castle.
    expect(fenOfSetup('8/4k3/8/8/8/8/4K3/7R', 'white').split(' ')[2]).toBe('-');
  });

  it.each([
    [INITIAL_FEN, null],
    ['8/8/8/8/8/8/8/8 w - - 0 1', 'The board is empty.'],
    ['8/8/8/8/8/8/8/4K3 w - - 0 1', 'Black has no king.'],
    ['4k3/8/8/8/8/8/8/3KK3 w - - 0 1', 'White has more than one king.'],
    ['4k2P/8/8/8/8/8/8/4K3 w - - 0 1', 'A pawn cannot stand on the first or the last row.'],
    ['4k3/8/8/8/8/8/8/4RK2 w - - 0 1', 'Black is in check, so it cannot be White’s move.'],
    ['nonsense', 'This is not a position I can read.'],
    // Stockfish gives up for good when it is asked about one of these.
    ['4k3/8/8/8/8/PP6/PPPPPPPP/4K3 w - - 0 1', 'White has more than eight pawns.'],
    ['4k3/pppppppp/8/8/8/2n5/8/1nn1K3 b - - 0 1', 'Black has more pieces than there can be. Every extra one was a pawn before.'],
    ['4k3/1ppppppp/8/8/8/2n5/8/1nn1K3 b - - 0 1', null],
  ])('says what is wrong with %s', (fen, problem) => {
    expect(problemWith(fen)).toBe(problem);
  });
});

describe('a pasted text', () => {
  it.each([
    ['[Event "Live Chess"]\n[Site "Chess.com"]\n\n1. e4 e5 *', 'games'],
    ['[White "a"]\n[Black "b"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 1"]\n\n1... Kd7 2. e4 *', 'games'],
    ['1. e4 e5 2. Nf3 {best} Nc6 3. Bb5 a6 1/2-1/2', 'moves'],
    ['1.e4 e5 2.Nf3 Nc6 3.O-O?! $6 Qxd4+ (3. d4 exd4)', 'moves'],
    ['My game: 1. d4 d5 2. c4 e6 3. Nc3 Nf6', 'moves'],
    ['e4 e5 Nf3', 'moves'],
    ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'position'],
    ['4k3/8/8/8/8/8/4P3/4K3', 'position'],
    ['https://www.chess.com/game/live/123456', 'link'],
    ['The best first move is 1. e4, my teacher says.', null],
    ['After 1. e4 e5 2. Nf3 Nc6 it is time to think about the bishop and where it goes.', null],
    ['hello there', null],
    ['', null],
  ])('%j is taken for %s', (text, kind) => {
    expect(kindOfText(text)).toBe(kind);
  });
});
