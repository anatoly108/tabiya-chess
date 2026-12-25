import { EnginePool } from './pool.ts';
import { UciEngine } from './uci.ts';

/** `lite` has a small network that loads at once, `full` the large one, which judges far better. */
function workerEngine(network: 'lite' | 'full'): UciEngine {
  const worker = new Worker(`/engine/stockfish-19-${network === 'lite' ? 'lite-' : ''}single.js`);
  return new UciEngine({
    send: (command) => worker.postMessage(command),
    onLine: (listener) =>
      worker.addEventListener('message', ({ data }) => {
        if (typeof data === 'string') for (const line of data.split('\n')) listener(line.trim());
      }),
    onError: (listener) =>
      worker.addEventListener('error', (event) => listener(new Error(event.message || 'The chess engine stopped.'))),
    dispose: () => worker.terminate(),
  });
}

const cores = navigator.hardwareConcurrency || 4;

/** The opponent. Kept apart so analysis never slows its replies. Its levels are measured with this network. */
export const botEngine = new EnginePool(() => workerEngine('lite'), 1);
/** Hints, the blunder alarm, exercises and the analysis board. */
export const liveEngine = new EnginePool(() => workerEngine('full'), 1);
/** Whole-game reviews, leaving some of the computer free. */
export const reviewEngines = new EnginePool(() => workerEngine('full'), Math.max(1, Math.min(3, Math.floor(cores / 2))));
