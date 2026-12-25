import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { fenAfter } from '../src/chess/core.ts';
import { nodeEngine } from '../src/engine/node.ts';

type Puzzle = [string, string, string, number];
const puzzles = JSON.parse(readFileSync('src/data/puzzles.json', 'utf8')) as Record<string, Puzzle[]>;
const engines = [1, 2, 3].map(() => nodeEngine());
afterAll(() => engines.forEach((e) => e.dispose()));

// The review promises to show missed mates in one, two and three, so the engine must actually
// see them with the budget the review uses.
describe.concurrent('mates in one, two and three are found', () => {
  it.each([1, 2, 3])('mate in %i', { timeout: 60_000 }, async (n) => {
    const engine = engines[n - 1]!;
    const missed: string[] = [];
    for (const [id, fen, moves] of puzzles[`mateIn${n}`]!.filter((_, i) => i % 6 === 0)) {
      const position = fenAfter(fen, moves.split(' ').slice(0, 1));
      const { lines } = await engine.search({ fen: position, limit: { nodes: 300_000 }, multipv: 2 });
      const score = lines[0]!.score;
      if (!('mate' in score) || score.mate < 1 || score.mate > n) missed.push(id);
    }
    expect(missed).toEqual([]);
  });
});
