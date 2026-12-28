// A phone keeps its own copy of what there is to practise. What is done there reaches the Mac later, as a
// list of changes. Both sides count with the rules in this file, so a result means the same wherever it was made.
import type { DoneExercise, Mistake, MistakeKind, Outcome } from './types.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Waits before a solved exercise returns, by Leitner box. */
export const INTERVALS = [0, 4 * HOUR, DAY, 3 * DAY, 7 * DAY, 21 * DAY];

type Recall = Pick<Mistake, 'box' | 'dueAt'>;

/** Solving an exercise moves it one box up; anything else sends it back to the start. */
export function afterAttempt({ box, dueAt }: Recall, solved: boolean, at: number): Recall {
  // What was done on the way can be older than the last time on the Mac. Then the newer result stands.
  if (at < dueAt - INTERVALS[box]!) return { box, dueAt };
  const next = solved ? Math.min(INTERVALS.length - 1, box + 1) : 0;
  return { box: next, dueAt: at + INTERVALS[next]! };
}

/** What is remembered about openings, patterns and lessons: one entry for each of them. */
export const PROGRESS = ['openings', 'patterns', 'lessons'] as const;
export type ProgressKey = (typeof PROGRESS)[number];
type Entry = { last?: number; runs?: number; right?: number; of?: number; solved?: string[]; tries?: number };

/** One entry after a change that was made somewhere else. Null means that it was taken off the list. */
export function mergeEntry(key: ProgressKey, before: Entry | undefined, after: Entry | null, at: number): Entry | undefined {
  if (!before) return after ?? undefined;
  if (!after) return (before.last ?? 0) > at ? before : undefined;
  if (key === 'patterns')
    return { ...before, ...after, solved: [...new Set([...(before.solved ?? []), ...(after.solved ?? [])])], tries: Math.max(before.tries ?? 0, after.tries ?? 0) };
  const newest = (after.last ?? 0) >= (before.last ?? 0) ? after : before;
  if (key === 'openings') return { ...newest, runs: Math.max(before.runs ?? 0, after.runs ?? 0) };
  // The best result of a lesson stays, wherever it was.
  const share = ({ right = 0, of = 1 }: Entry) => right / of;
  const best = share(after) === share(before) ? newest : share(after) > share(before) ? after : before;
  return { ...newest, right: best.right!, of: best.of! };
}

/** The ten exercises of a day, and how far they are done. Ten more on the same day are another round. */
export type DayOfTen = {
  day: string;
  round?: number;
  /** When somebody last did something with them. */
  at?: number;
  index: number;
  results: (boolean | null)[];
  cards: unknown[];
  ended?: unknown[];
  /** Something has gone wrong already with the one it has come to. */
  slipped?: boolean;
};

const isDone = (result: boolean | null | undefined) => typeof result === 'boolean';
const doneOf = ({ results }: Pick<DayOfTen, 'results'>) => results.filter(isDone).length;
/** Nothing is lost with ten of which none was tried, however late they were looked at. */
const lastTried = (ten: DayOfTen) => (doneOf(ten) || ten.slipped ? (ten.at ?? 1) : 0);
/** Whether they are the same ten, however far each has come. */
export const sameTen = (a: DayOfTen, b: DayOfTen) => a.day === b.day && (a.round ?? 0) === (b.round ?? 0) && JSON.stringify(a.cards) === JSON.stringify(b.cards);

/**
 * The day goes on where it was left last, with everything that was done of it anywhere: begun on the Mac,
 * finished on the train. `after` is the newer one, and stays the same object when there is nothing to add to it.
 */
export function further(before: DayOfTen | null | undefined, after: DayOfTen | null | undefined): DayOfTen | null {
  if (!before || !after) return after ?? before ?? null;
  if (before.day !== after.day) return before.day > after.day ? before : after;
  // Each has dealt ten of its own, because they had not met that day.
  if (!sameTen(before, after)) return lastTried(before) > lastTried(after) ? before : after;
  // What was found on one of them is found, whatever became of it on the other.
  const better = Array.from({ length: Math.max(before.results.length, after.results.length) }, (_, i) =>
    isDone(after.results[i]) && (after.results[i] || !before.results[i]) ? after : before,
  );
  const results = better.map((ten, i) => ten.results[i] ?? null);
  let { index } = after;
  // Nobody has to do again what was done somewhere else.
  while (!isDone(after.results[index]) && isDone(results[index])) index++;
  if (index === after.index && results.every((result, i) => result === (after.results[i] ?? null))) return after;
  return { ...after, at: Math.max(before.at ?? 0, after.at ?? 0), index, results, ended: better.map((ten, i) => ten.ended?.[i] ?? null), slipped: index === after.index && after.slipped === true };
}

