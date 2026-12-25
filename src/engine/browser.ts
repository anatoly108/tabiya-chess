import { EnginePool } from './pool.ts';
import { UciEngine } from './uci.ts';

function workerEngine(): UciEngine {
  const worker = new Worker('/engine/stockfish-19-lite-single.js');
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

/** The opponent. Kept apart so analysis never slows its replies. */
export const botEngine = new EnginePool(workerEngine, 1);
/** Hints, the blunder alarm and the analysis board. */
export const liveEngine = new EnginePool(workerEngine, 1);
/** Whole-game reviews, leaving some of the computer free. */
export const reviewEngines = new EnginePool(workerEngine, Math.max(1, Math.min(4, Math.floor(cores / 2))));
