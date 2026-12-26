// The trick in a puzzle, once it has been found: which pieces it is about, and the lines between them.
import { attacks, between } from 'chessops/attacks';
import type { Position } from 'chessops/chess';
import { isNormal, type NormalMove, type Square } from 'chessops/types';
import { makeSquare } from 'chessops/util';
import { fenOf, legalMove, legalMoves, opposite, positionFromFen } from '../chess/core.ts';
import { list } from '../chess/plans.ts';
import { VALUE, exchange, exchangeLater, pinOn } from '../chess/trades.ts';
import { fightFor, looking } from '../look/pictures.ts';
import type { Shape } from '../ui/Board.tsx';
import type { Said } from '../ui/MoveName.tsx';

/** `ply` is the move of the solution it happens on. `said` begins with that move, which shows the lines when it is pointed at. */
export type Trick = { ply: number; said: Said; shapes: Shape[] };

type Moment = { before: Position; after: Position; move: NormalMove; /** Where something is taken later on. */ taken: Set<Square> };
/** The text goes on after the name of the move: "attacks the king on g8". */
type Found = { text: string; shapes: Shape[]; /** It says already what the move takes. */ taking?: boolean } | null;

const arrow = (from: Square, to: Square, kind: Shape['kind']): Shape => ({ from: makeSquare(from), to: makeSquare(to), kind });
const nameOf = (pos: Position, square: Square) => `the ${pos.board.getRole(square)} on ${makeSquare(square)}`;
const valueAt = (pos: Position, square: Square) => VALUE[pos.board.getRole(square)!];
const isLong = (pos: Position, square: Square) => ['bishop', 'rook', 'queen'].includes(pos.board.getRole(square)!);

/** What a piece attacks that is worth something to its side: the king, or whatever can be won. */
function targets(pos: Position, from: Square, taken: ReadonlySet<Square>): Square[] {
  const me = pos.board.getColor(from)!;
  return [...attacks(pos.board.get(from)!, from, pos.board.occupied).intersect(pos.board[opposite(me)])]
    .filter((square) => pos.board.getRole(square) === 'king' || taken.has(square) || exchangeLater(pos, square, me) > 0)
    .sort((a, b) => valueAt(pos, b) - valueAt(pos, a));
}

