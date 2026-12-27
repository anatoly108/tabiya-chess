// What an opening is called, how it goes, and where it came up in the user's own games. Its key is the id of
// the lesson about it, or its name in the book.
import type { Color, GameSummary } from '../../shared/types.ts';
import { belongs, type OpeningName } from '../chess/book.ts';
import { extend, newLine, type GameLine } from '../chess/game.ts';
import { LESSONS, lessonById, type Lesson } from '../data/repertoire.ts';
import { outcome } from '../games/outcome.ts';
import { bookKey, plain } from '../play/openings.ts';
import { lineOf, sideOf } from '../practice/heart.ts';
import { familyOf } from '../you/report.ts';

type Names = readonly OpeningName[];

const shortest = (openings: Names): OpeningName | undefined =>
  openings.reduce<OpeningName | undefined>((best, one) => (best && best.line.length <= one.line.length ? best : one), undefined);

/** The key for a name: the lesson about exactly this opening, for whoever has this side, or else its line in the book. */
export function keyFor(name: string, side: Color, all: Names): string {
  const lesson = LESSONS.find((one) => sideOf(one) === side && one.book[0] === name);
  if (lesson) return lesson.id;
  // Some families have a name only together with a variation.
  return bookKey((all.find((one) => one.name === name) ?? shortest(all.filter((one) => belongs(one.name, name))))?.name ?? name);
}

const lines = new Map<string, GameLine>();
/** The line of an opening, always the same one. Null when there is none by this key, or the book is not there yet. */
export function lineFor(key: string, all: Names): GameLine | null {
  const lesson = lessonById(key);
  if (lesson) return lineOf(lesson);
  const opening = lines.has(key) ? undefined : all.find(({ name }) => bookKey(name) === key);
  if (opening) lines.set(key, extend(newLine(), opening.line));
  return lines.get(key) ?? null;
}

/** What the book calls the opening. A lesson may be about several names there. */
export const namesOf = (key: string): string[] => lessonById(key)?.book ?? [key.replace(/^book:/, '')];

const inAddress = (name: string) => bookKey(plain(name).replaceAll(' ', '-'));

/** The page about an opening. A lesson is for one side, and what is in the book can be seen from both. */
export const pageOf = (key: string, side: Color): string =>
  `/learn/openings/${lessonById(key) ? key : `${inAddress(namesOf(key)[0]!)}?side=${side}`}`;

/** What such a page is about. */
export function keyIn(item: string, all: Names): string | null {
  if (lessonById(item)) return item;
  const opening = all.find(({ name }) => inAddress(name) === item);
  return opening ? bookKey(opening.name) : null;
}

/** The lessons for one side about these openings: about exactly one of them, or a part of it, or what it is a part of. */
export function lessonsOn(names: readonly string[], side: Color): Lesson[] {
  const about = (test: (own: string, name: string) => boolean) =>
    LESSONS.filter((lesson) => sideOf(lesson) === side && lesson.book.some((own) => names.some((name) => test(own, name))));
  const exactly = about((own, name) => own === name);
  return exactly.length ? exactly : [...new Set([...about((own, name) => belongs(own, name)), ...about((own, name) => belongs(name, own))])];
}

export type Variation = { name: string; label: string; /** How many openings in the book begin with this name. */ size: number };

/** What an opening branches into, one level down, with the ones that go on in the most ways first. */
export function variationsOf(name: string, all: Names): Variation[] {
  const parts = new Map<string, OpeningName[]>();
  for (const one of all) {
    if (one.name === name || !belongs(one.name, name)) continue;
    const label = one.name.slice(name.length + 1).split(',')[0]!.trim();
    parts.set(label, [...(parts.get(label) ?? []), one]);
  }
  return [...parts]
    .map(([label, group]) => ({ name: (group.find((one) => one.name.endsWith(label)) ?? shortest(group)!).name, label, size: group.length }))
    .sort((a, b) => b.size - a.size);
}

/** All families of the book, the largest first. */
export function familiesOf(all: Names): { name: string; size: number }[] {
  const sizes = new Map<string, number>();
  for (const { name } of all) sizes.set(familyOf(name), (sizes.get(familyOf(name)) ?? 0) + 1);
  return [...sizes].map(([name, size]) => ({ name, size })).sort((a, b) => b.size - a.size);
}

// ---- The user's own games ----------------------------------------------------------------------

type Named = { name: string; games: GameSummary[] };
/** An opening from the user's games. The variations are only there when it had more than one name in them. */
export type Met = Named & { variations: Named[] };

function grouped(games: readonly GameSummary[], nameOf: (opening: string) => string): Named[] {
  const groups = new Map<string, GameSummary[]>();
  for (const game of games) {
    const name = nameOf(game.opening!);
    groups.set(name, [...(groups.get(name) ?? []), game]);
  }
  return [...groups].map(([name, own]) => ({ name, games: own })).sort((a, b) => b.games.length - a.games.length);
}

/** Every opening the user has had with one colour, the most frequent first. */
export const metAs = (side: Color, games: readonly GameSummary[]): Met[] =>
  grouped(games.filter((game) => game.side === side && game.opening), familyOf).map((family) => {
    const names = grouped(family.games, (opening) => opening);
    return names.length === 1 ? { ...names[0]!, variations: [] } : { ...family, variations: names.filter(({ name }) => name !== family.name) };
  });

/** The user's games with one of these openings. */
export const gamesWith = (names: readonly string[], side: Color, games: readonly GameSummary[]): GameSummary[] =>
  games.filter((game) => game.side === side && game.opening && names.some((name) => belongs(game.opening!, name)));

/** "2 won, 1 lost", or just how the only one ended. */
export function tally(games: readonly GameSummary[]): string {
  const ended = (how: string) => games.filter((game) => outcome(game) === how).length;
  return ['won', 'drawn', 'lost']
    .filter((how) => ended(how))
    .map((how) => `${ended(how)} ${how}`)
    .join(', ');
}
