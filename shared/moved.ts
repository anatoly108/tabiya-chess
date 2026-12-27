// What went from the phone to the Mac and back when they met, so that the user can see it on both.
import { SHARED, type Change } from './changes.ts';
import type { DoneExercise, GameSummary, Mistake } from './types.ts';

/** How much of something went across. `which` says what it was: keys of exercises, ids of games, openings and lessons. */
export type Moved = {
  what: 'done' | 'tried' | 'games' | 'reviewed' | 'gone' | 'exercises' | 'patterns' | 'openings' | 'lessons' | 'today' | 'settings';
  n: number;
  which?: string[];
};

/** One time that they met and something went across. */
export type Meeting = { at: number; /** From the phone to the Mac. */ sent: Moved[]; /** From the Mac to the phone. */ came: Moved[] };

/** Enough to show what it was about. The number tells the rest. */
const NAMED = 5;
/** So many times stay in the list. */
export const MEETINGS = 30;

const some = (what: Moved['what'], which: string[]): Moved[] => (which.length ? [{ what, n: which.length, which: which.slice(0, NAMED) }] : []);
const one = (what: Moved['what'], is: boolean): Moved[] => (is ? [{ what, n: 1 }] : []);

/** What the user did on the phone, as it goes to the Mac. */
export function told(changes: readonly Change[]): Moved[] {
  const done = changes.flatMap((change) => (change.type === 'done' ? [change.key] : []));
  const tried = new Set(changes.flatMap((change) => (change.type === 'attempt' ? [`${change.kind}|${change.fen}`] : [])));
  const progress = (key: 'openings' | 'lessons') => [...new Set(changes.flatMap((change) => (change.type === 'progress' && change.key === key ? Object.keys(change.entries) : [])))];
  return [
    // The same exercise twice is two results.
    ...some('done', done),
    ...some('tried', [...tried].filter((key) => !done.includes(key))),
    ...some('openings', progress('openings')),
    ...some('lessons', progress('lessons')),
    ...one('today', changes.some(({ type }) => type === 'today')),
    ...one('settings', changes.some(({ type }) => type === 'settings')),
  ];
}

/** Everything of the phone's copy that the user can tell apart. */
export type Copy = { games: readonly GameSummary[]; mistakes: readonly Mistake[]; done: readonly DoneExercise[]; memory: Record<string, unknown> };

/** The same things in the same order, as they can come in another one from the Mac. */
const plain = (value: unknown) =>
  JSON.stringify(value ?? null, (_, part: unknown) => (part && typeof part === 'object' && !Array.isArray(part) ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1))) : part));

type Entries = Record<string, { solved?: string[] } | undefined>;

/** What the Mac had that the phone did not. `before` already counts what was done on the phone itself. */
export function news(before: Copy, after: Copy): Moved[] {
  const games = new Map(before.games.map((game) => [game.id, game]));
  const left = new Set(after.games.map(({ id }) => id));
  const exercises = new Set(before.mistakes.map(({ kind, fen }) => `${kind}|${fen}`));
  const done = new Map(before.done.map(({ key, times }) => [key, times]));
  const entries = (copy: Copy, key: string) => (copy.memory[key] ?? {}) as Entries;
  const progress = (key: string) => Object.entries(entries(after, key)).flatMap(([id, entry]) => (plain(entry) === plain(entries(before, key)[id]) ? [] : [id]));
  const solved = (copy: Copy) => new Set(Object.entries(entries(copy, 'patterns')).flatMap(([id, entry]) => (entry?.solved ?? []).map((puzzle) => `${id}|${puzzle}`)));
  const [had, has] = [solved(before), solved(after)];
  const finished = after.done.filter(({ key, times }) => times > (done.get(key) ?? 0)).map(({ key }) => key);
  const setting = (copy: Copy) => JSON.stringify(SHARED.map((key) => (copy.memory['settings'] as Record<string, unknown> | undefined)?.[key] ?? null));
  return [
    ...some('games', after.games.filter(({ id }) => !games.has(id)).map(({ id }) => id)),
    ...some('reviewed', after.games.filter(({ id, reviewed, strength }) => games.has(id) && reviewed && (!games.get(id)!.reviewed || games.get(id)!.strength !== strength)).map(({ id }) => id)),
    ...some('gone', before.games.filter(({ id }) => !left.has(id)).map(({ id }) => id)),
    ...some('exercises', [...new Set(after.mistakes.map(({ kind, fen }) => `${kind}|${fen}`))].filter((key) => !exercises.has(key))),
    ...some('done', finished),
    // A solved pattern is a finished exercise as well.
    ...some('patterns', [...has].filter((key) => !had.has(key) && !finished.includes(key))),
    ...some('openings', progress('openings')),
    ...some('lessons', progress('lessons')),
    ...one('today', plain(before.memory['today']) !== plain(after.memory['today'])),
    ...one('settings', setting(before) !== setting(after)),
  ];
}
