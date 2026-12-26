// Openings by heart: when a line comes back, what to learn next, and what the user's games say about it.
import { describe, expect, it } from 'vitest';
import { LESSONS, lessonById } from '../src/data/repertoire.ts';
import { dueNow, learning, lessonFor, lineOf, otherLesson, sideOf, whereLeft, worthLearning } from '../src/practice/heart.ts';
import { afterRun, comesBack, inDays, type OpeningProgress } from '../src/state/recall.ts';
import { readGame } from '../src/you/facts.ts';
import { reviewedGame } from './reviewed.ts';

const at = (day: string, time = '18:00') => new Date(`2026-12-${day}T${time}:00`).getTime();
const lesson = (id: string) => lessonById(id)!;

describe('when a line comes back', () => {
  it('is later every time, as long as nothing goes wrong', () => {
    let known: OpeningProgress = afterRun(undefined, null, at('01'));
    // Only shown so far, so it is asked right away.
    expect(comesBack(known)).toBe(0);
    const gaps: string[] = [];
    let now = at('01');
    for (let i = 0; i < 6; i++) {
      known = afterRun(known, true, now);
      gaps.push(inDays(comesBack(known), now));
      now = comesBack(known) + 3_600_000;
    }
    expect(gaps).toEqual(['tomorrow', 'in 3 days', 'in 7 days', 'in 3 weeks', 'in 9 weeks', 'in 9 weeks']);
    known = afterRun(known, false, now);
    expect(known.clean).toBe(0);
    expect(inDays(comesBack(known), now)).toBe('now');
  });

  it('does not count twice on one day', () => {
    const once = afterRun(undefined, true, at('10', '09:00'));
    const twice = afterRun(once, true, at('10', '21:00'));
    expect(twice).toMatchObject({ runs: 2, clean: 1 });
    expect(afterRun(twice, true, at('11', '08:00')).clean).toBe(2);
    // To somebody who is still up after midnight it is the same day.
    expect(afterRun(once, true, at('11', '01:30')).clean).toBe(1);
    expect(inDays(comesBack(once), at('11', '01:30'))).toBe('tomorrow');
  });

  it('asks for what has waited longest first, and not for too much at once', () => {
    const known = Object.fromEntries(LESSONS.slice(0, 9).map(({ id }, i) => [id, { runs: 1, clean: i === 0 ? 5 : 1, last: at('02') + i }]));
    const due = dueNow(known, at('20'));
    expect(due).toHaveLength(6);
    expect(due[0]).toBe(LESSONS[1]);
    expect(due).not.toContain(LESSONS[0]);
    expect(learning({ ...known, 'book:Bird Opening': { runs: 1, clean: 0, last: 0 } })).toHaveLength(9);
  });
});

describe('what to learn', () => {
  it('has a legal line for every lesson', () => {
    for (const one of LESSONS) expect(lineOf(one).plies.map(({ san }) => san)).toEqual(one.moves);
  });

  it('finds the lesson for the name of an opening, on the right side', () => {
    expect(lessonFor('Italian Game: Two Knights Defense, Modern Bishop’s Opening', 'white')?.id).toBe('two-knights');
    expect(lessonFor('Italian Game: Two Knights Defense, Fried Liver Attack', 'white')?.id).toBe('play-fried-liver');
    expect(lessonFor('Italian Game: Two Knights Defense', 'black')?.id).toBe('italian');
    expect(lessonFor('Sicilian Defense: Dragon Variation, Yugoslav Attack', 'white')?.id).toBe('sicilian-dragon');
    expect(lessonFor('Bird Opening', 'white')).toBeNull();
  });

  it('begins with what the user meets most, and then with what everybody meets', () => {
    const games = ['Philidor Defense', 'Philidor Defense: Exchange Variation', 'French Defense'].map((opening) => reviewedGame('e4 e5', 'white', {}, { opening }));
    const next = worthLearning(games, {}, 'white');
    expect(next.slice(0, 2).map(({ lesson: one, met }) => [one.id, met])).toEqual([['philidor', 2], ['french', 1]]);
    expect(next[2]!.lesson.common).toBe(3);
    expect(next.every(({ lesson: one }) => sideOf(one) === 'white')).toBe(true);
    // Not again what is being learned already.
    expect(worthLearning(games, { philidor: { runs: 1, clean: 0, last: 0 } }, 'white')[0]!.lesson.id).toBe('french');
  });

  it('knows when a move belongs to another opening', () => {
    expect(otherLesson(lesson('giuoco-piano'), 4, 'Bb5')?.name).toBe('Ruy Lopez');
    expect(otherLesson(lesson('giuoco-piano'), 4, 'a3')).toBeNull();
    expect(otherLesson(lesson('italian'), 1, 'c5')?.id).toBe('open-sicilian');
    expect(otherLesson(lesson('italian'), 1, 'g5')).toBeNull();
  });
});

describe('the user’s own games', () => {
  const read = (moves: string, side: 'white' | 'black', day = '2026-12-20') => readGame(reviewedGame(moves, side, {}, { day }))!;

  it('show where a line was left', () => {
    const early = read('e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6', 'white', '2026-12-10');
    const late = read('e4 e5 Nf3 Nc6 Bc4 Bc5 c3 d6', 'white', '2026-12-22');
    const same = read('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6', 'white', '2026-12-21');
    // In the second game it was the other side that went its own way.
    expect(whereLeft(lesson('giuoco-piano'), [early, late, same]).map(({ game, ply, uci }) => [game.id, ply, uci])).toEqual([[same.id, 6, 'e1g1'], [early.id, 6, 'd2d3']]);
  });

  it('but not when they were about another opening', () => {
    const ruy = read('e4 e5 Nf3 Nc6 Bb5 a6', 'white');
    expect(whereLeft(lesson('giuoco-piano'), [ruy])).toEqual([]);
    expect(whereLeft(lesson('italian'), [read('e4 c5 Nf3', 'black')])).toEqual([]);
    expect(whereLeft(lesson('italian'), [read('e4 e5 Nf3 d6', 'white')])).toEqual([]);
    // Black answered 2.Nf3 with something no lesson has.
    expect(whereLeft(lesson('italian'), [read('e4 e5 Nf3 d6', 'black')])).toHaveLength(1);
  });
});