const FINDERS: Record<string, (moment: Moment) => Found> = {
  fork({ after, move: { to }, taken }) {
    const both = targets(after, to, taken).slice(0, 3);
    if (both.length < 2) return null;
    const why = after.isCheck() ? `The check has to be answered first, so there is no time for ${both.length > 2 ? 'the others' : 'the other one'}.` : 'Only one of them can be saved.';
    return { text: `attacks ${list(both.map((square) => nameOf(after, square)))} at the same time. ${why}`, shapes: both.map((square) => arrow(to, square, 'threat')) };
  },

  skewer({ after, move: { to }, taken }) {
    if (!isLong(after, to)) return null;
    const me = after.board.getColor(to)!;
    const [piece, { occupied }] = [after.board.get(to)!, after.board];
    for (const front of attacks(piece, to, occupied).intersect(after.board[opposite(me)])) {
      const behind = attacks(piece, to, occupied.without(front)).diff(attacks(piece, to, occupied)).intersect(after.board[opposite(me)]).first();
      if (behind === undefined || !taken.has(behind) || valueAt(after, front) <= valueAt(after, behind)) continue;
      return { text: `attacks ${nameOf(after, front)}. When it steps aside, ${nameOf(after, behind)} behind it can be taken.`, shapes: [arrow(to, behind, 'idea'), arrow(to, front, 'threat')] };
    }
    return null;
  },

  discoveredAttack({ before, after, move: { from, to }, taken }) {
    const me = before.turn;
    const found = [...after.board[opposite(me)]].flatMap((target) => {
      const by = [...looking(after, target, me).diff(looking(before, target, me))].find((square) => square !== to && between(square, target).has(from));
      return by !== undefined && (after.board.getRole(target) === 'king' || taken.has(target) || exchangeLater(after, target, me) > 0) ? [{ by, target }] : [];
    });
    const [first] = found.sort((a, b) => valueAt(after, b.target) - valueAt(after, a.target));
    return first
      ? { text: `steps out of the way of ${nameOf(after, first.by)}, which now attacks ${nameOf(after, first.target)}.`, shapes: [arrow(first.by, first.target, 'threat')] }
      : null;
  },

  trappedPiece({ before, after, taken }) {
    const me = before.turn;
    for (const square of after.board[opposite(me)]) {
      const role = after.board.getRole(square)!;
      if (role === 'king' || role === 'pawn' || !exchangeLater(after, square, me)) continue;
      const name = makeSquare(square);
      const ways = legalMoves(after).filter(({ uci }) => uci.startsWith(name));
      const lost = ways.filter(({ uci }) => {
        const next = after.clone();
        const move = legalMove(after, uci) as NormalMove;
        const won = after.board.getRole(move.to);
        next.play(move);
        return exchange(next, move.to, me) > (won ? VALUE[won] : 0);
      });
      if (lost.length < ways.length || !(taken.has(square) || ways.some(({ uci }) => taken.has((legalMove(after, uci) as NormalMove).to)))) continue;
      const by = [...looking(after, square, me)].map((from) => arrow(from, square, 'threat'));
      return {
        text: ways.length ? `leaves ${nameOf(after, square)} without a safe square: wherever it goes, it can be taken.` : `attacks ${nameOf(after, square)}, which has nowhere to go.`,
        shapes: [...by, ...ways.map(({ uci }) => ({ from: uci.slice(2, 4), kind: 'played' as const }))],
      };
    }
    return null;
  },

  pin({ before, after, move: { from, to } }) {
    const enemy = opposite(before.turn);
    const pins = (pos: Position) => [...pos.board[enemy]].flatMap((square) => {
      const pin = pinOn(pos, square);
      return pin ? [{ square, ...pin }] : [];
    });
    const now = pins(after);
    const line = ({ by, behind }: { by: Square; behind: Square }) => arrow(by, behind, 'idea');
    const to_ = ({ behind }: { behind: Square }, pos: Position) => (pos.board.getRole(behind) === 'king' ? 'the king' : nameOf(pos, behind));
    // A piece that would take, if it were allowed to.
    const legal = legalMoves(after);
    const held = now.find((pin) => pin.king && attacks(after.board.get(pin.square)!, pin.square, after.board.occupied).has(to) && !legal.some(({ uci }) => uci.startsWith(makeSquare(pin.square) + makeSquare(to))));
    if (held) {
      const safe = !legal.some(({ uci }) => uci.slice(2, 4) === makeSquare(to));
      return { text: `${safe ? 'is safe there' : 'makes use of a pin'}: ${nameOf(after, held.square)} cannot take, because it is pinned to the king by ${nameOf(after, held.by)}.`, shapes: [line(held), arrow(held.square, to, 'quiet')] };
    }
    const fresh = now.find((pin) => pin.by === to && pinOn(before, pin.square)?.by !== from);
    if (fresh) return { text: `pins ${nameOf(after, fresh.square)} to ${to_(fresh, after)}. ${fresh.king ? 'It may not step out of the line.' : 'If it moves, that one falls.'}`, shapes: [line(fresh)] };
    // More weight on a piece that cannot run away, or taking it.
    const old = pins(before);
    const took = old.find((pin) => pin.square === to);
    if (took) return { text: `takes ${nameOf(before, took.square)}, which was pinned to ${to_(took, before)}.`, shapes: [line(took)], taking: true };
    const hit = now.find((pin) => attacks(after.board.get(to)!, to, after.board.occupied).has(pin.square) && pin.by !== to);
    if (hit) return { text: `attacks ${nameOf(after, hit.square)}, which cannot move away: it is pinned to ${to_(hit, after)}.`, shapes: [line(hit), arrow(to, hit.square, 'threat')] };
    return null;
  },

  hangingPiece({ before, move: { from, to } }) {
    if (!before.board.has(to)) return null;
    const { guards, sides, attackers } = fightFor(before, to);
    const why = !guards.length ? 'nothing protects it' : valueAt(before, from) < valueAt(before, to) ? `it is worth more than the ${before.board.getRole(from)}` : sides.against > sides.for ? 'it is attacked more often than it is protected' : null;
    return why ? { text: `takes ${nameOf(before, to)}: ${why}.`, shapes: attackers.map((square) => arrow(square, to, square === from ? 'best' : 'quiet')), taking: true } : null;
  },
};

/** The trick in the solution of a puzzle, on the first move that shows it. Null when there is no picture for that kind, or none is found. */
export function trickIn(pattern: string, fen: string, solution: readonly string[]): Trick | null {
  const find = FINDERS[pattern];
  if (!find) return null;
  const moments: (Moment & { ply: number })[] = [];
  const pos = positionFromFen(fen);
  for (const [ply, uci] of solution.entries()) {
    const move = legalMove(pos, uci);
    if (!move || !isNormal(move)) return null;
    const before = pos.clone();
    if (before.board.has(move.to)) for (const moment of moments) if ((ply - moment.ply) % 2 === 0) moment.taken.add(move.to);
    pos.play(move);
    if (ply % 2 === 0) moments.push({ ply, before, after: pos.clone(), move, taken: new Set() });
  }
  for (const moment of moments) {
    const found = find(moment);
    if (!found) continue;
    const { ply, before, move } = moment;
    const takes = before.board.has(move.to) && !found.taking ? ` takes ${nameOf(before, move.to)} and` : '';
    return { ply, shapes: found.shapes, said: [{ fen: fenOf(before), uci: solution[ply]!, kind: 'best', shapes: found.shapes }, `${takes} ${found.text}`] };
  }
  return null;
}
