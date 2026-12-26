// Reads the user's games in the background and keeps the report until something about them changes.
import { useEffect } from 'react';
import { create } from 'zustand';
import type { GameSummary } from '../../shared/types.ts';
import { api } from '../state/api.ts';
import { useGames, useLibrary } from '../state/library.ts';
import { readGame, type GameFacts } from './facts.ts';
import { LATEST, reportOf, type Report } from './report.ts';

/** Games against people say the most. Without enough of them, the ones played here have to do. */
const ENOUGH = 5;

export function gamesToRead(games: readonly GameSummary[]): GameSummary[] {
  const own = games.filter((game) => game.side && game.reviewed);
  const imported = own.filter((game) => game.source === 'imported');
  return (imported.length >= ENOUGH ? imported : own)
    .sort((a, b) => (b.playedOn ?? '').localeCompare(a.playedOn ?? '') || b.addedAt - a.addedAt)
    .slice(0, LATEST);
}

type YouStore = {
  report: Report | null;
  /** What the report is made of. */
  games: GameFacts[];
  /** Whether the games have been read at least once. */
  read: boolean;
  progress: { done: number; total: number } | null;
  problem: string | null;
};

const useYou = create<YouStore>(() => ({ report: null, games: [], read: false, progress: null, problem: null }));

/** What is known about each game, as long as neither its analysis nor its side changes. */
const known = new Map<string, { key: string; facts: GameFacts | null }>();
const keyOf = ({ side, strength }: GameSummary) => `${side} ${strength}`;
let latest: { key: string; report: Promise<Report | null> } | null = null;

async function readAll(games: GameSummary[], current: () => boolean): Promise<GameFacts[]> {
  const facts: GameFacts[] = [];
  for (const [i, game] of games.entries()) {
    let entry = known.get(game.id);
    if (entry?.key !== keyOf(game)) {
      if (current()) useYou.setState({ progress: { done: i, total: games.length } });
      entry = { key: keyOf(game), facts: readGame(await api.game(game.id)) };
      known.set(game.id, entry);
    }
    if (entry.facts) facts.push(entry.facts);
  }
  return facts;
}

let run = 0;

/** The report about the games that are here now. */
export function readYou(): Promise<Report | null> {
  const games = gamesToRead(useLibrary.getState().games);
  const key = games.map((game) => `${game.id} ${keyOf(game)}`).join();
  if (latest?.key === key) return latest.report;
  // A newer look at the games takes over from one that is still going on.
  const number = ++run;
  const current = () => run === number;
  const facts = readAll(games, current);
  const report = facts.then(reportOf);
  latest = { key, report };
  Promise.all([facts, report]).then(
    ([read, result]) => current() && useYou.setState({ report: result, games: read, read: true, progress: null, problem: null }),
    (error: Error) => {
      if (!current()) return;
      latest = null;
      useYou.setState({ progress: null, problem: error.message });
    },
  );
  return report;
}

/** The report, kept up to date while the page is open. */
export function useReport(): YouStore {
  const { games, loaded } = useGames();
  useEffect(() => {
    if (loaded) readYou().catch(() => undefined);
  }, [games, loaded]);
  return useYou();
}