/** The settings that are the same everywhere. How the board looks and sounds is up to each device. */
export const SHARED = ['mateLimit', 'hardcore'] as const;

/** Something that was done on a phone, and when. */
export type Change = { at: number } & (
  | { type: 'attempt'; kind: MistakeKind; fen: string; solved: boolean }
  | { type: 'done'; key: string; card: unknown; outcome: Outcome }
  | { type: 'progress'; key: ProgressKey; entries: Record<string, unknown> }
  | { type: 'settings'; values: Record<string, unknown> }
  | { type: 'today'; today: DayOfTen }
);

/** What is different in the settings, or in what is known about openings, patterns or lessons. Null takes an entry off the list. */
export type MemoryChange = Extract<Change, { type: 'progress' | 'settings' }>;

/** Exercises after an attempt. The same position from several games is one exercise. */
export const attempted = (mistakes: readonly Mistake[], { kind, fen, solved, at }: Extract<Change, { type: 'attempt' }>): Mistake[] =>
  mistakes.map((mistake) => (mistake.kind === kind && mistake.fen === fen ? { ...mistake, ...afterAttempt(mistake, solved, at) } : mistake));

/** Finished exercises after another one, the latest first. */
export function finishedToo(done: readonly DoneExercise[], { key, card, outcome, at }: Extract<Change, { type: 'done' }>): DoneExercise[] {
  const old = done.find((one) => one.key === key);
  const times = (old?.times ?? 0) + 1;
  const entry: DoneExercise = old && old.at > at ? { ...old, times } : { key, card, times, at, outcome };
  return [entry, ...done.filter((one) => one !== old)].sort((a, b) => b.at - a.at);
}

type Memory = Record<string, unknown>;

/** What is remembered, after a change to it. Everything the change does not speak of stays the same object. */
export function remembered(memory: Memory, change: Change): Memory {
  switch (change.type) {
    case 'progress': {
      const entries = { ...(memory[change.key] as Record<string, Entry> | undefined) };
      for (const [id, after] of Object.entries(change.entries)) {
        const merged = mergeEntry(change.key, entries[id], after as Entry | null, change.at);
        if (merged) entries[id] = merged;
        else delete entries[id];
      }
      return { ...memory, [change.key]: entries };
    }
    case 'settings':
      return { ...memory, settings: { ...(memory['settings'] as Memory | undefined), ...change.values } };
    case 'today':
      return { ...memory, today: further(memory['today'] as DayOfTen | null | undefined, change.today) };
    default:
      return memory;
  }
}

/** What leads from one state to the other, and nothing else: another device or window may have changed the rest in the meantime. */
export const differences = (before: Memory, after: Memory, at: number): MemoryChange[] =>
  (['settings', ...PROGRESS] as const).flatMap((key): MemoryChange[] => {
    const [old, now] = [before[key] ?? {}, after[key] ?? {}] as [Memory, Memory];
    const names = Object.keys({ ...old, ...now }).filter((name) => JSON.stringify(old[name]) !== JSON.stringify(now[name]));
    const values = Object.fromEntries(names.map((name) => [name, now[name] ?? null]));
    return !names.length ? [] : [key === 'settings' ? { type: 'settings', values, at } : { type: 'progress', key, entries: values, at }];
  });

/** Changes are numbered on the phone, so that none of them is ever counted twice. */
export type Numbered = Change & { n: number };

/** Changes whenever the phone and the Mac have to speak differently with each other. */
export const PROTOCOL = 1;

export type SyncRequest = {
  protocol: number;
  changes: Numbered[];
  /** The parts the phone has already, by the stamp they came with. */
  have: Record<string, string>;
};

/** Everything a phone has a copy of comes in parts: `games`, `mistakes`, `done`, `memory`, and one for each game. */
export type SyncAnswer = {
  /** The build of the app that the Mac hands out now. */
  version: string;
  /** Changes up to this number have been counted. */
  applied: number;
  stamps: Record<string, string>;
  /** The parts that are new or different. */
  parts: Record<string, unknown>;
  /** By this number the phone tells that it has kept them all, and what was new to it. */
  meeting?: number;
};
