// The people the user has played, and what their games say about how they play.
import { create } from 'zustand';
import type { FinishedGame, StudiedPlayer } from '../../shared/types.ts';
import { importPgn, type ImportedGame } from '../chess/pgn.ts';
import { api } from '../state/api.ts';
import { useLibrary } from '../state/library.ts';
import { ratingIn } from './met.ts';
import { VERSION, speedOf, studyPlayer, type Speed, type Study } from './study.ts';

export type Known = { study: Study; studiedAt: number };
type Progress = { /** Games looked at so far; null while they are on their way. */ done: number | null; total: number };

type Store = {
  /** By name, in lower case. */
  players: Record<string, Known>;
  loaded: boolean;
  /** Who is being studied right now, by name in lower case. */
  reading: Record<string, Progress>;
  load: () => Promise<void>;
  /** Fetches the player's latest games and studies them. */
  study: (name: string) => Promise<Study>;
};

/** Games to study: enough to tell a habit from an accident, few enough to say how they play now. */
const WANTED = 60;
/** Months to look back, each of them a request to chess.com. */
const MONTHS = 6;

const speedIn = (pgn: string) => speedOf(/\[TimeControl "([^"]*)"/.exec(pgn)?.[1]);

/** The latest games, slow ones if there are enough of them: that is how the user meets them. */
async function latestGames(name: string): Promise<ImportedGame[]> {
  const months = (await api.chessComMonths(name)).reverse();
  const bySpeed: Record<Speed, string[]> = { rapid: [], blitz: [], bullet: [], daily: [] };
  for (const month of months.slice(0, MONTHS)) {
    const games: FinishedGame[] = await api.chessComGames(name, month);
    for (const { pgn } of games.reverse()) if (pgn) bySpeed[speedIn(pgn)].push(pgn);
    const total = Object.values(bySpeed).flat().length;
    if (bySpeed.rapid.length >= WANTED || (total >= 4 * WANTED && month !== months[0])) break;
  }
  const most = (Object.keys(bySpeed) as Speed[]).reduce((a, b) => (bySpeed[b].length > bySpeed[a].length ? b : a));
  const speed = bySpeed.rapid.length >= 12 ? 'rapid' : most;
  return bySpeed[speed].slice(0, WANTED).flatMap((pgn) => importPgn(pgn).games);
}

const toKnown = ({ study, studiedAt }: StudiedPlayer): Known => ({ study: study as Study, studiedAt });

export const useRivals = create<Store>((set) => {
  let loading: Promise<void> | null = null;
  const running = new Map<string, Promise<Study>>();

  async function read(name: string): Promise<Study> {
    const key = name.toLowerCase();
    const report = (progress: Progress) => set((s) => ({ reading: { ...s.reading, [key]: progress } }));
    report({ done: null, total: 0 });
    try {
      const games = await latestGames(name);
      const study = await studyPlayer(name, games, async (done, total) => {
        if (done % 3) return;
        report({ done, total });
        // Leaves the browser time to draw.
        await new Promise((resolve) => setTimeout(resolve));
      });
      if (!study) throw new Error(`${name} has no games to look at yet.`);
      const saved = await api.savePlayer(study.name, study);
      set((s) => ({ players: { ...s.players, [key]: toKnown(saved) } }));
      return study;
    } finally {
      set((s) => ({ reading: Object.fromEntries(Object.entries(s.reading).filter(([other]) => other !== key)) }));
      running.delete(key);
    }
  }

  return {
    players: {},
    loaded: false,
    reading: {},
    load: () =>
      (loading ??= api.players().then(
        (list) => {
          const current = list.map(toKnown).filter(({ study }) => study.version === VERSION);
          set((s) => ({ loaded: true, players: { ...Object.fromEntries(current.map((known) => [known.study.name.toLowerCase(), known])), ...s.players } }));
        },
        (error: Error) => {
          loading = null;
          throw error;
        },
      )),
    study(name) {
      const key = name.toLowerCase();
      if (!running.has(key)) running.set(key, read(name));
      return running.get(key)!;
    },
  };
});

export async function studyOf(name: string): Promise<Study | null> {
  await useRivals.getState().load();
  return useRivals.getState().players[name.toLowerCase()]?.study ?? null;
}

/** The rating the user's own games show, or null when none of them has one. */
const shownRating = () => ratingIn(useLibrary.getState().games);
/** Without a rating, the one of somebody who has begun not long ago. */
export const myRating = () => shownRating() ?? 600;
/** Who "people like you" are, in words. */
export const myLevel = () => (shownRating() === null ? `rated around ${myRating()}` : 'at your level');
