// The ten exercises of a day. They are kept in the browser until they are done, so that leaving the
// page loses nothing.
import { NIGHT } from '../state/recall.ts';
import type { Card } from './cards.ts';

/** How far a session has come: whether each exercise was solved at the first try, once it is done. */
export type Progress = { index: number; results: (boolean | null)[] };
export type Today = Progress & { cards: Card[] };

const KEY = 'tabiya-today';
/** Such as 2026-12-26, where the user is. Whoever is still up after midnight finishes the same day. */
const day = () => new Date(Date.now() - NIGHT).toLocaleDateString('sv');

export function readToday(): Today | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (Today & { day: string }) | null;
    return kept?.day === day() && kept.cards.length ? kept : null;
  } catch {
    return null;
  }
}

export function keepToday(today: Today) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...today, day: day() }));
  } catch {
    // Without room to store it, the session just starts again next time.
  }
}
