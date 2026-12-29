// What a move does, in plain words. This gives a first explanation without any AI, and keeps the
// coach honest by handing it facts instead of asking it to read the board.
import { attacks } from 'chessops/attacks';
import type { Position } from 'chessops/chess';
import { isNormal, type NormalMove, type Role, type Square } from 'chessops/types';
import { makeSquare, parseSquare } from 'chessops/util';
import { legalMove, legalMoves, opposite, positionFromFen } from './core.ts';
import { at, describePlan, list, stopsMate } from './plans.ts';
import { PIECE, answerTo, loosePieces, materialSwing, moveFacts, passMove, type Previous } from './tactics.ts';
import { MATED, VALUE, afterTake, exchange, material, pinOn, settled, takesOn, worthOf } from './trades.ts';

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
  /** The same about a piece that can be taken, for when nothing comes back for it. */
  bare?: string;
};

const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(' ') || null;
/** That a move gives check needs no words when there is more to say about it. */
const quiet = (text: string | null) => (text === 'Gives check.' ? null : text);

/** Whether one of several pieces that are attacked at once is lost, whatever the side to move does about it. */
function oneFalls(pos: Position, attacked: readonly Square[]): boolean {
  return legalMoves(pos).every(({ uci }) => {
    const move = legalMove(pos, uci) as NormalMove;
    const next = pos.clone();
    next.play(move);
    return [move.to, ...attacked.filter((square) => square !== move.from)].some((square) => exchange(next, square, next.turn) > worthOf(pos, move));
  });
}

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
    if (behind !== undefined && hidden && VALUE[role] > VALUE[hidden] && hidden !== 'pawn' && (role === 'king' || VALUE[role] > VALUE[piece.role]) && exchange(pos, behind, piece.color, occupied.without(front)) >= 2 && oneFalls(pos, [front, behind]))
      return `A skewer: the ${role} on ${makeSquare(front)} has to move, and behind it stands the ${hidden} on ${makeSquare(behind)}.`;
  }
  return null;
}

/** Whether the other side would gain by taking a piece, with everything that follows from it. */
function inDanger(pos: Position, square: Square): boolean {
  const view = passMove(pos);
  return !view || takesOn(view, square).some((take) => afterTake(view, take) + settled(pos) > 0);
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
  const cost = !but || lasts ? null
    : but.mate ? `It allows checkmate with ${but.san}.`
    : but.takes ? `It leaves ${at(but.takes)} to be taken.`
    : `The pawn on ${but.crowns} is about to become a queen.`;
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
    if (facts.risky) return say(`${turns}, and it has to be taken.`);
    // As long as nobody takes it, it is worth all of this.
    return { ...say(`${turns}.`, `${turns}.`), gain: VALUE[facts.promotes] - VALUE.pawn + (capture ? VALUE[capture] : 0) - (lost ? VALUE[lost.role] : 0) };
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
    const what = `the ${capture} on ${facts.on}${facts.passing ? ' en passant' : ''}`;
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

  if (facts.risky && pos.isCheck() && piece !== 'king') return say(`Blocks the check, but the ${piece} on ${to} can be taken.`);
  // It looks at a piece of its own kind that may take it, or be taken.
  const trades = piece !== 'pawn' && [...reach.intersect(next.board.pieces(opposite(me), piece))].some((s) => exchange(next, s, me) === 0);
  if (facts.risky === VALUE.pawn && trades) return say(`Offers to trade ${piece}s, at the cost of a pawn.`);
  if (facts.risky)
    return piece === 'king' ? say(null) : {
      ...say(`Offers the ${piece} on ${to}${check ? ', with check' : ''}.`),
      ...(piece !== 'pawn' && { bare: `${check ? 'Gives check, but the' : 'The'} ${piece} on ${to} can be taken.` }),
    };
  const king = next.board.kingOf(opposite(me))!;
  const checkers = next.kingAttackers(king, me, next.board.occupied);
  if (checkers.moreThanOne()) return say('A double check, so the king has to move.');
  if (check && !reach.has(king)) {
    const by = `the ${next.board.getRole(checkers.first()!)} on ${makeSquare(checkers.first()!)}`;
    return say(direct.length ? `A discovered check from ${by}, and it attacks ${list(direct.map(at))} at the same time.` : `A discovered check from ${by}.`);
  }
  // Only one of them can be saved. When both can, it is just an attack.
  const fork = direct.length > (check ? 0 : 1) && oneFalls(next, direct.map((p) => parseSquare(p.square)!));
  if (check && direct.length) return say(fork ? `A fork: check, and it attacks ${list(direct.map(at))} at the same time.` : `Gives check and attacks ${list(direct.map(at))}.`);
  if (fork) return say(`A fork: it attacks ${list(direct.map(at))} at the same time.`);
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
    .find((p) => (p.square === facts.from ? facts.risky === 0 : !still.has(p.square)) && inDanger(pos, parseSquare(p.square)!));
  if (rescued) return say(rescued.square === facts.from ? `Brings the ${piece} to safety.` : `Saves ${at(rescued)}, which was in danger.`);
  if (facts.castles) return say('Brings the king to safety and the rook into play.');
  if (check) return say('Gives check.');
  return say(price === 0 && trades ? `Offers to trade ${piece}s.` : null);
}

