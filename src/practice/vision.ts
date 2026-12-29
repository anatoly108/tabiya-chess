// Seeing the board: short rounds with one question about a position. Everything is worked out from
// the rules, so every answer is exact.
import { attacks } from 'chessops/attacks';
import { Chess, type Position } from 'chessops/chess';
import { emptySetup } from 'chessops/setup';
import { SquareSet } from 'chessops/squareSet';
import { isNormal, type NormalMove, type Role, type Square } from 'chessops/types';
import { makeSquare, makeUci, parseSquare } from 'chessops/util';
import { fenOf, legalMove, legalMoves, opposite, positionFromFen, turnOf, type Color } from '../chess/core.ts';
import { fenAt, lastMoveAt, type GameLine } from '../chess/game.ts';
import { mateMoves, moveFacts, passMove } from '../chess/tactics.ts';
import { MATED, VALUE, afterChecks, bestTake, exchange, priceOf, settled, takesOn, tradeOn, wonBy, worthOf } from '../chess/trades.ts';
import { all, cheapest, fightFor, heldBack, looking, piece, rightWay, start, throughTrade, trap, waysOn, whyNot, withTrade } from '../look/pictures.ts';
import { times } from '../words.ts';
import type { Said } from '../ui/MoveName.tsx';

export type DrillId = 'free' | 'bait' | 'danger' | 'safe' | 'checks' | 'knight' | 'square';
export type Drill = { id: DrillId; name: string; /** One line for the list. */ about: string; /** What to do, unless it depends on the position. */ task?: string };

export const DRILLS: Drill[] = [
  { id: 'free', name: 'What can I take?', about: 'Find every piece of theirs that you can win.', task: 'Click every piece of theirs that you can take and come out ahead.' },
  { id: 'bait', name: 'Take it or leave it?', about: 'It looks free. But what do they answer?' },
  { id: 'danger', name: 'What is in danger?', about: 'They just moved. Which of your pieces can they win?', task: 'Click every piece of yours that they can win.' },
  { id: 'safe', name: 'Is it safe there?', about: 'One move, one question: will the piece survive?' },
  { id: 'checks', name: 'Every check', about: 'Find all the moves that give check.', task: 'Play every move that gives check. The pieces go back by themselves.' },
  { id: 'knight', name: 'Knight routes', about: 'Bring the knight to a square, past everything that could take it.', task: 'Bring the knight to the marked square in as few moves as you can. Do not stop where it can be taken.' },
  { id: 'square', name: 'Name that square', about: 'Read e4 and see it at once. Thirty seconds.' },
];
export const ROUNDS = 10;

/** A game to take positions from. */
export type Source = {
  line: GameLine;
  side: Color;
  /** Where it can be looked up again. */
  game?: { id: string; opponent: string };
  /** What the engine thinks of every position, once the game has been analysed: its move, and how far ahead `side` is. */
  known?: { best: string | undefined; lead: number }[] | undefined;
};

type Place = { fen: string; side: Color; lead: { fen: string; uci: string } | null; /** The game it comes from, and what was played in it. */ from: { source: Source; ply: number } | null };
export type Round = Place &
  (
    | { kind: 'pick'; /** Whose pieces are asked for. */ whose: Color; answer: string[] }
    | { kind: 'judge'; uci: string; safe: boolean }
    | ({ kind: 'bait' } & Bait)
    | { kind: 'moves'; answer: string[] }
    | { kind: 'route'; target: string; shortest: string[] }
  );
export type Kind = Round['kind'];

