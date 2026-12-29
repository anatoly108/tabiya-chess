// Ways to look at a position. Each one gives marks and arrows for the board, and the same in words.
import { attacks, between } from 'chessops/attacks';
import { castlingSide, type Position } from 'chessops/chess';
import { SquareSet } from 'chessops/squareSet';
import { isNormal, type Color, type NormalMove, type Square } from 'chessops/types';
import { makeSquare, makeUci, parseSquare, parseUci } from 'chessops/util';
import { COLOR_NAME, fenAfter, fenOf, legalMove, legalMoves, opposite, positionFromFen, turnOf } from '../chess/core.ts';
import { PIECE, answerTo, mateMoves, moveFacts, passMove, type Option } from '../chess/tactics.ts';
import { MATED, VALUE, afterTake, answered, checkAfter, exchange, exchangeLater, pinOn, settled, takers, takesOn, takingOn, tradeOn, wonBy, worthOf, type Pin, type Take } from '../chess/trades.ts';
import type { Shape } from '../ui/Board.tsx';
import type { LineRef, Said, SpotRef } from '../ui/MoveName.tsx';
import { times } from '../words.ts';

/** How a square is marked. `styles/board.css` has a look for each. */
export type Mark =
  | 'go' | 'risk' | 'win' | 'trade' | 'take'
  | 'danger' | 'chance' | 'bare'
  | 'mine1' | 'mine2' | 'mine3' | 'theirs1' | 'theirs2' | 'theirs3' | 'even'
  | 'out' | 'covered' | 'blocked' | 'goal' | 'spot';
/** The colour next to a line of text: a mark, or the arrow it explains. */
export type Tone = Mark | 'attack' | 'protect' | 'line' | 'mine' | 'theirs';
export type Row = { tone?: Tone; said: Said };
export type Picture = { title: Said | null; rows: Row[]; squares: Record<string, Mark>; shapes: Shape[] };

/** Whose eyes the board is seen with. Null when the user is neither of the players. */
export type Eyes = Color | null;

const whose = (color: Color, user: Eyes) => (user === null ? `${COLOR_NAME[color]}’s` : color === user ? 'your' : 'their');
const who = (color: Color, user: Eyes) => (user === null ? COLOR_NAME[color] : color === user ? 'you' : 'they');
const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);
const spot = (text: string, squares: Iterable<Square>, shapes?: Shape[]): SpotRef => ({
  text,
  squares: [...squares].map(makeSquare),
  ...(shapes?.length ? { shapes } : {}),
});
const squaresOf = (n: number) => (n === 1 ? '1 square' : `${n} squares`);

/** "the knight on c6", or "your knight on c6" when it matters whose it is. */
export const piece = (pos: Position, square: Square, owner = 'the', shapes?: Shape[]) =>
  spot(`${owner} ${pos.board.getRole(square)} on ${makeSquare(square)}`, [square], shapes);

/** "a, b and c". */
export const all = (items: SpotRef[]): Said =>
  items.flatMap((item, i) => [...(i === 0 ? [] : [i === items.length - 1 ? ' and ' : ', ']), item]);

/** With a capital letter at the beginning. */
export const start = ([first, ...rest]: Said): Said =>
  typeof first === 'string' ? [capital(first), ...rest] : first && 'text' in first ? [{ ...first, text: capital(first.text) }, ...rest] : [first!, ...rest];

const arrow = (from: Square, to: Square, kind: Shape['kind']): Shape => ({ from: makeSquare(from), to: makeSquare(to), kind });

/** The pieces of `by` that look at a square. */
export const looking = (pos: Position, square: Square, by: Color, occupied = pos.board.occupied) =>
  pos.kingAttackers(square, by, occupied).intersect(occupied);

const empty = (): Picture => ({ title: null, rows: [], squares: {}, shapes: [] });

// ---- One piece or square ---------------------------------------------------------------------

/** Who can take a piece and who can take back, with everybody who stands behind the others. */
export type Fight = {
  attackers: Square[];
  guards: Square[];
  /** They look at the square, but a pin holds them where they are. */
  held: Square[];
  /** Its own king stands next to it, but every way of taking it back would be into check. */
  kingOnly: boolean;
  /** How many can take part on each side, those behind the others included. */
  sides: { against: number; for: number };
  /** What taking it wins now. */
  gain: number;
};

export function fightFor(pos: Position, square: Square): Fight {
  const { color } = pos.board.get(square)!;
  const enemy = opposite(color);
  const { occupied } = pos.board;
  const checkers = pos.isCheck() ? looking(pos, pos.board.kingOf(pos.turn)!, opposite(pos.turn)) : SquareSet.empty();
  const attackers = takers(pos, square, enemy, occupied, checkers);
  // Who can take back depends on who takes: the attacker may have stood in the way, or have held a pin.
  const guards = attackers.length
    ? [...new Set(attackers.flatMap((by) => takers(pos, square, color, occupied.without(by).with(square), checkers)))]
    : takers(pos, square, color, occupied, checkers);
  const all = (side: Color, first: Square[]) => {
    let rest = occupied;
    let count = 0;
    for (let row = first; row.length; row = takers(pos, square, side, rest, checkers).filter((from) => pos.board.getRole(from) !== 'king')) {
      count += row.length;
      for (const from of row) rest = rest.without(from);
    }
    return count;
  };
  const held = [...looking(pos, square, enemy), ...looking(pos, square, color)].filter((from) => pos.board.getRole(from) !== 'king' && !attackers.includes(from) && !guards.includes(from) && pinOn(pos, from)?.king);
  const kingOnly = !guards.length && attackers.length > 0 && looking(pos, square, color).intersect(pos.board.king).nonEmpty();
  return { attackers, guards, held, kingOnly, sides: { against: all(enemy, attackers), for: all(color, guards) }, gain: exchange(pos, square, enemy) };
}

