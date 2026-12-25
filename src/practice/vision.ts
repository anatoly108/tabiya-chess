// Seeing the board: short rounds with one question about a position. Everything is worked out from
// the rules, so every answer is exact.
import { attacks } from 'chessops/attacks';
import { Chess, type Position } from 'chessops/chess';
import { emptySetup } from 'chessops/setup';
import { SquareSet } from 'chessops/squareSet';
import { isNormal, type Role, type Square } from 'chessops/types';
import { makeSquare, parseSquare } from 'chessops/util';
import { fenOf, legalMove, legalMoves, opposite, positionFromFen, turnOf, type Color } from '../chess/core.ts';
import { fenAt, lastMoveAt, type GameLine } from '../chess/game.ts';
import { VALUE, loosePieces, moveFacts, passMove } from '../chess/tactics.ts';
import { all, looking, piece, start } from '../look/pictures.ts';
import type { Said } from '../ui/MoveName.tsx';

export type DrillId = 'free' | 'danger' | 'safe' | 'checks' | 'knight' | 'square';
export type Drill = { id: DrillId; name: string; /** One line for the list. */ about: string; /** What to do, above the board. */ task: string };

export const DRILLS: Drill[] = [
  { id: 'free', name: 'What can I take?', about: 'Find every piece of theirs that you can win.', task: 'Click every piece of theirs that you can take and come out ahead.' },
  { id: 'danger', name: 'What is in danger?', about: 'They just moved. Which of your pieces can they win?', task: 'Click every piece of yours that they can win.' },
  { id: 'safe', name: 'Is it safe there?', about: 'One move, one question: will the piece survive?', task: 'Would the piece be safe on that square?' },
  { id: 'checks', name: 'Every check', about: 'Find all the moves that give check.', task: 'Play every move that gives check. The pieces go back by themselves.' },
  { id: 'knight', name: 'Knight routes', about: 'Bring the knight to a square, past everything that could take it.', task: 'Bring the knight to the marked square in as few moves as you can. Do not stop where it can be taken.' },
  { id: 'square', name: 'Name that square', about: 'Read e4 and see it at once. Thirty seconds.', task: 'Click the square.' },
];
export const ROUNDS = 10;

/** A game to take positions from. */
export type Source = { line: GameLine; side: Color; /** Where it can be looked up again. */ game?: { id: string; opponent: string } };

