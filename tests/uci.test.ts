import { describe, expect, it } from 'vitest';
import { INITIAL_FEN } from '../src/chess/core.ts';
import { UciEngine, type Transport } from '../src/engine/uci.ts';

/** An engine that says what it is told to say, and remembers what it was asked. */
function pretend() {
  const sent: string[] = [];
  let hear: (line: string) => void = () => undefined;
  const transport: Transport = {
    send(command) {
      sent.push(command);
      if (command === 'uci') queueMicrotask(() => hear('uciok'));
      // Getting ready takes a moment, as it does with a real one.
      if (command === 'isready') setTimeout(() => hear('readyok'), 5);
      if (command === 'stop' || command.includes('nodes 1')) queueMicrotask(() => hear('bestmove e2e4'));
    },
    onLine: (listener) => (hear = listener),
    onError: () => undefined,
    dispose: () => undefined,
  };
  return { engine: new UciEngine(transport), sent };
}

describe('the engine', () => {
  it('does not start a search that was called off while it was getting ready', async () => {
    const { engine, sent } = pretend();
    await engine.search({ fen: INITIAL_FEN, limit: { nodes: 1 } });
    const abort = new AbortController();
    const search = engine.search({ fen: INITIAL_FEN, limit: { depth: 40 }, multipv: 3, signal: abort.signal });
    await new Promise((resolve) => setTimeout(resolve, 1));
    abort.abort();
    await expect(search).rejects.toThrow();
    expect(sent.filter((command) => command.startsWith('go'))).toEqual(['go nodes 1']);
    // The next one goes ahead.
    expect(await engine.search({ fen: INITIAL_FEN, limit: { nodes: 1 } })).toMatchObject({ best: 'e2e4' });
  });

  it('stops a search that is going on', async () => {
    const { engine, sent } = pretend();
    await engine.search({ fen: INITIAL_FEN, limit: { nodes: 1 } });
    const abort = new AbortController();
    const search = engine.search({ fen: INITIAL_FEN, limit: { depth: 40 }, signal: abort.signal });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(sent.at(-1)).toBe('go depth 40');
    abort.abort();
    await expect(search).rejects.toThrow();
    expect(sent.at(-1)).toBe('stop');
  });
});
