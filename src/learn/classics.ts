// Finds its way around the famous games: positions, notes, and the moves worth guessing.
import type { Classic } from '../data/classics.ts';
import { fenAt, sideAt, type GameLine } from '../chess/game.ts';
import { importPgn } from '../chess/pgn.ts';

let loading: Promise<Classic[]> | null = null;
export const loadClassics = () => (loading ??= import('../data/classics.ts').then((m) => m.CLASSICS));

export const classicLine = ({ moves }: Pick<Classic, 'moves'>): GameLine => importPgn(moves).games[0]!.line;

/** The index of a move written as "16." for White or "16..." for Black. */
export const plyOf = (label: string): number => (parseInt(label) - 1) * 2 + (label.endsWith('...') ? 1 : 0);

export const labelOf = (ply: number): string => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'}`;

/** The moves of the hero that are there to be found. */
export function guessPlies({ from, to, hero }: Pick<Classic, 'from' | 'to' | 'hero'>, line: GameLine): number[] {
  const last = to ? plyOf(to) : line.plies.length - 1;
  return line.plies.flatMap((_, ply) => (ply >= plyOf(from) && ply <= last && sideAt(line, ply) === hero ? [ply] : []));
}

/** The position after the famous move, the picture people remember. */
export const keyFen = (classic: Pick<Classic, 'key'>, line: GameLine) => fenAt(line, plyOf(classic.key) + 1);
