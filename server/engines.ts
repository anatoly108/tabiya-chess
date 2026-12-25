// Maia-3 is too large for the repository. It is downloaded once, checked and kept.
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { EngineStatus } from '../shared/types.ts';
import { enginesDirectory } from './paths.ts';

export type Source = { file: string; url: string; size: number; sha256: string };

/** The University of Toronto's CSSLab publishes it under the GPL-3.0. A fixed version, so it never changes here. */
export const MAIA: Source = {
  file: 'maia3.onnx',
  url: 'https://raw.githubusercontent.com/CSSLab/maia-platform-frontend/391ba4f25f25a2bd3f9ba253f24a1a1c33eee96d/public/maia3/maia3_simplified.onnx',
  size: 45_683_801,
  sha256: '47172964fecdc8ee8018e15059dc679baef550766bc7adacec227ada1288624b',
};

export class EngineFile {
  private readonly source: Source;
  private running: Promise<void> | null = null;
  private done = 0;
  private error: string | null = null;

  constructor(source: Source) {
    this.source = source;
  }

  get path() {
    return join(enginesDirectory(), this.source.file);
  }

  status(): EngineStatus {
    const { size: total } = this.source;
    if (this.running) return { state: 'downloading', done: this.done, total };
    if (existsSync(this.path) && statSync(this.path).size === total) return { state: 'ready', done: total, total };
    return { state: this.error ? 'failed' : 'missing', done: 0, total, ...(this.error ? { error: this.error } : {}) };
  }

  /** Starts the download unless the file is here or on its way. */
  fetch(): Promise<void> {
    if (this.status().state === 'ready') return Promise.resolve();
    return (this.running ??= this.download().finally(() => (this.running = null)));
  }

  private async download() {
    this.error = null;
    this.done = 0;
    const part = `${this.path}.part`;
    try {
      mkdirSync(enginesDirectory(), { recursive: true });
      const response = await fetch(this.source.url, { headers: { 'User-Agent': 'Tabiya (local chess trainer)' } });
      if (!response.ok || !response.body) throw new Error(`The download answered with ${response.status}.`);
      const hash = createHash('sha256');
      const watch = async function* (this: EngineFile, chunks: AsyncIterable<Uint8Array>) {
        for await (const chunk of chunks) {
          hash.update(chunk);
          this.done += chunk.length;
          yield chunk;
        }
      }.bind(this);
      await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), watch, createWriteStream(part));
      if (hash.digest('hex') !== this.source.sha256) throw new Error('The downloaded file is damaged.');
      renameSync(part, this.path);
    } catch (error) {
      rmSync(part, { force: true });
      this.error = (error as Error).message;
    }
  }
}

export const maia = new EngineFile(MAIA);
