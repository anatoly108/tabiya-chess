// What a quiet move is for: the reasons a good teacher gives when nothing is won, lost or attacked.
// Each of them can be checked on the board, and none is given that does not hold there.
import { attacks, between } from 'chessops/attacks';
import type { Position } from 'chessops/chess';
import type { Color, NormalMove, Role, Square } from 'chessops/types';
import { makeSquare, parseSquare } from 'chessops/util';
import { legalMove, legalMoves, opposite, positionFromFen } from './core.ts';
import { loosePieces, mateMoves, moveFacts, passMove } from './tactics.ts';
import { VALUE, exchange, pinOn } from './trades.ts';

export const list = (items: readonly string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

export const at = (piece: { role: Role; square: string }) => `the ${piece.role} on ${piece.square}`;

const fileOf = (square: Square) => square & 7;
/** Counted from the side of `color`: 0 is where its pieces start, 7 where its pawns become queens. */
const rankOf = (square: Square, color: Color) => (color === 'white' ? square >> 3 : 7 - (square >> 3));
/** How far a square is from the four in the middle. */
const fromMiddle = (square: Square) => Math.max(3 - fileOf(square), fileOf(square) - 4, 3 - (square >> 3), (square >> 3) - 4);

const nameOf = (pos: Position, square: Square) => at({ role: pos.board.getRole(square)!, square: makeSquare(square) });
/** The squares a piece could go to, if they are not taken by its own side. */
const reach = (pos: Position, square: Square) => {
  const piece = pos.board.get(square)!;
  return attacks(piece, square, pos.board.occupied).diff(pos.board[piece.color]);
};
const pawnsOn = (pos: Position, color: Color, files: readonly number[]) => [...pos.board.pieces(color, 'pawn')].filter((square) => files.includes(fileOf(square)));

/** The checkmate that was threatened before a move, and is not possible any more. */
export function stopsMate(fen: string, uci: string): string | null {
  const pos = positionFromFen(fen);
  const move = legalMove(pos, uci);
  const threat = passMove(pos);
  const mate = threat && !threat.isEnd() ? mateMoves(threat)[0] : undefined;
  if (!move || !mate) return null;
  pos.play(move);
  return pos.isEnd() || mateMoves(pos).length ? null : `Stops checkmate with ${mate.san}.`;
}

/** Bishops, rooks and queens that see further because something moved out of their way. */
function opens(pos: Position, next: Position, move: NormalMove): string[] {
  const me = pos.turn;
  return [...next.board[me]]
    .filter((square) => square !== move.to && ['bishop', 'rook', 'queen'].includes(next.board.getRole(square)!) && pos.board[me].has(square))
    .filter((square) => reach(next, square).size() - reach(pos, square).size() >= 3)
    .map((square) => nameOf(next, square));
}

/** Whether nothing stands between the king and a rook any more, and they may still castle. */
function clearsCastling(pos: Position, next: Position): boolean {
  const me = pos.turn;
  return (['a', 'h'] as const).some((side) => {
    const path = next.castles.path[me][side];
    return next.castles.rook[me][side] !== undefined && path.intersects(pos.board.occupied) && !path.intersects(next.board.occupied);
  });
}

/** An enemy knight or bishop that could go to a square, and would be lost there now. */
function keepsAway(pos: Position, next: Position, move: NormalMove): string | null {
  const me = pos.turn;
  const pawn = { color: me, role: 'pawn' } as const;
  const before = passMove(pos);
  const mayGo = (at: Position, from: Square, to: Square) => {
    if (!at.isLegal({ from, to })) return false;
    const there = at.clone();
    there.play({ from, to });
    return exchange(there, to, me) === 0;
  };
  for (const square of attacks(pawn, move.to, pos.board.occupied).diff(pos.board.occupied)) {
    if (!before || rankOf(square, me) > 4) continue;
    const guests = [...pos.board[opposite(me)]].filter((from) => ['knight', 'bishop'].includes(pos.board.getRole(from)!) && mayGo(before, from, square) && !mayGo(next, from, square));
    if (guests.length) return `Keeps ${list(guests.map((from) => nameOf(pos, from)))} away from ${makeSquare(square)}.`;
  }
  return null;
}

function pawnPlan(pos: Position, next: Position, move: NormalMove): string | null {
  const me = pos.turn;
  const enemy = opposite(me);
  const file = fileOf(move.to);
  const straight = fileOf(move.from) === file;
  const guards = pawnsOn(pos, enemy, [file - 1, file, file + 1]).some((square) => rankOf(square, me) > rankOf(move.to, me));
  // A pawn that jumps past another one can still be taken by it en passant.
  const jumped = Math.abs(move.to - move.from) === 16 && pawnsOn(pos, enemy, [file - 1, file + 1]).some((square) => square >> 3 === move.to >> 3);
  if (!guards && !jumped && straight) return 'Pushes a passed pawn: no enemy pawn can stop it any more.';
  const opened = opens(pos, next, move);
  if (opened.length) return `Opens the way for ${list(opened)}.`;
  const king = pos.board.kingOf(me)!;
  const heavy = pos.board.pieces(enemy, 'rook').union(pos.board.pieces(enemy, 'queen'));
  const forward = (at: Position) => [...attacks({ color: me, role: 'king' }, king, at.board.occupied)].filter((square) => rankOf(square, me) === 1);
  const free = (at: Position) => forward(at).some((square) => !at.board[me].has(square) && at.kingAttackers(square, enemy, at.board.occupied.without(king)).isEmpty());
  const wayOut = heavy.nonEmpty() && rankOf(king, me) === 0 && fromMiddle(king) === 3 && forward(pos).includes(move.from) && !free(pos) && free(next)
    ? 'Gives the king a way out, against checkmate on the back rank.' : null;
  // Early in the game nobody gets there, and the same move has another point.
  const view = passMove(pos);
  const soon = !!view && legalMoves(view).some(({ uci, san }) => /^[RQ].*\+/.test(san) && rankOf(parseSquare(uci.slice(2, 4))!, me) === 0);
  // Later on a pawn at the side is meant that way. Nearer the middle it has other plans.
  const aside = Math.max(3 - file, file - 4) > 1;
  return (soon ? wayOut : null) ?? keepsAway(pos, next, move) ?? (pos.fullmoves > 12 && aside ? wayOut : null);
}

function rookPlan(pos: Position, next: Position, move: NormalMove): string | null {
  const me = pos.turn;
  const enemy = opposite(me);
  const file = fileOf(move.to);
  const partner = [...next.board.pieces(me, 'rook')].find((square) => square !== move.to && fileOf(square) === file && !between(square, move.to).intersects(next.board.occupied));
  const pushed = pawnsOn(pos, me, [file]).find(
    (square) => rankOf(square, me) >= 4 && rankOf(square, me) > rankOf(move.to, me) && !between(square, move.to).intersects(next.board.occupied)
      && !pawnsOn(pos, enemy, [file - 1, file, file + 1]).some((other) => rankOf(other, me) > rankOf(square, me)),
  );
  if (pushed !== undefined && fileOf(move.from) !== file) return `Supports the passed pawn on ${makeSquare(pushed)} from behind.`;
  if (partner !== undefined && fileOf(move.from) !== file) return `Doubles the rooks on the ${'abcdefgh'[file]}-file.`;
  if (fileOf(move.from) !== file && !pawnsOn(pos, 'white', [file]).length && !pawnsOn(pos, 'black', [file]).length) return 'Puts the rook on an open file.';
  const king = pos.board.kingOf(enemy)!;
  if (rankOf(move.to, me) !== 6 || rankOf(move.from, me) === 6 || rankOf(king, me) !== 7) return null;
  return `Puts the rook on the seventh rank, ${[...next.dests(king)].some((square) => rankOf(square, me) === 6) ? 'deep in the other side’s position' : 'where it shuts the king in'}.`;
}

/** With few pieces left the king has nothing to fear, and helps. */
const isEndgame = (pos: Position) =>
  (['white', 'black'] as const).every((color) => [...pos.board[color]].reduce((sum, square) => sum + (['pawn', 'king'].includes(pos.board.getRole(square)!) ? 0 : VALUE[pos.board.getRole(square)!]), 0) <= 8);

/** What a quiet move is for, or null when there is nothing to point at. */
export function describePlan(fen: string, uci: string): string | null {
  const pos = positionFromFen(fen);
  const facts = moveFacts(pos, uci);
  if (!facts) return null;
  const move = legalMove(pos, uci) as NormalMove;
  const me = pos.turn;
  const { from, to, piece } = facts;
  const next = pos.clone();
  next.play(move);
  const still = new Set(loosePieces(next, me).map((p) => p.square));
  const guarded = facts.risky ? undefined : loosePieces(pos, me).find((p) => p.square !== from && !still.has(p.square));
  const attacked = facts.risky || facts.price === 0 ? undefined : facts.attacks[0];
  const aim = attacked ? `${attacked.by === to ? 'attacks' : 'uncovers an attack on'} ${at(attacked)}` : guarded ? `protects ${at(guarded)}` : null;
  const and = (other: string | null = null) => (aim ?? other ? ` and ${aim ?? other}` : '');
  // Whoever is in check has to do something about it, which is reason enough.
  if (pos.isCheck()) return `${piece === 'king' ? 'Gets out of check' : 'Blocks the check'}${and()}.`;

  const early = pos.fullmoves <= 12;
  const home = rankOf(move.from, me) === 0 && (early || (piece === 'knight' ? 'bg' : 'cf').includes(from[0]!));
  if ((piece === 'knight' || piece === 'bishop') && home && rankOf(move.to, me) > 0)
    return `Brings the ${piece} into the game${and(clearsCastling(pos, next) ? 'clears the way to castle' : null)}.`;
  if (early && piece === 'pawn' && ['d4', 'e4', 'd5', 'e5'].includes(to)) {
    const opened = opens(pos, next, move);
    return `Takes space in the centre${and(opened.length ? `opens the way for ${list(opened)}` : null)}.`;
  }
  if (aim) return `${aim[0]!.toUpperCase()}${aim.slice(1)}.`;
  if (facts.risky) return null;

  const freed = [...pos.board[me]].find((square) => square !== move.from && next.board[me].has(square) && pinOn(pos, square)?.king && !pinOn(next, square)?.king);
  if (freed !== undefined) return `Frees ${nameOf(pos, freed)} from a pin.`;
  const own = piece === 'pawn' ? pawnPlan(pos, next, move) : piece === 'rook' ? rookPlan(pos, next, move) : null;
  if (own) return own;
  if (piece === 'king') return isEndgame(pos) && fromMiddle(move.to) < fromMiddle(move.from) ? 'Brings the king closer to the middle. With few pieces left it is strong there.' : null;
  if (piece === 'pawn') return null;
  // A knight and a bishop are worth the same, but one of them may be doing a better job.
  const swap = piece !== 'knight' && piece !== 'bishop' ? undefined
    : [...attacks({ color: me, role: piece }, move.to, next.board.occupied).intersect(next.board.pieces(opposite(me), piece === 'knight' ? 'bishop' : 'knight'))].find((square) => exchange(next, square, me) === 0);
  if (swap !== undefined) return `Prepares to trade the ${piece} for ${nameOf(next, swap)}.`;
  if (piece === 'knight' && !fromMiddle(move.to) && fromMiddle(move.from)) return 'Puts the knight in the middle of the board, where it reaches the most squares.';
  if (early && clearsCastling(pos, next)) return 'Clears the way to castle.';
  const opened = opens(pos, next, move);
  if (opened.length) return `Opens the way for ${list(opened)}.`;
  const [now, before] = [reach(next, move.to).size(), reach(pos, move.from).size()];
  return now - before >= 3 ? `The ${piece} sees more from there: it reaches ${now} squares instead of ${before}.` : null;
}
