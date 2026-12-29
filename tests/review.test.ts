import { afterAll, describe, expect, it } from 'vitest';
import { analyseGame, type Kept, type Review } from '../src/review/analyse.ts';
import { costliest, countsFor, habitsFor, mistakesFor, picturesOf } from '../src/review/summary.ts';
import { EnginePool } from '../src/engine/pool.ts';
import { nodeEngine } from '../src/engine/node.ts';
import type { UciEngine } from '../src/engine/uci.ts';
import { lineFromSan, loadBook } from './helpers.ts';
import { reviewedGame, type Thought } from './reviewed.ts';

const engines: UciEngine[] = [];
const pool = new EnginePool(() => {
  const engine = nodeEngine('full');
  engines.push(engine);
  return engine;
}, 3);
afterAll(() => engines.forEach((engine) => engine.dispose()));
const book = loadBook();

describe('habits', () => {
  const said = (moves: string, thoughts: Record<number, Thought>) =>
    habitsFor(lineFromSan(moves), reviewedGame(moves, 'white', thoughts).review as Review, 'white').flatMap(({ id, text }) => (id === 'gifts' || id === 'free' ? [text] : []));

  it('counts pieces that were really given away', () => {
    const trade = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Bxd5 Qxd5 Nf3 Bg4 Nxe5 Nxe5';
    // First an even trade, then a knight for nothing. The best move had been to save the knight.
    expect(said(trade, { 10: { cp: 150, line: 'Nxf7 Kxf7' }, 11: { cp: -40, line: 'Qxd5 O-O' }, 14: { line: 'O-O Bxf3' }, 15: { cp: -450, line: 'Nxe5 f3' } })).toEqual(['Left 1 piece to be taken', 'Took every free piece']);
    // Both ways of taking back win the same.
    const back = 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 gxf3 dxe5 Qxd8+ Kxd8';
    expect(said(back, { 8: { cp: 250, line: 'Qxf3 dxe5' }, 9: { cp: 80, line: 'dxe5 Qxd8+' } })).toEqual(['Left no pieces hanging', 'Took every free piece']);
  });

  it('does not ask for more from whoever has won by move 10', () => {
    const moves = 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#';
    const ids = (side: 'white' | 'black') => habitsFor(lineFromSan(moves), reviewedGame(moves, side, { 13: { mate: 1 } }).review as Review, side).map(({ id }) => id);
    // Three pieces were enough, and there was no time to castle. Black could have used both.
    expect(ids('white')).toEqual(['develop', 'gifts', 'free']);
    expect(ids('black')).toEqual(['castle', 'develop', 'gifts', 'free']);
  });
});

describe('the end of a review', () => {
  it('keeps one picture for every chance, and the most expensive ones first', () => {
    // By the half move: what was better, what the move cost, and the checkmate that was missed.
    const moments: Record<number, [better: string, cost: number, mate?: number]> = {
      6: ['e1g1', 12], 8: ['e1g1', 20], 20: ['e1g1', 30], 25: ['d2d4', 15], 30: ['h5f7', 0, 3], 32: ['h5f7', 0, 1],
    };
    const half = Array.from({ length: 40 }, (_, ply) => moments[ply]);
    const review = {
      positions: half.map((moment) => ({ line: moment ? [moment[0]] : [] })),
      moves: half.map((moment) => ({ before: 50, after: 50 - (moment?.[1] ?? 0), missedMate: moment?.[2] ?? null })),
    } as unknown as Review;
    const kept = (most: number) => picturesOf(review, Object.keys(moments).map(Number), most);
    // Castling was better twice in a row, and once more much later. Of the two checkmates the shorter one is left.
    expect(kept(6)).toEqual([8, 20, 25, 32]);
    expect(kept(2)).toEqual([8, 20]);
    expect(picturesOf(review, [], 6)).toEqual([]);
  });

  it('asks about what cost the most, and a missed checkmate always costs something', () => {
    // White is winning all the time, so a checkmate in one that is missed three times costs next to nothing.
    const moves = 'e4 e5 Qh5 Nc6 Bc4 Nf6 a3 a6 b3 b6 c3 Nxh5';
    const winning = Object.fromEntries([6, 8, 10].map((ply) => [ply, { mate: 1, line: 'Qxf7#' }]));
    const game = (after: Thought) => {
      const { line, review } = { line: lineFromSan(moves), review: reviewedGame(moves, 'white', { ...winning, 7: { cp: 900 }, 9: { cp: 900 }, 11: after }).review as Review };
      return costliest(line, review, [6, 8, 10]);
    };
    expect(game({ cp: 900, line: 'Nxh5' })).toBe('mate');
    expect(costliest(lineFromSan(moves), reviewedGame(moves, 'white').review as Review, [])).toBeNull();
  });
});

describe('an analysis that is cut short', () => {
  it('goes on where it was', async () => {
    const line = lineFromSan('e4 e5 Nf3 Nc6 Bc4 Nf6');
    const asked: string[] = [];
    /** An engine that is stopped after some positions. Everything is level, except that one move was a mistake. */
    const engine = (most: number): Pick<EnginePool, 'search'> => ({
      search: async ({ moves, limit }) => {
        if (asked.length === most) throw new DOMException('Stopped', 'AbortError');
        asked.push(`${moves!.length}/${limit.nodes}`);
        const cp = moves!.length === 4 ? 400 : 20;
        return { best: 'a2a3', lines: [{ rank: 1, depth: 10, score: { cp: moves!.length % 2 ? -cp : cp }, pv: ['a2a3'] }] };
      },
    });
    const kept: Kept = {};
    await expect(analyseGame(line, engine(5), { book: null, depth: 'quick', kept })).rejects.toThrow('Stopped');
    expect(Object.keys(kept)).toHaveLength(5);
    // As it comes back from where it was stored.
    const back = JSON.parse(JSON.stringify(kept)) as Kept;
    const review = await analyseGame(line, engine(99), { book: null, depth: 'quick', kept: back });
    // Every position once, and those around the mistake once more with more time.
    expect(asked.slice(0, 7).sort()).toEqual([0, 1, 2, 3, 4, 5, 6].map((ply) => `${ply}/150000`));
    expect(asked.slice(7).sort()).toEqual([3, 4, 5].map((ply) => `${ply}/500000`));
    asked.length = 0;
    expect(await analyseGame(line, engine(99), { book: null, depth: 'quick' })).toEqual(review);
  });
});

describe('game review', { timeout: 300_000 }, () => {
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
    // The bar only ever grows, and it ends full.
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(progress.at(-1)).toBe(1);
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
