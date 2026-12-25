// Plain tactical facts about a position: what is hanging, what gives check, what a move does.
// They drive the "look before you move" overlay, give a first explanation without any AI, and
// keep the coach honest by handing it facts instead of asking it to read the board.
import { attacks, between, ray } from 'chessops/attacks';
import { Chess, type Position } from 'chessops/chess';
import { SquareSet } from 'chessops/squareSet';
import type { Color, Role } from 'chessops/types';
import { isNormal } from 'chessops/types';
import { makeSquare, parseSquare } from 'chessops/util';
import { legalMove, legalMoves, opposite, positionFromFen, type NamedMove } from './core.ts';

export const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };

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

/** The best material result `side` can force by capturing on a square, or 0 for not capturing. */
export function exchange(pos: Position, square: number, side: Color): number {
  const target = pos.board.get(square);
  if (!target || target.color === side) return 0;
  const swap = (occupied: SquareSet, by: Color, onSquare: number): number => {
    const attackers = pos.kingAttackers(square, by, occupied).intersect(occupied);
    let least: number | undefined;
    for (const from of attackers)
      if (least === undefined || VALUE[pos.board.getRole(from)!] < VALUE[pos.board.getRole(least)!])
        least = from;
    if (least === undefined) return 0;
    const rest = occupied.without(least);
    const role = pos.board.getRole(least)!;
    // A king cannot capture a protected piece.
    if (role === 'king' && pos.kingAttackers(square, opposite(by), rest).intersect(rest).nonEmpty())
      return 0;
    return Math.max(0, onSquare - swap(rest, opposite(by), VALUE[role]));
  };
  return swap(pos.board.occupied.with(square), side, VALUE[target.role]);
}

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

/** Pieces of `color` the opponent could win material by capturing, if it were their move. */
export function loosePieces(pos: Position, color: Color): Loose[] {
  const attacker = opposite(color);
  const view = pos.turn === attacker ? pos : passMove(pos);
  const captures = new Set(
    view ? legalMoves(view).map(({ uci }) => parseSquare(uci.slice(2, 4))!) : [],
  );
  const out: Loose[] = [];
  for (const square of pos.board[color]) {
    const role = pos.board.getRole(square)!;
    if (role === 'king' || (view && !captures.has(square))) continue;
    const gain = exchange(pos, square, attacker);
    if (gain > 0) out.push({ square: makeSquare(square), role, gain });
  }
  return out.sort((a, b) => b.gain - a.gain);
}

export type MoveFacts = NamedMove & {
  piece: Role;
  from: string;
  to: string;
  mate: boolean;
  check: boolean;
  capture: Role | null;
  /** Material won by the capture after the best recapture; negative when it loses material. */
  gain: number;
  /** Enemy pieces newly in danger after the move, the king included when in check. */
  attacks: Loose[];
  /** The move leaves the moved piece where it can be won. */
  risky: number;
  threatensMate: string | null;
  castles: boolean;
};

const mateMoves = (pos: Position): NamedMove[] =>
  legalMoves(pos).filter(({ uci }) => {
    const next = pos.clone();
    next.play(legalMove(pos, uci)!);
    return next.isCheckmate();
  });

export function moveFacts(pos: Position, uci: string): MoveFacts | null {
  const move = legalMove(pos, uci);
  if (!move || !isNormal(move)) return null;
  const me = pos.turn;
  const named = legalMoves(pos).find((m) => m.uci === uci)!;
  const piece = pos.board.getRole(move.from)!;
  const enPassant = piece === 'pawn' && move.to === pos.epSquare;
  const castles = named.san.startsWith('O-O');
  const victim = castles ? undefined : enPassant ? ('pawn' as Role) : pos.board.getRole(move.to);

  const before = new Set(loosePieces(pos, opposite(me)).map((p) => p.square));
  const next = pos.clone();
  next.play(move);
  const moved = VALUE[next.board.getRole(move.to) ?? piece];
  const lost = castles ? 0 : exchange(next, move.to, opposite(me));
  const gain = victim ? VALUE[victim] - Math.min(lost, piece === 'king' ? 0 : moved) : 0;

  const check = next.isCheck();
  const attacksNow = loosePieces(next, opposite(me)).filter((p) => !before.has(p.square));
  const again = passMove(next);
  const mateNext = !check && again ? (mateMoves(again)[0]?.san ?? null) : null;
  return {
    ...named,
    piece,
    from: makeSquare(move.from),
    to: makeSquare(move.to),
    mate: next.isCheckmate(),
    check,
    capture: victim ?? null,
    gain,
    attacks: attacksNow,
    risky: victim ? Math.max(0, -gain) : lost,
    threatensMate: mateNext,
    castles,
  };
}

