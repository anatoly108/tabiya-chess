import { addressOf } from '../base.ts';
import { DEMO } from '../demo/here.ts';
import { PHONE } from '../phone/here.ts';
import { EnginePool } from './pool.ts';
import { UciEngine } from './uci.ts';

const cores = navigator.hardwareConcurrency || 4;
/** Browsers let a page use several cores on one thing only when it is cut off from other websites. */
export const THREADS = crossOriginIsolated ? Math.max(1, Math.min(4, Math.floor(cores / 2))) : 1;

type Build = 'lite-single' | 'single' | 'threads';

/**
 * A browser that keeps a file keeps what came with it too. One from before the page was cut off from other websites is
 * refused for as long as it is kept, so the engines have got a new address since then.
 */
const ADDRESS = 'cut-off';
/** Engines that have failed. The next one is fetched anew, whatever the browser has kept. */
const failed = new Set<Build>();

/** `lite` has a small network that loads at once, the others the large one, which judges far better. */
function workerEngine(build: Build): UciEngine {
  const worker = new Worker(addressOf(`/engine/stockfish-19${build === 'threads' ? '' : `-${build}`}.js?${failed.has(build) ? Date.now() : ADDRESS}`));
  worker.addEventListener('error', () => failed.add(build));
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
/** A phone and the demo only have the small one. */
const large = PHONE || DEMO ? 'lite-single' : 'single';
/** Whatever the user is looking at right now: hints, the blunder alarm, exercises, the analysis board. */
export const liveEngine = new EnginePool(() => workerEngine(large === 'single' && THREADS > 1 ? 'threads' : large), 1);
/** Whole-game reviews, leaving some of the computer free. */
export const reviewEngines = new EnginePool(() => workerEngine(large), Math.max(1, Math.min(3, Math.floor(cores / 2))));
