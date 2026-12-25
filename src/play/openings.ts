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

/** The whole line has been played, whatever came after it. */
export const playedLine = (line: GameLine, target: Target) =>
  target.moves.every((san, i) => line.plies[i]?.san === san);

export const noteAt = (line: GameLine, ply: number): string | null =>
  line.startFen === INITIAL_FEN ? (noteFor(line.plies.slice(0, ply + 1).map((p) => p.san)) ?? null) : null;

/** Other names and spellings people type. */
const ALIASES: Record<string, string> = {
  petroff: 'petrov',
  petrof: 'petrov',
  defence: 'defense',
  centre: 'center',
  spanish: 'ruy lopez',
  giuoco: 'italian',
  scandi: 'scandinavian',
  kid: 'kings indian',
  qgd: 'queens gambit declined',
  qga: 'queens gambit accepted',
};

/** Accents, apostrophes and hyphens do not matter in a search. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Tells whether a text has every word of the query, or null when there is nothing to look for. */
export function matcher(query: string): ((text: string) => boolean) | null {
  const words = plain(query).split(' ').filter(Boolean);
  if (!words.length) return null;
  const wanted = words.map((word) => [word, ...(ALIASES[word] ? [ALIASES[word]] : [])]);
  return (text) => {
    const hay = plain(text);
    return wanted.every((options) => options.some((option) => hay.includes(option)));
  };
}

/** Openings from the full book that match a search, best matches first. */
export function searchOpenings(all: readonly OpeningName[], query: string, limit = 60): OpeningName[] {
  const matches = matcher(query);
  if (!matches) return [];
  return all
    .filter(({ name, eco }) => matches(`${name} ${eco}`))
    .sort((a, b) => a.line.length - b.line.length)
    .slice(0, limit);
}
