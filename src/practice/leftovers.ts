// What was left in the middle: decks and drills. It is kept while the tab is open, so that a look at the game
// an exercise comes from does not deal new ones. A phone closes an app whenever it likes, so there it is
// written down.
import { PHONE } from '../phone/here.ts';

/** After some hours nobody expects to find it again. */
const FRESH = 3 * 3_600_000;

type Kept<T> = { value: T; at: number };

/** Nothing when it has another form than expected, or the app would never open again. */
function read<T>(key: string): Map<string, Kept<T>> {
  if (!PHONE) return new Map();
  try {
    return new Map(JSON.parse(localStorage.getItem(key) ?? '[]') as [string, Kept<T>][]);
  } catch {
    return new Map();
  }
}

/**
 * Things that can be left in the middle, each under its own name. `key` is where a phone writes them down,
 * and needs another name when their form changes. `lasting` is how long they are good for.
 */
export function leftovers<T>(key: string, lasting = FRESH) {
  const all = read<T>(key);
  const fresh = (kept: Kept<T> | undefined) => Date.now() - (kept?.at ?? 0) < lasting;
  return {
    /** Null once there is nothing left to do. */
    keep(name: string, value: T | null) {
      if (value === null) all.delete(name);
      else all.set(name, { value, at: Date.now() });
      if (!PHONE) return;
      try {
        localStorage.setItem(key, JSON.stringify([...all].filter(([, kept]) => fresh(kept))));
      } catch {
        // Then it lasts as long as the app is open.
      }
    },
    left(name: string): T | null {
      const kept = all.get(name);
      return fresh(kept) ? kept!.value : null;
    },
  };
}
