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
  // A side in check can hardly capture anything this moment. What it attacks still counts, so the
  // legal moves rule a capture out only when the attacker is free to move.
  const view = pos.isCheck() ? null : pos.turn === attacker ? pos : passMove(pos);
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
  promotes: Role | null;
  /** Material won by the move after the best recapture; negative when it loses material. */
  gain: number;
  /** Enemy pieces this move puts in danger. */
  attacks: Loose[];
  /** The move leaves the moved piece where it can be won. */
  risky: number;
  /** A checkmate that this move prepares, unless there was one to play already. */
  threatensMate: string | null;
  castles: boolean;
};

const mateMoves = (pos: Position): NamedMove[] =>
  legalMoves(pos).filter(({ uci }) => {
    const next = pos.clone();
    next.play(legalMove(pos, uci)!);
    return next.isCheckmate();
  });

/** `canMate`: whether there is a mate in one already; worked out here unless the caller knows. */
export function moveFacts(pos: Position, uci: string, canMate?: boolean): MoveFacts | null {
  const move = legalMove(pos, uci);
  if (!move || !isNormal(move)) return null;
  const me = pos.turn;
  const named = legalMoves(pos).find((m) => m.uci === uci)!;
  const piece = pos.board.getRole(move.from)!;
  const enPassant = piece === 'pawn' && move.to === pos.epSquare;
  const castles = named.san.startsWith('O-O');
  const victim = castles ? undefined : enPassant ? ('pawn' as Role) : pos.board.getRole(move.to);

  const next = pos.clone();
  next.play(move);
  const lost = castles ? 0 : exchange(next, move.to, opposite(me));
  const promoted = move.promotion ? VALUE[move.promotion] - VALUE.pawn : 0;
  const gain = (victim ? VALUE[victim] : 0) + promoted - lost;

  const check = next.isCheck();
  const before = new Set(loosePieces(pos, opposite(me)).map((p) => p.square));
  const attackers = (on: Position, square: string) => on.kingAttackers(parseSquare(square)!, me, on.board.occupied);
  const attacksNow = loosePieces(next, opposite(me)).filter(
    // In danger because of this move, not only because a defender was already missing.
    (p) => !before.has(p.square) && attackers(next, p.square).diff(attackers(pos, p.square)).nonEmpty(),
  );
  const again = check || (canMate ?? mateMoves(pos).length > 0) ? null : passMove(next);
  return {
    ...named,
    piece,
    from: makeSquare(move.from),
    to: makeSquare(move.to),
    mate: next.isCheckmate(),
    check,
    capture: victim ?? null,
    promotes: move.promotion ?? null,
    gain,
    attacks: attacksNow,
    risky: Math.max(0, -gain),
    threatensMate: again ? (mateMoves(again)[0]?.san ?? null) : null,
    castles,
  };
}

export type Scan = { checks: MoveFacts[]; captures: MoveFacts[]; attacks: MoveFacts[] };

