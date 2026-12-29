// What a move does, in facts: what it takes, attacks, risks and leaves behind. This drives the
// "look before you move" overlay, and everything that is said about a move rests on it.
import { Chess, type Position } from 'chessops/chess';
import { isNormal, type Color, type NormalMove, type Role } from 'chessops/types';
import { makeSquare, parseSquare } from 'chessops/util';
import { legalMove, legalMoves, opposite, positionFromFen, type NamedMove } from './core.ts';
import { MATED, afterTake, clearestTake, exchangeLater, material, priceOf, settled, worthOf } from './trades.ts';

/** The same position with the other side to move, or null when that would be illegal. */
export function passMove(pos: Position): Chess | null {
  if (pos.isCheck()) return null;
  const setup = pos.toSetup();
  setup.turn = opposite(setup.turn);
  setup.epSquare = undefined;
  const flipped = Chess.fromSetup(setup);
  return flipped.isOk ? flipped.unwrap() : null;
}

export type Loose = { square: string; role: Role; gain: number };
/** A piece that a move puts in danger, and the piece that attacks it: the one that moved, or one behind it. */
export type Aim = Loose & { by: string };

/** Pieces of `color` the opponent could win material by capturing, if it were their move and they were not in check. */
export function loosePieces(pos: Position, color: Color): Loose[] {
  const out: Loose[] = [];
  for (const square of pos.board[color]) {
    const role = pos.board.getRole(square)!;
    const gain = role === 'king' ? 0 : exchangeLater(pos, square, opposite(color));
    if (gain > 0) out.push({ square: makeSquare(square), role, gain });
  }
  return out.sort((a, b) => b.gain - a.gain);
}

export type MoveFacts = NamedMove & {
  piece: Role;
  from: string;
  to: string;
  mate: boolean;
  /** The other side has no move left and is not in check, so the game is a draw. */
  stalemate: boolean;
  check: boolean;
  capture: Role | null;
  /** Where the captured piece stands: next to where the pawn lands when it takes en passant, otherwise there. */
  on: string;
  passing: boolean;
  promotes: Role | null;
  castles: boolean;
  /** Material won on the square itself, after the best recapture; negative when it costs something. */
  gain: number;
  /** What is left of it when both sides go on taking, anywhere on the board. */
  net: number;
  /** The move leaves the moved piece where it can be won. */
  risky: number;
  /** What it comes to for the other side to take the moved piece: 0 is an even trade. Null when nothing can. */
  price: number | null;
  /** Enemy pieces this move puts in danger. */
  attacks: Aim[];
  /** A checkmate that this move prepares, unless there was one to play already. */
  threatensMate: string | null;
};

/** The moves that are checkmate at once. */
export const mateMoves = (pos: Position): NamedMove[] => legalMoves(pos).filter(({ san }) => san.endsWith('#'));

/** What is the same for every move in a position. */
type Known = { names: Map<string, string>; loose: ReadonlySet<string>; canMate: boolean };
function know(pos: Position): Known {
  const names = new Map(legalMoves(pos).map(({ uci, san }) => [uci, san]));
  return {
    names,
    loose: new Set(loosePieces(pos, opposite(pos.turn)).map((p) => p.square)),
    canMate: [...names.values()].some((san) => san.endsWith('#')),
  };
}

/** The pawn that is taken en passant stands beside the one that takes it. */
const passedBy = ({ from, to }: NormalMove): string => makeSquare(((from >> 3) << 3) | (to & 7));

export function moveFacts(pos: Position, uci: string, known = know(pos)): MoveFacts | null {
  const move = legalMove(pos, uci);
  if (!move || !isNormal(move)) return null;
  const me = pos.turn;
  const enemy = opposite(me);
  const san = known.names.get(uci)!;
  const piece = pos.board.getRole(move.from)!;
  const castles = san.startsWith('O-O');
  const passing = piece === 'pawn' && move.to === pos.epSquare;
  const victim = castles ? null : passing ? 'pawn' : (pos.board.getRole(move.to) ?? null);

  const next = pos.clone();
  next.play(move);
  const price = castles ? null : priceOf(next, move.to, enemy);
  const worth = worthOf(pos, move);
  const gain = worth - Math.max(0, price ?? 0);

  const check = next.isCheck();
  const attackers = (on: Position, square: string) => on.kingAttackers(parseSquare(square)!, me, on.board.occupied);
  const attacksNow = loosePieces(next, enemy).flatMap((p): Aim[] => {
    // In danger because of this move, not only because a defender was already missing.
    const by = known.loose.has(p.square) ? undefined : attackers(next, p.square).diff(attackers(pos, p.square));
    return by?.nonEmpty() ? [{ ...p, by: makeSquare(by.has(move.to) ? move.to : by.first()!) }] : [];
  });
  const again = check || known.canMate ? null : passMove(next);
  return {
    uci,
    san,
    piece,
    from: makeSquare(move.from),
    to: makeSquare(move.to),
    mate: san.endsWith('#'),
    stalemate: next.isStalemate(),
    check,
    capture: victim,
    on: passing ? passedBy(move) : makeSquare(move.to),
    passing,
    promotes: move.promotion ?? null,
    castles,
    gain,
    net: afterTake(pos, { move, worth }),
    risky: Math.max(0, -gain),
    price,
    attacks: attacksNow,
    threatensMate: again ? (mateMoves(again)[0]?.san ?? null) : null,
  };
}

