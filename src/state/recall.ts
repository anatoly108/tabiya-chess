// When an opening comes back: a little before it would be forgotten.

/** How well an opening is known: clean runs from memory, each on another day, and when it was last practised. */
export type OpeningProgress = { runs: number; clean: number; last: number };

/** Clean runs until a line counts as known. */
export const KNOWN = 3;
/** Days until a line comes back, by clean runs in a row. */
const REST = [0, 1, 3, 7, 21, 60];
/** A new day begins when everybody is asleep. */
export const NIGHT = 4 * 3_600_000;

/** When a line is worth going through again. 0 is right away. */
export function comesBack({ clean, last }: OpeningProgress): number {
  if (!clean) return 0;
  const day = new Date(last - NIGHT);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + REST[Math.min(clean, REST.length - 1)]!);
  return day.getTime() + NIGHT;
}

/**
 * What is known after another run. `clean` is whether every move came from memory, or null when
 * the line was only shown, which does not put off the day it is asked for. Twice on one day does
 * not mean that it is known any better.
 */
export function afterRun(old: OpeningProgress | undefined, clean: boolean | null, now: number): OpeningProgress {
  const before = old ?? { runs: 0, clean: 0, last: 0 };
  const early = before.clean > 0 && now < comesBack(before);
  const runs = before.runs + 1;
  return clean === null ? { ...before, runs } : { runs, clean: clean ? before.clean + (early ? 0 : 1) : 0, last: now };
}

/** "tomorrow", "in 3 days", as part of a sentence. */
export function inDays(time: number, now: number): string {
  const day = (at: number) => new Date(at - NIGHT).setHours(0, 0, 0, 0);
  const days = Math.round((day(time) - day(now)) / 86_400_000);
  return days <= 0 ? 'now' : days === 1 ? 'tomorrow' : days < 14 ? `in ${days} days` : `in ${Math.round(days / 7)} weeks`;
}
