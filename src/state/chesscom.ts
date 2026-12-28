// Brings the user's finished games over from chess.com: all of them once, then the new ones.
//
// chess.com hands out the same list for half an hour, counted from when somebody asks for it. A
// game that has just ended may therefore be missing, and there are three things to do about it:
// - Nobody asks in the first seconds after a game, as that list would be without it until the next.
// - Each time control has a list of its own. While the one of the month is old, those are looked at too.
// - If a game can still be missing, the user hears from when the list is, and Tabiya looks once more
//   as soon as there is a new one.
import { create } from 'zustand';
import type { GameList } from '../../shared/types.ts';
import { toast } from '../ui/bits.tsx';
import { api } from './api.ts';
import { useLibrary } from './library.ts';
import { useSettings } from './settings.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** So long after its end a game is in every list that is made. */
const SETTLED = 10_000;
/** A list is handed out for this long, and a copy that was made of it on the way for this long. */
const SAME_LIST = 31 * MINUTE;
const SAME_COPY = 5.5 * MINUTE;

type Store = {
  /** Games brought in so far while a check runs, otherwise null. */
  running: number | null;
  /** When a check last worked. */
  checked: number | null;
  error: string | null;
  /** There was nothing new, but only in a list from back then. `again` is when Tabiya looks once more. */
  behind: { from: number; again: number } | null;
  /** Brings in the games that ended since the last time. Returns how many. */
  check: () => Promise<number>;
  /** The same for someone who has just come here, perhaps from a game. Speaks up only when there is a new one. */
  look: () => Promise<void>;
  /** Remembers the player and brings in all their games. */
  connect: (name: string) => Promise<number>;
};

const monthOf = (time: number) => new Date(time).toISOString().slice(0, 7).replace('-', '/');

/** The months in which games have ended since then. A day of slack, as months end at different times around the world. */
function monthsSince(time: number): string[] {
  const months: string[] = [];
  const last = monthOf(Date.now() + DAY);
  for (const at = new Date(time - DAY); monthOf(+at) <= last; at.setUTCMonth(at.getUTCMonth() + 1, 1)) months.push(monthOf(+at));
  return months;
}

/** The time controls the user has played lately, such as "600/5". */
function controlsOf(name: string): string[] {
  const own = useLibrary.getState().games.filter(({ source, white, black }) => source === 'imported' && [white, black].some((player) => player.toLowerCase() === name.toLowerCase()));
  const controls = own.slice(0, 10).flatMap(({ control }) => {
    const [, time, increment = '0'] = /^(\d+)(?:\+(\d+))?$/.exec(control ?? '') ?? [];
    return time ? [`${time}/${increment}`] : [];
  });
  return [...new Set(controls)].slice(0, 2);
}

export const useChessCom = create<Store>((set, get) => {
  const player = () => useSettings.getState().settings.chessCom;
  let current: Promise<number> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** How many games came in, from when the list is that has all the usual ones, and from when the oldest list is. */
  async function bringIn(): Promise<{ added: number; from: number; oldest: number }> {
    // Another window may have been here in the meantime.
    const { load, reached, cameEarly } = useSettings.getState();
    await load();
    const chosen = player();
    let added = 0;
    const take = async ({ games }: GameList) => {
      const { since, early = [] } = player()!;
      const fresh = games.filter(({ ended }) => ended > since && !early.includes(ended));
      const pgns = fresh.flatMap(({ pgn }) => pgn ?? []);
      if (pgns.length) added += (await useLibrary.getState().importText(pgns.join('\n\n'), true)).added;
      if (fresh.length) set({ running: added });
      return fresh.map(({ ended }) => ended);
    };

    let month = Date.now();
    const others: number[] = [];
    if (chosen) {
      const { name, since } = chosen;
      const still = () => player()?.name === name;
      // One request at a time, as chess.com asks.
      for (const which of since ? monthsSince(since * 1000) : await api.chessComMonths(name)) {
        const list = await api.chessComGames(name, which);
        if (!still()) break;
        month = Math.min(month, list.made);
        await take(list);
        // Remembered month by month: an interrupted import goes on where it stopped, and a game the
        // user deleted does not come back.
        if (list.games.length) reached(name, list.games.at(-1)!.ended);
      }
      if (Date.now() - month > 5000)
        for (const control of controlsOf(name)) {
          // Everything will be in the list of the month as well, so it does not matter when this one fails.
          const list = still() && (await api.chessComGames(name, `live/${control}`).catch(() => null));
          if (!list || !still()) break;
          others.push(list.made);
          cameEarly(name, await take(list));
        }
    }
    return { added, from: Math.max(month, others.length ? Math.min(...others) : 0), oldest: Math.min(month, ...others) };
  }

  async function run(wait = 0): Promise<number> {
    clearTimeout(timer);
    set({ running: 0, error: null, behind: null });
    try {
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      // With two windows open, the second one leaves the work to the first.
      const found = await navigator.locks.request('chess.com', { ifAvailable: true }, (lock) => (lock ? bringIn() : null));
      const now = Date.now();
      set({ checked: now });
      if (found && !found.added && now - found.oldest > MINUTE) {
        const again = Math.max(found.oldest + SAME_LIST, now + SAME_COPY);
        timer = setTimeout(() => void quietly(), again - now);
        if (now - found.from > MINUTE) set({ behind: { from: found.from, again } });
      }
      return found?.added ?? 0;
    } catch (error) {
      set({ error: (error as Error).message });
      throw error;
    } finally {
      set({ running: null });
      current = null;
    }
  }

  async function quietly(wait?: number) {
    if (!player() || document.visibilityState === 'hidden') return;
    const added = await (current ??= run(wait)).catch(() => 0);
    if (added) toast(newGames(added));
  }

  return {
    running: null,
    checked: null,
    error: null,
    behind: null,

    async check() {
      if (!player()) return 0;
      return (current ??= run());
    },

    look: () => quietly(SETTLED),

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
