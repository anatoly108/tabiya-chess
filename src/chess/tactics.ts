// What a move does, in facts and in plain words. This drives the "look before you move" overlay,
// gives a first explanation without any AI, and keeps the coach honest by handing it facts instead
// of asking it to read the board.
import { attacks } from 'chessops/attacks';
import { Chess, type Position } from 'chessops/chess';
import { isNormal, type Color, type NormalMove, type Role, type Square } from 'chessops/types';
import { makeSquare, parseSquare } from 'chessops/util';
import { legalMove, legalMoves, opposite, positionFromFen, type NamedMove } from './core.ts';
import { MATED, VALUE, afterTake, clearestTake, exchange, exchangeLater, material, pinOn, priceOf, settled, worthOf } from './trades.ts';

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
  attacks: Loose[];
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
  const attacksNow = loosePieces(next, enemy).filter(
    // In danger because of this move, not only because a defender was already missing.
    (p) => !known.loose.has(p.square) && attackers(next, p.square).diff(attackers(pos, p.square)).nonEmpty(),
  );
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
};

/** The answer that makes a move worth less than it looks: a checkmate, or something taken elsewhere. */
export function answerTo(pos: Position, facts: MoveFacts): Answer | null {
  if (facts.mate || facts.stalemate) return null;
  const next = pos.clone();
  next.play(legalMove(pos, facts.uci)!);
  const mate = mateMoves(next)[0];
  if (mate) return { ...mate, mate: true, takes: null };
  if (facts.net >= facts.gain) return null;
  const take = clearestTake(next);
  if (!take || makeSquare(take.move.to) === facts.to) return null;
  const [from, to] = [makeSquare(take.move.from), makeSquare(take.move.to)];
  const named = legalMoves(next).find((m) => m.uci.startsWith(from + to))!;
  return { ...named, mate: false, takes: { role: next.board.getRole(take.move.to) ?? 'pawn', square: to } };
}

export type Option = MoveFacts & { but: Answer | null };
export type Scan = { checks: Option[]; captures: Option[]; attacks: Option[] };

/** Checks, captures and attacks for the side to move: the scan to run before every move. */
export function scan(pos: Position): Scan {
  const known = know(pos);
  // Promotions repeat the same move; the queen stands for all of them.
  const main = [...known.names.keys()].filter((uci) => uci.length === 4 || uci.endsWith('q')).flatMap((uci) => moveFacts(pos, uci, known) ?? []);
  const checked = (moves: MoveFacts[]): Option[] => moves.map((facts) => ({ ...facts, but: answerTo(pos, facts) }));
  return {
    checks: checked(main.filter((f) => f.check)).sort((a, b) => Number(b.mate) - Number(a.mate) || valueOf(b) - valueOf(a)),
    captures: checked(main.filter((f) => f.capture)).sort((a, b) => valueOf(b) - valueOf(a)),
    // A piece that can be traded off is not much of a threat.
    attacks: checked(main.filter((f) => !f.check && !f.capture && f.risky === 0 && (f.threatensMate || (f.price !== 0 && f.attacks.length > 0)))).sort(
      (a, b) => Number(!!a.but) - Number(!!b.but) || Number(!!b.threatensMate) - Number(!!a.threatensMate) || (b.attacks[0]?.gain ?? 0) - (a.attacks[0]?.gain ?? 0),
    ),
  };
}

/** What a move comes to, and being mated is the worst of all. */
const valueOf = ({ net, but }: Option) => (but?.mate ? -MATED : net);