export type Scan = { checks: MoveFacts[]; captures: MoveFacts[]; attacks: MoveFacts[] };

/** Checks, captures and attacks for the side to move: the scan to run before every move. */
export function scan(pos: Position): Scan {
  const facts = legalMoves(pos).flatMap(({ uci }) => moveFacts(pos, uci) ?? []);
  // Promotions repeat the same move; the queen stands for all of them.
  const main = facts.filter((f) => f.uci.length === 4 || f.uci.endsWith('q'));
  return {
    checks: main.filter((f) => f.check).sort((a, b) => Number(b.mate) - Number(a.mate) || a.risky - b.risky),
    captures: main.filter((f) => f.capture).sort((a, b) => b.gain - a.gain),
    attacks: main
      .filter((f) => !f.check && !f.capture && f.risky === 0 && (f.attacks.length > 0 || f.threatensMate))
      .sort((a, b) => Number(!!b.threatensMate) - Number(!!a.threatensMate) || (b.attacks[0]?.gain ?? 0) - (a.attacks[0]?.gain ?? 0)),
  };
}

/** Enemy pieces pinned to their king by the piece on `square`. */
export function pinsFrom(pos: Position, square: number): string[] {
  const piece = pos.board.get(square);
  if (!piece || !['bishop', 'rook', 'queen'].includes(piece.role)) return [];
  const enemy = opposite(piece.color);
  const king = pos.board.kingOf(enemy);
  if (king === undefined || !attacks(piece, square, SquareSet.empty()).has(king)) return [];
  if (ray(square, king).isEmpty()) return [];
  const inWay = between(square, king).intersect(pos.board.occupied);
  const only = inWay.singleSquare();
  return only !== undefined && pos.board[enemy].has(only) ? [makeSquare(only)] : [];
}

const list = (items: string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

const at = (piece: Loose) => `the ${piece.role} on ${piece.square}`;

/** One plain sentence on what a move does, or null when nothing concrete stands out. */
export function describeMove(fen: string, uci: string): string | null {
  const pos = positionFromFen(fen);
  const facts = moveFacts(pos, uci);
  if (!facts) return null;
  if (facts.mate) return 'It is checkmate.';

  const next = pos.clone();
  next.play(legalMove(pos, uci)!);
  const targets = facts.attacks.filter((p) => p.gain >= 2 || p.role !== 'pawn');
  const pinned = pinsFrom(next, parseSquare(facts.to)!).filter((s) => !pinsFrom(pos, parseSquare(facts.from)!).includes(s));

  if (facts.capture && facts.gain > 0) {
    const what = facts.gain >= VALUE[facts.capture] ? `Wins the ${facts.capture} on ${facts.to}` : `Comes out ahead in the trade on ${facts.to}`;
    return `${what}${facts.check ? ' with check' : ''}.`;
  }
  if (facts.check && targets.length)
    return `A fork: check, and it attacks ${list(targets.map(at))} at the same time.`;
  if (targets.length >= 2) return `A fork: it attacks ${list(targets.map(at))} at the same time.`;
  if (facts.threatensMate) return `Threatens checkmate with ${facts.threatensMate}.`;
  if (targets.length === 1) return `Attacks ${at(targets[0]!)}.`;
  if (pinned.length) {
    const role = next.board.getRole(parseSquare(pinned[0]!)!)!;
    return `Pins the ${role} on ${pinned[0]} to the king.`;
  }
  const saved = loosePieces(pos, pos.turn).filter((p) => p.gain >= 2);
  const still = new Set(loosePieces(next, pos.turn).map((p) => p.square));
  const rescued = saved.find((p) => (p.square === facts.from ? facts.risky === 0 : !still.has(p.square)));
  if (rescued) return `Saves ${at(rescued)}, which was in danger.`;
  if (facts.castles) return 'Brings the king to safety and the rook into play.';
  if (facts.capture && facts.gain === 0) return `Trades on ${facts.to}.`;
  if (facts.check) return 'Gives check.';
  return null;
}
