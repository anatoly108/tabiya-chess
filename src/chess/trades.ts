// What captures are worth: on one square, and on the whole board when both sides go on taking.
// Only legal captures count, so a pinned piece neither attacks nor protects what it cannot take.
import { attacks } from 'chessops/attacks';
import type { Position } from 'chessops/chess';
import { SquareSet } from 'chessops/squareSet';
import type { Color, NormalMove, Role, Square } from 'chessops/types';
import { parseUci } from 'chessops/util';
import { legalMove, legalMoves, opposite } from './core.ts';

export const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };

const onEdge = (square: Square) => square < 8 || square > 55;
/** What a pawn gains by becoming a queen. */
const CROWN = VALUE.queen - VALUE.pawn;

export const material = (pos: Position, color: Color): number => {
  let total = 0;
  for (const square of pos.board[color]) {
    const role = pos.board.getRole(square)!;
    if (role !== 'king') total += VALUE[role];
  }
  return total;
};

/** Material balance from White's side. */
export const balance = (pos: Position) => material(pos, 'white') - material(pos, 'black');

/**
 * Whether the piece on `from` could go to `square` without giving up its king. `occupied` says which
 * pieces are still there, and `harmless` which ones do not count as a danger to the king.
 */
function mayGo(pos: Position, from: Square, square: Square, occupied: SquareSet = pos.board.occupied, harmless = SquareSet.empty()): boolean {
  const { color, role } = pos.board.get(from)!;
  const king = role === 'king' ? square : pos.board.kingOf(color);
  if (king === undefined) return true;
  const rest = occupied.without(from).with(square);
  const danger = pos.kingAttackers(king, opposite(color), rest).intersect(rest).without(square);
  // The king itself cannot go where it is attacked, whatever becomes of the check it is in now.
  return (role === 'king' ? danger : danger.diff(harmless)).isEmpty();
}

/** The pieces of `by` that can take on a square, or take back there. */
export function takers(pos: Position, square: Square, by: Color, occupied: SquareSet = pos.board.occupied, harmless = SquareSet.empty()): Square[] {
  return [...pos.kingAttackers(square, by, occupied).intersect(occupied)].filter((from) => from !== square && mayGo(pos, from, square, occupied, harmless));
}

/** What `by` wins on a square where a piece worth `value` stands, when both sides take with the cheapest piece first. */
function swap(pos: Position, square: Square, by: Color, value: number, occupied: SquareSet, harmless = SquareSet.empty()): number {
  let least: { from: Square; worth: number } | null = null;
  for (const from of takers(pos, square, by, occupied, harmless)) {
    const worth = VALUE[pos.board.getRole(from)!];
    if (!least || worth < least.worth) least = { from, worth };
  }
  if (!least) return 0;
  const crowned = least.worth === VALUE.pawn && onEdge(square);
  return Math.max(0, value + (crowned ? CROWN : 0) - swap(pos, square, opposite(by), crowned ? VALUE.queen : least.worth, occupied.without(least.from).with(square), harmless));
}

/** What gives check to a king. */
function checkersOf(pos: Position, color: Color): SquareSet {
  const king = pos.board.kingOf(color);
  return king === undefined ? SquareSet.empty() : pos.kingAttackers(king, opposite(color), pos.board.occupied);
}

/** The best material result `side` can force by capturing on a square, or 0 for not capturing. */
export function exchange(pos: Position, square: Square, side: Color, occupied: SquareSet = pos.board.occupied): number {
  const target = pos.board.get(square);
  if (!target || target.color === side) return 0;
  // Whoever is in check moves first, so by the time something is taken there is no check to keep them from taking back.
  return swap(pos, square, side, VALUE[target.role], occupied, checkersOf(pos, target.color));
}

/** The same once `side` has dealt with a check it is in now. */
export function exchangeLater(pos: Position, square: Square, side: Color): number {
  const target = pos.board.get(square);
  if (!target || target.color === side) return 0;
  return swap(pos, square, side, VALUE[target.role], pos.board.occupied, checkersOf(pos, 'white').union(checkersOf(pos, 'black')));
}

