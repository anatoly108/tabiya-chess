// The app itself is kept on the phone too, by a service worker that the Mac hands out: see server/phone/sw.js.

const workers = () => (typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null);

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Fetches the whole app onto the phone. Ends when all of it is there, or fails when something came in between. */
export async function keepApp(): Promise<void> {
  const container = workers();
  if (!container) throw new Error('This browser cannot keep the app. Open it in Safari.');
  const registration = await container.register('/sw.js', { updateViaCache: 'none' });
  if (registration.active) return;
  const coming = registration.installing ?? registration.waiting;
  await new Promise<void>((resolve, reject) => {
    const look = () => {
      if (registration.active) resolve();
      else if (coming?.state === 'redundant') reject(new Error('The app could not be copied completely.'));
    };
    coming?.addEventListener('statechange', look);
    look();
  });
}

/** Whether the whole app is on this phone. */
export const isKept = async () => !!(await workers()?.getRegistration())?.active;

/** Asks the Mac for a new version, which is put in place the next time that nobody is in the middle of something. */
export const lookForUpdate = async () => void (await (await workers()?.getRegistration())?.update());

const TRIED = 'tabiya-updated';

/** Puts a new version in place if there is one, and starts over with it. Otherwise nothing happens. */
export async function takeUpdate(): Promise<boolean> {
  const container = workers();
  const waiting = (await container?.getRegistration().catch(() => undefined))?.waiting;
  // If it did not work a moment ago, it would not work now either.
  if (!container || !waiting || Date.now() - Number(sessionStorage.getItem(TRIED)) < 60_000) return false;
  sessionStorage.setItem(TRIED, String(Date.now()));
  const taken = new Promise<boolean>((resolve) => container.addEventListener('controllerchange', () => resolve(true), { once: true }));
  waiting.postMessage('now');
  if (!(await Promise.race([taken, wait(4000).then(() => false)]))) return false;
  location.reload();
  return true;
}

/** The same at once, because somebody asked for it. Starts over when it has worked. */
export async function updateNow(): Promise<void> {
  const registration = await workers()?.getRegistration();
  await registration?.update();
  const coming = registration?.installing;
  if (coming)
    await new Promise<void>((resolve) => {
      const look = () => coming.state !== 'installing' && resolve();
      coming.addEventListener('statechange', look);
      look();
    });
  sessionStorage.removeItem(TRIED);
  if (!(await takeUpdate())) throw new Error('The new version did not arrive completely. Stay near your Mac and try again.');
}
