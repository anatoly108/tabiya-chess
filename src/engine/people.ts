// What people would play. Maia runs in a worker of its own, which is closed after a while without
// questions, because it holds on to a few hundred megabytes of memory.
import { create } from 'zustand';
import type { EngineStatus } from '../../shared/types.ts';
import { positionFromFen } from '../chess/core.ts';
import { api } from '../state/api.ts';
import { decode, encode, type HumanView, type MaiaInput, type MaiaOutput } from './maia.ts';
import type { Answer, Question } from './maia.worker.ts';
import { toLichess } from './ratings.ts';

const IDLE = 4 * 60_000;

let worker: Worker | null = null;
let rest: ReturnType<typeof setTimeout> | undefined;
let last = 0;
const waiting = new Map<number, { resolve: (output: MaiaOutput) => void; reject: (error: Error) => void }>();

function close(reason: string) {
  worker?.terminate();
  worker = null;
  for (const { reject } of waiting.values()) reject(new Error(reason));
  waiting.clear();
}

function open(): Worker {
  const made = new Worker(new URL('./maia.worker.ts', import.meta.url), { type: 'module' });
  made.addEventListener('message', ({ data }: MessageEvent<Answer>) => {
    const asked = waiting.get(data.id);
    waiting.delete(data.id);
    if ('output' in data) return asked?.resolve(data.output);
    asked?.reject(new Error(data.error));
    // A network that could not be loaded gets another chance with the next question.
    if (worker === made) close(data.error);
  });
  made.addEventListener('error', (event) => worker === made && close(event.message || 'Maia stopped.'));
  return made;
}

function run(input: MaiaInput): Promise<MaiaOutput> {
  clearTimeout(rest);
  rest = setTimeout(() => close('Maia was closed.'), IDLE);
  return new Promise((resolve, reject) => {
    const id = ++last;
    waiting.set(id, { resolve, reject });
    worker ??= open();
    worker.postMessage({ id, input } satisfies Question);
  });
}

const known = new Map<string, Promise<HumanView[]>>();
const KEEP = 400;

/**
 * What players of these chess.com ratings would do here, one view for each rating. `against` is the
 * opponent's rating, when it is not the same.
 */
export function askPeople(fen: string, ratings: readonly number[], against?: number): Promise<HumanView[]> {
  const key = JSON.stringify([fen.split(' ').slice(0, 4), ratings, against]);
  let views = known.get(key);
  if (!views) {
    const self = ratings.map(toLichess);
    views = prepareMaia()
      .then(() => run(encode(fen, self, against === undefined ? self : self.map(() => toLichess(against)))))
      .then((output) => decode(positionFromFen(fen), output));
    known.set(key, views);
    views.catch(() => known.delete(key));
    if (known.size > KEEP) known.delete(known.keys().next().value!);
  }
  return views;
}

/** Where Maia stands: it is downloaded the first time it is needed. */
export const useMaia = create<{ status: EngineStatus | null }>(() => ({ status: null }));

let preparing: Promise<void> | null = null;

/** Resolves once Maia is on this computer, which can take a download of 46 MB the first time. */
export function prepareMaia(): Promise<void> {
  return (preparing ??= (async () => {
    let status = await api.maia();
    if (status.state !== 'ready') status = await api.fetchMaia();
    while (status.state === 'downloading') {
      useMaia.setState({ status });
      await new Promise((resolve) => setTimeout(resolve, 300));
      status = await api.maia();
    }
    useMaia.setState({ status });
    if (status.state !== 'ready') throw new Error(status.error ?? 'Maia could not be downloaded.');
  })().catch((error: Error) => {
    preparing = null;
    throw error;
  }));
}