type Place = { fen: string; side: Color; lead: { fen: string; uci: string } | null; /** The game it comes from, and what was played in it. */ from: { source: Source; ply: number } | null };
export type Round = Place &
  (
    | { kind: 'pick'; /** Whose pieces are asked for. */ whose: Color; answer: string[] }
    | { kind: 'judge'; uci: string; safe: boolean }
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

/** What the side to move wins by taking on a square, with legal moves only, and what it takes with. */
export function take(pos: Position, square: Square): { gain: number; by: Square | null } {
  const victim = pos.board.get(square);
  let best = { gain: 0, by: null as Square | null };
  if (!victim || victim.color === pos.turn || victim.role === 'king') return best;
  for (const from of looking(pos, square, pos.turn)) {
    if (!pos.dests(from).has(square)) continue;
    const next = pos.clone();
    const promotion: { promotion: Role } | object = pos.board.pawn.has(from) && (square < 8 || square > 55) ? { promotion: 'queen' as Role } : {};
    next.play({ from, to: square, ...promotion });
    const gain = VALUE[victim.role] - take(next, square).gain;
    if (gain > best.gain) best = { gain, by: from };
  }
  return best;
}

/** The position with this side to move, or null when that cannot be. */
const toMove = (pos: Position, side: Color) => (pos.turn === side ? pos : passMove(pos));

/** The pieces of `color` that the other side can win right now. */
export function winnable(pos: Position, color: Color): string[] | null {
  const view = toMove(pos, opposite(color));
  if (!view) return null;
  const found = [...pos.board[color]].filter((square) => take(view, square).gain > 0).map(makeSquare).sort();
  // The other ways of looking at the board count without pins. Where the two do not agree, there is nothing to learn.
  const loose = loosePieces(pos, color).map((p) => p.square).sort();
  return found.join() === loose.join() ? found : null;
}

/** The pieces of `color` that the other side could take now, but only at a loss. The most valuable come first. */
export function attacked(fen: string, color: Color): string[] {
  const view = toMove(positionFromFen(fen), opposite(color));
  if (!view) return [];
  const worth = (square: Square) => VALUE[view.board.getRole(square)!];
  return [...view.board[color]]
    .filter((square) => view.board.getRole(square) !== 'king' && looking(view, square, view.turn).nonEmpty() && !take(view, square).gain)
    .sort((a, b) => worth(b) - worth(a))
    .map(makeSquare);
}

/** Why a piece can be won, or why it cannot, for the player of `user`. */
export function reason(fen: string, name: string, user: Color): Said {
  const pos = positionFromFen(fen);
  const square = parseSquare(name)!;
  const { color, role } = pos.board.get(square)!;
  const enemy = opposite(color);
  const [owner, taker] = color === user ? ['your', 'the'] : ['the', 'your'];
  const it = piece(pos, square, owner);
  const attackers = [...looking(pos, square, enemy)];
  const defenders = [...looking(pos, square, color)];
  const view = toMove(pos, enemy);
  const won = view ? take(view, square) : { gain: 0, by: null };
  if (!attackers.length) return color === user ? ['Nothing attacks ', it, '.'] : ['Nothing of yours attacks ', it, '.'];
  if (won.by !== null) {
    const by = piece(pos, won.by, taker);
    if (!defenders.length) return ['Nothing protects ', it, ', and ', by, ' can take it.'];
    const cheap = VALUE[pos.board.getRole(won.by)!] < VALUE[role];
    if (cheap) return start([it, ' is protected, but ', by, ' is worth less.']);
    return start([it, ` is attacked ${times(attackers.length)} and protected ${attackers.length > defenders.length ? 'only ' : ''}${times(defenders.length)}. `, ...start([by, ' starts the trade.'])]);
  }
  const able = view !== null && attackers.some((from) => view.dests(from).has(square));
  if (!able) return start([...all(attackers.map((from) => piece(pos, from, taker))), attackers.length > 1 ? ' look at ' : ' looks at ', it, ', but cannot take it.']);
  const cheapest = Math.min(...attackers.filter((from) => view!.dests(from).has(square)).map((from) => VALUE[pos.board.getRole(from)!]));
  return start([it, ' is protected by ', ...all(defenders.map((from) => piece(pos, from))), cheapest === VALUE[role] ? '. Taking it would be an even trade.' : '. Taking it would cost more than it gives.']);
}
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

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
/** Rounds of a series that may be about something missed in a game. */
const MISSED = 5;

type Found<T> = { like: T; round: Round; /** The user got this wrong in the game. */ missed?: boolean };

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
  const fill = (items: typeof all, most: number, fits: (like: T, wish: T) => boolean) => {
    let left = most;
    for (const { spot, like, round } of items) {
      const slot = open.findIndex((wish, i) => !rounds[i] && fits(like, wish));
      if (slot < 0 || left === 0 || used.some((other) => other.source === spot.source && Math.abs(other.ply - spot.ply) < APART)) continue;
      rounds[slot] = round;
      used.push(spot);
      left--;
    }
  };
  fill(all.filter((f) => f.missed), MISSED, (like, wish) => like === wish);
  fill(all, wanted.length, (like, wish) => like === wish);
  // Too few games to choose from: whatever there is will do.
  fill(all, wanted.length, () => true);
  return rounds.flatMap((round) => round ?? []);
}

const played = ({ source, ply }: Spot): string | undefined => source.line.plies[ply]?.uci;

const pickRound = (spot: Spot, whose: 'mine' | 'theirs'): Found<number> | null => {
  const at = place(spot);
  const pos = positionFromFen(at.fen);
  // In check there is something else to do, and a pawn taken in passing stands on another square.
  if (pos.isCheck() || pos.epSquare !== undefined) return null;
  const color = whose === 'mine' ? at.side : opposite(at.side);
  const answer = winnable(pos, color);
  if (!answer || answer.length > 3) return null;
  const takes = (ply: number) => answer.includes(played({ ...spot, ply })?.slice(2, 4) ?? '');
  // Theirs: it was there to be taken. Yours: they took it on the next move.
  const missed = answer.length > 0 && (whose === 'theirs' ? !takes(spot.ply) : takes(spot.ply + 1));
  return { like: Math.min(2, answer.length), round: { ...at, kind: 'pick', whose: color, answer }, missed };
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
  const lost = take(next, move.to).gain > 0;
  return lost === !!moveFacts(pos, uci)?.risky ? !lost : null;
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
  if (round.kind === 'judge') return move === round.uci ? ['You played it in the game.'] : null;
  if (round.kind !== 'pick' || !round.answer.length) return null;
  const them = round.answer.length === 1 ? 'it' : 'one of them';
  if (round.whose !== round.side) return round.answer.includes(move.slice(2, 4)) ? [...it, ', so you saw it.'] : [...it, `, and left ${round.answer.length === 1 ? 'it' : 'them'} there.`];
  const reply = played({ ...round.from, ply: round.from.ply + 1 });
  return reply && round.answer.includes(reply.slice(2, 4)) ? [...it, `, and they took ${them}.`] : null;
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
    case 'danger':
      return dealFrom(sources, random, COUNTS, (spot) => pickRound(spot, 'mine'));
    case 'safe':
      return dealFrom(sources, random, Array.from({ length: ROUNDS }, (_, i) => i % 2 === 0), (spot) => judgeRound(spot, random, random() < 0.5), 200);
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
