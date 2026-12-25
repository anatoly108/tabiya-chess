// Ways to look at a position. Each one gives marks and arrows for the board, and the same in words.
import { attacks, between } from 'chessops/attacks';
import { castlingSide, type Position } from 'chessops/chess';
import { SquareSet } from 'chessops/squareSet';
import { isNormal, type Color, type Square } from 'chessops/types';
import { makeSquare, parseSquare } from 'chessops/util';
import { legalMove, legalMoves, opposite, positionFromFen } from '../chess/core.ts';
import { VALUE, exchange, passMove } from '../chess/tactics.ts';
import type { Shape } from '../ui/Board.tsx';
import type { Said, SpotRef } from '../ui/MoveName.tsx';

/** How a square is marked. `styles/board.css` has a look for each. */
export type Mark =
  | 'go' | 'risk' | 'win' | 'trade'
  | 'danger' | 'chance' | 'bare'
  | 'mine1' | 'mine2' | 'mine3' | 'theirs1' | 'theirs2' | 'theirs3' | 'even'
  | 'out' | 'covered' | 'blocked' | 'goal';
/** The colour next to a line of text: a mark, or the arrow it explains. */
export type Tone = Mark | 'attack' | 'protect' | 'line' | 'mine' | 'theirs';
export type Row = { tone?: Tone; said: Said };
export type Picture = { title: Said | null; rows: Row[]; squares: Record<string, Mark>; shapes: Shape[] };

/** Whose eyes the board is seen with. Null when the user is neither of the players. */
export type Eyes = Color | null;

const NAME: Record<Color, string> = { white: 'White', black: 'Black' };
const whose = (color: Color, user: Eyes) => (user === null ? `${NAME[color]}’s` : color === user ? 'your' : 'their');
const who = (color: Color, user: Eyes) => (user === null ? NAME[color] : color === user ? 'you' : 'they');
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

/** What the side to move wins by taking on a square, or 0 when it cannot or should not. */
function wins(pos: Position, square: Square): number {
  const able = [...looking(pos, square, pos.turn)].some((from) => pos.dests(from).has(square));
  return able ? exchange(pos, square, pos.turn) : 0;
}

/** What the enemy could win by taking this piece now, whoever is to move. */
function atRisk(pos: Position, square: Square): number {
  const { color } = pos.board.get(square)!;
  const view = pos.turn === color ? passMove(pos) : pos;
  return view ? wins(view, square) : exchange(pos, square, opposite(color));
}

const empty = (): Picture => ({ title: null, rows: [], squares: {}, shapes: [] });

// ---- One piece or square ---------------------------------------------------------------------

