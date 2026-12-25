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
  // 4.Nc3 against the Englund is a little below the engine's favourite, but it keeps a clear
  // advantage and cannot fall into the trap on b4.
  const SAFER_ON_PURPOSE = new Set(['englund 7.Nc3']);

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
      Array.from({ length: 6 }, async () => {
        const engine = nodeEngine();
        for (let job = unique.pop(); job; job = unique.pop()) {
          const fen = fenOf(job.fen);
          const limit = { nodes: 120_000 };
          const best = (await engine.search({ fen, limit })).lines[0]!.score;
          const mine = (await engine.search({ fen, limit, searchMoves: [job.uci] })).lines[0]!.score;
          // In chances rather than pawns: half a pawn matters in an equal game, not in a won one.
          const chance = (s: typeof best) => winChance(toWhite(s, 'white'), 'white');
          const loss = chance(best) - chance(mine);
          const move = `${job.lesson} ${job.ply + 1}.${job.san}`;
          if (loss > 5.5 && !SAFER_ON_PURPOSE.has(move)) poor.push(`${move} loses ${loss.toFixed(1)}%`);
        }
        engine.dispose();
      }),
    );
    expect(poor).toEqual([]);
  });
});
