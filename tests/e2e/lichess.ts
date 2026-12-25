import type { Page } from '@playwright/test';
import type { Tournament, TournamentLists, TournamentPage } from '../../shared/types.ts';
import { FIRST_MOVES, roundPgn } from '../round.ts';

const about = (id: string, name: string, more: Partial<Tournament> = {}): Tournament => ({
  id, name, url: `https://lichess.org/broadcast/x/${id}`, tier: 4, dates: null, place: 'Somewhere', tempo: '15 min', format: '9-round Swiss', players: null,
  round: { id: 'round003', name: 'Round 3', state: 'over', startsAt: null }, next: null, ...more,
});

/** Stands in for Lichess, so that tests see the same games every time and never disturb anybody. */
export async function lichess(page: Page) {
  const village = about('village1', 'Village Open 2026 | Boards 1-4', { tier: 5, round: { id: 'round003', name: 'Round 3', state: 'live', startsAt: null }, players: 'Berg, Silva' });
  const lists: TournamentLists = {
    now: [village],
    soon: [about('winter01', 'Winter Cup', { round: { id: 'round001', name: 'Round 1', state: 'soon', startsAt: Date.now() + 86_400_000 }, next: { id: 'round001', name: 'Round 1', state: 'soon', startsAt: Date.now() + 86_400_000 } })],
    over: [about('autumn01', 'Autumn Open')],
  };
  const { round: _, next: __, ...rest } = village;
  const event: TournamentPage = {
    ...rest,
    rounds: [
      { id: 'round003', name: 'Round 3', state: 'live', startsAt: null },
      { id: 'round004', name: 'Round 4', state: 'soon', startsAt: Date.now() + 86_400_000 },
    ],
    parts: [],
  };
  const served = { moves: FIRST_MOVES, down: false };
  await page.route(/\/api\/(tournaments|rounds)\b/, (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (served.down) return route.fulfill({ status: 502, json: { error: 'Lichess could not be reached. Check your internet connection.' } });
    if (pathname.startsWith('/api/rounds/')) return route.fulfill({ json: { pgn: roundPgn(served.moves) } });
    if (pathname !== '/api/tournaments') return route.fulfill({ json: event });
    const words = searchParams.get('q');
    return route.fulfill({ json: words === null ? lists : /berg/i.test(words) ? [village] : [] });
  });
  return served;
}
