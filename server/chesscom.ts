// Finished games from chess.com's public, read-only games service. It needs a player name and
// nothing else: https://www.chess.com/news/view/published-data-api
// The server asks for them because chess.com turns away requests made by a web page.
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { GameList } from '../shared/types.ts';

const PLAYERS = 'https://api.chess.com/pub/player';

/** "2026/12" */
const monthName = z.string().regex(/^\d{4}\/\d{2}$/);
/** "600/5": the time in seconds, and what each move adds to it. */
const controlName = z.string().regex(/^\d{1,6}\/\d{1,3}$/);
const months = z.object({ archives: z.array(z.string()) });
const games = z.object({
  games: z.array(z.object({ end_time: z.number(), rules: z.string(), pgn: z.string().optional() })),
});

/** When each list was made, by its address. */
const lists = new Map<string, number>();
/** Half an hour for the list, five minutes for a copy of it on the way here, and one to spare. */
const HANDED_OUT = 36 * 60_000;

/** An answer without an age was made for this request. With one it is a copy, or a copy of a copy, which only knows its own age. */
function madeAt(address: string, age: string | null): number {
  const now = Date.now();
  const before = lists.get(address) ?? 0;
  const made = age === null ? now : Math.min(now - Number(age) * 1000, before > now - HANDED_OUT ? before : now);
  lists.set(address, made);
  return made;
}

async function get(name: string, path: string): Promise<{ data: unknown; made: number }> {
  const address = `${PLAYERS}/${encodeURIComponent(name.toLowerCase())}/games/${path}`;
  let response: Response;
  try {
    response = await fetch(address, {
      headers: { 'User-Agent': 'Tabiya (local chess trainer)' },
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) return { data: await response.json(), made: madeAt(address, response.headers.get('age')) };
  } catch {
    throw new HTTPException(502, { message: 'chess.com could not be reached. Check your internet connection.' });
  }
  if (response.status === 404 || response.status === 410)
    throw new HTTPException(404, { message: `chess.com has no player called “${name}”.` });
  throw new HTTPException(502, { message: 'chess.com did not answer. Try again in a few minutes.' });
}

/** The months in which the player finished games, oldest first. */
export async function monthsOf(name: string): Promise<string[]> {
  const { archives } = months.parse((await get(name, 'archives')).data);
  return archives.map((address) => monthName.parse(address.slice(-7)));
}

/** The games in a list, oldest first. Variants such as chess960 come without a PGN. */
async function listOf(name: string, path: string): Promise<GameList> {
  const { data, made } = await get(name, path);
  return {
    made,
    games: games
      .parse(data)
      .games.map((game) => ({ ended: game.end_time, pgn: game.rules === 'chess' ? (game.pgn ?? null) : null }))
      .sort((a, b) => a.ended - b.ended),
  };
}

/** The games finished in one month. */
export const gamesOf = async (name: string, month: string) => listOf(name, monthName.parse(month));

/** All games with one time control. */
export const gamesWith = async (name: string, control: string) => listOf(name, `live/${controlName.parse(control)}`);