const worth = (pos: Position, square: Square) => VALUE[pos.board.getRole(square)!];
export const cheapest = (pos: Position, squares: Square[]) => squares.reduce((a, b) => (worth(pos, b) < worth(pos, a) ? b : a));

/** The captures on a square, to be played one after the other, beginning with `first` if that is known. */
function tradeLine(pos: Position, square: Square, first?: NormalMove): LineRef | null {
  const taker = opposite(pos.board.getColor(square)!);
  const view = pos.turn === taker ? pos : passMove(pos);
  const trade = view ? tradeOn(view, square, first) : [];
  return view && trade.length ? { text: 'Play it', fen: fenOf(view), line: trade.map(makeUci), kind: 'threat', answers: 'best' } : null;
}
/** The same at the end of what is said about the square. */
export const withTrade = (said: Said, pos: Position, square: Square, first?: NormalMove): Said => {
  const trade = tradeLine(pos, square, first);
  return trade ? [...said, ' ', trade] : said;
};

/** Why a piece can be won although something protects it. With a `snag` it only looks that way. */
function whyLost(pos: Position, square: Square, { attackers, guards, kingOnly, sides }: Fight, snag: boolean, by = cheapest(pos, attackers)): Said {
  if (kingOnly) return ['Only the king protects it, and a king may not step into check.'];
  if (!guards.length) return [snag ? 'It looks free to take.' : 'It can be taken for free.'];
  if (worth(pos, by) < worth(pos, square)) return ['It is protected, but ', piece(pos, by), ' is worth less.'];
  if (sides.against > sides.for) return [`It is attacked ${times(sides.against)} and protected only ${times(sides.for)}.`];
  return start([piece(pos, cheapest(pos, guards)), ' protects it, but would be lost when it takes back.']);
}

/** "The knight on f6 cannot take it: it is pinned to the king." */
export function heldBack(pos: Position, from: Square, square: Square, owner = 'the'): Said {
  const { by, behind } = pinOn(pos, from)!;
  const cannot = pos.board.getColor(from) === pos.board.getColor(square) ? 'protect it' : 'take it';
  return [...start([piece(pos, from, owner, [arrow(by, behind, 'idea')])]), ` cannot ${cannot}: it is pinned to the king.`];
}

const pinRow = (pos: Position, { by, behind, king }: Pin): Row => {
  const line = [arrow(by, behind, 'idea')];
  return king
    ? { tone: 'line', said: ['Pinned to the king by ', piece(pos, by, 'the', line), '.'] }
    : { tone: 'line', said: ['Pinned: when it moves, ', piece(pos, by, 'the', line), ' can take ', piece(pos, behind), '.'] };
};

type Where = { to: Square; mark: Mark; /** What is lost there or left behind. */ why?: 'lost' | 'mate' | 'dear' | Square; mates?: boolean };

/** What the other side wins by taking the pawn that has just gone two squares as if it had gone only one. */
function takenInPassing(pos: Position): number {
  if (pos.epSquare === undefined) return 0;
  const to = makeSquare(pos.epSquare);
  const takes = legalMoves(pos).filter(({ uci, san }) => uci.endsWith(to) && /^[a-h]x/.test(san));
  return Math.max(0, ...takes.map(({ uci }) => afterTake(pos, { move: legalMove(pos, uci) as NormalMove, worth: VALUE.pawn })));
}

/** Every square a piece can go to, and what comes of it. */
function ways(view: Position, square: Square): Where[] {
  const color = view.turn;
  const enemy = opposite(color);
  const name = makeSquare(square);
  const before = new Map([...view.board[color]].map((s) => [s, exchange(view, s, enemy)]));
  /** What the other side could take anyway. */
  const lost = passMove(view);
  const already = lost ? settled(lost) : 0;
  return legalMoves(view).flatMap(({ uci }): Where[] => {
    if (!uci.startsWith(name) || (uci.length === 5 && uci[4] !== 'q')) return [];
    const move = legalMove(view, uci)!;
    if (!isNormal(move)) return [];
    const next = view.clone();
    next.play(move);
    const { to } = move;
    if (next.isCheckmate()) return [{ to, mark: 'win', mates: true }];
    const takes = worthOf(view, move);
    const gain = takes - Math.max(exchange(next, to, enemy), takenInPassing(next));
    if (gain < 0) return [{ to, mark: 'risk', why: 'lost' }];
    if (mateMoves(next).length) return [{ to, mark: 'risk', why: 'mate' }];
    let left: { square: Square; cost: number } | null = null;
    for (const s of next.board[color]) {
      const cost = s === to || next.board.getRole(s) === 'king' ? 0 : exchange(next, s, enemy) - (before.get(s) ?? 0);
      if (cost > (left?.cost ?? 0)) left = { square: s, cost };
    }
    if (left && left.cost > gain) return [{ to, mark: 'risk', why: left.square }];
    const total = gain - (left?.cost ?? 0);
    // What it wins may be lost again somewhere else, more than one move later.
    if (total > 0 && afterTake(view, { move, worth: takes }) + already <= 0) return [{ to, mark: 'risk', why: 'dear' }];
    // What it takes for free and leaves to be taken elsewhere may come to the same, but it is no trade.
    return [{ to, mark: total > 0 ? 'win' : takes ? (gain > 0 ? 'take' : 'trade') : 'go' }];
  });
}

