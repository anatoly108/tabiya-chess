// Openings by heart: which lines are due, which ones are worth learning next, and where the
// user's own games left them.
import type { Color, GameSummary } from '../../shared/types.ts';
import { INITIAL_FEN, fenAfter, fenOf, opposite, parseSanLine, positionFromFen, turnOf } from '../chess/core.ts';
import { extend, lastFen, newLine, type GameLine } from '../chess/game.ts';
import { passMove } from '../chess/tactics.ts';
import { LESSONS, lessonById, type Lesson } from '../data/repertoire.ts';
import { comesBack, type OpeningProgress } from '../state/recall.ts';
import type { Said } from '../ui/MoveName.tsx';
import type { GameFacts } from '../you/facts.ts';

export type Known = Record<string, OpeningProgress>;

/** The side the user plays in a lesson. */
export const sideOf = ({ bot }: Lesson): Color => opposite(bot);

const lines = new Map<string, GameLine>();
export function lineOf({ id, moves }: Lesson): GameLine {
  const line = lines.get(id) ?? extend(newLine(), parseSanLine(INITIAL_FEN, moves)!.map(({ uci }) => uci));
  lines.set(id, line);
  return line;
}

/** What to do once the line is over, with its moves to be seen on the board. */
export function goingOn(lesson: Lesson): Said {
  const end = lastFen(lineOf(lesson));
  /** The moves are plans, so either side may be the one to make them. */
  const turnTo = (side: Color) => (turnOf(end) === side ? end : fenOf(passMove(positionFromFen(end))!));
  return lesson.next.split(/[{}]/).flatMap((part, i): Said => {
    if (i % 2 === 0) return [part];
    const theirs = part.startsWith('…');
    let fen = turnTo(theirs ? lesson.bot : sideOf(lesson));
    return parseSanLine(fen, part.replace('…', '').split(' '))!.flatMap(({ uci }, at): Said => {
      const move = { fen, uci, kind: theirs ? ('threat' as const) : ('best' as const) };
      fen = fenAfter(fen, [uci]);
      return at ? [' ', move] : [move];
    });
  });
}

/** The lines the user has begun to learn, the ones that have waited longest first. */
export const learning = (known: Known): { lesson: Lesson; progress: OpeningProgress; back: number }[] =>
  Object.entries(known)
    .flatMap(([id, progress]) => {
      const lesson = lessonById(id);
      return lesson ? [{ lesson, progress, back: comesBack(progress) }] : [];
    })
    .sort((a, b) => a.back - b.back || a.progress.last - b.progress.last);

export const dueNow = (known: Known, now: number): Lesson[] =>
  learning(known).filter(({ back }) => back <= now).map(({ lesson }) => lesson);
/** As many lines as fit into a few minutes. */
export const SITTING = 6;

/** The lesson about an opening, for the side the user had. The closest name wins. */
export function lessonFor(opening: string, side: Color): Lesson | null {
  let best: { lesson: Lesson; length: number } | null = null;
  for (const lesson of LESSONS) {
    if (sideOf(lesson) !== side) continue;
    for (const { length } of lesson.book.filter((family) => opening.startsWith(family))) if (length > (best?.length ?? 0)) best = { lesson, length };
  }
  return best?.lesson ?? null;
}

/** What to learn next for one side: what the user meets most, then what everybody meets. `met` is in how many games. */
export function worthLearning(games: readonly GameSummary[], known: Known, side: Color): { lesson: Lesson; met: number }[] {
  const met = new Map<string, number>();
  for (const game of games) {
    const lesson = game.side === side && game.opening ? lessonFor(game.opening, side) : null;
    if (lesson) met.set(lesson.id, (met.get(lesson.id) ?? 0) + 1);
  }
  return LESSONS.filter((lesson) => sideOf(lesson) === side && !known[lesson.id])
    .map((lesson) => ({ lesson, met: met.get(lesson.id) ?? 0 }))
    .sort((a, b) => b.met - a.met || b.lesson.common - a.lesson.common);
}

/** The user had the line on the board and then played something else. */
export type Left = { game: GameFacts; ply: number; uci: string };

const shared = (a: readonly string[], b: readonly string[]) => {
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  return n;
};

/** So many moves have to be the same before a game counts as one with this opening. */
const ENOUGH = 3;

/** The games in which the user left a line, unless they were about another opening. The latest come first. */
export function whereLeft(lesson: Lesson, games: readonly GameFacts[]): Left[] {
  const side = sideOf(lesson);
  const movesOf = (one: Lesson) => lineOf(one).plies.map(({ uci }) => uci);
  const line = movesOf(lesson);
  const rivals = LESSONS.filter((one) => sideOf(one) === side && one !== lesson).map(movesOf);
  return games
    .flatMap((game): Left[] => {
      if (game.side !== side) return [];
      const ply = shared(game.start, line);
      const uci = game.start[ply];
      if (ply < ENOUGH || ply >= line.length || uci === undefined || (ply % 2 ? 'black' : 'white') !== side) return [];
      return rivals.some((other) => shared(game.start, other) > ply) ? [] : [{ game, ply, uci }];
    })
    .sort((a, b) => b.game.at.localeCompare(a.game.at));
}

/** The name of another lesson for the same side that goes on with this move instead. */
export const otherLesson = (lesson: Lesson, ply: number, san: string): Lesson | null =>
  LESSONS.find((other) => other.bot === lesson.bot && other !== lesson && other.moves[ply] === san && other.moves.slice(0, ply).every((move, i) => move === lesson.moves[i])) ?? null;
