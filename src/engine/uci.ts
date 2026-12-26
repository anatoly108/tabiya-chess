// A small UCI client. The transport is injected so the same code drives a Web Worker in the
// app and a child process in scripts and tests.

/** Always from the side to move's point of view, exactly as the engine reports it. */
export type EngineScore = { cp: number } | { mate: number };

export type EngineLine = {
  rank: number;
  depth: number;
  score: EngineScore;
  /** Moves in UCI notation. */
  pv: string[];
};

export type SearchLimit = { nodes?: number; depth?: number; movetime?: number };

export type SearchRequest = {
  fen: string;
  /** Moves already played from `fen`, so the engine can see repetitions. */
  moves?: string[];
  limit: SearchLimit;
  multipv?: number;
  /** Restrict the search to these root moves. */
  searchMoves?: string[];
  /** Playing strength. Omit for full strength. */
  elo?: number;
  signal?: AbortSignal;
  onUpdate?: (lines: EngineLine[]) => void;
};

export type SearchResult = { best: string | null; lines: EngineLine[] };

export interface Transport {
  send(command: string): void;
  onLine(listener: (line: string) => void): void;
  onError(listener: (error: Error) => void): void;
  dispose(): void;
}

export const MIN_UCI_ELO = 1320;
export const MAX_UCI_ELO = 3190;

function parseInfo(line: string): EngineLine | null {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  // Bound scores are half-finished guesses from an aspiration window; skip them.
  if (line.includes(' lowerbound') || line.includes(' upperbound')) return null;
  const depth = / depth (\d+)/.exec(line);
  const score = / score (cp|mate) (-?\d+)/.exec(line);
  const pv = / pv (.+)$/.exec(line);
  if (!depth || !score || !pv) return null;
  const value = Number(score[2]);
  return {
    rank: Number(/ multipv (\d+)/.exec(line)?.[1] ?? 1),
    depth: Number(depth[1]),
    score: score[1] === 'mate' ? { mate: value } : { cp: value },
    pv: pv[1]!.trim().split(/\s+/),
  };
}

export class UciEngine {
  private listener: ((line: string) => void) | null = null;
  private failure: Error | null = null;
  private failActive: ((error: Error) => void) | null = null;
  private queue: Promise<unknown>;
  private options = new Map<string, string>();
  private readonly transport: Transport;

  /** `options` stay as they are for the whole life of the engine. */
  constructor(transport: Transport, options: Record<string, string> = {}) {
    this.transport = transport;
    const fail = (error: Error) => {
      this.failure = error;
      this.failActive?.(error);
    };
    // Stockfish stops for good when it is asked about a position it cannot have, and says so only once.
    transport.onLine((line) => (line.includes('CRITICAL ERROR') ? fail(new Error(line.replace(/^.*CRITICAL ERROR:\s*/, ''))) : this.listener?.(line)));
    transport.onError(fail);
    this.queue = this.command('uci', (line) => line === 'uciok')
      .then(() => this.configure(options))
      .then(() => this.sync());
    this.queue.catch(() => undefined);
  }

  /** Nothing can be asked of it any more. */
  get broken(): boolean {
    return this.failure !== null;
  }

  private command(text: string, done: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.failure) return reject(this.failure);
      const finish = () => {
        this.listener = null;
        this.failActive = null;
      };
      this.failActive = (error) => {
        finish();
        reject(error);
      };
      this.listener = (line) => {
        if (!done(line)) return;
        finish();
        resolve();
      };
      this.transport.send(text);
    });
  }

  private sync = () => this.command('isready', (line) => line === 'readyok');

  private async configure(options: Record<string, string>) {
    let changed = false;
    for (const [name, value] of Object.entries(options)) {
      if (this.options.get(name) === value) continue;
      this.options.set(name, value);
      this.transport.send(`setoption name ${name} value ${value}`);
      changed = true;
    }
    if (changed) await this.sync();
  }

  search(request: SearchRequest): Promise<SearchResult> {
    return this.enqueue(() => this.run(request));
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const next = this.queue.then(job, () => {
      if (this.failure) throw this.failure;
      return job();
    });
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async run(request: SearchRequest): Promise<SearchResult> {
    const { signal } = request;
    signal?.throwIfAborted();
    await this.configure({
      MultiPV: String(request.multipv ?? 1),
      UCI_LimitStrength: request.elo === undefined ? 'false' : 'true',
      ...(request.elo === undefined
        ? {}
        : { UCI_Elo: String(Math.min(MAX_UCI_ELO, Math.max(MIN_UCI_ELO, request.elo))) }),
    });
    // Nobody may want the answer any more by the time the engine is ready.
    signal?.throwIfAborted();
    const moves = request.moves?.length ? ` moves ${request.moves.join(' ')}` : '';
    this.transport.send(`position fen ${request.fen}${moves}`);

    const { nodes, depth, movetime } = request.limit;
    const go = ['go'];
    if (nodes) go.push(`nodes ${nodes}`);
    if (depth) go.push(`depth ${depth}`);
    if (movetime) go.push(`movetime ${movetime}`);
    if (go.length === 1) throw new Error('A search needs a limit.');
    if (request.searchMoves?.length) go.push(`searchmoves ${request.searchMoves.join(' ')}`);

    const byRank = new Map<number, EngineLine>();
    const sorted = () => [...byRank.values()].sort((a, b) => a.rank - b.rank);
    let best: string | null = null;
    const stop = () => this.transport.send('stop');
    signal?.addEventListener('abort', stop, { once: true });
    try {
      await this.command(go.join(' '), (line) => {
        const info = parseInfo(line);
        if (info) {
          byRank.set(info.rank, info);
          request.onUpdate?.(sorted());
          return false;
        }
        const move = /^bestmove (\S+)/.exec(line);
        if (!move) return false;
        best = move[1] === '(none)' ? null : move[1]!;
        return true;
      });
    } finally {
      signal?.removeEventListener('abort', stop);
    }
    signal?.throwIfAborted();
    return { best, lines: sorted() };
  }

  dispose() {
    this.failure ??= new Error('The engine was closed.');
    this.failActive?.(this.failure);
    this.transport.dispose();
  }
}