/**
 * A piece: who attacks it, who protects it and where it can go. An empty square: who controls it.
 * With `quiet` it does not say what is good or bad, so that an exercise stays an exercise.
 */
export function pointAt(fen: string, name: string, user: Eyes, quiet = false): Picture {
  const pos = positionFromFen(fen);
  const square = parseSquare(name)!;
  const found = pos.board.get(square);
  if (!found) return emptySquare(pos, square, user);
  if (found.role === 'king') return { ...empty(), ...kingPart(pos, found.color, user, true), title: start([piece(pos, square, whose(found.color, user))]) };

  const { color } = found;
  const fight = fightFor(pos, square);
  const { attackers, guards, held } = fight;
  const pin = pinOn(pos, square);
  const picture = empty();
  picture.title = start([piece(pos, square, whose(color, user))]);
  picture.shapes = [...attackers.map((from) => arrow(from, square, 'threat')), ...guards.map((from) => arrow(from, square, 'best')), ...(pin ? [arrow(pin.by, pin.behind, 'idea')] : [])];

  const { rows, squares } = picture;
  rows.push(attackers.length ? { tone: 'attack', said: ['Attacked by ', ...all(attackers.map((from) => piece(pos, from))), '.'] } : { said: ['Nothing attacks it.'] });
  if (guards.length) rows.push({ tone: 'protect', said: ['Protected by ', ...all(guards.map((from) => piece(pos, from))), '.'] });
  else if (!fight.kingOnly) rows.push({ said: ['Nothing protects it.'] });
  else if (quiet) rows.push({ said: ['Only its king stands next to it.'] });
  for (const from of held) rows.push({ tone: 'line', said: heldBack(pos, from, square) });
  const taker = pos.turn === color ? passMove(pos) : pos;
  const captures = fight.gain && !quiet && taker ? waysOn(taker, square) : [];
  const snag = taker && captures.length ? trap(taker, square, user, captures) : null;
  const right = snag ? undefined : rightWay(captures)?.take.move;
  if (fight.gain && !quiet) rows.push({ tone: 'danger', said: snag ? whyLost(pos, square, fight, true) : withTrade(whyLost(pos, square, fight, false, right?.from), pos, square, right) });
  if (snag) rows.push({ tone: 'risk', said: snag.said });
  // The piece that comes to mind first is not always the one to take with.
  else if (taker && right && captures[0]!.take.move !== right) rows.push({ tone: 'risk', said: start(whyNot(taker, captures[0]!, user).said) });
  if (pin) rows.push(pinRow(pos, pin));

  const view = pos.turn === color ? pos : passMove(pos);
  const places = view ? ways(view, square).map((place): Where => (quiet ? { to: place.to, mark: pos.board.has(place.to) ? 'take' : 'go' } : place)) : [];
  for (const { to, mark } of places) squares[makeSquare(to)] = mark;
  const has = (fits: (place: Where) => boolean) => places.filter(fits).map(({ to }) => to);
  const named = (list: Square[]) => all(list.map((s) => (pos.board.has(s) ? piece(pos, s) : spot(makeSquare(s), [s]))));
  const marked = (mark: Mark) => has((place) => place.mark === mark && !place.mates);
  const [win, trade, take, go] = [marked('win'), marked('trade'), marked('take'), marked('go')];
  const count = (list: Square[]) => spot(squaresOf(list.length), list);
  const mates = has((place) => place.mates === true);
  if (mates.length) rows.push({ tone: 'win', said: ['Can give checkmate on ', ...all(mates.map((s) => spot(makeSquare(s), [s]))), '.'] });
  if (win.length) rows.push({ tone: 'win', said: [win.every((s) => pos.board.has(s)) ? 'Can win ' : 'Wins something on ', ...named(win), '.'] });
  if (trade.length) rows.push({ tone: 'trade', said: ['Can be traded for ', ...named(trade), '.'] });
  if (take.length) rows.push({ tone: 'take', said: ['Can take ', ...named(take), '.'] });
  if (go.length) rows.push({ tone: 'go', said: [spot(`${go.length}${quiet ? '' : ' safe'} square${go.length === 1 ? '' : 's'}`, go), ' to go to.'] });
  const lost = has(({ why }) => why === 'lost');
  if (lost.length) rows.push({ tone: 'risk', said: [count(lost), ' where it would be lost.'] });
  const mated = has(({ why }) => why === 'mate');
  if (mated.length) rows.push({ tone: 'risk', said: [count(mated), ` that allow${mated.length === 1 ? 's' : ''} checkmate.`] });
  const dear = has(({ why }) => why === 'dear');
  if (dear.length) rows.push({ tone: 'risk', said: ['Taking ', ...named(dear), ' costs more in the end than it wins.'] });
  const leaves = new Set(places.flatMap(({ why }) => (typeof why === 'number' ? [why] : [])));
  for (const behind of leaves) {
    const from = has(({ why }) => why === behind);
    rows.push({ tone: 'risk', said: [count(from), ` that leave${from.length === 1 ? 's' : ''} `, piece(pos, behind), ' to be taken.'] });
  }
  if (view && !places.length) rows.push({ said: ['It has nowhere to go.'] });
  return picture;
}

