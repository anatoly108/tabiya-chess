// The free board: lines of moves from one position. Going back and playing something else starts
// another line, and the ones before stay.
import { Chess, IllegalSetup } from 'chessops/chess';
import { makeFen, parseBoardFen, parseFen } from 'chessops/fen';
import { SquareSet } from 'chessops/squareSet';
import { INITIAL_FEN, type Color } from '../chess/core.ts';
import { extend, fenAt, makePly, newLine, type GameLine, type Ply } from '../chess/game.ts';

export type FreeBoard = {
  /** The line on the board. */
  line: GameLine;
  /** How many of its moves were made. */
  ply: number;
  /** Other lines from the same start. */
  others: Ply[][];
};

export const freeBoard = (startFen = INITIAL_FEN): FreeBoard => ({ line: newLine(startFen), ply: 0, others: [] });

const starts = (line: readonly Ply[], start: readonly Ply[]) => start.length <= line.length && start.every((ply, i) => line[i]!.uci === ply.uci);

/** Makes a move. A line that went another way from here is kept among the others. */
export function played(board: FreeBoard, uci: string): FreeBoard | null {
  const { line, ply, others } = board;
  const made = makePly(fenAt(line, ply), uci);
  if (!made) return null;
  if (line.plies[ply]?.uci === made.uci) return { ...board, ply: ply + 1 };
  const now = [...line.plies.slice(0, ply), made];
  // Something that was tried before goes on where it ended.
  const known = others.find((other) => starts(other, now));
  const plies = known ?? now;
  return {
    line: { ...line, plies },
    ply: ply + 1,
    others: [line.plies, ...others.filter((other) => other !== known)].filter((other) => !starts(plies, other)),
  };
}

/** Puts one of the other lines on the board, after `ply` of its moves. */
export function switched(board: FreeBoard, other: Ply[], ply: number): FreeBoard {
  const { line, others } = board;
  return { line: { ...line, plies: other }, ply, others: others.map((one) => (one === other ? line.plies : one)).filter((one) => !starts(other, one)) };
}

/** Where a line leaves the one on the board. */
export function branchesAt(line: GameLine, other: readonly Ply[]): number {
  let n = 0;
  while (n < other.length && other[n]!.uci === line.plies[n]?.uci) n++;
  return n;
}

// ---- Keeping it, and links to it ---------------------------------------------------------------

export type Saved = { fen: string; moves: string[]; ply: number; others: string[][] };

export const saved = ({ line, ply, others }: FreeBoard): Saved => ({
  fen: line.startFen,
  moves: line.plies.map((p) => p.uci),
  ply,
  others: others.map((plies) => plies.map((p) => p.uci)),
});

/** Builds it up again. Null when the position is not one a game can go on from. */
export function restored({ fen, moves, ply, others }: Saved): FreeBoard | null {
  if (problemWith(fen)) return null;
  const line = extend(newLine(fen), moves);
  return { line, ply: Math.max(0, Math.min(line.plies.length, ply)), others: others.map((ucis) => extend(newLine(fen), ucis).plies).filter((plies) => plies.length) };
}

/** The address of the free board with a position on it, and the moves that were made from there. */
export function boardLink(line: GameLine, ply = line.plies.length): string {
  const at = new URLSearchParams();
  if (line.startFen !== INITIAL_FEN) at.set('fen', line.startFen);
  if (line.plies.length) at.set('moves', line.plies.map((p) => p.uci).join('.'));
  if (ply !== line.plies.length) at.set('ply', String(ply));
  return `/board${at.size ? `?${at}` : ''}`;
}

export function fromLink(search: URLSearchParams): Saved | null {
  const [fen, moves] = [search.get('fen'), search.get('moves')];
  if (fen === null && moves === null) return null;
  const list = moves ? moves.split('.') : [];
  return { fen: fen ? wholeFen(fen) : INITIAL_FEN, moves: list, ply: Number(search.get('ply') ?? list.length), others: [] };
}

// ---- Positions set up by hand ----------------------------------------------------------------------

/** Often only the first part of a FEN is copied. The rest is filled in as well as it can be. */
export function wholeFen(text: string): string {
  const [board = '', turn = 'w', castling, ...rest] = text.trim().split(/\s+/);
  return castling === undefined ? fenOfSetup(board, turn === 'b' ? 'black' : 'white') : [board, turn, castling, ...rest].join(' ');
}

/** A position from its pieces and the side to move. Kings and rooks that stand at home may castle. */
export function fenOfSetup(placement: string, turn: Color): string {
  const board = parseBoardFen(placement);
  if (board.isErr) return `${placement} ${turn[0]} - - 0 1`;
  const { value } = board;
  const castlingRights = (['white', 'black'] as const).reduce((rights, color) => {
    const [king, a, h] = color === 'white' ? [4, 0, 7] : [60, 56, 63];
    if (!value.pieces(color, 'king').has(king)) return rights;
    const rooks = value.pieces(color, 'rook');
    return [a, h].reduce((sum, corner) => (rooks.has(corner) ? sum.with(corner) : sum), rights);
  }, SquareSet.empty());
  return makeFen({ board: value, pockets: undefined, turn, castlingRights, epSquare: undefined, remainingChecks: undefined, halfmoves: 0, fullmoves: 1 });
}

/** Why no game can go on from a position, in words, or null when one can. */
export function problemWith(fen: string): string | null {
  const setup = parseFen(fen);
  if (setup.isErr) return 'This is not a position I can read.';
  const { board, turn } = setup.value;
  const problem = Chess.fromSetup(setup.value).unwrap(() => null, (error) => error.message);
  const kings = (color: Color) => board.pieces(color, 'king').size();
  switch (problem) {
    case null:
      return null;
    case IllegalSetup.Empty:
      return 'The board is empty.';
    case IllegalSetup.Kings: {
      const color = kings('white') === 1 ? 'black' : 'white';
      const name = color === 'white' ? 'White' : 'Black';
      return kings(color) ? `${name} has more than one king.` : `${name} has no king.`;
    }
    case IllegalSetup.PawnsOnBackrank:
      return 'A pawn cannot stand on the first or the last row.';
    case IllegalSetup.OppositeCheck: {
      const [now, them] = turn === 'white' ? ['White', 'Black'] : ['Black', 'White'];
      return `${them} is in check, so it cannot be ${now}’s move.`;
    }
    default:
      return 'This position cannot come up in a game.';
  }
}