/**
 * What it comes to for the side that starts taking on a square, even at a loss. Null when nothing
 * can take there.
 */
export function priceOf(pos: Position, square: Square, side: Color): number | null {
  const target = pos.board.get(square);
  if (!target || target.color === side) return null;
  let best: number | null = null;
  for (const from of takers(pos, square, side)) {
    const worth = VALUE[pos.board.getRole(from)!];
    const after = VALUE[target.role] - swap(pos, square, opposite(side), worth, pos.board.occupied.without(from).with(square));
    if (best === null || after > best) best = after;
  }
  return best;
}

/**
 * The captures on one square one after the other, as both sides would play them: the cheapest piece
 * first, and nobody goes on at a loss. The side to move begins, whatever comes of it, with `first`
 * if that is known.
 */
export function tradeOn(pos: Position, square: Square, first?: NormalMove): NormalMove[] {
  const at = pos.clone();
  const out: NormalMove[] = [];
  if (first) {
    at.play(first);
    out.push(first);
  }
  for (;;) {
    const side = at.turn;
    const target = at.board.get(square);
    if (!target || target.color === side || target.role === 'king') return out;
    const price = priceOf(at, square, side);
    if (price === null || (out.length > 0 && price < 0)) return out;
    const by = takers(at, square, side)
      .map((from) => ({ from, comes: VALUE[target.role] - swap(at, square, opposite(side), VALUE[at.board.getRole(from)!], at.board.occupied.without(from).with(square)) }))
      .filter(({ comes }) => comes === price)
      .reduce((a, b) => (VALUE[at.board.getRole(b.from)!] < VALUE[at.board.getRole(a.from)!] ? b : a));
    const move = crown(at, by.from, square);
    out.push(move);
    at.play(move);
  }
}

// ---- The whole board ---------------------------------------------------------------------------

export type Take = { move: NormalMove; /** What it takes at once, a promotion included. */ worth: number };

/** What a move takes at once. A pawn that becomes a queen counts as much as taking one. */
export function worthOf(pos: Position, { from, to, promotion }: NormalMove): number {
  const role = pos.board.getRole(from);
  const victim = pos.board.get(to);
  const passing = role === 'pawn' && to === pos.epSquare;
  // Castling is the king going to its own rook.
  const taken = passing ? VALUE.pawn : victim && victim.color !== pos.turn ? VALUE[victim.role] : 0;
  return taken + (promotion ? VALUE[promotion] - VALUE.pawn : 0);
}

const crown = (pos: Position, from: Square, to: Square): NormalMove => (pos.board.pawn.has(from) && onEdge(to) ? { from, to, promotion: 'queen' } : { from, to });

/** The captures on one square for the side to move. */
export const takesOn = (pos: Position, square: Square): Take[] =>
  takers(pos, square, pos.turn).map((from) => {
    const move = crown(pos, from, square);
    return { move, worth: worthOf(pos, move) };
  });

/** Moves that change the material, and in check every move there is. The most promising come first. */
function forcing(pos: Position): { checked: boolean; takes: Take[] } {
  const ctx = pos.ctx();
  const checked = ctx.checkers.nonEmpty();
  const enemy = pos.board[opposite(pos.turn)];
  const takes: Take[] = [];
  for (const from of pos.board[pos.turn])
    for (const to of pos.dests(from, ctx)) {
      const pawn = pos.board.pawn.has(from);
      if (!checked && !enemy.has(to) && !(pawn && (onEdge(to) || to === pos.epSquare))) continue;
      const move = crown(pos, from, to);
      takes.push({ move, worth: worthOf(pos, move) });
    }
  const cost = ({ move, worth }: Take) => worth * 16 - VALUE[pos.board.getRole(move.from)!];
  takes.sort((a, b) => cost(b) - cost(a));
  return { checked, takes };
}

/** Being mated costs more than all the pieces there are. */
export const MATED = 1000;
const FAR = 8;
/** Enough for any position of a real game. What is left after that is taken as quiet. */
const ENOUGH = 2_000;