function emptySquare(pos: Position, square: Square, user: Eyes): Picture {
  const picture = empty();
  picture.title = start([spot(makeSquare(square), [square]), ', an empty square']);
  const first = user ?? 'white';
  for (const color of [first, opposite(first)]) {
    const from = [...looking(pos, square, color)];
    const own = color === first;
    picture.shapes.push(...from.map((s) => arrow(s, square, own ? 'hint' : 'threat')));
    picture.rows.push({
      tone: own ? 'mine' : 'theirs',
      said: from.length ? [`${capital(who(color, user))} control${user === null ? 's' : ''} it with `, ...all(from.map((s) => piece(pos, s))), '.'] : [`${capital(who(color, user))} ${user === null ? 'does' : 'do'} not control it.`],
    });
  }
  return picture;
}

// ---- Loose pieces ------------------------------------------------------------------------------

/** Squares that `color` can attack with its next move, without losing the piece that does it. */
function withinReach(pos: Position, color: Color): SquareSet {
  const view = pos.turn === color ? pos : passMove(pos);
  let reach = SquareSet.empty();
  if (!view) return reach;
  for (const [from, squares] of view.allDests())
    for (const to of squares) {
      const next = view.clone();
      next.play(view.board.pawn.has(from) && (to < 8 || to > 55) ? { from, to, promotion: 'queen' } : { from, to });
      const now = next.board.get(to);
      if (now?.color === color && !exchange(next, to, next.turn)) reach = reach.union(attacks(now, to, next.board.occupied));
    }
  return reach;
}

/** What one way of taking something comes to in the end, and the answer that spoils it, if there is one. */
export function outcome(pos: Position, take: Take) {
  const facts = moveFacts(pos, makeUci(take.move))!;
  const comes = answered(pos, take);
  const but = answerTo(pos, facts, comes);
  // A check is the longer story, so it is told only when nothing simpler spoils the capture.
  const check = but && (but.mate || comes <= 0) ? null : checkAfter(pos, take, comes);
  return { take, facts, but, check, comes: but?.mate ? -MATED : (check?.comes ?? comes) };
}
type Outcome = ReturnType<typeof outcome>;

/** What comes of taking on a square with each piece that can. The cheapest one is the one to think of first. */
export const waysOn = (pos: Position, square: Square): Outcome[] => takesOn(pos, square).map((take) => outcome(pos, take)).sort((a, b) => VALUE[a.facts.piece] - VALUE[b.facts.piece]);
/** The piece to take with: the cheapest one that wins something. */
export const rightWay = (ways: readonly Outcome[]) => ways.find(({ comes }) => comes > 0);

/** A line that begins with a capture, and everything both sides take after the end of it. */
export function throughTrade(pos: Position, line: readonly NormalMove[]): string[] {
  const after = pos.clone();
  for (const move of line) after.play(move);
  return [...line, ...takingOn(after, line.at(-1)!.to)].map(makeUci);
}

/** Why a capture is no gain: "after Bxd5, they answer Qxd5 and take your bishop on d5". `line` shows it, and begins with the capture. */
export function whyNot(pos: Position, { take, facts, but, check, comes }: Outcome, user: Eyes): { said: Said; line: string[] } {
  const fen = fenOf(pos);
  const taking = { fen, uci: facts.uci, kind: 'played' as const };
  const line = throughTrade(pos, [take.move, ...(check ? check.line : but ? [parseUci(but.uci) as NormalMove] : [])]);
  const after = fenAfter(fen, [facts.uci]);
  const verb = user === null ? 's' : '';
  const reply = (uci: string): Said => ['after ', taking, `, ${who(opposite(pos.turn), user)} answer${verb} `, { fen: after, uci, kind: 'threat' }];
  const lost = (role: string, on: string) => spot(`${whose(pos.turn, user)} ${role} on ${on}`, [parseSquare(on)!]);
  if (check) {
    const [answer, , last] = check.line.map(makeUci);
    const at = last?.slice(2, 4);
    const then = fenAfter(fen, line.slice(0, 3));
    if (check.mates) return { line, said: [...reply(answer!), ', and then ', { fen: then, uci: last!, kind: 'threat' }, ' is checkmate.'] };
    const victim = at && positionFromFen(then).board.getRole(parseSquare(at)!);
    return { line, said: [...reply(answer!), ...(victim ? [`, a check, and then take${verb} `, lost(victim, at)] : [', and the check costs more than it wins']), '.'] };
  }
  if (!but) return { line, said: ['after ', taking, `, what is taken next costs ${comes < 0 ? 'more than' : 'as much as'} it wins.`] };
  if (but.mate) return { line, said: [taking, ' allows ', { fen: after, uci: but.uci, kind: 'threat' }, ', checkmate.'] };
  // Such as a pawn that is taken with a fork.
  const more = but.takes && take.worth - wonBy(pos, line) >= VALUE[but.takes.role] + PIECE ? ', and more falls after that.' : '.';
  return { line, said: [...reply(but.uci), ...(but.takes ? [` and take${verb} `, lost(but.takes.role, but.takes.square)] : [` and make${verb} a queen`]), more] };
}

