import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { Book, type BookData } from '../src/chess/book.ts';
import { INITIAL_FEN, epdOf, fenOf, legalMove, parseSanLine } from '../src/chess/core.ts';
import { LESSONS, noteFor } from '../src/data/repertoire.ts';
import { toWhite, winChance } from '../src/review/score.ts';
import { nodeEngine } from '../src/engine/node.ts';

const book = new Book(JSON.parse(readFileSync('src/data/openings.json', 'utf8')) as BookData);

function epdsOf(moves: string[]) {
  const line = parseSanLine(INITIAL_FEN, moves);
  if (!line) throw new Error('illegal');
  const pos = Chess.default();
  return [epdOf(pos), ...line.map(({ uci }) => (pos.play(legalMove(pos, uci)!), epdOf(pos)))];
}

describe.concurrent('opening lessons', () => {
  it.each(LESSONS.map((l) => [l.id, l] as const))('%s is legal, explained and in the book', (_, l) => {
    expect(parseSanLine(INITIAL_FEN, l.moves)?.map((m) => m.san)).toEqual(l.moves);
    l.moves.forEach((_move, i) =>
      expect(noteFor(l.moves.slice(0, i + 1)), l.moves.slice(0, i + 1).join(' ')).toBeTruthy(),
    );
    expect(book.reaching(l.book).size).toBeGreaterThan(1);
    expect(book.isInside(epdsOf(l.moves), l.book)).toBe(true);
  });
});

describe('the moves we teach', () => {
  // The student's moves must be good. The bot may play a gambit, which is the point of some.
  it('barely cost the student anything', { timeout: 120_000 }, async () => {
    const jobs = LESSONS.flatMap((lesson) => {
      const line = parseSanLine(INITIAL_FEN, lesson.moves)!;
      const pos = Chess.default();
      return line.flatMap(({ uci, san }, ply) => {
        const student = (ply % 2 === 0 ? 'white' : 'black') !== lesson.bot;
        const before = pos.clone();
        pos.play(legalMove(pos, uci)!);
        return student ? [{ lesson: lesson.id, san, uci, ply, fen: before }] : [];
      });
    });
    const unique = [...new Map(jobs.map((j) => [epdOf(j.fen) + j.uci, j])).values()];
    const poor: string[] = [];
    await Promise.all(
      Array.from({ length: 5 }, async () => {
        const engine = nodeEngine('full');
        for (let job = unique.pop(); job; job = unique.pop()) {
          const { uci } = job;
          const fen = fenOf(job.fen);
          // In chances rather than pawns: half a pawn matters in an equal game, not in a won one.
          const chance = async (nodes: number, searchMoves?: string[]) =>
            winChance(toWhite((await engine.search({ fen, limit: { nodes }, ...(searchMoves && { searchMoves }) })).lines[0]!.score, 'white'), 'white');
          const lossAt = async (nodes: number) => (await chance(nodes)) - (await chance(nodes, [uci]));
          let loss = await lossAt(60_000);
          // A short look can be wrong about a move, so whatever seems poor gets a longer one.
          if (loss > 4) loss = await lossAt(600_000);
          const move = `${job.lesson} ${job.ply + 1}.${job.san}`;
          if (loss > 5.5) poor.push(`${move} loses ${loss.toFixed(1)}%`);
        }
        engine.dispose();
      }),
    );
    expect(poor).toEqual([]);
  });
});
