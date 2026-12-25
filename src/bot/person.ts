// A bot that plays like a person: Maia says how often players of a rating choose each move, and one
// of them is drawn. For a rematch, the player's own openings and habits come on top.
import type { Position } from 'chessops/chess';
import { parseSquare } from 'chessops/util';
import { INITIAL_FEN, epdOfFen, legalMove, opposite, positionFromFen } from '../chess/core.ts';
import { endOf, extend, lastFen, type GameLine } from '../chess/game.ts';
import { VALUE, exchange } from '../chess/tactics.ts';
import type { HumanMove, HumanView } from '../engine/maia.ts';

/** How much more, or less, a player goes for something than others of their rating: 1 is the same. */
export type Lean = { queen: number; castle: number; trade: number; check: number };

export type Person = {
  /** On the chess.com scale, like the opponent's. */
  rating: number;
  against: number;
  lean?: Lean;
  /** What they played in a position: the position, then the move, then how often. */
  book?: Record<string, Record<string, number>>;
};

export type Choice = { uci: string; /** 0 for a move they know, up to 1 for a hard choice. */ doubt: number };

/** What is left of the total goes to moves nobody plays on purpose, and those are not drawn. */
const TAIL = 0.04;
const RARE = 0.02;

function draw<T>(items: readonly T[], weight: (item: T) => number, random: () => number): T {
  let roll = random() * items.reduce((sum, item) => sum + weight(item), 0);
  for (const item of items) if ((roll -= weight(item)) <= 0) return item;
  return items.at(-1)!;
}

/** Which of a player's leanings a move belongs to. */
export function leaningOf(pos: Position, uci: string): keyof Lean | null {
  const move = legalMove(pos, uci);
  if (!move || !('from' in move)) return null;
  const role = pos.board.getRole(move.from);
  const victim = pos.board.get(move.to);
  if (victim?.color === pos.turn || (role === 'king' && Math.abs(move.from - move.to) === 2)) return 'castle';
  const next = pos.clone();
  next.play(move);
  if (next.isCheck()) return 'check';
  if (victim && VALUE[victim.role] >= 3 && VALUE[victim.role] === exchange(next, parseSquare(uci.slice(2, 4))!, opposite(pos.turn))) return 'trade';
  return role === 'queen' && !victim && pos.fullmoves <= 6 ? 'queen' : null;
}

/** The moves a person may play here, with how likely each one is. */
export function candidates(line: GameLine, view: HumanView, lean?: Lean): HumanMove[] {
  const top = view.moves[0]!.share;
  let total = 0;
  const likely = view.moves.filter(({ share }) => {
    const keep = total < 1 - TAIL && share >= top * RARE;
    total += share;
    return keep;
  });
  const pos = positionFromFen(lastFen(line));
  return likely.map((move) => {
    const kind = lean && leaningOf(pos, move.uci);
    let share = move.share * (kind ? lean[kind] : 1);
    // Maia does not know what happened before. Someone who is winning does not repeat moves.
    if (view.chance > 0.65 && endOf(extend(line, [move.uci]))?.reason === 'repetition') share *= 0.05;
    return { ...move, share };
  });
}

export async function personMove(
  line: GameLine,
  person: Person,
  look: (fen: string, rating: number, against: number) => Promise<HumanView>,
  random: () => number = Math.random,
): Promise<Choice> {
  const fen = lastFen(line);
  const known = line.startFen === INITIAL_FEN ? Object.entries(person.book?.[epdOfFen(fen)] ?? {}) : [];
  const times = known.reduce((sum, [, count]) => sum + count, 0);
  // Played once before, it may or may not come again. Played ten times, it is what they do.
  if (random() < times / (times + 1)) {
    const [uci] = draw(known, ([, count]) => count, random);
    if (legalMove(positionFromFen(fen), uci)) return { uci, doubt: 0 };
  }
  const options = candidates(line, await look(fen, person.rating, person.against), person.lean);
  const { uci } = draw(options, (move) => move.share, random);
  const total = options.reduce((sum, move) => sum + move.share, 0);
  const spread = options.reduce((sum, { share }) => sum - (share / total) * Math.log(share / total), 0);
  return { uci, doubt: Math.min(1, spread / 2.5) };
}

/** Milliseconds to wait before the move: quick when it is obvious, longer when there is a choice. */
export function thinkingTime({ doubt }: Choice, pace: number | null, random: () => number = Math.random): number {
  const temper = Math.max(0.6, Math.min(1.7, (pace ?? 9) / 9));
  return (500 + random() * 400 + doubt * (600 + random() * 2200)) * temper;
}