const list = (items: string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

const at = (piece: { role: Role; square: string }) => `the ${piece.role} on ${piece.square}`;

/** The opponent's move just before, needed to tell a recapture from a win. */
export type Previous = { fen: string; uci: string } | null | undefined;

/** What the move just before took, and where. */
function takenBy(previous: Previous): { role: Role; square: string } | null {
  if (!previous) return null;
  const pos = positionFromFen(previous.fen);
  const move = legalMove(pos, previous.uci);
  if (!move || !isNormal(move)) return null;
  const square = makeSquare(move.to);
  if (pos.board.getRole(move.from) === 'pawn' && move.to === pos.epSquare) return { role: 'pawn', square };
  const victim = pos.board.get(move.to);
  return victim && victim.color !== pos.turn ? { role: victim.role, square } : null;
}

const TAKES: Record<Role, string> = { pawn: 'a pawn', knight: 'a knight', bishop: 'a bishop', rook: 'a rook', queen: 'the queen', king: 'the king' };

/** A sentence about one move, before anybody has looked what follows. */
type Told = {
  text: string | null;
  /** The same without the claim that something is won, for when that does not last. Null when nothing is claimed. */
  plain: string | null;
  /** What it leaves to the other side. */
  cost: string | null;
  /** What it wins at once, less what the move before had taken. */
  gain: number;
};

const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(' ') || null;

/** What the piece on a square attacks at once and holds in place: skewers and pins. */
function lineUp(pos: Position, from: Square): string | null {
  const piece = pos.board.get(from)!;
  if (!['bishop', 'rook', 'queen'].includes(piece.role)) return null;
  const enemy = opposite(piece.color);
  const { occupied } = pos.board;
  for (const front of attacks(piece, from, occupied).intersect(pos.board[enemy])) {
    const role = pos.board.getRole(front)!;
    const behind = attacks(piece, from, occupied.without(front)).diff(attacks(piece, from, occupied)).intersect(pos.board[enemy]).first();
    const hidden = behind === undefined ? undefined : pos.board.getRole(behind)!;
    if (behind !== undefined && hidden && VALUE[role] > VALUE[hidden] && hidden !== 'pawn' && (role === 'king' || VALUE[role] > VALUE[piece.role]) && exchange(pos, behind, piece.color, occupied.without(front)) >= 2)
      return `A skewer: the ${role} on ${makeSquare(front)} has to move, and behind it stands the ${hidden} on ${makeSquare(behind)}.`;
  }
  return null;
}

function newPin(before: Position, after: Position, from: Square, to: Square): string | null {
  const piece = after.board.get(to)!;
  const enemy = opposite(piece.color);
  for (const square of attacks(piece, to, after.board.occupied).intersect(after.board[enemy])) {
    const role = after.board.getRole(square)!;
    const pin = role === 'pawn' ? null : pinOn(after, square);
    if (!pin || pin.by !== to || pinOn(before, square)?.by === from) continue;
    return `Pins the ${role} on ${makeSquare(square)} to the ${pin.king ? 'king' : `${after.board.getRole(pin.behind)} on ${makeSquare(pin.behind)}`}.`;
  }
  return null;
}

function tell(fen: string, uci: string, previous: Previous): Told | null {
  const pos = positionFromFen(fen);
  const facts = moveFacts(pos, uci);
  if (!facts) return null;
  const lost = takenBy(previous);
  const gain = facts.gain - (lost ? VALUE[lost.role] : 0);
  const but = answerTo(pos, facts);
  // Something else that is lost counts when it is more than what the move wins.
  const lasts = facts.net > 0 && !but?.mate;
  const cost = !but || lasts ? null : but.mate ? `It allows checkmate with ${but.san}.` : `It leaves ${at(but.takes!)} to be taken.`;
  const say = (text: string | null, plain: string | null = null): Told => (plain && !lasts ? { text: plain, plain: null, cost, gain } : { text, plain, cost, gain });
  const { capture, check, to, piece, price } = facts;

  if (facts.mate) return say('It is checkmate.');
  if (facts.stalemate) return say('It is stalemate: there is no legal move left, so the game is a draw.');

  const me = pos.turn;
  const next = pos.clone();
  next.play(legalMove(pos, uci)!);
  const square = parseSquare(to)!;
  const withCheck = check ? ' with check' : '';

  if (facts.promotes) {
    const turns = `Turns the pawn into a ${facts.promotes}${capture ? ` and takes the ${capture}` : ''}${withCheck}`;
    return say(facts.risky === 0 ? `${turns}.` : `${turns}, and it has to be taken.`);
  }

  // A fork works when the piece stays on the board and does the attacking itself.
  const stays = price === null || price < 0;
  const targets = facts.risky === 0 ? facts.attacks.filter((p) => p.gain >= 2 || p.role !== 'pawn') : [];
  const reach = attacks(next.board.get(square)!, square, next.board.occupied);
  const direct = stays ? targets.filter((p) => reach.has(parseSquare(p.square)!)) : [];
  const uncovered = targets.filter((p) => !reach.has(parseSquare(p.square)!));

  if (capture && lost?.square === to && facts.gain >= 0) {
    const back = `Takes back on ${to}${withCheck}`;
    if (gain > 0) return say(`${back} and comes out ahead: ${TAKES[capture]} for ${TAKES[lost.role]}.`, `${back}.`);
    if (gain < 0 || capture === 'pawn') return say(`${back}.`);
    return say(capture === lost.role ? `${back}, so the ${capture}s are traded.` : `${back}: a ${capture} for a ${lost.role}.`);
  }
  if (capture) {
    const what = `the ${capture} on ${to}`;
    const takes = `Takes ${what}${withCheck}.`;
    if (facts.gain > 0) {
      const paid = VALUE[capture] - facts.gain;
      const also = stays && direct.length ? ` It also attacks ${list(direct.map(at))}.` : '';
      const wins =
        paid <= 0 ? `Wins ${what}${withCheck}.${also}`
        : paid === VALUE[piece] ? `Wins ${what} for a ${piece}.`
        : `Comes out ahead in the trade on ${to}.`;
      // Something of the same worth was taken just before.
      return gain > 0 ? say(wins, takes) : say(takes);
    }
    if (facts.gain < 0) return say(`Gives up the ${piece} for ${what}${withCheck}.`);
    if (capture === piece) return say(`Trades ${piece}s on ${to}${withCheck}.`);
    return say(VALUE[capture] === VALUE[piece] ? `Trades the ${piece} for ${what}${withCheck}.` : `An even trade on ${to}.`);
  }

  if (facts.risky) return say(piece === 'king' ? null : `Offers the ${piece} on ${to}${check ? ', with check' : ''}.`);
  const king = next.board.kingOf(opposite(me))!;
  const checkers = next.kingAttackers(king, me, next.board.occupied);
  if (checkers.moreThanOne()) return say('A double check, so the king has to move.');
  if (check && !reach.has(king)) {
    const by = `the ${next.board.getRole(checkers.first()!)} on ${makeSquare(checkers.first()!)}`;
    return say(direct.length ? `A discovered check from ${by}, and it attacks ${list(direct.map(at))} at the same time.` : `A discovered check from ${by}.`);
  }
  if (check && direct.length) return say(`A fork: check, and it attacks ${list(direct.map(at))} at the same time.`);
  if (direct.length >= 2) return say(`A fork: it attacks ${list(direct.map(at))} at the same time.`);
  if (facts.threatensMate) return say(`Threatens checkmate with ${facts.threatensMate}.`);
  if (uncovered.length) return say(`${check ? 'Gives check and uncovers' : 'Uncovers'} an attack on ${list(uncovered.map(at))}.`);
  const line = stays ? lineUp(next, square) : null;
  if (line) return say(line);
  if (direct.length) return say(`Attacks ${list(direct.map(at))}.`);
  const pin = newPin(pos, next, parseSquare(facts.from)!, square);
  if (pin) return say(check ? null : pin);
  const still = new Set(loosePieces(next, me).map((p) => p.square));
  const rescued = loosePieces(pos, me)
    .filter((p) => p.gain >= 2)
    .find((p) => (p.square === facts.from ? facts.risky === 0 : !still.has(p.square)));
  if (rescued) return say(`Saves ${at(rescued)}, which was in danger.`);
  if (facts.castles) return say('Brings the king to safety and the rook into play.');
  if (check) return say('Gives check.');
  // It looks at a piece of its own kind that may take it, or be taken.
  if (price === 0 && piece !== 'pawn' && [...reach.intersect(next.board.pieces(opposite(me), piece))].some((s) => exchange(next, s, me) === 0))
    return say(`Offers to trade ${piece}s.`);
  return say(null);
}

/** One plain sentence on what a move does by force, or null when nothing concrete stands out. */
export function describeMove(fen: string, uci: string, previous?: Previous): string | null {
  const told = tell(fen, uci, previous);
  return told && join(told.text, told.cost);
}

/** What a quiet move is for: the opening rules of thumb, a pawn attacked or protected, a passed pawn, an open file. */
export function describePlan(fen: string, uci: string): string | null {
  const pos = positionFromFen(fen);
  const facts = moveFacts(pos, uci);
  if (!facts) return null;
  const move = legalMove(pos, uci) as NormalMove;
  const me = pos.turn;
  const { from, to, piece } = facts;
  const home = me === 'white' ? '1' : '8';
  const next = pos.clone();
  next.play(move);
  const still = new Set(loosePieces(next, me).map((p) => p.square));
  const guarded = facts.risky ? undefined : loosePieces(pos, me).find((p) => p.square !== from && !still.has(p.square));
  const attacked = facts.risky || facts.price === 0 ? undefined : facts.attacks[0];
  const aim = attacked ? `attacks ${at(attacked)}` : guarded ? `protects ${at(guarded)}` : null;
  if (pos.fullmoves <= 12) {
    if ((piece === 'knight' || piece === 'bishop') && from[1] === home && to[1] !== home)
      return `Brings the ${piece} into the game${aim ? ` and ${aim}` : ''}.`;
    if (piece === 'pawn' && ['d4', 'e4', 'd5', 'e5'].includes(to)) return `Takes space in the centre${aim ? ` and ${aim}` : ''}.`;
  }
  if (aim) return `${aim[0]!.toUpperCase()}${aim.slice(1)}.`;
  const pawns = (color: Color, files: number[]) =>
    [...pos.board.pieces(color, 'pawn')].filter((square) => files.includes(square & 7));
  const file = move.to & 7;
  if (piece === 'pawn') {
    const ahead = pawns(opposite(me), [file - 1, file, file + 1]).some((square) =>
      me === 'white' ? square >> 3 > move.to >> 3 : square >> 3 < move.to >> 3,
    );
    if (!ahead && (move.from & 7) === file) return 'Pushes a passed pawn: no enemy pawn can stop it any more.';
  }
  if (piece === 'rook' && (move.from & 7) !== file && !pawns('white', [file]).length && !pawns('black', [file]).length)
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
const PIECE = 2;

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

/** How far ahead a promise about material may look. */
const AHEAD = 8;

/** What a move does together with the line that follows it. `wins` is what it keeps in the end, in points. */
function follow(fen: string, line: readonly string[], previous: Previous): { text: string | null; wins: number } {
  const told = line[0] ? tell(fen, line[0], previous) : null;
  if (!told) return { text: null, wins: 0 };
  if (line.length < 2) return { text: join(told.text, told.cost), wins: told.cost ? 0 : /checkmate/.test(told.text ?? '') ? MATED : told.gain };
  const lost = takenBy(previous);
  const mate = mateAfter(fen, line);
  const quiet = (text: string | null) => (text === 'Gives check.' ? null : text);
  if (mate !== null) {
    const moves = Math.ceil(mate / 2);
    // The other side mates: nothing it won on the way counts.
    if (mate % 2 === 0) return { text: told.plain ?? told.text, wins: -MATED };
    return { text: join(quiet(told.plain ?? told.text), moves === 2 ? 'Checkmate follows on the next move.' : `Checkmate follows in ${moves} moves.`), wins: MATED };
  }
  const swing = Math.min(materialSwing(fen, line.slice(0, AHEAD)), materialSwing(fen, line)) - (lost ? VALUE[lost.role] : 0);
  if (told.plain) {
    // The sentence says what is won at once, and what is attacked next. Much more than that is worth a mention.
    const text = swing <= 0 ? told.plain : told.text;
    return { text: swing >= told.gain + 3 && !text?.includes('It also attacks') ? join(text, 'More falls within a few moves.') : text, wins: swing };
  }
  if (swing < 2) return { text: told.text, wins: swing };
  const wins = `wins material worth ${WORTH.find(([points]) => swing >= points)![1]} within a few moves.`;
  return { text: told.text === 'Gives check.' ? `The check ${wins}` : join(told.text, `It ${wins}`), wins: swing };
}

/** After how many moves of a line it is checkmate, or null when it does not come to that. */
function mateAfter(fen: string, line: readonly string[]): number | null {
  const pos = positionFromFen(fen);
  for (const [i, uci] of line.entries()) {
    const move = legalMove(pos, uci);
    if (!move) return null;
    pos.play(move);
    if (i === line.length - 1 && pos.isCheckmate()) return i + 1;
  }
  return null;
}

/**
 * The sentence for the first move of a line. A capture only "wins" something when the line keeps
 * it, otherwise it just takes. What the line wins later on is said as well.
 */
export const describeLine = (fen: string, line: readonly string[], previous?: Previous): string | null => follow(fen, line, previous).text;

const STATES_A_WIN = /^(Wins|Turns|Comes out)|comes out ahead/;
const PRESSES = /^(Attacks|A fork|A skewer|A discovered|A double|Threatens|Uncovers|Gives check and|Pins)/;

/** What an answer to a move wins, which is why that move was wrong. Null when it wins nothing by force. */
export function describeAnswer(fen: string, line: readonly string[], previous?: Previous): string | null {
  const { text, wins } = follow(fen, line, previous);
  return wins >= 2 || (wins >= 1 && STATES_A_WIN.test(text ?? '')) ? text : null;
}

/** The same, or else what the answer threatens. Null when it is only a good move. */
export const describeTrouble = (fen: string, line: readonly string[], previous?: Previous): string | null => {
  const text = describeAnswer(fen, line, previous) ?? describeLine(fen, line, previous);
  return text && (PRESSES.test(text) || describeAnswer(fen, line, previous)) ? text : null;
};

/** What a line wins, when its first move already shows it and it is at least a piece. */
export function clearWin(fen: string, line: readonly string[], previous?: Previous): string | null {
  const { text, wins } = follow(fen, line, previous);
  return wins >= VALUE.knight && wins < MATED && (STATES_A_WIN.test(text ?? '') || /^(A fork|A skewer|The check wins)/.test(text ?? '')) ? text : null;
}

/** What a line keeps in the end, in points. What the move before had taken is not a win yet. */
export const keeps = (fen: string, line: readonly string[], previous?: Previous): number => follow(fen, line, previous).wins;

/** The same, falling back on what the move is for when nothing happens by force. */
export const describe = (fen: string, line: readonly string[], previous?: Previous): string | null =>
  describeLine(fen, line, previous) ?? (line[0] ? describePlan(fen, line[0]) : null);