/** A piece: who attacks it, who protects it and where it can go. An empty square: who controls it. */
export function pointAt(fen: string, name: string, user: Eyes): Picture {
  const pos = positionFromFen(fen);
  const square = parseSquare(name)!;
  const found = pos.board.get(square);
  if (!found) return emptySquare(pos, square, user);
  if (found.role === 'king') return { ...empty(), ...kingPart(pos, found.color, user, true), title: start([piece(pos, square, whose(found.color, user))]) };

  const { color, role } = found;
  const enemy = opposite(color);
  const attackers = [...looking(pos, square, enemy)];
  const defenders = [...looking(pos, square, color)];
  const picture = empty();
  picture.title = start([piece(pos, square, whose(color, user))]);
  picture.shapes = [...attackers.map((from) => arrow(from, square, 'threat')), ...defenders.map((from) => arrow(from, square, 'best'))];

  const risk = attackers.length ? atRisk(pos, square) : 0;
  const { rows, squares } = picture;
  rows.push(attackers.length ? { tone: 'attack', said: ['Attacked by ', ...all(attackers.map((from) => piece(pos, from))), '.'] } : { said: ['Nothing attacks it.'] });
  rows.push(defenders.length ? { tone: 'protect', said: ['Protected by ', ...all(defenders.map((from) => piece(pos, from))), '.'] } : { said: ['Nothing protects it.'] });
  if (risk) rows.push({ tone: 'danger', said: [defenders.length ? 'It can still be taken: the trade costs more than it gives.' : 'It can be taken for free.'] });

  const view = pos.turn === color ? pos : passMove(pos);
  const count: Partial<Record<Mark, number>> = {};
  for (const { uci } of view ? legalMoves(view) : []) {
    if (!uci.startsWith(name) || (uci.length === 5 && uci[4] !== 'q')) continue;
    const move = legalMove(view!, uci)!;
    if (!isNormal(move)) continue;
    const passing = role === 'pawn' && move.to === view!.epSquare;
    const victim = passing ? 'pawn' : view!.board.getRole(move.to);
    const next = view!.clone();
    next.play(move);
    const gain = (victim ? VALUE[victim] : 0) + (move.promotion ? VALUE.queen - VALUE.pawn : 0) - wins(next, move.to);
    const mark: Mark = victim ? (gain > 0 ? 'win' : gain === 0 ? 'trade' : 'risk') : gain < 0 ? 'risk' : gain > 0 ? 'win' : 'go';
    squares[makeSquare(move.to)] = mark;
    count[mark] = (count[mark] ?? 0) + 1;
  }
  const has = (mark: Mark) => Object.keys(squares).filter((s) => squares[s] === mark).map((s) => parseSquare(s)!);
  const { win = 0, trade = 0, go = 0, risk: bad = 0 } = count;
  if (win) rows.push({ tone: 'win', said: ['Wins something on ', ...all(has('win').map((s) => spot(makeSquare(s), [s]))), '.'] });
  if (trade) rows.push({ tone: 'trade', said: ['An even trade on ', ...all(has('trade').map((s) => spot(makeSquare(s), [s]))), '.'] });
  if (go) rows.push({ tone: 'go', said: [spot(go === 1 ? '1 safe square' : `${go} safe squares`, has('go')), ' to go to.'] });
  if (bad) rows.push({ tone: 'risk', said: [spot(bad === 1 ? '1 square' : `${bad} squares`, has('risk')), ' where it would be lost.'] });
  if (view && !win && !trade && !go && !bad) rows.push({ said: ['It has nowhere to go.'] });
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
      if (now?.color === color && !wins(next, to)) reach = reach.union(attacks(now, to, next.board.occupied));
    }
  return reach;
}