export type Random = () => number;
export function shuffled<T>(items: readonly T[], random: Random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export const pieceOn = (fen: string, square: string) => positionFromFen(fen).board.get(parseSquare(square)!);

// ---- What can be won ---------------------------------------------------------------------------

/** The position with this side to move, or null when that cannot be. */
const toMove = (pos: Position, side: Color) => (pos.turn === side ? pos : passMove(pos));

/** The pieces of `color` that the other side can win right now, counting who can take on each square. */
export function winnable(pos: Position, color: Color): string[] | null {
  const view = toMove(pos, opposite(color));
  return view && [...view.board[color]].filter((square) => exchange(view, square, view.turn) > 0).map(makeSquare).sort();
}

/** What the best capture on a square comes to when both sides go on taking, anywhere on the board. */
function comesOut(pos: Position, square: Square): number {
  const values = takesOn(pos, square).map((take) => {
    const next = pos.clone();
    next.play(take.move);
    return mateMoves(next).length ? -MATED : afterChecks(pos, take);
  });
  return Math.max(-Infinity, ...values);
}

/**
 * Whether counting on the square gives the right answer. It does not when taking a free piece loses
 * the queen somewhere else, or when a protector has another job. Such a position is no use here.
 */
function clear(pos: Position, color: Color): boolean {
  const view = toMove(pos, opposite(color))!;
  return [...view.board[color]].every((square) => {
    const all = comesOut(view, square);
    return all === -Infinity || all > 0 === exchange(view, square, view.turn) > 0;
  });
}

/** The pieces of `color` that the other side could take now, but only at a loss. The most valuable come first. */
export function attacked(fen: string, color: Color): string[] {
  const view = toMove(positionFromFen(fen), opposite(color));
  if (!view) return [];
  const worth = (square: Square) => VALUE[view.board.getRole(square)!];
  return [...view.board[color]]
    .filter((square) => view.board.getRole(square) !== 'king' && looking(view, square, view.turn).nonEmpty() && !exchange(view, square, view.turn))
    .sort((a, b) => worth(b) - worth(a))
    .map(makeSquare);
}

/** The cheapest piece is the one to think of first, so there has to be a word about it when another one is right. */
const notWith = (pos: Position, first: ReturnType<typeof waysOn>[number], user: Color): Said => [' ', ...start(whyNot(pos, first, user).said)];

/** Why a piece can be won, or why it cannot, for the player of `user`. The captures can be played through. */
export function reason(fen: string, name: string, user: Color): Said {
  const pos = positionFromFen(fen);
  const square = parseSquare(name)!;
  const view = toMove(pos, opposite(pos.board.getColor(square)!));
  const ways = view && exchange(view, square, view.turn) > 0 ? waysOn(view, square) : [];
  const [first] = ways;
  const best = rightWay(ways);
  if (!view || !first || !best || best === first) return withTrade(why(pos, square, user), pos, square);
  return withTrade([...why(pos, square, user, best.take.move.from), ...notWith(view, first, user)], pos, square, best.take.move);
}

/** Why a piece looks free, and what comes of taking it. */
export function takeOrLeave({ fen, side, square: name, free, line }: { fen: string; side: Color } & Bait): Said[] {
  const pos = positionFromFen(fen);
  const square = parseSquare(name)!;
  if (!free) return [why(pos, square, side), trap(pos, square, side)!.said];
  const ways = waysOn(pos, square);
  const best = ways.find(({ facts }) => facts.uci === line[0])!;
  const worse = ways[0]!.comes < best.comes ? notWith(pos, ways[0]!, side) : [];
  const by: Said = ways.length > 1 ? [' Take it with ', { fen, uci: line[0]!, kind: 'best' }, '.', ...worse] : [];
  return [[...why(pos, square, side, best.take.move.from), ...by, ' ', { text: 'Play it', fen, line, kind: 'best', answers: 'threat' }]];
}

/** `from` is the piece that takes, when it is not the cheapest one. */
function why(pos: Position, square: Square, user: Color, from?: Square): Said {
  const { color, role } = pos.board.get(square)!;
  const enemy = opposite(color);
  const [owner, taker] = color === user ? ['your', 'the'] : ['the', 'your'];
  const it = piece(pos, square, owner);
  const lookers = [...looking(pos, square, enemy)];
  if (!lookers.length) return color === user ? ['Nothing attacks ', it, '.'] : ['Nothing of yours attacks ', it, '.'];
  const { attackers, guards, held, kingOnly, sides, gain } = fightFor(pos, square);
  if (!attackers.length)
    return start([
      ...all(lookers.map((from) => piece(pos, from, taker))), lookers.length > 1 ? ' look at ' : ' looks at ', it, ', but cannot take it',
      held.length === lookers.length ? `: ${held.length > 1 ? 'they are' : 'it is'} pinned to the king.` : '.',
    ]);
  const first = from ?? cheapest(pos, attackers);
  const by = piece(pos, first, taker);
  const pinned = held.find((from) => pos.board.getColor(from) === color);
  const but: Said = pinned === undefined ? [] : [' ', ...heldBack(pos, pinned, square, owner)];
  if (!gain) {
    const price = priceOf(toMove(pos, enemy) ?? pos, square, enemy);
    return start([it, ' is protected by ', ...all(guards.map((from) => piece(pos, from))), price === 0 ? '. Taking it would be an even trade.' : '. Taking it would cost more than it gives.']);
  }
  if (kingOnly) return ['Only ', piece(pos, pos.board.kingOf(color)!, owner), ' protects ', it, ', and a king may not step into check. ', ...start([by, ' can take it.'])];
  if (!guards.length) return [...(pinned === undefined ? ['Nothing protects ', it, ', and '] : [...start([it]), ' is not protected, and ']), by, ' can take it.', ...but];
  if (VALUE[pos.board.getRole(first)!] < VALUE[role]) return start([it, ' is protected, but ', by, ' is worth less.']);
  if (sides.against > sides.for) return [...start([it]), ` is attacked ${times(sides.against)} and protected only ${times(sides.for)}. `, ...start([by, ' starts the trade.']), ...but];
  return start([it, ' is protected by ', piece(pos, cheapest(pos, guards), owner), ', which would be lost when it takes back. ', ...start([by, ' starts the trade.'])]);
}

// ---- Dealing the rounds ------------------------------------------------------------------------

type Spot = { source: Source; ply: number };
/** Positions of one game that are closer than this look too much alike. */
const APART = 6;

const place = ({ source, ply }: Spot): Place => ({ fen: fenAt(source.line, ply), side: source.side, lead: lastMoveAt(source.line, ply), from: { source, ply } });

/** Where the user is to move and has a choice, in any order. Famous games only fill up what the user's own leave open. */
function spots(sources: readonly Source[], random: Random): Spot[] {
  const all = shuffled(
    sources.flatMap((source) => source.line.plies.flatMap((_, ply) => (ply > 5 && turnOf(fenAt(source.line, ply)) === source.side ? [{ source, ply }] : []))),
    random,
  );
  return [...all.filter(({ source }) => source.game), ...all.filter(({ source }) => !source.game)];
}

/** How many pieces there are to find in each of the rounds. Every now and then there are none. */
const COUNTS = [1, 1, 1, 0, 2, 1, 0, 1, 2, 1];
/** One answer in every other round, and the other one in between. */
const HALF = Array.from({ length: ROUNDS }, (_, i) => i % 2 === 0);
/** Rounds of a series that may be about something missed in a game. */
const MISSED = 5;

type Found<T> = {
  like: T;
  round: Round;
  /** The user got this wrong in the game. */
  missed?: boolean;
  /** No engine has looked at the position yet, so it comes after the others. */
  doubt?: boolean;
  /** A closer look, for the ones that are about to be dealt: is there a clean answer? */
  sure?: () => boolean;
};

/**
 * Deals rounds out of games. `wanted` says for each round what it should be like, and `read` what
 * a position has to offer, or null when it is no use. What went wrong in a game comes up first.
 * `lookAt` is how many positions there is time for.
 */
function dealFrom<T>(sources: readonly Source[], random: Random, wanted: readonly T[], read: (spot: Spot) => Found<T> | null, lookAt = 500): Round[] {
  const open = shuffled(wanted, random);
  const rounds: (Round | undefined)[] = open.map(() => undefined);
  const used: Spot[] = [];
  const all = spots(sources, random).slice(0, lookAt).flatMap((spot) => {
    const found = read(spot);
    return found ? [{ ...found, spot }] : [];
  });
  const answers = new Map<Found<T>, boolean>();
  const sure = (item: Found<T>) => {
    if (!answers.has(item)) answers.set(item, item.sure?.() ?? true);
    return answers.get(item)!;
  };
  const fill = (items: typeof all, most: number, fits: (like: T, wish: T) => boolean) => {
    let left = most;
    for (const item of items) {
      const { spot, like, round } = item;
      const slot = open.findIndex((wish, i) => !rounds[i] && fits(like, wish));
      if (slot < 0 || left === 0 || used.some((other) => other.source === spot.source && Math.abs(other.ply - spot.ply) < APART)) continue;
      if (!sure(item)) continue;
      rounds[slot] = round;
      used.push(spot);
      left--;
    }
  };
  const known = all.filter(({ doubt }) => !doubt);
  fill(known.filter(({ missed }) => missed), MISSED, (like, wish) => like === wish);
  fill(known, wanted.length, (like, wish) => like === wish);
  fill(all, wanted.length, (like, wish) => like === wish);
  // Too few games to choose from: whatever there is will do.
  fill(all, wanted.length, () => true);
  return rounds.flatMap((round) => round ?? []);
}

const played = ({ source, ply }: Spot): string | undefined => source.line.plies[ply]?.uci;
/** Which of these squares the next move of the game takes something on. */
const takenNext = ({ source, ply }: Spot, squares: string[]): string | undefined => {
  const next = source.line.plies[ply + 1];
  return next?.san.includes('x') ? squares.find((square) => square === next.uci.slice(2, 4)) : undefined;
};

/** How a move compares with the best thing there is to take. */
function against(pos: Position, uci: string): 'mate' | 'better' | 'as good' | 'less' {
  const { mate, net } = moveFacts(pos, uci)!;
  const best = bestTake(pos)?.gain ?? 0;
  return mate ? 'mate' : net > best ? 'better' : net === best ? 'as good' : 'less';
}

/** Whether something is won by taking on a square with this move. It can be the wrong piece to do it with. */
const wins = (pos: Position, square: string, uci: string) => rightWay(waysOn(pos, parseSquare(square)!).filter(({ facts }) => facts.uci.slice(0, 4) === uci.slice(0, 4))) !== undefined;

const pickRound = (spot: Spot, whose: 'mine' | 'theirs'): Found<number> | null => {
  const at = place(spot);
  const pos = positionFromFen(at.fen);
  // In check there is something else to do, and a pawn taken in passing stands on another square.
  if (pos.isCheck() || pos.epSquare !== undefined) return null;
  const color = whose === 'mine' ? at.side : opposite(at.side);
  const answer = winnable(pos, color);
  if (!answer || answer.length > 3) return null;
  const move = played(spot);
  const took = answer.find((square) => square === move?.slice(2, 4));
  // Theirs: it was there to be taken. Yours: they took it on the next move.
  const missed = answer.length > 0 && (whose === 'mine' ? !!takenNext(spot, answer) : !!move && (took ? !wins(pos, took, move) : against(pos, move) === 'less'));
  return { like: Math.min(2, answer.length), round: { ...at, kind: 'pick', whose: color, answer }, missed, sure: () => clear(pos, color) };
};

/** Whether a quiet move of a piece to a square that somebody looks at is safe. Null for any other move. */
function safety(pos: Position, uci: string): boolean | null {
  const move = legalMove(pos, uci)!;
  if (!isNormal(move) || move.promotion || pos.board.has(move.to)) return null;
  const role = pos.board.getRole(move.from)!;
  if (role === 'king' || role === 'pawn') return null;
  const next = pos.clone();
  next.play(move);
  // A check has to be answered first, which is another question.
  if (next.isCheck() || looking(next, move.to, next.turn).isEmpty()) return null;
  const lost = exchange(next, move.to, next.turn) > 0;
  // A move that lets something else happen would teach the wrong thing, whatever the answer.
  if (mateMoves(next).length || (!lost && bestTake(next))) return null;
  return lost === comesOut(next, move.to) > 0 ? !lost : null;
}

/** A piece that looks free when the captures on its square are counted. */
export type Bait = {
  square: string;
  free: boolean;
  /** Taking it, and what they answer. */
  line: string[];
};

/** Whether the side to move can do something else than take on this square and come out at least this well. */
function hasBetter(pos: Position, but: Square, least: number): boolean {
  return legalMoves(pos).some(({ uci }) => {
    const move = legalMove(pos, uci)!;
    if (!isNormal(move) || move.to === but) return false;
    const next = pos.clone();
    next.play(move);
    return worthOf(pos, move) - settled(next) >= least && !mateMoves(next).length;
  });
}

/**
 * A piece of theirs that can be won on its own square, and whether it is worth taking. Null when
 * there is none, or when the answer is open to doubt. `best` is the engine's move, if it is known.
 * `sure` takes longer: there has to be something better than falling for it.
 */
export function baitIn(fen: string, best?: string): (Bait & { sure: () => boolean }) | null {
  const pos = positionFromFen(fen);
  // With a checkmate to play, nothing else is the right answer.
  if (pos.isCheck() || mateMoves(pos).length) return null;
  const wins = (square: Square) => exchange(pos, square, pos.turn);
  const looksFree = [...pos.board[opposite(pos.turn)]].filter((square) => pos.board.getRole(square) !== 'king' && wins(square) > 0).sort((a, b) => wins(b) - wins(a));
  for (const square of looksFree) {
    const name = makeSquare(square);
    const caught = best?.slice(2, 4) === name ? null : trap(pos, square, pos.turn);
    if (caught && caught.line.length > 1 && caught.comes <= -2) return { square: name, free: false, line: caught.line, sure: () => hasBetter(pos, square, caught.comes + 2) };
  }
  const most = bestTake(pos)?.gain ?? 0;
  const prize = looksFree.find((square) => (best ? best.slice(2, 4) === makeSquare(square) : comesOut(pos, square) >= Math.max(most, wins(square))));
  if (prize === undefined) return null;
  const first = best ? (legalMove(pos, best) as NormalMove) : takesOn(pos, prize).reduce((a, b) => (afterChecks(pos, b) > afterChecks(pos, a) ? b : a)).move;
  const line = throughTrade(pos, [first]);
  // The engine may take it for another reason than what is won there.
  return wonBy(pos, tradeOn(pos, prize, first).map(makeUci)) > 0 && wonBy(pos, line) > 0 ? { square: makeSquare(prize), free: true, line, sure: () => true } : null;
}

/** So far behind that it makes no difference what else is lost. */
const HOPELESS = -5;
/** Less than this was lost with a move, in pawns, so it was no trap whatever the count says. */
const FELL_FOR_IT = 1.5;

function baitRound(spot: Spot): Found<boolean> | null {
  const at = place(spot);
  const known = spot.source.known?.[spot.ply];
  const found = baitIn(at.fen, known?.best);
  if (!found || (!found.free && known && known.lead < HOPELESS)) return null;
  const { sure, ...bait } = found;
  const took = played(spot)?.slice(2, 4) === bait.square;
  const after = spot.source.known?.[spot.ply + 1];
  if (took && !bait.free && known && after && known.lead - after.lead < FELL_FOR_IT) return null;
  return { like: bait.free, round: { ...at, kind: 'bait', ...bait }, missed: took !== bait.free, doubt: bait.free && !known, sure };
}

function judgeRound(spot: Spot, random: Random, safe: boolean): Found<boolean> | null {
  const at = place(spot);
  const pos = positionFromFen(at.fen);
  if (pos.isCheck()) return null;
  // What was played in the game says more than a move nobody thought of.
  const real = played(spot);
  const own = real ? safety(pos, real) : null;
  if (real && own !== null) return { like: own, round: { ...at, kind: 'judge', uci: real, safe: own }, missed: !own };
  const uci = shuffled(legalMoves(pos), random).find((move) => safety(pos, move.uci) === safe)?.uci;
  return uci ? { like: safe, round: { ...at, kind: 'judge', uci, safe } } : null;
}

/** What became of it in the game the position comes from. */
export function inTheGame(round: Round): Said | null {
  if (!round.from) return null;
  const move = played(round.from);
  if (!move || !round.from.source.game) return null;
  const it: Said = ['In the game you played ', { fen: round.fen, uci: move, kind: 'idea' }];
  if (round.kind === 'bait') return move.slice(2, 4) === round.square ? [...it, ', and took it.'] : [...it, ', and left it there.'];
  const one = round.kind === 'pick' && round.answer.length === 1;
  if (round.kind === 'judge') return move === round.uci ? ['You played it in the game.'] : null;
  if (round.kind !== 'pick' || !round.answer.length) return null;
  if (round.whose !== round.side) {
    const pos = positionFromFen(round.fen);
    const took = round.answer.find((square) => square === move.slice(2, 4));
    if (took) return [...it, wins(pos, took, move) ? ', so you saw it.' : ', which takes it with the wrong piece.'];
    const how = against(pos, move);
    return [...it, how === 'mate' ? ', which is checkmate.' : how === 'better' ? ', which wins even more.' : how === 'as good' ? ', which is just as good.' : `, and left ${one ? 'it' : 'them'} there.`];
  }
  return takenNext(round.from, round.answer) ? [...it, `, and they took ${one ? 'it' : 'one of them'}.`] : null;
}

/** Every move that gives check. None when a pawn is about to promote: one move of the hand would be four answers. */
function checksIn(pos: Position): string[] {
  const moves = legalMoves(pos);
  return moves.some(({ uci }) => uci.length > 4) ? [] : moves.filter(({ san }) => /[+#]$/.test(san)).map(({ uci }) => uci);
}

export function deal(id: Exclude<DrillId, 'square'>, sources: readonly Source[], random: Random): Round[] {
  switch (id) {
    case 'free':
      return dealFrom(sources, random, COUNTS, (spot) => pickRound(spot, 'theirs'));
    case 'bait':
      return dealFrom(sources, random, HALF, baitRound);
    case 'danger':
      return dealFrom(sources, random, COUNTS, (spot) => pickRound(spot, 'mine'));
    case 'safe':
      return dealFrom(sources, random, HALF, (spot) => judgeRound(spot, random, random() < 0.5), 200);
    case 'checks':
      return dealFrom(sources, random, [1, 1, 2, 2, 2, 3, 3, 3, 4, 4], (spot) => {
        const at = place(spot);
        const answer = checksIn(positionFromFen(at.fen));
        return answer.length > 0 && answer.length <= 5 ? { like: Math.min(4, answer.length), round: { ...at, kind: 'moves', answer } } : null;
      });
    case 'knight':
      return Array.from({ length: ROUNDS }, (_, i) => route(i < 3 ? 2 : i < 7 ? 3 : 4, random));
  }
}

// ---- The knight's way ------------------------------------------------------------------------------

/** The pieces of Black that could take something on this square. */
export const covers = (fen: string, name: string): string[] => {
  const pos = positionFromFen(fen);
  const square = parseSquare(name)!;
  return [...looking(pos, square, 'black', pos.board.occupied.with(square))].map(makeSquare);
};

/** The moves of a route, each with the position it is played in. */
export function stepsOf(fen: string, route: string[]): { fen: string; uci: string }[] {
  let at = fen;
  return route.map((uci) => {
    const step = { fen: at, uci };
    at = hop(at, uci) ?? at;
    return step;
  });
}

const knightMoves = (square: Square) => attacks({ role: 'knight', color: 'white' }, square, SquareSet.empty());
/** Whether Black could take something on this square. */
export const covered = (pos: Position, square: Square) => looking(pos, square, 'black', pos.board.occupied.with(square)).nonEmpty();

/** The position after a knight's move, with White to move again. Null when it gives check, which Black would have to answer. */
export function hop(fen: string, uci: string): string | null {
  const pos = positionFromFen(fen);
  pos.play(legalMove(pos, uci)!);
  if (pos.isCheck()) return null;
  const setup = pos.toSetup();
  setup.turn = 'white';
  setup.epSquare = undefined;
  return fenOf(Chess.fromSetup(setup).unwrap());
}

/** The shortest safe way for the knight, or null when there is none within `limit` moves. */
export function shortestRoute(fen: string, from: Square, target: Square, limit: number): string[] | null {
  let ways = [{ fen, at: from, path: [] as string[] }];
  // Taking a piece changes what is safe, so the same square counts once for every set of pieces.
  const seen = new Set([fen]);
  for (let step = 0; step < limit; step++) {
    const next: typeof ways = [];
    for (const way of ways)
      for (const to of knightMoves(way.at)) {
        const pos = positionFromFen(way.fen);
        const there = pos.board.get(to);
        if (there?.color === 'white' || there?.role === 'king' || covered(pos, to)) continue;
        const uci = makeSquare(way.at) + makeSquare(to);
        const after = legalMove(pos, uci) && hop(way.fen, uci);
        if (!after || seen.has(boardOf(after))) continue;
        seen.add(boardOf(after));
        const path = [...way.path, uci];
        if (to === target) return path;
        next.push({ fen: after, at: to, path });
      }
    ways = next;
  }
  return null;
}
const boardOf = (fen: string) => fen.split(' ')[0]!;

const GUARDS: Role[] = ['pawn', 'pawn', 'bishop', 'rook', 'knight', 'pawn'];

/** How many ways of exactly `moves` moves there are, stopping on these squares only. */
function countWays(from: Square, target: Square, moves: number, open: SquareSet): number {
  if (moves === 1) return knightMoves(from).has(target) ? 1 : 0;
  let ways = 0;
  for (const to of knightMoves(from).intersect(open)) ways += countWays(to, target, moves - 1, open);
  return ways;
}

/** A knight, a square to reach in `moves` moves, and Black pieces that close at least half of the ways there. */
export function route(moves: number, random: Random): Round {
  for (;;) {
    const setup = emptySetup();
    const { board } = setup;
    const free = shuffled([...SquareSet.full()], random);
    const put = (role: Role, color: Color, fits: (square: Square) => boolean = () => true) => {
      const square = free.find((s) => !board.has(s) && fits(s));
      if (square !== undefined) board.set(square, { role, color });
      return square;
    };
    // The kings only watch, from the edge.
    put('king', 'white', (s) => s < 8);
    put('king', 'black', (s) => s > 55);
    const guards = shuffled(GUARDS, random).slice(0, 3 + Math.floor(random() * 3));
    for (const role of guards) put(role, 'black', (s) => (role === 'pawn' ? s > 15 && s < 56 : true));
    const from = put('knight', 'white')!;
    const made = Chess.fromSetup(setup);
    if (made.isErr) continue;
    const start = made.unwrap();
    if (start.isCheck() || covered(start, from)) continue;
    const fen = fenOf(start);
    let open = SquareSet.empty();
    for (const square of start.board.white.complement()) if (!covered(start, square)) open = open.with(square);
    for (const target of free) {
      if (board.has(target) || !open.has(target)) continue;
      const least = plainDistance(from, target);
      if (least > moves || (least === moves && countWays(from, target, moves, open) * 2 > countWays(from, target, moves, SquareSet.full()))) continue;
      const shortest = shortestRoute(fen, from, target, moves);
      if (shortest?.length === moves) return { kind: 'route', fen, side: 'white', lead: null, from: null, target: makeSquare(target), shortest };
    }
  }
}

/** Moves a knight needs when nothing is in its way. */
export function plainDistance(from: Square, target: Square): number {
  let reached = SquareSet.fromSquare(from);
  for (let n = 0; ; n++) {
    if (reached.has(target)) return n;
    let next = reached;
    for (const square of reached) next = next.union(knightMoves(square));
    reached = next;
  }
}