/** Why taking something is no gain, what it comes to, and the moves that show it. The first of them is the capture. */
export type Trap = { comes: number; said: Said; line: string[] };

/** Why taking a piece that looks free is no gain for the side to move. Null when it is a gain. */
export function trap(pos: Position, square: Square, user: Eyes, ways = waysOn(pos, square)): Trap | null {
  if (!ways.length || rightWay(ways)) return null;
  const best = ways.reduce((a, b) => (b.comes > a.comes ? b : a));
  const { said, line } = whyNot(pos, best, user);
  // The moves have the last word: a trade can be too long to be counted beforehand.
  const comes = wonBy(pos, line);
  if (comes > 0) return null;
  return { comes, line, said: ['But ', ...said, ...(line.length > 1 ? [' ', { text: 'Play it', fen: fenOf(pos), line, kind: 'played' as const, answers: 'threat' as const }] : [])] };
}

/** Pieces that can be won, and pieces nothing protects: most tactics start with one of those. */
export function loosePicture(fen: string, user: Eyes): Picture {
  const pos = positionFromFen(fen);
  const picture = empty();
  const first = user ?? 'white';
  const bare: SpotRef[] = [];
  for (const color of [first, opposite(first)]) {
    const enemy = opposite(color);
    const lost: { cost: number; at: Square; found: SpotRef }[] = [];
    const reach = withinReach(pos, enemy);
    for (const square of pos.board[color]) {
      const role = pos.board.getRole(square)!;
      if (role === 'king') continue;
      const cost = exchange(pos, square, enemy);
      if (cost > 0) {
        lost.push({ cost, at: square, found: piece(pos, square, 'the', takers(pos, square, enemy).map((from) => arrow(from, square, 'threat'))) });
        picture.squares[makeSquare(square)] = color === first ? 'danger' : 'chance';
      } else if (role !== 'pawn' && reach.has(square) && looking(pos, square, color).isEmpty()) {
        bare.push(piece(pos, square, whose(color, user)));
        picture.squares[makeSquare(square)] = 'bare';
      }
    }
    const tone: Tone = color === first ? 'danger' : 'chance';
    lost.sort((a, b) => b.cost - a.cost);
    picture.rows.push(
      lost.length
        ? { tone, said: [`${capital(who(color, user))} can lose `, ...all(lost.map(({ found }) => found)), '.'] }
        : { said: [`Nothing of ${user === null ? `${COLOR_NAME[color]}’s` : color === user ? 'yours' : 'theirs'} is there to be taken right now.`] },
    );
    const view = pos.turn === enemy ? pos : passMove(pos);
    if (!view) continue;
    const mate = mateMoves(view)[0];
    if (mate) picture.rows.push({ tone, said: [`${capital(who(enemy, user))} ${pos.turn === enemy ? 'can play' : user === null ? 'threatens' : 'threaten'} `, { fen: fenOf(view), uci: mate.uci, kind: enemy === first ? 'hint' : 'threat' }, ', checkmate.'] });
    // The first one is what everybody would take. Of the others only a real trap is worth the space.
    const [worst] = lost
      .slice(0, 4)
      .flatMap(({ at }, i) => {
        const found = trap(view, at, user);
        return found && (i === 0 || found.comes <= -2) ? [found] : [];
      })
      .sort((a, b) => a.comes - b.comes);
    if (worst) picture.rows.push({ tone: 'risk', said: worst.said });
  }
  if (bare.length) picture.rows.push({ tone: 'bare', said: ['Not protected, and one move from being attacked: ', ...all(bare), '.'] });
  return picture;
}

// ---- What a move comes to ----------------------------------------------------------------------

