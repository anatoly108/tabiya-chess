// A game to go through and to guess the moves of, whoever played it.
import type { Classic } from '../data/classics.ts';
import type { Color } from '../chess/core.ts';
import { fenAt, lastMoveAt, type GameLine } from '../chess/game.ts';
import { describe } from '../chess/describe.ts';
import type { Label } from '../review/analyse.ts';
import { classicLine, guessPlies, plyOf } from './classics.ts';

export type Show = {
  /** Under which results and answers are kept. */
  id: string;
  title: string;
  /** Where and when. */
  about: string;
  white: string;
  black: string;
  /** Titles and ratings, to go with the names. */
  detail?: { white: string; black: string };
  line: GameLine;
  /** Whose moves are worth finding, and what to call them. */
  hero: Color;
  name: string;
  /** The moves to find, by their index in the game. */
  guess: number[];
  /** What to say about a move, by its index. */
  notes: Record<number, string>;
  /** What the board shows about a move, for the ones without a note. */
  effect: (ply: number) => string | null;
  /** What the moves were worth, for the ones that stand out. */
  labels: (Label | undefined)[];
  /** The move the game is known for, and what to call it. */
  key: number | null;
  keyName: string;
  /** Told before the first move, and after the last. A move in the story belongs to the position before `turn`. */
  story: string;
  turn?: number | null;
  lesson: string;
  /** What to ask the coach at the end, when the players stopped before it was over. */
  ask?: string | null;
  /** New moves are still coming in. */
  live?: boolean;
  /** Told to the coach about the game. */
  note: string;
};

/** What a move is about, in one sentence. */
export const inShort = ({ notes, effect }: Show, ply: number): string => (notes[ply] ?? effect(ply) ?? '').split(/(?<=[.!?]) /)[0]!;

export function showClassic(classic: Classic): Show {
  const line = classicLine(classic);
  const key = plyOf(classic.key);
  const about = `${classic.place}, ${classic.when}`;
  return {
    id: `game:${classic.id}`,
    title: classic.title,
    about,
    white: classic.white,
    black: classic.black,
    line,
    hero: classic.hero,
    name: classic.name,
    guess: guessPlies(classic, line),
    notes: Object.fromEntries(Object.entries(classic.notes).map(([label, text]) => [plyOf(label), text])),
    // What happened later in the game was not forced, so it says nothing about the move.
    effect: (ply) => describe(fenAt(line, ply), [line.plies[ply]!.uci], lastMoveAt(line, ply)),
    labels: line.plies.map((_, i) => (i === key ? 'brilliant' : undefined)),
    key,
    keyName: 'The famous move',
    story: classic.story,
    lesson: classic.lesson,
    note: `This is a famous game, ${classic.white} against ${classic.black}, ${about}. The student is studying it and plays neither side.`,
  };
}
