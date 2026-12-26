import type { Badge, Shape } from '../ui/Board.tsx';
import { LABELS } from '../ui/labels.tsx';
import type { ExerciseState } from './useExercise.ts';

/** The arrows and the mark an exercise puts on its board. */
export function drawExercise({ status, next, hint, wrong, lastMove, seen, exercise }: ExerciseState): { shapes: Shape[]; badge: Badge | null } {
  const shapes: Shape[] = seen ? exercise.trick!.shapes
    : next && hint > 0 ? [{ from: next.slice(0, 2), ...(hint === 2 ? { to: next.slice(2, 4) } : {}), kind: 'hint' }] : [];
  const square = lastMove?.slice(2, 4);
  if (!square) return { shapes, badge: null };
  if (status === 'solved') return { shapes, badge: { square, glyph: '✓', tone: LABELS.best.tone } };
  if (status !== 'wrong' || lastMove !== wrong?.uci) return { shapes, badge: null };
  return { shapes, badge: wrong.why.slow ? { square, glyph: '…', tone: LABELS.inaccuracy.tone } : { square, glyph: '✕', tone: LABELS.blunder.tone } };
}
