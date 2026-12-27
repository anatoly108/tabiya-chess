// Brings the phone and the Mac together whenever they meet: what was done here goes to the Mac, and what is
// new there comes here. In between the phone works on its own.
import { create } from 'zustand';
import { PROTOCOL, type SyncAnswer, type SyncRequest } from '../../shared/changes.ts';
import type { Meeting } from '../../shared/moved.ts';
import { ApiError, wordsFor } from '../state/errors.ts';
import { useLibrary } from '../state/library.ts';
import { useSettings } from '../state/settings.ts';
import { VERSION } from './here.ts';
import { isKept, keepApp, lookForUpdate } from './keep.ts';
import { countWaiting, readOwn, take, toSend, whenDone, writeOwn } from './store.ts';

/** here: the last try worked. away: nobody answered. refused: the Mac does not know this phone any more. */
export type Contact = 'unknown' | 'here' | 'away' | 'refused' | 'failed';

type SyncStore = {
  /** Null until it is known. */
  connected: boolean | null;
  running: boolean;
  contact: Contact;
  problem: string | null;
  /** When the phone last met the Mac. */
  synced: number | null;
  /** Changes that the Mac does not have yet, and how many of them are finished exercises. */
  waiting: number;
  results: number;
  /** The times when something went across, the latest first. */
  meetings: Meeting[];
  /** Whether the whole app is on the phone, so that it opens anywhere. */
  kept: boolean;
  /** The Mac has a newer version of the app. */
  newer: boolean;
  /** Looks up how things stood the last time. */
  begin: () => Promise<void>;
  /** Connects with the code that the Mac shows, and fetches everything. */
  connect: (code: string) => Promise<void>;
  /** Returns what went across, or null when they did not meet. */
  sync: () => Promise<Meeting | null>;
};

/** At home the Mac answers at once. Nobody should wait for it on the train. */
const HELLO = 3500;
const PATIENCE = 120_000;
/** Some results one after the other go to the Mac together. */
const TOGETHER = 4000;
const AGAIN = 60_000;
/** Something may be new on the Mac after this long. */
const STALE = 10 * 60_000;
/** A phone that was just picked up needs a moment until it is on the Wi-Fi. */
const MOMENT = 8000;

const AWAY = 'Your Mac was not found.';

async function call(path: string, options: RequestInit, patience: number): Promise<Response> {
  try {
    return await fetch(path, { cache: 'no-store', ...options, signal: AbortSignal.timeout(patience) });
  } catch {
    throw new ApiError(AWAY, 0);
  }
}

const post = (path: string, body: unknown, key?: string) =>
  call(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key && { Authorization: `Bearer ${key}` }) }, body: JSON.stringify(body) }, PATIENCE);

async function read<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok) throw new ApiError(data?.error ?? 'Your Mac did not understand this phone.', response.status);
  // Gone in the middle of the answer.
  if (!data) throw new ApiError(AWAY, 0);
  return data;
}

const nameOf = (agent: string) => (/iPhone/.test(agent) ? 'iPhone' : /iPad|Macintosh/.test(agent) ? 'iPad' : /Android/.test(agent) ? 'Android phone' : 'Phone');

/** One exchange with the Mac. Returns whether anything here is different now, and what went across. */
async function exchange(): Promise<{ different: boolean; meeting: Meeting; newer: boolean }> {
  await call('/api/hello', {}, HELLO);
  const key = await readOwn('key');
  const { changes, have } = await toSend();
  const answer = await read<SyncAnswer>(await post('/api/sync', { protocol: PROTOCOL, changes, have } satisfies SyncRequest, key));
  const taken = await take(answer, Date.now());
  // The Mac shows it as well. If that does not get through, the next time will do.
  if (answer.meeting) void post(`/api/sync/${answer.meeting}`, { came: taken.meeting.came }, key).catch(() => undefined);
  const newer = answer.version !== '' && answer.version !== VERSION;
  if (newer) void lookForUpdate().catch(() => undefined);
  return { ...taken, newer };
}

