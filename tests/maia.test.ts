import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EngineFile } from '../server/engines.ts';
import { MAIA } from '../shared/maia.ts';
import { INITIAL_FEN, positionFromFen } from '../src/chess/core.ts';
import { PLANES, decode, encode } from '../src/engine/maia.ts';
import { toLichess } from '../src/engine/ratings.ts';

const at = (square: string) => 'abcdefgh'.indexOf(square[0]!) + 8 * (Number(square[1]) - 1);

describe('what Maia sees', () => {
  it('puts the side to move first, from its own side of the board', () => {
    const { boards } = encode('4k3/8/8/8/8/7q/4P3/4K3 b - - 0 1', [800]);
    const on = [...boards].flatMap((value, i) => (value ? [[Math.floor(i / PLANES), i % PLANES]] : []));
    // Black to move: its king and queen are "mine", on the squares as Black sees them.
    expect(on.sort((a, b) => a[0]! - b[0]!)).toEqual([[at('e1'), 5], [at('e7'), 6], [at('e8'), 11], [at('h6'), 4]].sort((a, b) => a[0]! - b[0]!));
  });

  it('reads the answer for legal moves only', () => {
    const pos = positionFromFen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const moves = new Float32Array(4352).fill(9);
    moves[at('a7') * 64 + at('a8')] = 50; // Not a move: a pawn has to become something.
    moves[4096 + 3] = 12; // a7a8n
    const [view] = decode(pos, { moves, outcomes: Float32Array.from([0, 0, 5]) });
    expect(view!.moves[0]).toMatchObject({ uci: 'a7a8n', san: 'a8=N' });
    expect(view!.moves).toHaveLength(9);
    expect(view!.moves.reduce((sum, m) => sum + m.share, 0)).toBeCloseTo(1, 5);
    expect(view!.chance).toBeGreaterThan(0.95);
  });

  it('translates a rating from chess.com', () => {
    expect(toLichess(550)).toBe(800);
    expect(toLichess(50)).toBe(450);
    expect(toLichess(3500)).toBe(2800);
    for (let rating = 100; rating < 3000; rating += 100) expect(toLichess(rating + 100)).toBeGreaterThan(toLichess(rating));
  });
});

describe.skipIf(!existsSync(new EngineFile(MAIA).path))('the network itself', () => {
  it('knows what beginners do and what they miss', async () => {
    const ort = await import('onnxruntime-web/wasm');
    ort.env.wasm.numThreads = 1;
    const session = await ort.InferenceSession.create(readFileSync(new EngineFile(MAIA).path), { graphOptimizationLevel: 'basic' });
    const ask = async (fen: string, ratings: number[]) => {
      const { boards, self, other } = encode(fen, ratings);
      const tensor = (data: Float32Array, ...dims: number[]) => new ort.Tensor('float32', data, dims);
      const result = await session.run({ tokens: tensor(boards, ratings.length, 64, 12), elo_self: tensor(self, ratings.length), elo_oppo: tensor(other, ratings.length) });
      return decode(positionFromFen(fen), { moves: result['logits_move']!.data as Float32Array, outcomes: result['logits_value']!.data as Float32Array });
    };
    const [start] = await ask(INITIAL_FEN, [1000]);
    expect(['e4', 'd4']).toContain(start!.moves[0]!.san);
    expect(start!.chance).toBeGreaterThan(0.4);
    expect(start!.chance).toBeLessThan(0.6);
    // Black has to stop checkmate on f7. Beginners often play the natural knight move that loses.
    const views = await ask('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', [600, 1800]);
    const [beginner, club] = views.map((view) => view.moves.find((m) => m.san === 'Nf6')!.share);
    expect(beginner).toBeGreaterThan(0.08);
    expect(club).toBeLessThan(beginner! / 3);
    // Mate in one with Black to move is found from Black's side of the board too.
    const [mate] = await ask('rnbqkbnr/pppp1ppp/8/4p3/5PP1/8/PPPPP2P/RNBQKBNR b KQkq - 0 2', [1200]);
    expect(mate!.moves.find((m) => m.san === 'Qh4#')!.share).toBeGreaterThan(0.25);
    await session.release();
  }, 120_000);
});

describe('downloading an engine', () => {
  const body = Buffer.from('a very small engine'.repeat(5000));
  let answer = body;
  const server = createServer((_, response) => response.writeHead(200, { 'Content-Length': answer.length }).end(answer));
  const before = process.env['TABIYA_ENGINES_DIR'];
  let source: ConstructorParameters<typeof EngineFile>[0];

  beforeEach(async () => {
    process.env['TABIYA_ENGINES_DIR'] = join(mkdtempSync(join(tmpdir(), 'tabiya-engines-')), 'engines');
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    source = { file: 'small.onnx', url: `http://127.0.0.1:${port}/`, size: body.length, sha256: createHash('sha256').update(body).digest('hex') };
  });
  afterEach(() => {
    server.close();
    if (before === undefined) delete process.env['TABIYA_ENGINES_DIR'];
    else process.env['TABIYA_ENGINES_DIR'] = before;
  });

  it('keeps the file once it is complete', async () => {
    answer = body;
    const engine = new EngineFile(source);
    expect(engine.status().state).toBe('missing');
    const loading = Promise.all([engine.fetch(), engine.fetch()]);
    expect(engine.status()).toMatchObject({ state: 'downloading', total: body.length });
    await loading;
    expect(engine.status()).toEqual({ state: 'ready', done: body.length, total: body.length });
    expect(readFileSync(engine.path)).toEqual(body);
    expect(new EngineFile(source).status().state).toBe('ready');
  });

  it('says it in plain words when nobody answers', async () => {
    const engine = new EngineFile(source);
    server.close();
    server.closeAllConnections();
    await engine.fetch();
    expect(engine.status()).toMatchObject({ state: 'failed', error: 'It comes from the internet, which cannot be reached right now.' });
  });

  it('throws a damaged file away and can try again', async () => {
    answer = Buffer.from('something else');
    const engine = new EngineFile(source);
    await engine.fetch();
    expect(engine.status()).toMatchObject({ state: 'failed', error: 'The downloaded file is damaged.' });
    expect(existsSync(engine.path) || existsSync(`${engine.path}.part`)).toBe(false);
    answer = body;
    await engine.fetch();
    expect(engine.status().state).toBe('ready');
  });
});
