import { fenAfter, positionFromFen } from '../chess/core.ts';
import { MATES } from '../data/mates.ts';
import type { Exercise } from './exercise.ts';
import { trickIn } from './trick.ts';

export type Pattern = {
  id: string;
  name: string;
  idea: string;
  task: string;
  /** Its puzzles end in checkmate. "In" says in how many moves, when that is what it is about. */
  mate?: 'in' | 'any';
};

export const PATTERNS: Pattern[] = [
  { id: 'hangingPiece', name: 'Free pieces', idea: 'A piece nobody defends can simply be taken.', task: 'Something can be taken for free. Find it.' },
  { id: 'mateIn1', name: 'Checkmate in 1', idea: 'One move ends the game.', task: 'Checkmate in one move.', mate: 'in' },
  { id: 'fork', name: 'Fork', idea: 'One piece attacks two things at once. Only one of them can move away.', task: 'Attack two things at the same time.' },
  { id: 'mateIn2', name: 'Checkmate in 2', idea: 'Force the reply, then finish.', task: 'Checkmate in two moves.', mate: 'in' },
  { id: 'pin', name: 'Pin', idea: 'A piece cannot move, because something bigger stands behind it.', task: 'Use a pin.' },
  { id: 'backRankMate', name: 'Back rank', idea: 'A king locked in behind its own pawns has no way out.', task: 'The king is stuck behind its pawns.', mate: 'any' },
  { id: 'skewer', name: 'Skewer', idea: 'The big piece has to step aside, and the one behind it falls.', task: 'Attack through one piece to win another.' },
  { id: 'discoveredAttack', name: 'Discovered attack', idea: 'Move one piece out of the way and a second one attacks.', task: 'Uncover an attack.' },
  { id: 'trappedPiece', name: 'Trapped piece', idea: 'A piece with no safe square is as good as won.', task: 'Win a piece that has nowhere to go.' },
  { id: 'smotheredMate', name: 'Smothered mate', idea: 'A knight mates a king boxed in by its own pieces.', task: 'The king’s own pieces are in its way.', mate: 'any' },
  { id: 'mateIn3', name: 'Checkmate in 3', idea: 'Three forcing moves in a row.', task: 'Checkmate in three moves.', mate: 'in' },
];

/** The checkmate patterns of the Learn page are practised the same way. */
export const patternById = (id: string): Pattern | null => {
  const known = PATTERNS.find((p) => p.id === id);
  if (known) return known;
  const mate = MATES.find((m) => m.id === id);
  if (!mate) return null;
  const { name, idea, anywhere = idea } = mate;
  return { id, name, idea: anywhere, task: `${anywhere} Find this checkmate.`, mate: 'any' };
};

export type Puzzle = [id: string, fen: string, moves: string, rating: number];

let loading: Promise<Record<string, Puzzle[]>> | null = null;
export const loadPuzzles = () =>
  (loading ??= import('../data/puzzles.json').then((m) => m.default as unknown as Record<string, Puzzle[]>));

/** Moves the user has to find in a puzzle, whose first move is the opponent's. */
export const lengthOf = ([, , moves]: Puzzle) => moves.split(' ').length / 2;

export function puzzleExercise(puzzle: Puzzle, pattern = ''): Exercise {
  const [id, fen, moves] = puzzle;
  const [lead, ...solution] = moves.split(' ') as [string, ...string[]];
  const start = fenAfter(fen, [lead]);
  const mate = positionFromFen(fenAfter(start, solution)).isCheckmate();
  return {
    id,
    fen: start,
    lead: { fen, uci: lead },
    solution,
    rule: mate ? 'mate' : 'line',
    mateIn: mate ? lengthOf(puzzle) : null,
    trick: trickIn(pattern, start, solution),
  };
}
