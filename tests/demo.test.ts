import { expect, test } from 'vitest';
import { answerFor, answers } from '../src/demo/coach.ts';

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