/** Material for the side to move when both go on taking for as long as it pays. Nobody has to take. */
function settle(pos: Position, alpha: number, beta: number, depth: number, left: { nodes: number }): number {
  const { checked, takes } = forcing(pos);
  let best = checked ? -MATED : 0;
  if (checked && !takes.length) return best;
  if (depth <= 0 || left.nodes-- <= 0) return 0;
  if (best >= beta) return best;
  for (const { move, worth } of takes) {
    // Without a check a capture that only loses material is not worth a look.
    if (!checked && worth + best < alpha && worth === 0) continue;
    const next = pos.clone();
    next.play(move);
    const low = Math.max(alpha, best);
    const value = worth - settle(next, worth - beta, worth - low, depth - 1, left);
    if (value > best) best = value;
    if (best >= beta) break;
  }
  return best;
}

/** A move that is checkmate at once, if there is one. */
function mating(pos: Position): NormalMove | undefined {
  const found = legalMoves(pos).find(({ san }) => san.endsWith('#'));
  return found && (parseUci(found.uci) as NormalMove);
}

/**
 * The best thing to take for the side to move, and what it comes to when both sides go on taking.
 * Null when nothing is worth taking. In check it is the best way out, which may well cost something.
 * Of several that come to the same, one on the square `first` goes ahead, with the cheapest piece.
 */
export function bestTake(pos: Position, first?: Square): (Take & { gain: number }) | null {
  const { checked, takes } = forcing(pos);
  if (first !== undefined) {
    const rank = ({ move }: Take) => (move.to === first ? VALUE[pos.board.getRole(move.from)!] : MATED);
    takes.sort((a, b) => rank(a) - rank(b));
  }
  let best: (Take & { gain: number }) | null = null;
  for (const take of takes) {
    const least: number = best?.gain ?? (checked ? -Infinity : 0);
    const next = pos.clone();
    next.play(take.move);
    // Nobody has to take back, so it comes to no more than what it takes, unless there is a check to answer.
    if (take.worth <= least && !next.isCheck()) continue;
    let gain: number = take.worth - settle(next, -MATED - 1, Math.min(MATED + 1, take.worth - least), FAR, { nodes: ENOUGH });
    if (gain > least && mating(next)) gain = -MATED;
    if (gain > least) best = { ...take, gain };
  }
  return best;
}

/**
 * How both sides go on taking for as long as it pays, anywhere on the board, beginning on the square
 * `first` if that is as good as anything. A check is answered on the way.
 */
export function takingOn(pos: Position, first?: Square): NormalMove[] {
  const at = pos.clone();
  const out: NormalMove[] = [];
  let end = 0;
  let square = first;
  while (out.length < FAR) {
    const take = bestTake(at, square);
    if (!take) break;
    out.push(take.move);
    if (take.worth) end = out.length;
    at.play(take.move);
    square = take.move.to;
  }
  return out.slice(0, end);
}

/**
 * The capture that shows best what is wrong: it wins something on its own square, the more the
 * better, and comes to as much as the best one, or to `slack` less. Null when it takes a longer trade to win anything.
 */
export function clearestTake(pos: Position, slack = 1): Take | null {
  const best = bestTake(pos);
  if (!best) return null;
  let found: { take: Take; own: number } | null = null;
  for (const take of forcing(pos).takes) {
    if (!take.worth) continue;
    const next = pos.clone();
    next.play(take.move);
    const own = take.worth - exchange(next, take.move.to, next.turn);
    if (own > (found?.own ?? 0) && afterTake(pos, take) >= best.gain - slack && !mating(next)) found = { take, own };
  }
  return found?.take ?? null;
}

/** What the side to move has won at the end of a line, in points. Checkmate is worth more than everything. */
export function wonBy(pos: Position, line: readonly string[]): number {
  const at = pos.clone();
  for (const uci of line) at.play(legalMove(at, uci)!);
  if (at.isCheckmate()) return at.turn === pos.turn ? -MATED : MATED;
  return (balance(at) - balance(pos)) * (pos.turn === 'white' ? 1 : -1);
}