/** What a check, a capture or an attack comes to, to follow the name of the move: "wins the knight". */
export function comesTo(fen: string, { uci, piece: role, to, mate, stalemate, check, capture, promotes, gain, net, price, attacks: aims, threatensMate, but }: Option, user: Eyes): Said {
  const mover = turnOf(fen);
  const taken = capture === 'pawn' ? 'a pawn' : capture ? `the ${capture}` : '';
  const [aim] = aims;
  // The piece that moved may only have stepped out of the way of the one that attacks.
  const attacks = aim && (aim.by === to ? 'attacks' : 'uncovers an attack on');
  if (mate) return ['is checkmate'];
  if (stalemate) return ['is stalemate, a draw'];
  if (but && (but.mate || net <= 0)) {
    const answer = { fen: fenAfter(fen, [uci]), uci: but.uci, kind: 'threat' as const };
    const first = capture ? `takes ${taken}` : check ? 'gives check' : threatensMate ? 'threatens checkmate' : aim ? `${attacks} the ${aim.role}` : 'is possible';
    return but.mate ? [`${first}, but then `, answer, ' is checkmate']
      : but.takes ? [`${first}, but then `, answer, ' takes ', spot(`${whose(mover, user)} ${but.takes.role}`, [parseSquare(but.takes.square)!])]
      : [`${first}, but then `, answer, ' makes a queen'];
  }
  if (promotes && gain > 0) return [`makes a ${promotes}${capture ? ` and takes ${taken}` : ''}`];
  if (capture) {
    if (gain > 0 && net > 0) return [gain >= VALUE[capture] ? `wins ${taken}` : VALUE[capture] - gain === VALUE[role] ? `wins ${taken} for a ${role}` : 'comes out ahead'];
    return [gain < 0 ? `gives up the ${role} for ${taken}` : net < 0 ? `takes ${taken}, but it costs more in the end` : 'is an even trade'];
  }
  if (gain < 0) return [`gives up the ${role}`];
  if (threatensMate) return ['threatens ', { fen: afterPass(fen, uci), uci: mateMoves(positionFromFen(afterPass(fen, uci)))[0]!.uci, kind: 'hint' }];
  if (aim && price !== 0) return [`${check ? 'also ' : ''}${attacks} `, spot(`the ${aim.role} on ${aim.square}`, [parseSquare(aim.square)!], [arrow(parseSquare(aim.by)!, parseSquare(aim.square)!, 'threat')])];
  return [price === 0 ? 'can be traded off' : 'is safe'];
}

/** The position after a move with the same side to move again, to show what it threatens. */
const afterPass = (fen: string, uci: string) => fenOf(passMove(positionFromFen(fenAfter(fen, [uci])))!);

// ---- Who controls what -------------------------------------------------------------------------

const CENTRE = ['d4', 'e4', 'd5', 'e5'].map((s) => parseSquare(s)!);

export function controlPicture(fen: string, user: Eyes): Picture {
  const pos = positionFromFen(fen);
  const picture = empty();
  const first = user ?? 'white';
  const lead = (square: Square) => looking(pos, square, first).size() - looking(pos, square, opposite(first)).size();
  const groups: Record<'mine' | 'theirs' | 'even', Square[]> = { mine: [], theirs: [], even: [] };
  for (const square of SquareSet.full()) {
    const by = lead(square);
    if (by === 0 && looking(pos, square, first).isEmpty()) continue;
    const group = by > 0 ? 'mine' : by < 0 ? 'theirs' : 'even';
    groups[group].push(square);
    picture.squares[makeSquare(square)] = by === 0 ? 'even' : (`${group}${Math.min(3, Math.abs(by))}` as Mark);
  }
  const [mine, theirs] = [first, opposite(first)].map((color) => capital(who(color, user)));
  const verb = user === null ? 'controls' : 'control';
  picture.rows.push({ tone: 'mine', said: [`${mine} ${verb} ${squaresOf(groups.mine.length)}.`] });
  picture.rows.push({ tone: 'theirs', said: [`${theirs} ${verb} ${squaresOf(groups.theirs.length)}.`] });
  if (groups.even.length) picture.rows.push({ tone: 'even', said: [`${capital(squaresOf(groups.even.length))} both sides look at equally often.`] });
  const centre = [CENTRE.filter((s) => lead(s) > 0).length, CENTRE.filter((s) => lead(s) < 0).length] as const;
  picture.rows.push({
    said: ['In ', spot('the centre', CENTRE), centre[0] === centre[1] ? ' it is level.' : ` ${centre[0] > centre[1] ? mine!.toLowerCase() === 'you' ? 'you lead' : `${mine} leads` : theirs!.toLowerCase() === 'they' ? 'they lead' : `${theirs} leads`} ${Math.max(...centre)} to ${Math.min(...centre)}.`],
  });
  return picture;
}

// ---- What the last move changed ------------------------------------------------------------------

