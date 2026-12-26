// Who the user has met, from the games that were brought in.
import type { GameSummary } from '../../shared/types.ts';
import { mostCommon, speedIn } from './study.ts';

export type Opponent = { name: string; rating: number | null; /** The latest first. */ games: GameSummary[] };

const isName = (name: string) => !/^(white|black|you|\?|unknown)$/i.test(name) && !/^(stockfish|maia)\b|\(rematch\)$/i.test(name);

/** Everybody the user has played outside this app, whoever they met last first. */
export function opponentsIn(games: readonly GameSummary[]): Opponent[] {
  const met = new Map<string, Opponent>();
  const byDate = [...games].sort((a, b) => (b.playedOn ?? '').localeCompare(a.playedOn ?? ''));
  for (const game of byDate) {
    if (game.source !== 'imported' || !game.side) continue;
    const theirs = game.side === 'white' ? 'black' : 'white';
    const name = game[theirs];
    if (!isName(name)) continue;
    const known = met.get(name.toLowerCase());
    if (known) known.games.push(game);
    else met.set(name.toLowerCase(), { name, rating: game.ratings[theirs], games: [game] });
  }
  return [...met.values()];
}

/** The user's latest rating on chess.com, which keeps one for each speed: the one for the speed they play most. */
export function ratingIn(games: readonly GameSummary[]): number | null {
  const rated = games
    .filter((game) => game.source === 'imported' && game.side && game.ratings[game.side])
    .sort((a, b) => (b.playedOn ?? '').localeCompare(a.playedOn ?? ''));
  const usual = mostCommon(rated.map((game) => speedIn(game.control)));
  const latest = rated.find((game) => speedIn(game.control) === usual);
  return latest?.ratings[latest.side!] ?? null;
}
