import type { EngineScore } from '../engine/uci.ts';
import type { Color } from '../../shared/types.ts';
import { COLOR_NAME, opposite } from '../chess/core.ts';

/** An evaluation from White's side. `mate: 0` never appears; finished games carry `over`. */
export type Score = { cp: number } | { mate: number } | { over: Color | 'draw' };

/** What the engine found out about a position or a move: its worth, and the play it expects from there on. */
export type Worth = { score: Score; line: readonly string[] };

export const toWhite = (score: EngineScore, turn: Color): Score => {
  const sign = turn === 'white' ? 1 : -1;
  return 'mate' in score ? { mate: score.mate * sign } : { cp: score.cp * sign };
};

/** Chances for `side`, 0 to 100, using the curve Lichess fitted to real games. */
export function winChance(score: Score, side: Color): number {
  let white: number;
  if ('over' in score) white = score.over === 'draw' ? 50 : score.over === 'white' ? 100 : 0;
  else if ('mate' in score) white = score.mate > 0 ? 100 : 0;
  else {
    const cp = Math.max(-1000, Math.min(1000, score.cp));
    white = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  }
  return side === 'white' ? white : 100 - white;
}

/** How far ahead `side` is, in pawns. A checkmate counts as a hundred. */
export function leadOf(score: Score, side: Color): number {
  const white = 'cp' in score ? score.cp / 100 : 'mate' in score ? Math.sign(score.mate) * 100 : score.over === 'draw' ? 0 : score.over === 'white' ? 100 : -100;
  return side === 'white' ? white : -white;
}

/** Moves until `side` gives mate, or null when no mate is in sight for that side. */
export function mateFor(score: Score, side: Color): number | null {
  if (!('mate' in score)) return null;
  const n = side === 'white' ? score.mate : -score.mate;
  return n > 0 ? n : null;
}

/**
 * In how many moves a move of `side` lets the other side give checkmate, when that is its own fault:
 * there was no forced mate before, or there was a longer one and now it comes at once, or much sooner.
 */
export function walksInto(best: Score, made: Score, side: Color): number | null {
  const [already, now] = [mateFor(best, opposite(side)), mateFor(made, opposite(side))];
  if (already === null || now === null) return now;
  return (now === 1 && already > 1) || (now <= 3 && already - now >= 3) ? now : null;
}

export function formatScore(score: Score): string {
  if ('over' in score) return score.over === 'draw' ? '½' : score.over === 'white' ? '1-0' : '0-1';
  if ('mate' in score) return `${score.mate < 0 ? '-' : ''}M${Math.abs(score.mate)}`;
  const pawns = score.cp / 100;
  return `${pawns > 0 ? '+' : ''}${Math.abs(pawns) >= 10 ? pawns.toFixed(0) : pawns.toFixed(1)}`;
}

/** The score in words a beginner can use. */
export function describeScore(score: Score): string {
  if ('over' in score) return score.over === 'draw' ? 'Draw' : `${score.over === 'white' ? 'White' : 'Black'} won`;
  if ('mate' in score) return `${score.mate > 0 ? 'White' : 'Black'} has mate in ${Math.abs(score.mate)}`;
  const size = Math.abs(score.cp);
  if (size < 60) return 'Equal';
  const who = score.cp > 0 ? 'White' : 'Black';
  if (size < 150) return `${who} is slightly better`;
  if (size < 350) return `${who} is clearly better`;
  return `${who} is winning`;
}

/** Who stands how much better, as the end of a sentence. */
function standing(score: Score, is: string): string {
  const words = describeScore(score);
  return words === 'Equal' ? `the game ${is} level` : words === 'Draw' ? `the game ${is} a draw` : words.replace(' is ', ` ${is} `).replace(' has ', ` ${is === 'was' ? 'had' : 'has'} `);
}

/** Two moves next to each other, for when there is nothing to point at on the board. */
export function compared(tried: Score, best: Score): string {
  return describeScore(tried) === describeScore(best) ? 'There is something better.' : `After it ${standing(tried, 'is')}. With the right move ${standing(best, 'is')}.`;
}

/** What a move did to the evaluation, in words, for when there is nothing to point at on the board. */
export function turnaround(before: Score, after: Score, side: Color): string {
  const [was, now] = [standing(before, 'was'), standing(after, 'is')];
  if (describeScore(before) !== describeScore(after)) return `Before this move ${was}. Now ${now}.`;
  if (describeScore(before) === 'Equal') return `The game is still about level, but now it is a little better for ${COLOR_NAME[opposite(side)]}.`;
  return winChance(before, side) > 50 ? 'It gives away part of the advantage.' : 'It makes a difficult position worse.';
}