/** New attacks, opened lines and what was left behind: the questions to ask after every move. */
export function changePicture(before: string, uci: string, user: Eyes): Picture {
  const old = positionFromFen(before);
  const picture = empty();
  const move = legalMove(old, uci);
  if (!move || !isNormal(move)) return picture;
  const me = old.turn;
  const enemy = opposite(me);
  const now = old.clone();
  now.play(move);
  const to = parseSquare(uci.slice(2, 4))!;
  const { rows, squares, shapes } = picture;
  picture.title = start([{ fen: before, uci }, `, ${user === null ? COLOR_NAME[me] : me === user ? 'your' : 'their'}${user === null ? '’s' : ''} last move`]);
  shapes.push({ from: uci.slice(0, 2), to: uci.slice(2, 4), kind: 'quiet' });
  const castles = castlingSide(old, move) !== undefined;
  const victim = castles ? undefined : (old.board.getRole(move.to) ?? (old.board.getRole(move.from) === 'pawn' && move.to === old.epSquare ? 'pawn' : undefined));
  if (victim) rows.push({ said: [`Takes the ${victim}.`] });
  if (castles) rows.push({ said: ['The king goes into hiding, and the rook comes out of its corner.'] });

  const attacked: SpotRef[] = [];
  const guarded: SpotRef[] = [];
  for (const square of now.board[enemy]) {
    const attackedBefore = looking(old, square, me);
    let since = looking(now, square, me).diff(attackedBefore).intersect(now.board[me]);
    // It looked at the same piece from where it stood before.
    if (attackedBefore.has(move.from)) since = since.without(to);
    if (since.isEmpty()) continue;
    const arrows = [...since].map((from) => arrow(from, square, 'threat'));
    // A protected pawn or piece that is worth less than its attacker is not in any danger.
    const real = now.board.getRole(square) === 'king' || exchange(now, square, me) > 0;
    if (!real) {
      if (since.has(to) && now.board.getRole(square) !== 'pawn') guarded.push(piece(now, square, 'the', arrows));
      continue;
    }
    squares[makeSquare(square)] = me === (user ?? 'white') ? 'chance' : 'danger';
    shapes.push(...arrows);
    attacked.push(piece(now, square, 'the', arrows));
  }
  if (attacked.length) rows.push({ tone: 'attack', said: ['Now attacks ', ...all(attacked), '.'] });
  else if (guarded.length) {
    shapes.push(...guarded.flatMap((spot) => spot.shapes ?? []));
    rows.push({ tone: 'attack', said: ['Now looks at ', ...all(guarded), `, which ${guarded.length === 1 ? 'is' : 'are'} protected.`] });
  }

  const opened: SpotRef[] = [];
  for (const square of now.board[me]) {
    const role = now.board.getRole(square)!;
    if (square === to || !['bishop', 'rook', 'queen'].includes(role)) continue;
    const reach = (pos: Position) => attacks(pos.board.get(square)!, square, pos.board.occupied);
    if (!old.board[me].has(square) || reach(now).size() - reach(old).size() < 2) continue;
    const fresh = [...reach(now).diff(reach(old))];
    const end = fresh.reduce((a, b) => (between(square, b).size() > between(square, a).size() ? b : a));
    const line = [arrow(square, end, 'idea')];
    shapes.push(...line);
    opened.push(piece(now, square, 'the', line));
  }
  if (opened.length) rows.push({ tone: 'line', said: ['Opens the way for ', ...all(opened), '.'] });

  const saved: SpotRef[] = [];
  const left: SpotRef[] = [];
  const still: SpotRef[] = [];
  const bare: SpotRef[] = [];
  for (const square of now.board[me]) {
    const role = now.board.getRole(square)!;
    if (role === 'king') continue;
    const was = square === to ? move.from : square;
    // A check only puts off what is in danger.
    const risk = exchangeLater(now, square, enemy);
    const before = old.board[me].has(was) ? exchangeLater(old, was, enemy) : 0;
    if (risk > 0 && (before === 0 || square === to)) {
      squares[makeSquare(square)] = me === (user ?? 'white') ? 'danger' : 'chance';
      left.push(piece(now, square, 'the', [...looking(now, square, enemy)].map((from) => arrow(from, square, 'threat'))));
    } else if (risk > 0) still.push(piece(now, square, 'the', [...looking(now, square, enemy)].map((from) => arrow(from, square, 'threat'))));
    else if (before > 0) saved.push(piece(now, square));
    else if (square !== to && role !== 'pawn' && looking(old, square, me).has(move.from) && looking(now, square, me).isEmpty()) {
      squares[makeSquare(square)] = 'bare';
      bare.push(piece(now, square));
    }
  }
  if (saved.length) rows.push({ tone: 'protect', said: ['Gets ', ...all(saved), ' out of danger.'] });
  if (left.length) rows.push({ tone: me === (user ?? 'white') ? 'danger' : 'chance', said: ['Leaves ', ...all(left), now.isCheck() ? ' to be taken after the check.' : ' to be taken.'] });
  if (still.length) rows.push({ tone: me === (user ?? 'white') ? 'danger' : 'chance', said: [...start(all(still)), ` could be taken before, and still can${now.isCheck() ? ', after the check' : ''}.`] });
  if (bare.length) rows.push({ tone: 'bare', said: ['No longer protects ', ...all(bare), '.'] });
  if (!rows.length) rows.push({ said: ['A quiet move: it attacks nothing new and leaves nothing behind.'] });
  return picture;
}

// ---- Kings and their ways out ----------------------------------------------------------------------

