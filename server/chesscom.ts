// Finished games from chess.com's public, read-only games service. It needs a player name and
// nothing else: https://www.chess.com/news/view/published-data-api
// The server asks for them because chess.com turns away requests made by a web page.
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { FinishedGame } from '../shared/types.ts';

const PLAYERS = 'https://api.chess.com/pub/player';

/** "2026/12" */
const monthName = z.string().regex(/^\d{4}\/\d{2}$/);
const months = z.object({ archives: z.array(z.string()) });
const games = z.object({
  games: z.array(z.object({ end_time: z.number(), rules: z.string(), pgn: z.string().optional() })),
});

async function get(name: string, path: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${PLAYERS}/${encodeURIComponent(name.toLowerCase())}/games/${path}`, {
      headers: { 'User-Agent': 'Tabiya (local chess trainer)' },
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) return await response.json();
  } catch {
    throw new HTTPException(502, { message: 'chess.com could not be reached. Check your internet connection.' });
  }
  if (response.status === 404 || response.status === 410)
    throw new HTTPException(404, { message: `chess.com has no player called “${name}”.` });
  throw new HTTPException(502, { message: 'chess.com did not answer. Try again in a few minutes.' });
}

/** The months in which the player finished games, oldest first. */
export async function monthsOf(name: string): Promise<string[]> {
  const { archives } = months.parse(await get(name, 'archives'));
  return archives.map((address) => monthName.parse(address.slice(-7)));
}

/** The games finished in one month, oldest first. Variants such as chess960 come without a PGN. */
export async function gamesOf(name: string, month: string): Promise<FinishedGame[]> {
  const list = games.parse(await get(name, monthName.parse(month))).games;
  return list
    .map((game) => ({ ended: game.end_time, pgn: game.rules === 'chess' ? (game.pgn ?? null) : null }))
    .sort((a, b) => a.ended - b.ended);
}