/** What a move comes to in material when both sides go on taking after it, anywhere on the board. */
export function afterTake(pos: Position, { move, worth }: Take): number {
  const next = pos.clone();
  next.play(move);
  return worth - settle(next, -MATED - 1, MATED + 1, FAR, { nodes: ENOUGH });
}

/** The same when the other side answers as well as it can, but with nothing that lets it be checkmated at once. */
export function answered(pos: Position, { move, worth }: Take): number {
  const next = pos.clone();
  next.play(move);
  const answer = bestTake(next);
  return worth - (answer ? answer.gain : next.isCheck() ? -MATED : 0);
}

/**
 * The check that spoils a capture the most, and what the capture comes to after it. That is how a
 * piece that looks free most often bites back: the king has to move, and something else falls.
 * `line` is the check, the best way out, and what is taken then, or the checkmate. Null when no check
 * does more harm than going on taking does, which comes to `least`.
 */
export function checkAfter(pos: Position, take: Take, least = answered(pos, take)): { comes: number; line: NormalMove[]; mates: boolean } | null {
  const next = pos.clone();
  next.play(take.move);
  let found: { check: NormalMove; after: Position } | null = null;
  const ctx = next.ctx();
  for (const from of next.board[next.turn])
    for (const to of next.dests(from, ctx)) {
      const check = crown(next, from, to);
      const after = next.clone();
      after.play(check);
      if (!after.isCheck()) continue;
      const comes = take.worth - worthOf(next, check) + settled(after);
      if (comes < least) [least, found] = [comes, { check, after }];
    }
  if (!found) return null;
  const { check, after } = found;
  const out = bestTake(after)?.move;
  if (!out) return { comes: least, line: [check], mates: false };
  after.play(out);
  const mate = mating(after);
  // Something that is no gain should not look like one in the end.
  const last = mate ?? (clearestTake(after, least ? 1 : 0) ?? bestTake(after))?.move;
  return { comes: mate ? -MATED : least, line: [check, out, ...(last ? [last] : [])], mates: mate !== undefined };
}

/** What a capture comes to when the other side may go on taking or give a check first. */
export function afterChecks(pos: Position, take: Take): number {
  const comes = answered(pos, take);
  return checkAfter(pos, take, comes)?.comes ?? comes;
}

/** What the side to move gets by going on taking, or 0 when it is best to leave things as they are. */
export const settled = (pos: Position): number => settle(pos, -MATED - 1, MATED + 1, FAR, { nodes: ENOUGH });

// ---- Pins ----------------------------------------------------------------------------------------

export type Pin = {
  /** The bishop, rook or queen that does it. */
  by: Square;
  /** What stands behind the pinned piece. */
  behind: Square;
  /** It is the king that stands behind, so the piece may not leave the line at all. */
  king: boolean;
};

/** What holds a piece where it is: behind it, on the line of an enemy piece, stands its king or something worth more. */
export function pinOn(pos: Position, square: Square): Pin | null {
  const piece = pos.board.get(square);
  if (!piece || piece.role === 'king') return null;
  const enemy = opposite(piece.color);
  const { occupied } = pos.board;
  const lines = pos.board.bishop.union(pos.board.rook).union(pos.board.queen);
  let found: Pin | null = null;
  for (const by of pos.kingAttackers(square, enemy, occupied).intersect(lines)) {
    const from = pos.board.get(by)!;
    const behind = attacks(from, by, occupied.without(square)).diff(attacks(from, by, occupied)).intersect(occupied).first();
    if (behind === undefined || pos.board.getColor(behind) !== piece.color) continue;
    const role = pos.board.getRole(behind)!;
    if (role === 'king') return { by, behind, king: true };
    if (VALUE[role] > VALUE[piece.role] && exchange(pos, behind, enemy, occupied.without(square)) > 0) found = { by, behind, king: false };
  }
  return found;
}