/** Pieces that can be won, and pieces nothing protects: most tactics start with one of those. */
export function loosePicture(fen: string, user: Eyes): Picture {
  const pos = positionFromFen(fen);
  const picture = empty();
  const first = user ?? 'white';
  const bare: SpotRef[] = [];
  for (const color of [first, opposite(first)]) {
    const enemy = opposite(color);
    const lost: { cost: number; found: SpotRef }[] = [];
    const reach = withinReach(pos, enemy);
    for (const square of pos.board[color]) {
      const role = pos.board.getRole(square)!;
      if (role === 'king') continue;
      const by = [...looking(pos, square, enemy)];
      const cost = by.length ? atRisk(pos, square) : 0;
      if (cost > 0) {
        lost.push({ cost, found: piece(pos, square, 'the', by.map((from) => arrow(from, square, 'threat'))) });
        picture.squares[makeSquare(square)] = color === first ? 'danger' : 'chance';
      } else if (role !== 'pawn' && reach.has(square) && looking(pos, square, color).isEmpty()) {
        bare.push(piece(pos, square, whose(color, user)));
        picture.squares[makeSquare(square)] = 'bare';
      }
    }
    const tone: Tone = color === first ? 'danger' : 'chance';
    picture.rows.push(
      lost.length
        ? { tone, said: [`${capital(who(color, user))} can lose `, ...all(lost.sort((a, b) => b.cost - a.cost).map(({ found }) => found)), '.'] }
        : { said: [`Nothing of ${user === null ? NAME[color] : color === user ? 'yours' : 'theirs'} can be won right now.`] },
    );
  }
  if (bare.length) picture.rows.push({ tone: 'bare', said: ['Not protected, and one move from being attacked: ', ...all(bare), '.'] });
  return picture;
}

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
  picture.title = start([{ fen: before, uci }, `, ${user === null ? NAME[me] : me === user ? 'your' : 'their'}${user === null ? '’s' : ''} last move`]);
  shapes.push({ from: uci.slice(0, 2), to: uci.slice(2, 4), kind: 'quiet' });
  const castles = castlingSide(old, move) !== undefined;
  const victim = castles ? undefined : (old.board.getRole(move.to) ?? (old.board.getRole(move.from) === 'pawn' && move.to === old.epSquare ? 'pawn' : undefined));
  if (victim) rows.push({ said: [`Takes the ${victim}.`] });
  if (castles) rows.push({ said: ['The king goes into hiding, and the rook comes out of its corner.'] });

  const attacked: SpotRef[] = [];
  for (const square of now.board[enemy]) {
    const since = looking(now, square, me).diff(looking(old, square, me)).intersect(now.board[me]);
    if (since.isEmpty()) continue;
    const arrows = [...since].map((from) => arrow(from, square, 'threat'));
    // A protected pawn or piece that is worth less than its attacker is not in any danger.
    const real = now.board.getRole(square) === 'king' || atRisk(now, square) > 0;
    if (!real && !since.has(to)) continue;
    if (real) squares[makeSquare(square)] = me === (user ?? 'white') ? 'chance' : 'danger';
    shapes.push(...arrows);
    attacked.push(piece(now, square, 'the', arrows));
  }
  if (attacked.length) rows.push({ tone: 'attack', said: ['Now attacks ', ...all(attacked), '.'] });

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
  const bare: SpotRef[] = [];
  for (const square of now.board[me]) {
    const role = now.board.getRole(square)!;
    if (role === 'king') continue;
    const was = square === to ? move.from : square;
    const risk = atRisk(now, square);
    const before = old.board[me].has(was) ? atRisk(old, was) : 0;
    if (risk > 0 && before === 0) {
      squares[makeSquare(square)] = me === (user ?? 'white') ? 'danger' : 'chance';
      left.push(piece(now, square, 'the', [...looking(now, square, enemy)].map((from) => arrow(from, square, 'threat'))));
    } else if (before > 0 && risk === 0) saved.push(piece(now, square));
    else if (square !== to && role !== 'pawn' && looking(old, square, me).has(move.from) && looking(now, square, me).isEmpty()) {
      squares[makeSquare(square)] = 'bare';
      bare.push(piece(now, square));
    }
  }
  if (saved.length) rows.push({ tone: 'protect', said: ['Gets ', ...all(saved), ' out of danger.'] });
  if (left.length) rows.push({ tone: me === (user ?? 'white') ? 'danger' : 'chance', said: ['Leaves ', ...all(left), ' to be taken.'] });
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

  if (!mated) {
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

  rows.push({ tone: 'attack', said: ['Check from ', ...all(checkers.map((from) => piece(pos, from))), checkers.length > 1 ? '. Against two at once only the king can move.' : '.'] });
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
  if (free.length) rows.push({ tone: 'covered', said: [...start([spot(free.length === 1 ? makeSquare(free[0]!) : `${free.length} squares next to it`, free)]), ` ${free.length === 1 ? 'is' : 'are'} covered.`] });
  if (blocked.length) rows.push({ tone: 'blocked', said: ['Its own ', ...all(blocked.map((s) => spot(`${pos.board.getRole(s)} on ${makeSquare(s)}`, [s]))), blocked.length === 1 ? ' is in its way.' : ' are in its way.'] });
  return { rows, squares, shapes };
}

export function kingPicture(fen: string, user: Eyes): Picture {
  const pos = positionFromFen(fen);
  // In a checkmate there is only one king to talk about.
  if (pos.isCheckmate()) return { ...kingPart(pos, pos.turn, user, true), title: ['Why it is checkmate'] };
  const first = user ?? 'white';
  const [mine, theirs] = [kingPart(pos, first, user, false), kingPart(pos, opposite(first), user, false)];
  return {
    title: null,
    rows: [...mine.rows, ...theirs.rows],
    squares: { ...mine.squares, ...theirs.squares },
    shapes: [...mine.shapes, ...theirs.shapes],
  };
}
