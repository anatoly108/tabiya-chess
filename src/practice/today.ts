// The ten exercises of a day. They are kept in the browser until they are done, so that leaving the
// page loses nothing.
import { NIGHT } from '../state/recall.ts';
import type { Card } from './cards.ts';
import type { Ended } from './useExercise.ts';

/** How far a session has come: whether each exercise was solved at the first try, once it is done, and how it ended. */
export type Progress = { index: number; results: (boolean | null)[]; ended?: (Ended | null)[] };
export const START: Progress = { index: 0, results: [] };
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

/** The cards of a deck, and how far the user has come with them. `again` counts how often the ones that were missed came up once more. */
export type Dealt = { cards: Card[]; progress: Progress; again: number };

/**
 * Other decks are kept while the tab is open, so that a look at the game an exercise comes from does
 * not deal new ones. After some hours nobody expects to find them again.
 */
const decks = new Map<string, Dealt & { at: number }>();
const FRESH = 3 * 3_600_000;

export function keepDeck(name: string, dealt: Dealt) {
  if (dealt.progress.index < dealt.cards.length) decks.set(name, { ...dealt, at: Date.now() });
  else decks.delete(name);
}

export function leftDeck(name: string): Dealt | null {
  const left = decks.get(name);
  return left && Date.now() - left.at < FRESH ? left : null;
}
