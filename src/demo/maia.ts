// The demo fetches Maia straight from where it is published, once somebody wants to play against it, and
// keeps it in the browser.
import { MAIA, problemWith } from '../../shared/maia.ts';
import type { EngineStatus } from '../../shared/types.ts';

const CACHE = 'tabiya-maia';
const { url, size: total, sha256 } = MAIA;

const kept = async () => (await caches.open(CACHE)).match(url);
/** For the worker that runs it. */
export const keptMaia = async () => (await kept()) ?? Response.error();

let running: EngineStatus | null = null;

export async function maiaStatus(): Promise<EngineStatus> {
  if (running) return running;
  return (await kept()) ? { state: 'ready', done: total, total } : { state: 'missing', done: 0, total };
}

async function download() {
  try {
    const response = await fetch(url);
    if (!response.ok || !response.body) throw new Error(`The download answered with ${response.status}.`);
    const parts: Uint8Array<ArrayBuffer>[] = [];
    let done = 0;
    for (const reader = response.body.getReader(); ; ) {
      const { value } = await reader.read();
      if (!value) break;
      parts.push(value);
      running = { state: 'downloading', done: (done += value.length), total };
    }
    const file = new Blob(parts);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
    if ([...hash].map((byte) => byte.toString(16).padStart(2, '0')).join('') !== sha256) throw new Error('The downloaded file is damaged.');
    await (await caches.open(CACHE)).put(url, new Response(file));
    running = null;
  } catch (error) {
    running = { state: 'failed', done: 0, total, error: problemWith(error) };
  }
}

/** Starts the download unless it is here or on its way. */
export async function fetchMaia(): Promise<EngineStatus> {
  const status = await maiaStatus();
  if (status.state === 'ready' || status.state === 'downloading') return status;
  running = { state: 'downloading', done: 0, total };
  void download();
  return running;
}
