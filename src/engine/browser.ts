import { EnginePool } from './pool.ts';
import { UciEngine } from './uci.ts';

const cores = navigator.hardwareConcurrency || 4;
/** Browsers let a page use several cores on one thing only when it is cut off from other websites. */
export const THREADS = crossOriginIsolated ? Math.max(1, Math.min(4, Math.floor(cores / 2))) : 1;

/** `lite` has a small network that loads at once, the others the large one, which judges far better. */
function workerEngine(build: 'lite-single' | 'single' | 'threads'): UciEngine {
  const worker = new Worker(`/engine/stockfish-19${build === 'threads' ? '' : `-${build}`}.js`);
  return new UciEngine(
    {
      send: (command) => worker.postMessage(command),
      onLine: (listener) =>
        worker.addEventListener('message', ({ data }) => {
          if (typeof data === 'string') for (const line of data.split('\n')) listener(line.trim());
        }),
      onError: (listener) =>
        worker.addEventListener('error', (event) => listener(new Error(event.message || 'The chess engine stopped.'))),
      dispose: () => worker.terminate(),
    },
    build === 'threads' ? { Threads: String(THREADS), Hash: '64' } : {},
  );
}

/** The opponent. Kept apart so analysis never slows its replies. Its levels are measured with this network. */
export const botEngine = new EnginePool(() => workerEngine('lite-single'), 1);
/** Whatever the user is looking at right now: hints, the blunder alarm, exercises, the analysis board. */
export const liveEngine = new EnginePool(() => workerEngine(THREADS > 1 ? 'threads' : 'single'), 1);
/** Whole-game reviews, leaving some of the computer free. */
export const reviewEngines = new EnginePool(() => workerEngine('single'), Math.max(1, Math.min(3, Math.floor(cores / 2))));
