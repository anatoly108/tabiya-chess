// Every game the user has played here or imported, and the queue that analyses them.
import { create } from 'zustand';
import type { Color, GameSummary, Mistake, NewGame } from '../../shared/types.ts';
import { epds } from '../chess/game.ts';
import { detectSide, importPgn, toNewGame } from '../chess/pgn.ts';
import { reviewEngines } from '../engine/browser.ts';
import { loadBook } from '../play/openings.ts';
import { analyseGame, type Review } from '../review/analyse.ts';
import { reviewUpdate } from '../review/summary.ts';
import { ApiError, api } from './api.ts';
import { useSettings } from './settings.ts';

export type ImportReport = {
  /** Ids of every game in the text, new or already known. */
  ids: string[];
  added: number;
  known: number;
  skipped: string[];
  problems: string[];
};

type LibraryStore = {
  games: GameSummary[];
  mistakes: Mistake[];
  loaded: boolean;
  queue: string[];
  current: { id: string; done: number; total: number } | null;
  paused: boolean;
  failed: Record<string, string>;
  load: () => Promise<void>;
  add: (game: NewGame) => Promise<{ id: string; existed: boolean }>;
  /** With `newestFirst` the text is in order of play, and its last game is analysed first. */
  importText: (text: string, newestFirst?: boolean) => Promise<ImportReport>;
  /** Analyses a game next, ahead of everything waiting. */
  analyseNow: (id: string) => void;
  setPaused: (paused: boolean) => void;
  setSide: (id: string, side: Color) => Promise<void>;
  /** Finds the games of a player whose side was not known yet. Returns how many. */
  claim: (name: string) => Promise<number>;
  refresh: () => Promise<void>;
  remove: (id: string) => Promise<void>;
  attempt: (id: string, solved: boolean) => Promise<void>;
};

let running: { id: string; abort: AbortController } | null = null;

export const useLibrary = create<LibraryStore>((set, get) => {
  const refresh = async () => {
    const [games, mistakes] = await Promise.all([api.games(), api.mistakes()]);
    set({ games, mistakes, loaded: true });
  };

  /** Says which side the user was, and works out their mistakes again if the review is there. */
  const assign = async (id: string, side: Color) => {
    await api.setSide(id, side);
    const game = await api.game(id);
    const line = importPgn(game.pgn).games[0]?.line;
    if (line && game.review) await api.saveReview(id, reviewUpdate(line, game.review as Review, side));
  };

  const finished = async (id: string) => {
    set((s) => ({ queue: s.queue.filter((q) => q !== id) }));
    await refresh();
  };

  async function work() {
    if (running || get().paused) return;
    const id = get().queue[0];
    if (!id) return;
    const abort = new AbortController();
    running = { id, abort };
    set({ current: { id, done: 0, total: 1 } });
    try {
      const game = await api.game(id);
      if (game.reviewed) return await finished(id);
      const line = importPgn(game.pgn).games[0]?.line;
      if (!line) throw new Error('This game has no moves to analyse.');
      const review = await analyseGame(line, reviewEngines, {
        book: await loadBook(),
        depth: useSettings.getState().settings.depth,
        signal: abort.signal,
        onProgress: (done, total) => set({ current: { id, done, total } }),
      });
      // While the engine was busy the side may have been chosen, or another tab may have finished.
      const now = await api.game(id);
      if (!now.reviewed) await api.saveReview(id, reviewUpdate(line, review, now.side));
      await finished(id);
    } catch (error) {
      if (!abort.signal.aborted) {
        console.error(error);
        set((s) => ({
          queue: s.queue.filter((q) => q !== id),
          failed: { ...s.failed, [id]: error instanceof Error ? error.message : 'The analysis failed.' },
        }));
      }
    } finally {
      running = null;
      set({ current: null });
      void work();
    }
  }

  const enqueue = (ids: string[], front = false) => {
    set((s) => {
      const rest = s.queue.filter((id) => !ids.includes(id));
      const failed = { ...s.failed };
      for (const id of ids) delete failed[id];
      return { queue: front ? [...ids, ...rest] : [...rest, ...ids], failed };
    });
    void work();
  };

  return {
    games: [],
    mistakes: [],
    loaded: false,
    queue: [],
    current: null,
    paused: false,
    failed: {},

    async load() {
      await refresh();
      const waiting = get().games.filter((g) => !g.reviewed).map((g) => g.id);
      if (waiting.length) enqueue(waiting);
    },

    async add(game) {
      const result = await api.addGame(game);
      await refresh();
      if (!get().games.find((g) => g.id === result.id)?.reviewed) enqueue([result.id], true);
      return result;
    },

    async importText(text, newestFirst = false) {
      const { games, skipped } = importPgn(text);
      const report: ImportReport = { ids: [], added: 0, known: 0, skipped, problems: [] };
      if (!games.length) return report;
      const { names } = useSettings.getState().settings;
      const { name, sideOf } = detectSide(games, names);
      if (name) useSettings.getState().addName(name);
      const book = await loadBook().catch(() => null);
      for (const game of games) {
        const opening = book?.nameOf(epds(game.line))?.name ?? null;
        try {
          const { id, existed } = await api.addGame(toNewGame(game, sideOf(game), opening));
          report.ids.push(id);
          if (existed) report.known++;
          else report.added++;
          if (game.problem) report.problems.push(`${game.white} vs ${game.black}: ${game.problem}`);
        } catch (error) {
          // One odd game must not cost the user the rest of the file.
          if (error instanceof ApiError && error.status === 0) throw error;
          report.skipped.push(`${game.white} vs ${game.black}: ${(error as Error).message}`);
        }
      }
      await refresh();
      const fresh = report.ids.filter((id) => !get().games.find((g) => g.id === id)?.reviewed);
      if (fresh.length) enqueue(newestFirst ? fresh.reverse() : fresh, newestFirst || fresh.length === 1);
      return report;
    },

    analyseNow(id) {
      if (running && running.id !== id) running.abort.abort();
      set({ paused: false });
      enqueue([id], true);
    },

    setPaused(paused) {
      set({ paused });
      if (paused) running?.abort.abort();
      else void work();
    },

    async setSide(id, side) {
      await assign(id, side);
      await refresh();
    },

    async claim(name) {
      const mine = name.toLowerCase();
      const found = get().games.flatMap((game) => {
        const white = game.white.toLowerCase() === mine;
        const black = game.black.toLowerCase() === mine;
        return !game.side && white !== black ? [{ id: game.id, side: white ? ('white' as const) : ('black' as const) }] : [];
      });
      for (const { id, side } of found) await assign(id, side);
      if (found.length) await refresh();
      return found.length;
    },

    refresh,

    async remove(id) {
      if (running?.id === id) running.abort.abort();
      set((s) => ({ queue: s.queue.filter((q) => q !== id) }));
      await api.deleteGame(id);
      await refresh();
    },

    async attempt(id, solved) {
      const next = await api.attempt(id, solved);
      set((s) => ({ mistakes: s.mistakes.map((m) => (m.id === id ? { ...m, ...next } : m)) }));
    },
  };
});