/** What the other side does about a move somewhere else on the board. */
export type Answer = NamedMove & {
  mate: boolean;
  /** The piece it takes, unless it is checkmate. */
  takes: { role: Role; square: string } | null;
  /** The pawn that becomes a queen with it, taking nothing. */
  crowns: string | null;
};

/**
 * The answer that makes a move worth less than it looks: a checkmate, something taken elsewhere, or a new queen.
 * `net` is what the move comes to. When it is nothing, only the very best answer shows that.
 */
export function answerTo(pos: Position, facts: MoveFacts, net = facts.net): Answer | null {
  if (facts.mate || facts.stalemate) return null;
  const next = pos.clone();
  next.play(legalMove(pos, facts.uci)!);
  const mate = mateMoves(next)[0];
  if (mate) return { ...mate, mate: true, takes: null, crowns: null };
  if (net >= facts.gain) return null;
  const take = clearestTake(next, net ? 1 : 0);
  if (!take || makeSquare(take.move.to) === facts.to) return null;
  const [from, to] = [makeSquare(take.move.from), makeSquare(take.move.to)];
  const named = legalMoves(next).find((m) => m.uci.startsWith(from + to))!;
  const victim = next.board.getRole(take.move.to);
  if (!victim && take.move.promotion) return { ...named, mate: false, takes: null, crowns: from };
  return { ...named, mate: false, takes: { role: victim ?? 'pawn', square: victim ? to : passedBy(take.move) }, crowns: null };
}

export type Option = MoveFacts & { but: Answer | null };
export type Scan = { checks: Option[]; captures: Option[]; attacks: Option[] };

/** Whether a move threatens something. A piece that can be traded off is not much of a threat. */
const attacking = ({ risky, price, attacks, threatensMate }: MoveFacts) => risky === 0 && (threatensMate !== null || (price !== 0 && attacks.length > 0));

/** Whether a move is among the checks, captures and attacks, or is one that only a plan leads to. */
export function isLoud(pos: Position, uci: string): boolean {
  const facts = moveFacts(pos, uci);
  return !!facts && (facts.check || !!facts.capture || !!facts.promotes || attacking(facts));
}

/** Checks, captures and attacks for the side to move: the scan to run before every move. */
export function scan(pos: Position): Scan {
  const known = know(pos);
  // Promotions repeat the same move; the queen stands for all of them.
  const main = [...known.names.keys()].filter((uci) => uci.length === 4 || uci.endsWith('q')).flatMap((uci) => moveFacts(pos, uci, known) ?? []);
  const checked = (moves: MoveFacts[]): Option[] => moves.map((facts) => ({ ...facts, but: answerTo(pos, facts) }));
  return {
    checks: checked(main.filter((f) => f.check)).sort((a, b) => Number(b.mate) - Number(a.mate) || valueOf(b) - valueOf(a)),
    captures: checked(main.filter((f) => f.capture)).sort((a, b) => valueOf(b) - valueOf(a)),
    attacks: checked(main.filter((f) => !f.check && !f.capture && attacking(f))).sort(
      (a, b) => Number(!!a.but) - Number(!!b.but) || Number(!!b.threatensMate) - Number(!!a.threatensMate) || (b.attacks[0]?.gain ?? 0) - (a.attacks[0]?.gain ?? 0),
    ),
  };
}

/** What a move comes to, and being mated is the worst of all. */
const valueOf = ({ net, but }: Option) => (but?.mate ? -MATED : net);

/** The opponent's move just before, needed to tell a recapture from a win. */
export type Previous = { fen: string; uci: string } | null | undefined;

/**
 * Material the side to move wins or loses along a line, in points. What can still be taken at the
 * end of it is counted too, so a line may stop in the middle of a trade.
 */
export function materialSwing(fen: string, line: readonly string[]): number {
  const pos = positionFromFen(fen);
  const side = pos.turn;
  const lead = () => material(pos, side) - material(pos, opposite(side));
  const before = lead();
  for (const uci of line) {
    const move = legalMove(pos, uci);
    if (!move) break;
    pos.play(move);
  }
  return lead() - before + settled(pos) * (pos.turn === side ? 1 : -1);
}

/** What counts as a piece: more than a pawn. */
export const PIECE = 2;

/**
 * Whether the answer to a move simply takes a piece. An even trade is not a loss: what the move
 * itself took counts as well.
 */
export function losesPiece(fen: string, uci: string, answer: string | undefined): boolean {
  const pos = positionFromFen(fen);
  const move = legalMove(pos, uci);
  if (!move || !answer) return false;
  pos.play(move);
  const facts = moveFacts(pos, answer);
  return !!facts?.capture && facts.gain >= PIECE && materialSwing(fen, [uci, answer]) <= -PIECE;
}

/** Whether a move leaves something that could simply be taken, and is worth a piece more than what it takes itself. */
export function leavesFree(fen: string, uci: string, best: string | undefined): boolean {
  const pos = positionFromFen(fen);
  const facts = best && best !== uci ? moveFacts(pos, best) : null;
  return !!facts?.capture && facts.gain - Math.max(0, moveFacts(pos, uci)?.gain ?? 0) >= PIECE;
}
