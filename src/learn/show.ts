// A game to go through and to guess the moves of, whoever played it.
import type { Classic } from '../data/classics.ts';
import type { Color } from '../chess/core.ts';
import type { GameLine } from '../chess/game.ts';
import { classicLine, guessPlies, plyOf } from './classics.ts';

export type Show = {
  /** Under which results and answers are kept. */
  id: string;
  title: string;
  /** Where and when. */
  about: string;
  white: string;
  black: string;
  line: GameLine;
  /** Whose moves are worth finding, and what to call them. */
  hero: Color;
  name: string;
  /** The moves to find, by their index in the game. */
  guess: number[];
  /** What to say about a move, by its index. */
  notes: Record<number, string>;
  /** The famous move. */
  key: number | null;
  /** Told before the first move, and after the last. */
  story: string;
  lesson: string;
};

export function showClassic(classic: Classic): Show {
  const line = classicLine(classic);
  return {
    id: `game:${classic.id}`,
    title: classic.title,
    about: `${classic.place}, ${classic.when}`,
    white: classic.white,
    black: classic.black,
    line,
    hero: classic.hero,
    name: classic.name,
    guess: guessPlies(classic, line),
    notes: Object.fromEntries(Object.entries(classic.notes).map(([label, text]) => [plyOf(label), text])),
    key: plyOf(classic.key),
    story: classic.story,
    lesson: classic.lesson,
  };
}