/** Checks, captures and attacks for the side to move: the scan to run before every move. */
export function scan(pos: Position): Scan {
  const canMate = mateMoves(pos).length > 0;
  const facts = legalMoves(pos).flatMap(({ uci }) => moveFacts(pos, uci, canMate) ?? []);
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

/** The opponent's move just before, needed to tell a recapture from a win. */
export type Previous = { fen: string; uci: string } | null | undefined;

const capturedBy = (previous: Previous, square: string): Role | null => {
  if (!previous || previous.uci.slice(2, 4) !== square) return null;
  const pos = positionFromFen(previous.fen);
  const move = legalMove(pos, previous.uci);
  if (!move || !isNormal(move)) return null;
  if (pos.board.getRole(move.from) === 'pawn' && move.to === pos.epSquare) return 'pawn';
  return pos.board.get(move.to)?.color === opposite(pos.turn) ? pos.board.getRole(move.to)! : null;
};

const TAKES: Record<Role, string> = { pawn: 'a pawn', knight: 'a knight', bishop: 'a bishop', rook: 'a rook', queen: 'the queen', king: 'the king' };

/** One plain sentence on what a move does by force, or null when nothing concrete stands out. */
export function describeMove(fen: string, uci: string, previous?: Previous): string | null {
  const pos = positionFromFen(fen);
  const facts = moveFacts(pos, uci);
  if (!facts) return null;
  if (facts.mate) return 'It is checkmate.';

  const me = pos.turn;
  const next = pos.clone();
  next.play(legalMove(pos, uci)!);
  const to = parseSquare(facts.to)!;
  const withCheck = facts.check ? ' with check' : '';

  if (facts.promotes && facts.risky === 0)
    return `Turns the pawn into a ${facts.promotes}${facts.capture ? ` and takes the ${facts.capture}` : ''}${withCheck}.`;
  const taken = facts.capture ? capturedBy(previous, facts.to) : null;
  if (facts.capture && taken && facts.gain >= 0) {
    const net = facts.gain - VALUE[taken];
    return net > 0
      ? `Takes back on ${facts.to}${withCheck} and comes out ahead: ${TAKES[facts.capture]} for ${TAKES[taken]}.`
      : `Takes back on ${facts.to}${withCheck}.`;
  }
  const safe = facts.risky === 0;
  const targets = safe ? facts.attacks.filter((p) => p.gain >= 2 || p.role !== 'pawn') : [];
  const reach = attacks(next.board.get(to)!, to, next.board.occupied);
  const direct = targets.filter((p) => reach.has(parseSquare(p.square)!));
  const king = next.board.kingOf(opposite(me))!;
  // A fork works when the piece stays on the board and does the attacking itself.
  const stays = !legalMoves(next).some((m) => m.uci.slice(2, 4) === facts.to);
  if (facts.capture && facts.gain > 0) {
    const what = `the ${facts.capture} on ${facts.to}`;
    const price = VALUE[facts.capture] - facts.gain;
    if (price <= 0) return `Wins ${what}${withCheck}.${stays && direct.length ? ` It also attacks ${list(direct.map(at))}.` : ''}`;
    return price === VALUE[facts.piece] ? `Wins ${what} for a ${facts.piece}.` : `Comes out ahead in the trade on ${facts.to}.`;
  }

  if (stays && facts.check && reach.has(king) && direct.length)
    return `A fork: check, and it attacks ${list(direct.map(at))} at the same time.`;
  if (stays && direct.length >= 2) return `A fork: it attacks ${list(direct.map(at))} at the same time.`;
  if (facts.threatensMate) return `Threatens checkmate with ${facts.threatensMate}.`;
  if (facts.check && targets.length) return `Gives check and attacks ${list(targets.map(at))}.`;
  if (targets.length) return `Attacks ${list(targets.map(at))}.`;
  const pinnedBefore = pinsFrom(pos, parseSquare(facts.from)!);
  const pinned = safe ? pinsFrom(next, to).find((s) => !pinnedBefore.includes(s)) : undefined;
  if (pinned && next.board.getRole(parseSquare(pinned)!) !== 'pawn')
    return `Pins the ${next.board.getRole(parseSquare(pinned)!)} on ${pinned} to the king.`;
  const still = new Set(loosePieces(next, me).map((p) => p.square));
  const rescued = loosePieces(pos, me)
    .filter((p) => p.gain >= 2)
    .find((p) => (p.square === facts.from ? safe : !still.has(p.square)));
  if (rescued) return `Saves ${at(rescued)}, which was in danger.`;
  if (facts.castles) return 'Brings the king to safety and the rook into play.';
  if (facts.capture && facts.gain === 0) return `Trades on ${facts.to}.`;
  if (facts.check) return 'Gives check.';
  return null;
}

/** What a quiet move is for: the opening rules of thumb, a passed pawn, an open file. */
export function describePlan(fen: string, uci: string): string | null {
  const pos = positionFromFen(fen);
  const move = legalMove(pos, uci);
  if (!move || !isNormal(move)) return null;
  const me = pos.turn;
  const role = pos.board.getRole(move.from)!;
  const [from, to] = [makeSquare(move.from), makeSquare(move.to)];
  const home = me === 'white' ? '1' : '8';
  if (pos.fullmoves <= 12) {
    if ((role === 'knight' || role === 'bishop') && from[1] === home && to[1] !== home)
      return `Brings the ${role} into the game.`;
    if (role === 'pawn' && ['d4', 'e4', 'd5', 'e5'].includes(to)) return 'Takes space in the centre.';
  }
  const pawns = (color: Color, files: number[]) =>
    [...pos.board.pieces(color, 'pawn')].filter((square) => files.includes(square & 7));
  const file = move.to & 7;
  if (role === 'pawn') {
    const ahead = pawns(opposite(me), [file - 1, file, file + 1]).some((square) =>
      me === 'white' ? square >> 3 > move.to >> 3 : square >> 3 < move.to >> 3,
    );
    if (!ahead && (move.from & 7) === file) return 'Pushes a passed pawn: no enemy pawn can stop it any more.';
  }
  if (role === 'rook' && (move.from & 7) !== file && !pawns('white', [file]).length && !pawns('black', [file]).length)
    return 'Puts the rook on an open file.';
  return null;
}

/** Points in pieces a beginner knows. The material itself may be made up differently. */
const WORTH = [
  [9, 'a queen'],
  [5, 'a rook'],
  [3, 'a knight'],
  [2, 'two pawns'],
] as const;

/**
 * Material the side to move wins or loses along a line, in points. If the line stops in the middle
 * of an exchange, the pending recapture is counted too.
 */
export function materialSwing(fen: string, line: readonly string[]): number {
  const pos = positionFromFen(fen);
  const side = pos.turn;
  const lead = () => material(pos, side) - material(pos, opposite(side));
  const before = lead();
  let pending = 0;
  for (const uci of line) {
    const move = legalMove(pos, uci);
    if (!move || !isNormal(move)) break;
    const took = pos.board.get(move.to) !== undefined && pos.board.get(move.to)!.color !== pos.turn;
    pos.play(move);
    pending = took ? exchange(pos, move.to, pos.turn) * (pos.turn === side ? 1 : -1) : 0;
  }
  return lead() - before + pending;
}

/** How far ahead a promise about material may look. */
const AHEAD = 8;
const STATES_A_WIN = /^(Wins|Turns|Comes out ahead|It is checkmate)|comes out ahead/;

/**
 * The sentence for the first move of an engine line. A capture only "wins" something when the line
 * keeps it, otherwise it just takes. What the line wins later on is said as well.
 */
export function describeLine(fen: string, line: readonly string[], previous?: Previous): string | null {
  const text = line[0] ? describeMove(fen, line[0], previous) : null;
  if (line.length < 2) return text;
  const swing = materialSwing(fen, line.slice(0, AHEAD));
  if (text?.startsWith('Wins ') && swing <= 0) return text.replace('Wins ', 'Takes ');
  if (swing < 2 || (text && STATES_A_WIN.test(text))) return text;
  const wins = `wins material worth ${WORTH.find(([points]) => swing >= points)![1]} within a few moves.`;
  return !text ? `It ${wins}` : text === 'Gives check.' ? `The check ${wins}` : `${text} It ${wins}`;
}

/** What an answer to a move wins, which is why that move was wrong. Null when it wins nothing by force. */
export function describeAnswer(fen: string, line: readonly string[], previous?: Previous): string | null {
  const text = describeLine(fen, line, previous);
  if (!text) return null;
  return /checkmate/.test(text) || STATES_A_WIN.test(text) || materialSwing(fen, line.slice(0, AHEAD)) >= 2 ? text : null;
}

/** The same, falling back on what the move is for when nothing happens by force. */
export const describe = (fen: string, line: readonly string[], previous?: Previous): string | null =>
  describeLine(fen, line, previous) ?? (line[0] ? describePlan(fen, line[0]) : null);
