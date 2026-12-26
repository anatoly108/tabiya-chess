// Every game played here stays in the database together with its parallel games, so that any of
// them can be opened and continued later. The game on the board is also kept in the browser, which
// carries it through a reload or a moment without the local server.
import { create } from 'zustand';
import type { SavedGame } from '../../shared/types.ts';
import { turnOf } from '../chess/core.ts';
import { epds, fenAt, lastFen } from '../chess/game.ts';
import { api } from '../state/api.ts';
import { resetClocks } from './clock.ts';
import { loadBook } from './openings.ts';
import { activeGame, botName, floorOf, usePlay, type Session } from './store.ts';

type SavedStore = {
  games: SavedGame[];
  refresh: () => Promise<void>;
  remove: (id: string) => Promise<void>;
};

export const useSaved = create<SavedStore>((set) => ({
  games: [],
  async refresh() {
    set({ games: await api.sessions() });
  },
  async remove(id) {
    await turn(() => api.deleteSession(id));
    set((s) => ({ games: s.games.filter((g) => g.id !== id) }));
    if (onBoard === id) {
      forget();
      usePlay.getState().quit();
    }
  },
}));

/** The original game never goes away, so its id stands for the whole session. */
export const idOf = (session: Session) => session.order[0]!;

/** Nothing is worth keeping before the user has made a move. */
function begun(session: Session): boolean {
  const root = session.games[idOf(session)]!;
  const floor = floorOf(session, root);
  const first = turnOf(fenAt(root.line, floor)) === session.user ? 1 : 2;
  return session.order.length > 1 || root.line.plies.length - floor >= first;
}

/** Nothing for Stockfish, whose level is told by its rating. */
const opponentNote = ({ setup }: Session) => (setup.rival || setup.bot === 'person' ? botName(setup) : null);

async function describe(session: Session): Promise<SavedGame['about']> {
  const { line, end } = activeGame(session);
  const book = await loadBook().catch(() => null);
  return {
    opening: book?.nameOf(epds(line))?.name ?? null,
    user: session.user,
    elo: session.setup.elo,
    opponent: opponentNote(session),
    fen: lastFen(line),
    plies: line.plies.length,
    parallels: session.order.length - 1,
    end,
  };
}

// ---- Writing --------------------------------------------------------------------------------

/** The game on the board, and when this window last wrote or read it. Survives a reload. */
const SEEN = 'tabiya-game-saved';
let onBoard: string | null = null;
let seen = 0;
/** Changed since then. */
let changed: Session | null = null;
let timer: number | undefined;

const note = (id: string, savedAt: number) => {
  if (id !== onBoard) return;
  seen = savedAt;
  localStorage.setItem(SEEN, JSON.stringify({ id, savedAt }));
};
const forget = () => {
  clearTimeout(timer);
  changed = null;
};

// Requests take turns, so an older state can never arrive after a newer one.
let last: Promise<unknown> = Promise.resolve();
function turn<T>(job: () => Promise<T>): Promise<T> {
  const result = last.then(job);
  last = result.catch(() => undefined);
  return result;
}

/** Writes what has changed. Fails when the local server is away; the change is kept for the next time. */
export function keep(): Promise<void> {
  clearTimeout(timer);
  return turn(async () => {
    const session = changed;
    if (!session) return;
    const id = idOf(session);
    const about = await describe(session);
    const { savedAt } = await api.saveSession(id, about, session);
    note(id, savedAt);
    if (changed === session) changed = null;
    useSaved.setState((s) => ({ games: [{ id, savedAt, about }, ...s.games.filter((g) => g.id !== id)] }));
  });
}

function later(ms: number) {
  clearTimeout(timer);
  timer = window.setTimeout(() => void keep().catch(() => later(5000)), ms);
}

// ---- Reading --------------------------------------------------------------------------------

/** Puts a stored game on the board. The one that is there must have been kept before. */
export async function openSaved(id: string) {
  const { savedAt, session } = await turn(() => api.session(id));
  forget();
  onBoard = id;
  note(id, savedAt);
  written = session as Session;
  usePlay.getState().open(written);
  resetClocks();
}

/** Another window may have played on in the game that is on this board. */
export async function catchUp() {
  await useSaved.getState().refresh();
  const newest = useSaved.getState().games.find((g) => g.id === onBoard);
  if (newest && newest.savedAt > seen && !changed) await openSaved(newest.id);
}

/** What the database already holds, so that opening a game does not write it back. */
let written: Session | null = null;

export async function startKeeping() {
  const watch = (session: Session | null) => {
    const id = session && idOf(session);
    if (id !== onBoard) {
      onBoard = id;
      seen = 0;
      forget();
    }
    if (!session || session === written || !(begun(session) || seen)) return;
    changed = session;
    later(300);
  };

  const { session } = usePlay.getState();
  onBoard = session && idOf(session);
  try {
    const stored = JSON.parse(localStorage.getItem(SEEN) ?? 'null') as { id: string; savedAt: number } | null;
    if (stored && stored.id === onBoard) seen = stored.savedAt;
  } catch {
    // Not ours; the game is simply written again.
  }
  usePlay.subscribe(({ session: now }, { session: before }) => now !== before && watch(now));
  await catchUp().catch(() => undefined);
  watch(usePlay.getState().session);
}
