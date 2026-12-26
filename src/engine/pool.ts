import type { SearchRequest, SearchResult, UciEngine } from './uci.ts';

/** Shares searches between several engines, so a whole game is analysed in parallel. */
export class EnginePool {
  private readonly idle: UciEngine[] = [];
  private readonly waiting: ((engine: UciEngine) => void)[] = [];
  private readonly create: () => UciEngine;
  private made = 0;
  readonly size: number;

  constructor(create: () => UciEngine, size: number) {
    this.create = create;
    this.size = size;
  }

  private take(): Promise<UciEngine> {
    const engine = this.idle.pop();
    if (engine) return Promise.resolve(engine);
    if (this.made < this.size) {
      this.made++;
      return Promise.resolve(this.create());
    }
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  /** Closes engines with nothing to do, which gives their memory back. New ones start when needed. */
  rest() {
    this.made -= this.idle.length;
    for (const engine of this.idle.splice(0)) engine.dispose();
  }

  async search(request: SearchRequest, again = true): Promise<SearchResult> {
    request.signal?.throwIfAborted();
    const engine = await this.take();
    let failed = false;
    try {
      return await engine.search(request);
    } catch (error) {
      failed = !request.signal?.aborted;
      if (!failed || !engine.broken || !again) throw error;
    } finally {
      // A crashed engine is thrown away; its place is filled by a new one.
      const next = failed || engine.broken ? (engine.dispose(), this.create()) : engine;
      const waiter = this.waiting.shift();
      if (waiter) waiter(next);
      else this.idle.push(next);
    }
    // The new one gets the question too, but only once: there are questions that break every engine.
    return this.search(request, false);
  }
}
