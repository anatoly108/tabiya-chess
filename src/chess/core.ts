import { Chess, castlingSide, type Position } from 'chessops/chess';
import { INITIAL_FEN, makeFen, parseFen } from 'chessops/fen';
import { makeSan, makeSanAndPlay, parseSan } from 'chessops/san';
import { isNormal, type Color, type Move, type Role } from 'chessops/types';
import { makeSquare, makeUci, parseUci, squareRank } from 'chessops/util';

export { INITIAL_FEN };
export type { Color, Role };

export const opposite = (color: Color): Color => (color === 'white' ? 'black' : 'white');

export function positionFromFen(fen: string): Chess {
  return Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
}

export const fenOf = (pos: Position) => makeFen(pos.toSetup());

/** Position identity: board, side to move, castling and en passant, without the counters. */
export const epdOf = (pos: Position) => makeFen(pos.toSetup(), { epd: true });

export const epdOfFen = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

export const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/** Castling as the king's two-square move (e1g1), the form Stockfish uses. */
export function uciOf(pos: Position, move: Move): string {
  const side = castlingSide(pos, move);
  if (side && isNormal(move)) {
    const rank = squareRank(move.from);
    return makeSquare(move.from) + makeSquare(rank * 8 + (side === 'h' ? 6 : 2));
  }
  return makeUci(move);
}

/** Parses a UCI move and returns it only when it is legal in the position. */
export function legalMove(pos: Position, uci: string): Move | undefined {
  const move = parseUci(uci);
  return move && pos.isLegal(move) ? move : undefined;
}

export type NamedMove = { uci: string; san: string };

export function legalMoves(pos: Position): NamedMove[] {
  const moves: NamedMove[] = [];
  for (const [from, dests] of pos.allDests()) {
    const pawn = pos.board.pawn.has(from);
    for (const to of dests) {
      const promotes = pawn && (squareRank(to) === 0 || squareRank(to) === 7);
      const promotions: (Role | undefined)[] = promotes
        ? ['queen', 'knight', 'rook', 'bishop']
        : [undefined];
      for (const promotion of promotions) {
        const move: Move = promotion ? { from, to, promotion } : { from, to };
        moves.push({ uci: uciOf(pos, move), san: makeSan(pos, move) });
      }
    }
  }
  return moves;
}

/** Translates a UCI line to SAN, stopping at the first illegal move. */
export function sanLine(fen: string, line: readonly string[], limit = line.length): string[] {
  const pos = positionFromFen(fen);
  const out: string[] = [];
  for (const uci of line.slice(0, limit)) {
    const move = legalMove(pos, uci);
    if (!move) break;
    out.push(makeSanAndPlay(pos, move));
  }
  return out;
}

export function sanOf(fen: string, uci: string): string {
  return sanLine(fen, [uci])[0] ?? uci;
}

/** What goes where, for someone who does not read notation yet: "the pawn from d6 to d5". */
export function inWords(fen: string, uci: string): string {
  const pos = positionFromFen(fen);
  const move = legalMove(pos, uci);
  if (!move || !isNormal(move)) return uci;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  if (castlingSide(pos, move)) return `the king castling from ${from} to ${to}`;
  const role = pos.board.getRole(move.from)!;
  const victim = pos.board.getRole(move.to) ?? (role === 'pawn' && move.to === pos.epSquare ? 'pawn' : null);
  const passing = victim && !pos.board.occupied.has(move.to) ? ' in passing' : '';
  return (
    `the ${role} from ${from} ` +
    (victim ? `taking the ${victim} on ${to}${passing}` : `to ${to}`) +
    (move.promotion ? `, becoming a ${move.promotion}` : '')
  );
}

/** Numbers a SAN line the way a book would: "12.Nf5 gxf5 13.Qg4+". */
export function numberedLine(fen: string, sans: readonly string[]): string {
  let number = Number(fen.split(' ')[5] ?? 1);
  let white = turnOf(fen) === 'white';
  const out: string[] = [];
  sans.forEach((san, i) => {
    if (white) out.push(`${number}.${san}`);
    else out.push(i === 0 ? `${number}...${san}` : san);
    if (!white) number++;
    white = !white;
  });
  return out.join(' ');
}

/** Parses moves written in SAN from a position. Returns null when any move is not legal. */
export function parseSanLine(fen: string, sans: readonly string[]): NamedMove[] | null {
  const pos = positionFromFen(fen);
  const out: NamedMove[] = [];
  for (const text of sans) {
    const move = parseSan(pos, text);
    if (!move) return null;
    const uci = uciOf(pos, move);
    out.push({ uci, san: makeSanAndPlay(pos, move) });
  }
  return out;
}

export function fenAfter(fen: string, line: readonly string[]): string {
  const pos = positionFromFen(fen);
  for (const uci of line) {
    const move = legalMove(pos, uci);
    if (!move) break;
    pos.play(move);
  }
  return fenOf(pos);
}
