import { INITIAL_FEN, parseSanLine, sanLine, type Color, type NamedMove } from '../chess/core.ts';
import { Book, type BookData, type OpeningName } from '../chess/book.ts';
import { epds, extend, newLine, type GameLine } from '../chess/game.ts';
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

/** What some openings are called by everybody but the books. */
const NICKNAMES: [RegExp, string][] = [
  [/\b(?:scholars?|four move|4 move) (?:check)?mate\b/g, 'wayward queen'],
  [/\bcow\b/g, 'van t kruijs'],
];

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
export const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** How many letters have to change, come or go, or trade places, to get from one word to the other. */
function apart(a: string, b: string): number {
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? rows[i - 2]![j - 2]! + 1 : Infinity;
      row.push(Math.min(rows[i - 1]![j]! + 1, row[j - 1]! + 1, rows[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1), swapped));
    }
    rows.push(row);
  }
  return rows[a.length]![b.length]!;
}

/** Tells whether a text has every word of the query. When `loosely`, a slip in the spelling does not matter. */
function matcher(query: string, loosely: boolean): (text: string) => boolean {
  const words = NICKNAMES.reduce((text, [nickname, name]) => text.replace(nickname, name), plain(query)).split(' ').filter(Boolean);
  const wanted = words.map((word) => [word, ...(ALIASES[word] ? [ALIASES[word]] : [])]);
  return (text) => {
    const hay = plain(text);
    if (!loosely) return wanted.every((options) => options.some((option) => hay.includes(option)));
    const names = hay.split(' ');
    // "Carokan" is two words in the book.
    const all = [...names, ...names.slice(1).map((name, i) => names[i] + name)];
    return words.every((word) => hay.includes(word) || (word.length > 2 && all.some((name) => apart(word, name) <= (word.length < 8 ? 1 : 2))));
  };
}

/** The moves a text consists of, such as "1. e4 e5 nf3", or null when it is something else. */
export function movesTyped(text: string): NamedMove[] | null {
  const typed = text.replace(/\d+\s*\.+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const moves: string[] = [];
  let line: NamedMove[] | null = null;
  for (const word of typed) {
    if (!/^(?:[kqrbn]?[a-h]?[1-8]?x?[a-h][1-8]|[o0]-[o0](?:-[o0])?)[+#]?$/i.test(word)) return null;
    const lower = word.toLowerCase();
    const named = lower[0]!.toUpperCase() + lower.slice(1);
    // A small b can be a pawn or, typed in a hurry, a bishop.
    const readings = /^[o0]/.test(lower) ? [lower.replace(/[o0]/g, 'O')] : /^B/.test(word) ? [named, lower] : [lower, named];
    const next = readings.map((reading) => parseSanLine(INITIAL_FEN, [...moves, reading])).find(Boolean);
    if (!next) return null;
    line = next;
    moves.push(next.at(-1)!.san);
  }
  return line;
}

export type Found = {
  lessons: Lesson[];
  book: OpeningName[];
  /** So many more in the book were left out. */
  more: number;
};

/**
 * Openings for what somebody typed: a name, spelled one way or another, or the first moves. The ones
 * with a lesson come apart from the rest of the book, and none comes twice. Null when nothing is typed.
 */
export function findOpenings(query: string, lessons: readonly Lesson[], book: Book | null, limit = 60): Found | null {
  if (!plain(query)) return null;
  const all = book?.all() ?? [];
  const moves = movesTyped(query);
  const pick = (known: (lesson: Lesson) => boolean, named: (opening: OpeningName) => boolean): Found => {
    const found = lessons.filter(known);
    const covered = new Set(found.flatMap((lesson) => [lesson.name, ...lesson.book]));
    const rest = all.filter((opening) => !covered.has(opening.name) && named(opening)).sort((a, b) => a.line.length - b.line.length);
    return { lessons: found, book: rest.slice(0, limit), more: Math.max(0, rest.length - limit) };
  };
  if (moves) {
    const starts = (line: readonly string[], start: readonly string[]) => start.length <= line.length && start.every((move, i) => line[i] === move);
    const [sans, ucis] = [moves.map((m) => m.san), moves.map((m) => m.uci)];
    const further = pick((lesson) => starts(lesson.moves, sans), (opening) => starts(opening.line, ucis));
    if (further.lessons.length || further.book.length) return further;
    // Nothing in the book goes that far, or not in this order. The last opening on the way there has to do.
    const last = book?.nameOf(epds(extend(newLine(), ucis)))?.name;
    return pick(() => false, ({ name }) => name === last);
  }
  for (const loosely of [false, true]) {
    const matches = matcher(query, loosely);
    const found = pick((lesson) => matches(`${lesson.name} ${lesson.book.join(' ')}`), ({ name, eco }) => matches(`${name} ${eco}`));
    if (found.lessons.length || found.book.length) return found;
  }
  return { lessons: [], book: [], more: 0 };
}
