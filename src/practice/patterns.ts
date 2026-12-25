import { fenAfter } from '../chess/core.ts';
import type { Exercise } from './exercise.ts';

export type Pattern = { id: string; name: string; idea: string; task: string };

export const PATTERNS: Pattern[] = [
  { id: 'hangingPiece', name: 'Free pieces', idea: 'A piece nobody defends can simply be taken.', task: 'Something can be taken for free. Find it.' },
  { id: 'mateIn1', name: 'Checkmate in 1', idea: 'One move ends the game.', task: 'Checkmate in one move.' },
  { id: 'fork', name: 'Fork', idea: 'One piece attacks two things at once. Only one of them can move away.', task: 'Attack two things at the same time.' },
  { id: 'mateIn2', name: 'Checkmate in 2', idea: 'Force the reply, then finish.', task: 'Checkmate in two moves.' },
  { id: 'pin', name: 'Pin', idea: 'A piece cannot move, because something bigger stands behind it.', task: 'Use a pin.' },
  { id: 'backRankMate', name: 'Back rank', idea: 'A king locked in behind its own pawns has no way out.', task: 'The king is stuck behind its pawns.' },
  { id: 'skewer', name: 'Skewer', idea: 'The big piece has to step aside, and the one behind it falls.', task: 'Attack through one piece to win another.' },
  { id: 'discoveredAttack', name: 'Discovered attack', idea: 'Move one piece out of the way and a second one attacks.', task: 'Uncover an attack.' },
  { id: 'trappedPiece', name: 'Trapped piece', idea: 'A piece with no safe square is as good as won.', task: 'Win a piece that has nowhere to go.' },
  { id: 'smotheredMate', name: 'Smothered mate', idea: 'A knight mates a king boxed in by its own pieces.', task: 'The king’s own pieces are in its way.' },
  { id: 'mateIn3', name: 'Checkmate in 3', idea: 'Three forcing moves in a row.', task: 'Checkmate in three moves.' },
];

export type Puzzle = [id: string, fen: string, moves: string, rating: number];

let loading: Promise<Record<string, Puzzle[]>> | null = null;
export const loadPuzzles = () =>
  (loading ??= import('../data/puzzles.json').then((m) => m.default as unknown as Record<string, Puzzle[]>));

export function puzzleExercise([id, fen, moves]: Puzzle): Exercise {
  const [lead, ...solution] = moves.split(' ') as [string, ...string[]];
  return { id, fen: fenAfter(fen, [lead]), lead: { fen, uci: lead }, solution, rule: 'line', mateIn: null };
}
