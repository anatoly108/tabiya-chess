// Finds its way around the famous games: positions, notes, and the moves worth guessing.
import type { Classic } from '../data/classics.ts';
import { parseSanLine } from '../chess/core.ts';
import { fenAt, lastFen, lastMoveAt, sideAt, type GameLine } from '../chess/game.ts';
import { importPgn } from '../chess/pgn.ts';

let loading: Promise<Classic[]> | null = null;
export const loadClassics = () => (loading ??= import('../data/classics.ts').then((m) => m.CLASSICS));

export const classicLine = ({ moves }: Pick<Classic, 'moves'>): GameLine => importPgn(moves).games[0]!.line;

/** The index of a move written as "16." for White or "16..." for Black. */
export const plyOf = (label: string): number => (parseInt(label) - 1) * 2 + (label.endsWith('...') ? 1 : 0);

/** The moves of the hero that are there to be found. */
export function guessPlies({ from, to, hero }: Pick<Classic, 'from' | 'to' | 'hero'>, line: GameLine): number[] {
  const last = to ? plyOf(to) : line.plies.length - 1;
  return line.plies.flatMap((_, ply) => (ply >= plyOf(from) && ply <= last && sideAt(line, ply) === hero ? [ply] : []));
}

/** The famous move as something to find: the position before it, the move that led there, and what followed or would have. */
export function momentOf(classic: Pick<Classic, 'moves' | 'key' | 'ended'>) {
  const line = classicLine(classic);
  const key = plyOf(classic.key);
  const rest = [...line.plies.slice(key), ...parseSanLine(lastFen(line), classic.ended ?? [])!].map(({ uci }) => uci) as [string, ...string[]];
  return { line, key, fen: fenAt(line, key), lead: lastMoveAt(line, key) ?? undefined, rest };
}

/** What to say about the famous move to somebody who is looking for it. */
export const clueOf = ({ clue, about }: Pick<Classic, 'clue' | 'about'>): string => clue ?? about;

/** The next one to find, from `after` on and then from the start: a new one, or else one that was only looked up. */
export function nextToFind(classics: Classic[], result: (classic: Classic) => { right: number } | undefined, after?: string): Classic | null {
  const at = classics.findIndex(({ id }) => id === after) + 1;
  const others = [...classics.slice(at), ...classics.slice(0, at)].filter(({ id }) => id !== after);
  return others.find((classic) => !result(classic)) ?? others.find((classic) => !result(classic)!.right) ?? null;
}