/** Where a king can go, what covers the other squares, and in a checkmate why nothing helps. */
function kingPart(pos: Position, color: Color, user: Eyes, alone: boolean): Pick<Picture, 'rows' | 'squares' | 'shapes'> {
  const { squares, shapes, rows } = empty();
  const king = pos.board.kingOf(color)!;
  const enemy = opposite(color);
  const without = pos.board.occupied.without(king);
  const out: Square[] = [];
  const blocked: Square[] = [];
  const covered: Square[] = [];
  for (const square of attacks({ role: 'king', color }, king, SquareSet.empty())) {
    const mine = pos.board[color].has(square);
    const by = looking(pos, square, enemy, without.with(square)).without(square);
    const group = mine ? blocked : by.nonEmpty() ? covered : out;
    group.push(square);
    squares[makeSquare(square)] = mine ? 'blocked' : by.nonEmpty() ? 'covered' : 'out';
  }
  const checkers = [...looking(pos, king, enemy)];
  shapes.push(...checkers.map((from) => arrow(from, king, 'threat')));
  const name = alone ? 'The king' : capital(`${whose(color, user)} king`);
  const mated = pos.turn === color && pos.isCheckmate();
  const stuck = pos.turn === color && pos.isStalemate();

  if (!mated && !stuck) {
    if (checkers.length) rows.push({ tone: 'attack', said: [`${name} is in check from `, ...all(checkers.map((from) => piece(pos, from))), '.'] });
    rows.push(
      out.length
        ? { tone: 'out', said: [`${checkers.length ? 'It' : name} has `, spot(out.length === 1 ? '1 way out' : `${out.length} ways out`, out), '.'] }
        : { tone: covered.length ? 'covered' : 'blocked', said: [`${checkers.length ? 'It' : name} has nowhere to go. A check that cannot be blocked or taken is checkmate.`] },
    );
    const home = color === 'white' ? 0 : 7;
    const heavy = pos.board[enemy].intersect(pos.board.rook.union(pos.board.queen));
    if (out.length && heavy.nonEmpty() && king >> 3 === home && out.every((s) => s >> 3 === home))
      rows.push({ tone: 'covered', said: ['It cannot leave the back rank, so a check there from a rook or a queen can be checkmate.'] });
    if (alone && covered.length) rows.push({ tone: 'covered', said: [spot(squaresOf(covered.length), covered), ` ${covered.length === 1 ? 'is' : 'are'} covered.`] });
    if (alone && blocked.length) rows.push({ tone: 'blocked', said: [spot(squaresOf(blocked.length), blocked), ` ${blocked.length === 1 ? 'is' : 'are'} taken by its own pieces.`] });
    return { rows, squares, shapes };
  }

  if (stuck) rows.push({ said: ['Nothing gives check, but there is no legal move.'] });
  else rows.push({ tone: 'attack', said: ['Check from ', ...all(checkers.map((from) => piece(pos, from))), checkers.length > 1 ? '. Against two at once only the king can move.' : '.'] });
  if (checkers.length === 1) {
    const from = checkers[0]!;
    const role = pos.board.getRole(from)!;
    const near = attacks({ role: 'king', color }, king, SquareSet.empty()).has(from);
    const holders = [...looking(pos, from, enemy)];
    if (near && holders.length) {
      shapes.push(...holders.map((s) => arrow(s, from, 'best')));
      rows.push({ tone: 'protect', said: ['The king cannot take it: ', ...all(holders.map((s) => piece(pos, s))), ` protect${holders.length === 1 ? 's' : ''} it.`] });
    }
    // Pieces that seem to be able to help are held back by a pin.
    const helpers = [...looking(pos, from, color).without(king)];
    if (helpers.length) rows.push({ said: [...start(all(helpers.map((s) => piece(pos, s)))), ` cannot take it without giving up the king.`] });
    else rows.push({ said: [`Nothing can take the ${role}${near || role === 'knight' || role === 'pawn' ? '' : ', and nothing can step in between'}.`] });
  }
  for (const square of covered) {
    const by = [...looking(pos, square, enemy, without.with(square)).without(square)];
    if (by.some((s) => checkers.includes(s)) || checkers.includes(square)) continue;
    shapes.push(arrow(by[0]!, square, 'quiet'));
  }
  const free = covered.filter((s) => !checkers.includes(s));
  if (free.length) rows.push({ tone: 'covered', said: [...start([spot(free.length === 1 ? `the square ${makeSquare(free[0]!)}` : `${free.length} squares next to the king`, free)]), ` ${free.length === 1 ? 'is' : 'are'} covered.`] });
  if (blocked.length) {
    // Pieces of a kind are named once: "pawns on f2 and g2".
    const kinds = [...Map.groupBy(blocked, (s) => pos.board.getRole(s)!)];
    const named = kinds.flatMap(([role, on]) => on.map((s, i) => spot(i ? makeSquare(s) : `${role}${on.length > 1 ? 's' : ''} on ${makeSquare(s)}`, [s])));
    rows.push({ tone: 'blocked', said: ['Its own ', ...all(named), blocked.length === 1 ? ' is in its way.' : ' are in its way.'] });
  }
  const others = stuck ? [...pos.board[color].without(king)] : [];
  if (others.length) rows.push({ tone: 'blocked', said: [...start(all(others.map((s) => piece(pos, s)))), ' cannot move either.'] });
  return { rows, squares, shapes };
}

export function kingPicture(fen: string, user: Eyes): Picture {
  const pos = positionFromFen(fen);
  // At the end there is only one king to talk about.
  if (pos.isCheckmate()) return { ...kingPart(pos, pos.turn, user, true), title: ['Why it is checkmate'] };
  if (pos.isStalemate()) return { ...kingPart(pos, pos.turn, user, true), title: ['Why it is stalemate'] };
  const first = user ?? 'white';
  const [mine, theirs] = [kingPart(pos, first, user, false), kingPart(pos, opposite(first), user, false)];
  return {
    title: null,
    rows: [...mine.rows, ...theirs.rows],
    squares: { ...mine.squares, ...theirs.squares },
    shapes: [...mine.shapes, ...theirs.shapes],
  };
}
