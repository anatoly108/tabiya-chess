import { describe, expect, it } from 'vitest';
import { INITIAL_FEN } from '../src/chess/core.ts';
import { EnginePool } from '../src/engine/pool.ts';
import { UciEngine, type Transport } from '../src/engine/uci.ts';

/** An engine that says what it is told to say, and remembers what it was asked. */
function pretend() {
  const sent: string[] = [];
  let hear: (line: string) => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  const transport: Transport = {
    send(command) {
      sent.push(command);
      if (command === 'uci') queueMicrotask(() => hear('uciok'));
      // Getting ready takes a moment, as it does with a real one.
      if (command === 'isready') setTimeout(() => hear('readyok'), 5);
      if (command.includes('PPPPPPPPP')) setTimeout(() => hear(`info string CRITICAL ERROR: Command \`${command}\` failed. Reason: Invalid FEN.`));
      if (command === 'stop' || command.includes('nodes 1')) queueMicrotask(() => hear('bestmove e2e4'));
    },
    onLine: (listener) => (hear = listener),
    onError: (listener) => (fail = listener),
    dispose: () => undefined,
  };
  return { engine: new UciEngine(transport), sent, fall: () => fail(new Error('The file was refused.')) };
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

  it('hands the question to another one when it breaks', async () => {
    const made: string[][] = [];
    const pool = new EnginePool(() => {
      const { engine, sent, fall } = pretend();
      made.push(sent);
      if (made.length === 1) queueMicrotask(fall);
      return engine;
    }, 1);
    expect(await pool.search({ fen: INITIAL_FEN, limit: { nodes: 1 } })).toMatchObject({ best: 'e2e4' });
    expect(made).toHaveLength(2);
  });

  it('says so when no engine can read a position, and another one takes its place', async () => {
    const made: string[][] = [];
    const pool = new EnginePool(() => {
      const { engine, sent } = pretend();
      made.push(sent);
      return engine;
    }, 1);
    const refused = pool.search({ fen: 'PPPPPPPPP/8/8/8/8/8/8/8 w - - 0 1', limit: { depth: 5 } });
    const next = pool.search({ fen: INITIAL_FEN, limit: { nodes: 1 } });
    await expect(refused).rejects.toThrow('Invalid FEN');
    expect(await next).toMatchObject({ best: 'e2e4' });
    expect(made).toHaveLength(3);
  });
});