/** Points in pieces a beginner knows. The material itself may be made up differently. */
const WORTH = [
  [9, 'a queen'],
  [5, 'a rook'],
  [3, 'a knight'],
  [2, 'two pawns'],
] as const;

/** How far ahead a promise about material may look. */
const AHEAD = 8;

/** How much more material the side to move has. */
function aheadIn(fen: string): number {
  const pos = positionFromFen(fen);
  return material(pos, pos.turn) - material(pos, opposite(pos.turn));
}

/**
 * Whether what a line wins is lost again, or paid for, after the end of it. The engine has looked
 * further, so its score has to show at least half of it, on top of what is `sure` anyway. Far ahead,
 * scores mean little.
 */
function willNotLast(fen: string, swing: number, lead: number | undefined, sure = 0): boolean {
  return lead !== undefined && lead < Math.min(sure ? 7 : 4, aheadIn(fen) + sure + (swing - sure) / 2);
}

const ON_TOP = ', with a pawn on top.';

/**
 * What a move does together with the line that follows it. `wins` is what it keeps in the end, in
 * points, and `by` what has to be won before everything that is said has come true. `lead` is how far
 * ahead the engine sees the side to move, in pawns, when it plays the line.
 */
function follow(fen: string, line: readonly string[], previous: Previous, lead?: number): { text: string | null; wins: number; by?: number } {
  const told = line[0] ? tell(fen, line[0], previous) : null;
  if (!told) return { text: null, wins: 0 };
  if (line.length < 2) return { text: join(told.text, told.cost), wins: told.cost ? 0 : /checkmate/.test(told.text ?? '') ? MATED : told.gain };
  const lost = takenBy(previous);
  const before = lost ? VALUE[lost.role] : 0;
  const mate = mateAfter(fen, line);
  if (mate !== null) {
    const moves = Math.ceil(mate / 2);
    // The other side mates: nothing it won on the way counts.
    if (mate % 2 === 0) return { text: told.plain ?? told.text, wins: -MATED };
    return { text: join(quiet(told.plain ?? told.text), moves === 2 ? 'Checkmate follows on the next move.' : `Checkmate follows in ${moves - 1} more moves.`), wins: MATED };
  }
  const whole = Math.min(materialSwing(fen, line.slice(0, AHEAD)), materialSwing(fen, line));
  const swing = whole - before;
  const doubtful = willNotLast(fen, whole, lead);
  if (told.plain) {
    // The sentence says what is won at once, and what is attacked next. Much more than that is worth a mention.
    const text = swing <= 0 ? told.plain : told.text;
    const more = swing >= told.gain + 3 && !doubtful && !willNotLast(fen, whole, lead, told.gain) && !text?.includes('It also attacks');
    return { text: more ? join(text, 'More falls within a few moves.') : text, wins: swing, by: before + told.gain + (more ? 3 : 0) };
  }
  // Nobody offers a piece without getting anything for it.
  if (told.bare && told.gain <= -PIECE && swing <= -PIECE && lead !== undefined && lead < aheadIn(fen) + told.gain + 1) return { text: told.bare, wins: swing };
  if (doubtful) return { text: told.text, wins: Math.min(0, swing) };
  // A piece that is given up and taken, and comes back.
  if (told.gain <= -PIECE && swing > -PIECE && swing < PIECE && line[1]?.slice(2, 4) === line[0]!.slice(2, 4))
    return { text: join(told.text, `The material comes back within a few moves${swing === 1 ? ON_TOP : '.'}`), wins: swing, by: whole };
  if (swing < PIECE) return { text: told.text, wins: swing, by: whole };
  const [points, worth] = WORTH.find(([least]) => swing >= least)!;
  const wins = `wins material worth ${worth} within a few moves.`;
  return { text: told.text === 'Gives check.' ? `The check ${wins}` : join(told.text, `It ${wins}`), wins: swing, by: before + points };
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
export const describeLine = (fen: string, line: readonly string[], previous?: Previous, lead?: number): string | null => follow(fen, line, previous, lead).text;

const STATES_A_WIN = /^(Wins|Turns|Comes out)|comes out ahead/;
const PRESSES = /^(Attacks|A fork|A skewer|A discovered|A double|Threatens|Uncovers|Gives check and|Pins)/;

/** What an answer to a move wins, which is why that move was wrong. Null when it wins nothing by force. */
export function describeAnswer(fen: string, line: readonly string[], previous?: Previous, lead?: number): string | null {
  const { text, wins } = follow(fen, line, previous, lead);
  return wins >= PIECE || (wins >= 1 && STATES_A_WIN.test(text ?? '')) ? text : null;
}

/** The same, or else what the answer threatens. Null when it is only a good move. */
export const describeTrouble = (fen: string, line: readonly string[], previous?: Previous, lead?: number): string | null => {
  const answer = describeAnswer(fen, line, previous, lead);
  if (answer) return answer;
  const { text, wins } = follow(fen, line, previous, lead);
  // A pawn is worth a word when the engine agrees that it stays won, and sees nothing worse coming.
  if (wins === 1 && lead !== undefined && lead <= aheadIn(fen) + 2.5) return text?.endsWith(ON_TOP) ? text : join(quiet(text), 'It wins a pawn within a few moves.');
  return text && PRESSES.test(text) ? text : null;
};

/** What a line wins, when its first move already shows it and it is at least a piece. */
export function clearWin(fen: string, line: readonly string[], previous?: Previous, lead?: number): string | null {
  const { text, wins } = follow(fen, line, previous, lead);
  return wins >= VALUE.knight && wins < MATED && (STATES_A_WIN.test(text ?? '') || /^(A fork|A skewer|The check wins)/.test(text ?? '')) ? text : null;
}

/** What a line keeps in the end, in points. What the move before had taken is not a win yet. */
export const keeps = (fen: string, line: readonly string[], previous?: Previous, lead?: number): number => follow(fen, line, previous, lead).wins;

/** How much a line has to have won, in points, when what is said about it has come true. */
export const comesTrue = (fen: string, line: readonly string[], previous?: Previous, lead?: number): number | undefined => follow(fen, line, previous, lead).by;

/** The same, falling back on what the move is for when nothing happens by force. */
export function describe(fen: string, line: readonly string[], previous?: Previous, lead?: number): string | null {
  if (!line[0]) return null;
  const { text, wins } = follow(fen, line, previous, lead);
  // Saving the king comes before everything but a win.
  const stops = wins < PIECE ? stopsMate(fen, line[0]) : null;
  return stops ? join(stops, quiet(text)) : (text ?? describePlan(fen, line[0]));
}
