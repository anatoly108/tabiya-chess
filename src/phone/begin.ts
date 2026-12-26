// What happens on the phone when the app is opened, before anything is shown.
import { leftDeck, readToday } from '../practice/today.ts';
import { navigate } from '../state/router.ts';
import { takeUpdate } from './keep.ts';

const PLACE = 'tabiya-place';
/** After this long nobody expects to go on in the middle of something. */
const FRESH = 3_600_000;

type Place = { url: string; at: number };

const hidden = () => document.visibilityState === 'hidden';

/** Pages where a new version of the app may start over without anybody losing anything. */
const quiet = () => /^\/(practice|learn|games|settings|you)?$/.test(location.pathname);

/** A deck that was finished, or not even begun, would start anew. */
function goesOn(url: string): boolean {
  const deck = /^\/practice\/([^/?]+)$/.exec(url)?.[1];
  if (!deck || ['done', 'see', 'openings'].includes(deck)) return true;
  const today = deck === 'today' ? readToday() : null;
  return today ? today.index < today.cards.length : leftDeck(decodeURIComponent(deck)) !== null;
}

/** An iPhone closes an app that is not looked at when it needs the room. Opened again soon, it is where it was. */
function goBack() {
  try {
    const place = JSON.parse(localStorage.getItem(PLACE) ?? 'null') as Place | null;
    if (location.pathname === '/' && place && Date.now() - place.at < FRESH && goesOn(place.url)) navigate(place.url, { replace: true });
  } catch {
    // Then it begins with the first page.
  }
}

/** Resolves to whether the app can be shown now. Otherwise it is about to start over with its new version. */
export async function begin(): Promise<boolean> {
  if (await takeUpdate().catch(() => false)) return false;
  goBack();
  const leave = () => localStorage.setItem(PLACE, JSON.stringify({ url: location.pathname + location.search, at: Date.now() } satisfies Place));
  addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => {
    if (hidden()) leave();
    // An app can stay open for days, so it is not only brought up to date when it starts.
    else if (quiet()) void takeUpdate().catch(() => undefined);
  });
  return true;
}
