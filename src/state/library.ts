// Every game the user has played here or imported, and the queue that analyses them.
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { Color, DoneExercise, GameSummary, Mistake, NewGame, Outcome } from '../../shared/types.ts';
import { epds, type GameLine } from '../chess/game.ts';
import { detectSide, importPgn, toNewGame } from '../chess/pgn.ts';
import { reviewEngines } from '../engine/browser.ts';
import { loadBook } from '../play/openings.ts';
import { keyOf, type Card } from '../practice/cards.ts';
import { RULES, analyseGame, judgeGame, strengthOf, type Kept, type Review } from '../review/analyse.ts';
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
  /** Exercises finished at least once, the latest first. */
  done: DoneExercise[];
  loaded: boolean;
  /** Games to analyse: new ones, then those waiting for a second, deeper look. */
  queue: string[];
  /** The one being analysed, and how much of it is done, from 0 to 1. */
  current: { id: string; share: number } | null;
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
  /** Decides when a position from the user's own games comes back. */
  attempt: (id: string, solved: boolean) => Promise<void>;
  /** Remembers a finished exercise, so that it can be played again. */
  finish: (card: Card, outcome: Outcome) => Promise<void>;
};

/** `again` is a second, deeper look at a game that already has a review. */
let running: { id: string; again: boolean; abort: AbortController } | null = null;

const wanted = () => strengthOf(useSettings.getState().settings.depth);

/**
 * A second look can take ten minutes. What it has found so far is kept in the browser, so that
 * after a reload it goes on where it was.
 */
const HALFWAY = 'tabiya-halfway';
const movesOf = ({ plies }: GameLine) => plies.map(({ uci }) => uci).join(' ');
function halfway(line: GameLine): Kept {
  try {
    const { moves, kept } = JSON.parse(localStorage.getItem(HALFWAY) ?? '{}') as { moves?: string; kept?: Kept };
    return (moves === movesOf(line) && kept) || {};
  } catch {
    return {};
  }
}
function keepHalfway(line: GameLine, kept: Kept) {
  try {
    localStorage.setItem(HALFWAY, JSON.stringify({ moves: movesOf(line), kept }));
  } catch {
    // Without room to store it, the game is looked at from the start next time.
  }
}

export const useLibrary = create<LibraryStore>((set, get) => {
  /** Nobody sees the games before they are judged by the rules of today: pages keep what they work out from the verdicts. */
  let judged: Promise<void> = Promise.resolve();

  const refresh = async () => {
    await judged;
    const [games, mistakes, done] = await Promise.all([api.games(), api.mistakes(), api.done()]);
    set({ games, mistakes, done, loaded: true });
  };

  /** Says which side the user was, and works out their mistakes again if the review is there. */
  const assign = async (id: string, side: Color) => {
    await api.setSide(id, side);
    const game = await api.game(id);
    const line = importPgn(game.pgn).games[0]?.line;
    if (line && game.review) await api.saveReview(id, reviewUpdate(line, game.review as Review, side));
  };

  /** Games judged by older rules get their verdicts again, from the analysis they have. */
  const judgeAgain = async () => {
    if ((await api.memory())['rules'] === RULES) return;
    const book = await loadBook();
    for (const { id, reviewed } of await api.games()) {
      if (!reviewed) continue;
      const { pgn, side, review, strength } = await api.game(id);
      const line = importPgn(pgn).games[0]?.line;
      const { positions } = review as Review;
      if (line && positions.length === line.plies.length + 1) await api.saveReview(id, reviewUpdate(line, { ...judgeGame(line, positions, book), strength }, side));
    }
    await api.remember('rules', RULES);
  };

  /** Games without a review keep their order; after them come second looks, the latest game first. */
  const arrange = (queue: string[]) => {
    const { games } = get();
    const reviewed = games.filter((g) => g.reviewed).map((g) => g.id);
    return [...queue.filter((id) => !reviewed.includes(id)), ...reviewed.filter((id) => queue.includes(id))];
  };

  /** Analyses a game and stores its review. A new game gets a quick look first, so that nobody waits for the thorough one. */
  const look = async (id: string, signal: AbortSignal) => {
    const game = await api.game(id);
    if (game.strength >= wanted()) return;
    const line = importPgn(game.pgn).games[0]?.line;
    if (!line) throw new Error('This game has no moves to analyse.');
    const kept = game.reviewed ? halfway(line) : {};
    let stored = Date.now();
    const review = await analyseGame(line, reviewEngines, {
      book: await loadBook(),
      depth: game.reviewed ? useSettings.getState().settings.depth : 'quick',
      signal,
      kept,
      onProgress: (share) => {
        set({ current: { id, share } });
        if (!game.reviewed || Date.now() - stored < 2000) return;
        stored = Date.now();
        keepHalfway(line, kept);
      },
    });
    // While the engine was busy the side may have been chosen, or another tab may have finished.
    const now = await api.game(id);
    if (now.strength < review.strength! || !now.reviewed) await api.saveReview(id, reviewUpdate(line, review, now.side));
  };

  async function work() {
    if (running || get().paused) return;
    const id = get().queue[0];
    if (!id) return reviewEngines.rest();
    const again = get().games.find((g) => g.id === id)?.reviewed ?? false;
    const abort = new AbortController();
    running = { id, again, abort };
    set({ current: { id, share: 0 } });
    try {
      // With the app open in two tabs, only one at a time takes a longer look: the other would do the same work again.
      await (again ? navigator.locks.request('second look', { signal: abort.signal }, () => look(id, abort.signal)) : look(id, abort.signal));
      await refresh();
      const more = (get().games.find((g) => g.id === id)?.strength ?? Infinity) < wanted();
      set((s) => ({ queue: arrange(more ? s.queue : s.queue.filter((q) => q !== id)) }));
    } catch (error) {
      if (!abort.signal.aborted) {
        console.error(error);
        set((s) => ({
          queue: s.queue.filter((q) => q !== id),
          failed: { ...s.failed, [id]: error instanceof Error ? error.message : 'The analysis failed.' },
        }));
      }
    } finally {
      if (again && !abort.signal.aborted) localStorage.removeItem(HALFWAY);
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
      return { queue: arrange(front ? [...ids, ...rest] : [...rest, ...ids]), failed };
    });
    // A second look can wait: it goes on once the new games are through.
    if (running?.again && get().queue[0] !== running.id) running.abort.abort();
    void work();
  };

  return {
    games: [],
    mistakes: [],
    done: [],
    loaded: false,
    queue: [],
    current: null,
    paused: false,
    failed: {},

    async load() {
      judged = judgeAgain().catch((error: unknown) => console.error(error));
      await refresh();
      const { games } = get();
      const fresh = games.filter((g) => !g.reviewed);
      const again = games.filter((g) => g.reviewed && g.strength < wanted());
      if (fresh.length + again.length) enqueue([...fresh, ...again].map((g) => g.id));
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

    async finish(card, outcome) {
      const key = keyOf(card);
      const entry = await api.recordDone(key, card, outcome);
      set((s) => ({ done: [entry, ...s.done.filter((d) => d.key !== key)] }));
    },
  };
});

/** The library without how far the analysis is: that moves on several times a second, and a page need not be drawn again for it. */
export const useGames = () => useLibrary(useShallow(({ current, ...rest }) => rest));
