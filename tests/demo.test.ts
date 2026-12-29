import { expect, test } from 'vitest';
import { Book, type BookData } from '../src/chess/book.ts';
import { importPgn } from '../src/chess/pgn.ts';
import openings from '../src/data/openings.json';
import { answerFor, answers } from '../src/demo/coach.ts';
import sample from '../src/demo/games.json';
import { judgeGame, type Review } from '../src/review/analyse.ts';

test('the days in an answer of the coach move along with the calendar', () => {
  const answer = 'See [move 29 on 26 December](game:game-25-56) and 23 November, but move 4 may stay.';
  expect(answerFor('2026-12-28', { answer, on: '2026-12-28' })).toBe(answer);
  expect(answerFor('2027-01-04', { answer, on: '2026-12-28' })).toBe('See [move 29 on 2 January](game:game-25-56) and 30 November, but move 4 may stay.');
});

test('every answer has a place where it can be asked for', () => {
  for (const { about, question, answer, on, to, name } of answers) {
    expect(to).toMatch(/^\//);
    expect(on).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect([about, question, answer, name].every(Boolean)).toBe(true);
  }
});

test('Sam’s rating goes up after a win and down after a loss', () => {
  const ratings = sample.games.map(({ pgn, side }) => {
    const tag = (name: string) => new RegExp(`\\[${name} "([^"]*)"\\]`).exec(pgn)![1]!;
    return { rating: Number(tag(side === 'white' ? 'WhiteElo' : 'BlackElo')), won: tag('Result') === (side === 'white' ? '1-0' : '0-1'), drawn: tag('Result') === '1/2-1/2' };
  });
  for (const [i, { rating, won, drawn }] of ratings.entries()) {
    const before = ratings[i - 1]?.rating;
    if (before !== undefined && !drawn) expect(rating > before, `game ${i + 1}`).toBe(won);
  }
});

test('Sam’s games are judged by the rules of today: node scripts/sample-games.ts --judge', () => {
  const book = new Book(openings as BookData);
  for (const { pgn, review } of sample.games as unknown as { pgn: string; review: Review }[]) {
    const { positions, moves, accuracy } = judgeGame(importPgn(pgn).games[0]!.line, review.positions, book);
    expect({ positions, moves, accuracy }).toEqual({ positions: review.positions, moves: review.moves, accuracy: review.accuracy });
  }
});
