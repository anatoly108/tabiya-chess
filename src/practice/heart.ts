// Openings by heart: which lines are due, which ones are worth learning next, and where the
// user's own games left them.
import type { Color, GameSummary } from '../../shared/types.ts';
import { INITIAL_FEN, fenAfter, fenOf, opposite, parseSanLine, positionFromFen, turnOf } from '../chess/core.ts';
import { extend, fenAt, lastFen, newLine, sideAt, type GameLine } from '../chess/game.ts';
import { passMove } from '../chess/tactics.ts';
import { LESSONS, lessonById, type Lesson } from '../data/repertoire.ts';
import { comesBack, type OpeningProgress } from '../state/recall.ts';
import type { MoveRef, Said } from '../ui/MoveName.tsx';
import type { GameFacts } from '../you/facts.ts';
import { leftovers } from './leftovers.ts';

export type Known = Record<string, OpeningProgress>;

/** The side the user plays in a lesson. */
export const sideOf = ({ bot }: Lesson): Color => opposite(bot);

const lines = new Map<string, GameLine>();
export function lineOf({ id, moves }: Lesson): GameLine {
  const line = lines.get(id) ?? extend(newLine(), parseSanLine(INITIAL_FEN, moves)!.map(({ uci }) => uci));
  lines.set(id, line);
  return line;
}

/** How the mistake a lesson warns of goes on, from where it leaves the line. */
export function trapOf(lesson: Lesson): GameLine | null {
  if (!lesson.trap) return null;
  const [, number, dots] = /^(\d+)(\.+)/.exec(lesson.trap)!;
  const from = newLine(fenAt(lineOf(lesson), (Number(number) - 1) * 2 + (dots === '.' ? 0 : 1)));
  return extend(from, parseSanLine(from.startFen, lesson.trap.split(' ').map((move) => move.replace(/^\d+\.+/, '')))!.map(({ uci }) => uci));
}

/**
 * A text about a line, with its moves to be seen on the board. A single one is looked for in `made`.
 * All others come after the end of the line, one after the other, and after those in brackets.
 */
function told(lesson: Lesson, text: string, side: Color, made: readonly GameLine[]): Said {
  const end = lastFen(lineOf(lesson));
  const user = sideOf(lesson);
  const trap = trapOf(lesson);
  /** Whoever begins the trap makes the mistake. */
  const wrong = trap && sideAt(trap, 0);
  return text.split(/[{}]/).flatMap((part, i): Said => {
    if (i % 2 === 0) return part ? [part] : [];
    if (part === '▸') {
      const line = trap!.plies.map(({ uci }) => uci);
      return [{ text: 'Play it', fen: trap!.startFen, line, kind: wrong === user ? 'slip' : 'quiet', answers: wrong === user ? 'threat' : 'best' }];
    }
    const [, before, names] = /^(?:\((.+)\) )?(.+)$/.exec(part)!;
    const whose = (name: string) => (name.startsWith('…') ? opposite(side) : side);
    if (!before && !names!.includes(' '))
      for (const line of made) {
        const who = whose(names!);
        const at = line.plies.findIndex(({ san }, n) => san === names!.replace('…', '') && sideAt(line, n) === who);
        if (at >= 0) return [{ fen: fenAt(line, at), uci: line.plies[at]!.uci, kind: who !== user ? 'threat' : trap?.startFen === line.startFen && wrong === user ? 'slip' : 'best' }];
      }
    let fen = end;
    const make = (name: string): MoveRef => {
      const who = whose(name);
      // The moves are plans, so either side may be the one to make them.
      if (turnOf(fen) !== who) fen = fenOf(passMove(positionFromFen(fen))!);
      const move: MoveRef = { fen, uci: parseSanLine(fen, [name.replace('…', '')])![0]!.uci, kind: who === user ? 'best' : 'threat' };
      fen = fenAfter(fen, [move.uci]);
      return move;
    };
    before?.split(' ').forEach(make);
    return names!.split(' ').flatMap((name, at): Said => (at ? [' ', make(name)] : [make(name)]));
  });
}

/** What each side is after in a line, what the user has to beware of, and what to do once it is over. */
export function plansOf(lesson: Lesson): { theirs: Said; yours: Said; watchOut: Said | null; next: Said } {
  const user = sideOf(lesson);
  const made = [trapOf(lesson), lineOf(lesson)].filter((line) => line !== null);
  return {
    theirs: told(lesson, lesson.theirPlan, lesson.bot, made),
    yours: told(lesson, lesson.yourPlan, user, made),
    watchOut: lesson.watchOut ? told(lesson, lesson.watchOut, user, made) : null,
    next: told(lesson, lesson.next, user, []),
  };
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

/** One time through a line, with an arrow and a reason for every move, or from memory. */
export type Run = { lesson: Lesson; taught: boolean; clean: boolean | null };
/** How far a line has come, and whether nothing went wrong with it so far. */
export type At = { step: number; clean: boolean };
type Sitting = { runs: Run[]; index: number; at: At };

/** The sitting on each page. After the phone has closed the app it goes on where it was. Whoever leaves the page begins anew. */
const sittings = leftovers<Omit<Sitting, 'runs'> & { runs: (Omit<Run, 'lesson'> & { id: string })[] }>('tabiya-lines');
export const keepSitting = (page: string, sitting: Sitting | null) =>
  sittings.keep(page, sitting && { ...sitting, runs: sitting.runs.map(({ lesson, ...run }) => ({ ...run, id: lesson.id })) });
export function leftSitting(page: string): Sitting | null {
  const left = sittings.left(page);
  if (!left) return null;
  const runs = left.runs.flatMap(({ id, ...run }): Run[] => {
    const lesson = lessonById(id);
    return lesson ? [{ ...run, lesson }] : [];
  });
  const now = runs[left.index];
  // A new version of the app may have other lines.
  if (!now || runs.length < left.runs.length || left.at.step > lineOf(now.lesson).plies.length) return null;
  return { ...left, runs };
}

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