/** The first exchange. A key from the last time will do, when only what came after it went wrong. */
async function enter(code: string): Promise<void> {
  if (await readOwn('key')) {
    try {
      return void (await exchange());
    } catch (error) {
      if ((error as ApiError).status !== 401) throw error;
    }
  }
  await call('/api/hello', {}, HELLO * 2);
  const { key } = await read<{ key: string }>(await post('/api/pair', { code, name: nameOf(navigator.userAgent) }));
  await writeOwn('key', key);
  await exchange();
}

/** The pages show what the phone has now. */
const renew = () => Promise.all([useSettings.getState().load(), useLibrary.getState().refresh()]);

export const useSync = create<SyncStore>((set, get) => {
  let running: Promise<Meeting | null> | null = null;
  let soon: ReturnType<typeof setTimeout> | undefined;
  let tried = 0;
  let watching = false;

  async function run(): Promise<Meeting | null> {
    set({ running: true });
    tried = Date.now();
    try {
      // The app can be open twice, in Safari and in another tab. One of them is enough.
      const { different, meeting, newer } = await navigator.locks.request('sync', exchange);
      set({ contact: 'here', problem: null, synced: meeting.at, newer, meetings: (await readOwn('meetings')) ?? [], ...(await countWaiting()) });
      if (different) await renew();
      // Done while the others were on their way.
      if (get().waiting) later(TOGETHER);
      return meeting;
    } catch (error) {
      const { status } = error as ApiError;
      set({ contact: status === 0 ? 'away' : status === 401 ? 'refused' : 'failed', problem: status === 0 ? null : wordsFor(error as Error) });
      // The Mac has moved on, and the app here has to do the same before they understand each other again.
      if (status === 409) {
        set({ newer: true });
        void lookForUpdate().catch(() => undefined);
      }
      return null;
    } finally {
      running = null;
      set({ running: false });
    }
  }

  const sync = () => (get().connected ? (running ??= run()) : Promise.resolve(null));
  const later = (ms: number) => {
    clearTimeout(soon);
    soon = setTimeout(() => void sync(), ms);
  };
  const keep = () => keepApp().then(() => set({ kept: true }));

  whenDone(() => {
    void countWaiting().then(set);
    // On the way there is no point in trying after every exercise.
    if (get().contact !== 'away' || Date.now() - tried > AGAIN) later(TOGETHER);
  });

  /** From now on the phone uses every occasion. */
  function watch() {
    const visible = () => document.visibilityState === 'visible';
    const meet = async () => {
      if (!visible()) return;
      await sync();
      if (get().contact === 'away') later(MOMENT);
    };
    void meet();
    if (watching) return;
    watching = true;
    document.addEventListener('visibilitychange', () => void meet());
    addEventListener('online', () => void meet());
    // The Mac may wake up while the app is open.
    setInterval(() => {
      const { waiting, synced } = get();
      if (visible() && (waiting > 0 || Date.now() - (synced ?? 0) > STALE)) void sync();
    }, AGAIN);
  }

  return {
    connected: null,
    running: false,
    contact: 'unknown',
    problem: null,
    synced: null,
    waiting: 0,
    results: 0,
    meetings: [],
    kept: false,
    newer: false,

    async begin() {
      const [key, synced, meetings = [], waiting, kept] = await Promise.all([readOwn('key'), readOwn('synced'), readOwn('meetings'), countWaiting(), isKept().catch(() => false)]);
      set({ connected: key !== undefined && synced !== undefined, synced: synced ?? null, meetings, ...waiting, kept });
      if (!get().connected) return;
      watch();
      if (!kept) void keep().catch(() => undefined);
    },

    async connect(code) {
      set({ running: true, problem: null });
      try {
        await navigator.locks.request('sync', () => enter(code));
        await renew();
        await keep();
        // Asks the phone to hold on to all this also when room gets short.
        void navigator.storage?.persist?.().catch(() => false);
      } finally {
        set({ running: false });
      }
      await get().begin();
    },

    sync,
  };
});
