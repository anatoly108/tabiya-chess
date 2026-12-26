import type { StoredGame } from '../../shared/types.ts';
import { importPgn } from '../../src/chess/pgn.ts';
import type { Review } from '../../src/review/analyse.ts';
import { reviewUpdate } from '../../src/review/summary.ts';
import { expect } from './app.ts';

/** Puts games in the library that have been analysed already, and says under which ids. */
export async function addReviewed(app: string, games: StoredGame[]): Promise<string[]> {
  const headers = { origin: app, 'content-type': 'application/json' };
  const ids: string[] = [];
  for (const { id: identity, source, white, black, result, playedOn, opening, plies, side, pgn, review } of games) {
    const body = JSON.stringify({ source, white, black, result, playedOn, opening, plies, side, pgn, identity });
    const { id } = (await fetch(`${app}/api/games`, { method: 'POST', headers, body }).then((r) => r.json())) as { id: string };
    const update = reviewUpdate(importPgn(pgn).games[0]!.line, review as Review, side);
    const saved = await fetch(`${app}/api/games/${id}/review`, { method: 'PUT', headers, body: JSON.stringify(update) });
    expect(saved.ok).toBe(true);
    ids.push(id);
  }
  return ids;
}
