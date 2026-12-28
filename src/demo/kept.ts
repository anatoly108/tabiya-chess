// What the demo remembers stays in the browser of the visitor. Every tab that shows the demo works with the same.
import { EMPTY, Shelf, type Contents } from './shelf.ts';

const NAME = 'tabiya-demo';
/** Goes up when the demo begins somewhere else. Then everybody starts anew. */
const SAMPLE = 1;
const PARTS = Object.keys(EMPTY) as (keyof Contents)[];

let opened: Promise<IDBDatabase | null> | null = null;
/** Null when the browser keeps nothing, as in some private windows. Then the demo starts anew with every visit. */
const database = () =>
  (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error!);
  }).then(
    (db) => {
      db.onclose = () => (opened = null);
      return db;
    },
    () => null,
  ));

const answer = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error!);
  });
/** When everything is written. */
const written = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error!);
  });
const storeOf = (db: IDBDatabase) => db.transaction(NAME, 'readwrite').objectStore(NAME);

type Copy = {
  contents: Contents;
  /** The day of the first visit. Sam's last game was a few days before it, and gets older from then on. */
  since: string;
  /** How often something had been changed by then, in any tab. */
  changes: number;
};
/** What this tab saw last. */
let copy: Copy | null = null;

/** Written out, so that no other build of the app has these games in it. */
const sample = import.meta.env.MODE === 'demo' ? () => import('./sample.ts').then((m) => m.sample()) : null;
let first: Promise<Copy> | null = null;
const begin = () => (first ??= sample!().then((contents) => ({ contents, since: new Date().toLocaleDateString('sv'), changes: 0 })));

/** Once everything is to be forgotten, this page has nothing to say any more. */
let leaving = false;

/** Does something with everything there is, in one go: what happens in another tab comes before it or after it. */
export async function withShelf<T>(act: (shelf: Shelf) => T): Promise<T> {
  if (leaving) return new Promise(() => undefined);
  const db = await database();
  if (!db) return act(new Shelf((copy ??= await begin()).contents));
  let store = storeOf(db);
  const about = () => Promise.all([answer(store.get('version')), answer(store.get('changes'))]);
  let [version, changes] = await about();
  if (version !== SAMPLE) {
    const { contents, since } = await begin();
    store = storeOf(db);
    // Another tab may have been faster.
    [version, changes] = await about();
    if (version !== SAMPLE) {
      changes = 0;
      for (const [key, value] of Object.entries({ version: SAMPLE, since, changes, ...contents })) store.put(value, key);
    }
  }
  if (!copy || copy.changes !== changes) {
    const [since, ...parts] = await Promise.all(['since', ...PARTS].map((key) => answer(store.get(key))));
    copy = { since, changes, contents: Object.fromEntries(PARTS.map((part, i) => [part, parts[i]])) as Contents };
  }
  const { contents } = copy;
  const changed = new Set<keyof Contents>();
  const result = act(new Shelf(contents, (part) => changed.add(part)));
  if (changed.size) {
    for (const part of changed) store.put(contents[part], part);
    store.put(++copy.changes, 'changes');
    await written(store.transaction);
  }
  return result;
}

export const firstDay = () => withShelf(() => copy!.since);

/** Forgets what the visitor did. What other pages of the same website keep in this browser is not ours. */
export async function startOver() {
  leaving = true;
  const db = await database();
  if (db) {
    const store = storeOf(db);
    store.clear();
    await written(store.transaction);
  }
  for (const key of Object.keys(localStorage)) if (key === 'theme' || key.startsWith('tabiya')) localStorage.removeItem(key);
  // A game with a clock is saved once more when its page goes away.
  Storage.prototype.setItem = () => undefined;
  location.reload();
}
