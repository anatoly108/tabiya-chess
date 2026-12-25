// Brings the user's finished games over from chess.com: all of them once, then the new ones.
import { create } from 'zustand';
import { api } from './api.ts';
import { useLibrary } from './library.ts';
import { useSettings } from './settings.ts';

const DAY = 86_400;

type Store = {
  /** Games brought in so far while a check runs, otherwise null. */
  running: number | null;
  /** When a check last worked. */
  checked: number | null;
  error: string | null;
  /** Brings in the games that ended since the last time. Returns how many. */
  check: () => Promise<number>;
  /** Remembers the player and brings in all their games. */
  connect: (name: string) => Promise<number>;
};

export const useChessCom = create<Store>((set, get) => {
  const player = () => useSettings.getState().settings.chessCom;
  let current: Promise<number> | null = null;

  async function bringIn(): Promise<number> {
    // Another window may have been here in the meantime.
    await useSettings.getState().load();
    const chosen = player();
    if (!chosen) return 0;
    const { name, since } = chosen;
    // The month of the last known game may have grown. A day of slack, as months end at different
    // times around the world.
    const from = new Date((since - DAY) * 1000).toISOString().slice(0, 7).replace('-', '/');
    let added = 0;
    // One request at a time, as chess.com asks.
    for (const month of await api.chessComMonths(name)) {
      if (month < from) continue;
      const fresh = (await api.chessComGames(name, month)).filter((game) => game.ended > since);
      if (player()?.name !== name) break;
      if (!fresh.length) continue;
      const pgns = fresh.flatMap(({ pgn }) => pgn ?? []);
      if (pgns.length) added += (await useLibrary.getState().importText(pgns.join('\n\n'), true)).added;
      // Remembered month by month: an interrupted import goes on where it stopped, and a game the
      // user deleted does not come back.
      useSettings.getState().reached(name, fresh.at(-1)!.ended);
      set({ running: added });
    }
    return added;
  }

  async function run(): Promise<number> {
    set({ running: 0, error: null });
    try {
      // With two windows open, the second one leaves the work to the first.
      const added = await navigator.locks.request('chess.com', { ifAvailable: true }, (lock) => (lock ? bringIn() : 0));
      set({ checked: Date.now() });
      return added;
    } catch (error) {
      set({ error: (error as Error).message });
      throw error;
    } finally {
      set({ running: null });
      current = null;
    }
  }

  return {
    running: null,
    checked: null,
    error: null,

    async check() {
      if (!player()) return 0;
      return (current ??= run());
    },

    async connect(name) {
      await current?.catch(() => undefined);
      // Fails here for a mistyped name, before anything is remembered.
      await api.chessComMonths(name);
      useSettings.getState().addName(name);
      useSettings.getState().change({ chessCom: { name, since: 0 } });
      await useLibrary.getState().claim(name);
      return get().check();
    },
  };
});

export const newGames = (n: number) => `${n} new ${n === 1 ? 'game' : 'games'} from chess.com`;
