// The ten exercises of a day. They are kept until they are done, so that leaving the page loses nothing,
// and are the same on the Mac and on the phone: begun here, they go on there.
import { useMemo, useSyncExternalStore } from 'react';
import { further, sameTen, type DayOfTen } from '../../shared/changes.ts';
import { api } from '../state/api.ts';
import { NIGHT } from '../state/recall.ts';
import type { Card } from './cards.ts';
import { leftovers } from './leftovers.ts';
import type { Ended } from './useExercise.ts';

/** How far a session has come: whether each exercise was solved, once it is done, and how it ended. */
export type Progress = { index: number; results: (boolean | null)[]; ended?: (Ended | null)[]; /** Something went wrong already with the one on the board. */ slipped?: boolean };
export const START: Progress = { index: 0, results: [] };
/** How many were solved at the first try. */
export const firstTries = ({ results, ended = [] }: Progress) => results.filter((solved, i) => solved && ended[i]?.clean !== false).length;
/** Which ten they are: the first of a day, or ten more after those. */
type Ten = { day: string; round: number };
export type Today = Progress & { cards: Card[] };
type Kept = Today & Partial<Ten> & Pick<Ten, 'day'> & { /** When something was last done with them. */ at?: number };
/**
 * The cards of a deck, and how far the user has come with them. `again` counts how often the ones that were
 * missed came up once more, and `tried` has the keys of those that were not skipped then.
 */
export type Dealt = { cards: Card[]; progress: Progress; again: number; tried?: string[]; ten?: Ten };

const KEY = 'tabiya-today';
/** Such as 2026-12-26, where the user is. Whoever is still up after midnight finishes the same day. */
const day = () => new Date(Date.now() - NIGHT).toLocaleDateString('sv');

const listeners = new Set<() => void>();

function kept(): Kept | null {
  try {
    const today = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Kept | null;
    // Anything else would keep the page from opening for the rest of the day.
    return Array.isArray(today?.cards) && Array.isArray(today.results) ? today : null;
  } catch {
    return null;
  }
}

function keep(today: Kept) {
  try {
    localStorage.setItem(KEY, JSON.stringify(today));
  } catch {
    // Without room to store it, the session just starts again next time.
  }
  for (const listener of listeners) listener();
}

export function readToday(): Today | null {
  const today = kept();
  return today?.day === day() && today.cards.length ? today : null;
}

const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
/** The same for a page, which follows when they go on somewhere else. */
export function useToday(): Today | null {
  const text = useSyncExternalStore(listen, () => localStorage.getItem(KEY));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- what is read is what the text says, and which day it is
  return useMemo(readToday, [text, day()]);
}

const dealtOf = ({ cards, day, round = 0, at: _, ...progress }: Kept): Dealt => ({ cards, progress, again: 0, ten: { day, round } });
const keptOf = ({ cards, progress, ten }: Dealt): Kept => ({ ...progress, cards, ...ten! });

/** The ten that go on. Null when there are none yet today, or when they are through. */
export function leftToday(): Dealt | null {
  const today = readToday() as Kept | null;
  return today && today.index < today.cards.length ? dealtOf(today) : null;
}

export function newToday(cards: Card[]): Dealt {
  const before = kept();
  return { cards, progress: START, again: 0, ten: { day: day(), round: before?.day === day() ? (before.round ?? 0) + 1 : 0 } };
}

/** Writes down how far the ten have come. Gives back how they stand now, as more of them may have been done elsewhere. */
export function keepToday(dealt: Dealt): Dealt {
  const before = kept();
  const own = keptOf(dealt);
  // Whatever was dealt elsewhere, these are the ones somebody is at now. On a page from yesterday they become the ten of today.
  const now: Kept = { ...((before && sameTen(before, own) ? further(before, own) : own) as Kept), day: day(), at: Date.now() };
  keep(now);
  void api.remember('today', now).catch(() => undefined);
  return dealtOf(now);
}

/** How the ten on a page that is open stand by now, or null when it knows all there is. Others do not take their place. */
export function moreToday(dealt: Dealt): Dealt | null {
  const own = keptOf(dealt);
  const there = kept();
  const now = there && sameTen(there, own) ? (further(there, own) as Kept) : own;
  return now === own ? null : dealtOf(now);
}

/** Takes over what was done of them elsewhere. */
export function catchUpToday(elsewhere: unknown) {
  const mine = kept();
  const now = further(elsewhere as DayOfTen | null | undefined, mine);
  if (now && now !== mine) keep(now as Kept);
}

/** The other decks, for when the user comes back to one of them. */
const decks = leftovers<Dealt>('tabiya-decks');
export const keepDeck = (name: string, dealt: Dealt) => decks.keep(name, dealt.progress.index < dealt.cards.length ? dealt : null);
export const leftDeck = decks.left;
