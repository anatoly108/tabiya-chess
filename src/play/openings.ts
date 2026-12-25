import { INITIAL_FEN, sanLine, type Color } from '../chess/core.ts';
import { Book, type BookData, type OpeningName } from '../chess/book.ts';
import type { GameLine } from '../chess/game.ts';
import { LESSONS, lessonById, noteFor, type Lesson } from '../data/repertoire.ts';

let loading: Promise<Book> | null = null;
/** The opening book is large, so it loads once, after the first screen is up. */
export const loadBook = (): Promise<Book> =>
  (loading ??= import('../data/openings.json').then((m) => new Book(m.default as unknown as BookData)));

export type Target = {
  key: string;
  name: string;
  families: string[];
  /** The line to learn, in SAN. */
  moves: string[];
  lesson: Lesson | null;
};

export const bookKey = (name: string) => `book:${name}`;

export function targetFor(key: string, book: Book | null): Target | null {
  const lesson = lessonById(key);
  if (lesson)
    return { key, name: lesson.name, families: lesson.book, moves: lesson.moves, lesson };
  const name = key.replace(/^book:/, '');
  const opening = book?.all().find((o) => o.name === name);
  return opening
    ? { key, name, families: [name], moves: sanLine(INITIAL_FEN, opening.line), lesson: null }
    : null;
}

export const openingLabel = (key: string) => lessonById(key)?.name ?? key.replace(/^book:/, '');

export const lessonsFor = (bot: Color) => LESSONS.filter((lesson) => lesson.bot === bot);

/** The next move of the line, or null once the game has left it or finished it. */
export function nextInLine(line: GameLine, target: Target | null): { san: string; note: string | null } | null {
  if (!target || line.startFen !== INITIAL_FEN) return null;
  const { plies } = line;
  if (plies.length >= target.moves.length) return null;
  if (!plies.every((ply, i) => ply.san === target.moves[i])) return null;
  return {
    san: target.moves[plies.length]!,
    note: noteFor(target.moves.slice(0, plies.length + 1)) ?? null,
  };
}

export const followsLine = (line: GameLine, target: Target) =>
  line.plies.every((ply, i) => i >= target.moves.length || ply.san === target.moves[i]);

export const noteAt = (line: GameLine, ply: number): string | null =>
  line.startFen === INITIAL_FEN ? (noteFor(line.plies.slice(0, ply + 1).map((p) => p.san)) ?? null) : null;

/** Openings from the full book that match a search, best matches first. */
export function searchOpenings(all: readonly OpeningName[], query: string, limit = 60): OpeningName[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return all
    .filter(({ name, eco }) => {
      const text = plain(`${name} ${eco}`);
      return words.every((word) => text.includes(plain(word)));
    })
    .sort((a, b) => a.line.length - b.line.length)
    .slice(0, limit);
}
