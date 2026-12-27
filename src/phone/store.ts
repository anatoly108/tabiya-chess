// The phone's own copy of what there is to practise, in parts as they came from the Mac, and what was done
// here since. The copy itself is never changed: the results are counted on top of it until the Mac has them.
import { attempted, finishedToo, remembered, type Change, type Numbered, type SyncAnswer } from '../../shared/changes.ts';
import { MEETINGS, news, told, type Copy, type Meeting } from '../../shared/moved.ts';

const NAME = 'tabiya';
const [PARTS, WAITING, OWN] = ['parts', 'waiting', 'own'];

let opened: Promise<IDBDatabase> | null = null;

const database = () =>
  (opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore(PARTS, { keyPath: 'name' });
      // The numbers go on for ever, also after the list has been emptied, so the Mac never counts one twice.
      db.createObjectStore(WAITING, { keyPath: 'n', autoIncrement: true });
      db.createObjectStore(OWN);
    };
    request.onsuccess = () => {
      const db = request.result;
      // An iPhone can cut the connection while the app is in the background.
      db.onclose = () => (opened = null);
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => {
      opened = null;
      reject(request.error!);
    };
  }));

const result = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error!);
  });

type Stores = Record<'parts' | 'waiting' | 'own', IDBObjectStore>;

/** Does something with the copy, all of it or nothing. Once more with a new connection when the old one is gone. */
async function run<T>(mode: IDBTransactionMode, job: (stores: Stores) => Promise<T>, again = true): Promise<T> {
  let transaction: IDBTransaction;
  try {
    transaction = (await database()).transaction([PARTS, WAITING, OWN], mode);
  } catch (error) {
    opened = null;
    if (!again) throw error;
    return run(mode, job, false);
  }
  const finished = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('The copy on this phone could not be changed.'));
  });
  finished.catch(() => undefined);
  const value = await job({ parts: transaction.objectStore(PARTS), waiting: transaction.objectStore(WAITING), own: transaction.objectStore(OWN) });
  await finished;
  return value;
}

type Part = { name: string; stamp: string; value: unknown };

/** A part as the Mac sent it, and the results that it does not know yet. Both are read at the same moment. */
export const current = <T>(name: string) =>
  run('readonly', async ({ parts, waiting }) => {
    const [part, changes] = await Promise.all([result<Part | undefined>(parts.get(name)), result<Numbered[]>(waiting.getAll())]);
    return { value: part?.value as T | undefined, changes };
  });

const listeners = new Set<() => void>();
/** Calls back after something was done here that the Mac does not know yet. */
export const whenDone = (listener: () => void) => void listeners.add(listener);

export async function add(change: Change) {
  await run('readwrite', ({ waiting }) => result(waiting.add(change)));
  for (const listener of listeners) listener();
}

/** What the Mac has to be told, and what it has told already. */
export const toSend = () =>
  run('readonly', async ({ parts, waiting }) => {
    const have: Record<string, string> = {};
    const reading = new Promise<void>((resolve, reject) => {
      const cursor = parts.openCursor();
      cursor.onerror = () => reject(cursor.error!);
      cursor.onsuccess = () => {
        const at = cursor.result;
        if (!at) return resolve();
        const { name, stamp } = at.value as Part;
        have[name] = stamp;
        at.continue();
      };
    });
    const [changes] = await Promise.all([result<Numbered[]>(waiting.getAll()), reading]);
    return { changes, have };
  });

/** The copy with everything counted that was done here since. */
async function counted({ parts, waiting }: Stores): Promise<Copy> {
  const part = async <K extends keyof Copy>(name: K, empty: Copy[K]) => ((await result<Part | undefined>(parts.get(name)))?.value as Copy[K] | undefined) ?? empty;
  const [games, mistakes, done, memory, changes] = await Promise.all([part('games', []), part('mistakes', []), part('done', []), part('memory', {}), result<Numbered[]>(waiting.getAll())]);
  return {
    games,
    mistakes: changes.reduce((all, change) => (change.type === 'attempt' ? attempted(all, change) : all), mistakes),
    done: changes.reduce((all, change) => (change.type === 'done' ? finishedToo(all, change) : all), done),
    memory: changes.reduce(remembered, memory),
  };
}

/** Takes over what the Mac sent. What it has counted is no longer waiting. Returns whether anything is different now, and what went across. */
export const take = ({ applied, stamps, parts: fresh }: SyncAnswer, now: number) =>
  run('readwrite', async (stores) => {
    const { parts, waiting, own } = stores;
    const [names, before, changes, log] = await Promise.all([
      result(parts.getAllKeys()),
      counted(stores),
      result<Numbered[]>(waiting.getAll(IDBKeyRange.upperBound(applied))),
      result<Meeting[] | undefined>(own.get('meetings')),
    ]);
    const gone = names.filter((name) => !(String(name) in stamps));
    for (const name of gone) parts.delete(name);
    for (const [name, value] of Object.entries(fresh)) parts.put({ name, stamp: stamps[name]!, value } satisfies Part);
    waiting.delete(IDBKeyRange.upperBound(applied));
    own.put(now, 'synced');
    const meeting: Meeting = { at: now, sent: told(changes), came: news(before, await counted(stores)) };
    if (meeting.sent.length + meeting.came.length) own.put([meeting, ...(log ?? [])].slice(0, MEETINGS), 'meetings');
    return { different: gone.length + Object.keys(fresh).length > 0, meeting };
  });

/** How much the Mac does not know yet: all changes, and how many of them are something the user finished. */
export const countWaiting = () =>
  run('readonly', async ({ waiting }) => {
    const changes = await result<Numbered[]>(waiting.getAll());
    // A solved pattern is a finished exercise, and also progress with the pattern.
    return { waiting: changes.length, results: changes.filter((change) => change.type === 'done' || (change.type === 'progress' && change.key !== 'patterns')).length };
  });

/** Things about this phone only: the key it is known by, when it last met the Mac, and how its board looks. */
export type Own = { key: string; synced: number; settings: Record<string, unknown>; /** What went across lately, the latest first. */ meetings: Meeting[] };
export const readOwn = <K extends keyof Own>(name: K) => run('readonly', ({ own }) => result<Own[K] | undefined>(own.get(name)));
export const writeOwn = <K extends keyof Own>(name: K, value: Own[K]) => run('readwrite', async ({ own }) => void (await result(own.put(value, name))));
