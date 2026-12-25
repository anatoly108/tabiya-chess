import { afterAll, describe, expect, it } from 'vitest';
import { analyseGame } from '../src/review/analyse.ts';
import { habitsFor, mistakesFor, countsFor } from '../src/review/summary.ts';
import { EnginePool } from '../src/engine/pool.ts';
import { nodeEngine } from '../src/engine/node.ts';
import type { UciEngine } from '../src/engine/uci.ts';
import { lineFromSan, loadBook } from './helpers.ts';

const engines: UciEngine[] = [];
const pool = new EnginePool(() => {
  const engine = nodeEngine('full');
  engines.push(engine);
  return engine;
}, 3);
afterAll(() => engines.forEach((engine) => engine.dispose()));
const book = loadBook();

describe('game review', { timeout: 60_000 }, () => {
  it('finds the mate in one that was missed, and the blunder that allowed it', async () => {
    // Black walks into the scholar's mate; White plays d3 instead of taking on f7.
    const line = lineFromSan('e4 e5 Qh5 Nc6 Bc4 Nf6 d3 Nxh5');
    const progress: number[] = [];
    const review = await analyseGame(line, pool, { book, depth: 'quick', onProgress: (done) => progress.push(done) });
    expect(review.moves[5]).toMatchObject({ label: 'blunder', allowedMate: 1 });
    expect(review.moves[6]).toMatchObject({ label: 'missed-mate', missedMate: 1 });
    expect(review.positions[6]!.line[0]).toBe('h5f7');
    expect(review.moves[7]!.label).toMatch(/best|great|excellent/);
    expect(countsFor(line, review, 'white')).toMatchObject({ missedMates: 1 });
    expect(mistakesFor(line, review, 'white')[0]).toMatchObject({ kind: 'missed-mate', mateIn: 1, best: 'h5f7', ply: 6 });
    expect(mistakesFor(line, review, null)).toEqual([]);
    expect(progress.at(-1)).toBeGreaterThanOrEqual(line.plies.length + 1);
    expect(review.accuracy.black).toBeLessThan(80);
  });

  it('judges a clean opening kindly and a checkmate as the best move', async () => {
    const line = lineFromSan('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#');
    const review = await analyseGame(line, pool, { book, depth: 'quick' });
    expect(review.moves.slice(0, 5).every((m) => m.label === 'book')).toBe(true);
    expect(review.moves.at(-1)!.label).toMatch(/best|great|brilliant/);
    expect(review.moves[8]!.after).toBeLessThan(review.moves[8]!.before);
    const habits = habitsFor(line, review, 'white');
    expect(habits.find((h) => h.id === 'castle')).toMatchObject({ good: false });
  });
});
