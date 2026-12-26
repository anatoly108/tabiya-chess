import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, fenAfter, legalMoves, positionFromFen } from '../src/chess/core.ts';
import type { HumanView } from '../src/engine/maia.ts';
import type { Label } from '../src/review/analyse.ts';
import { RATINGS, aboutMove, arrowsFor, choicesFrom, shareAt, storyOf, usualFrom, verdictOn, type Choice } from '../src/review/choices.ts';
import { wordsOf as words } from './helpers.ts';


/** People who like a move more or less from one rating to the next. What is left goes to the other moves. */
function views(fen: string, liked: Record<string, (rating: number) => number>): HumanView[] {
  const moves = legalMoves(positionFromFen(fen));
  return RATINGS.map((rating) => {
    const taken = Object.values(liked).reduce((sum, share) => sum + share(rating), 0);
    const rest = (1 - taken) / (moves.length - Object.keys(liked).length);
    return { chance: 0.5, moves: moves.map((m) => ({ ...m, share: liked[m.san]?.(rating) ?? rest })).sort((a, b) => b.share - a.share) };
  });
}
const byName = (choices: Choice[], san: string) => choices.find((c) => c.san === san)!;

describe('what people choose', () => {
  const people = views(INITIAL_FEN, { e4: () => 0.5, d4: (r) => (r - 400) / 6000, Nf3: (r) => (r < 1000 ? 0.01 : 0.2) });

  it('keeps the moves people like at any level, and the ones that matter', () => {
    const names = choicesFrom(people, 600, ['a2a4', null]).map((c) => c.san);
    expect(names).toContain('a4');
    expect(names).toContain('e4');
    // A favourite of strong players shows up for a beginner too.
    expect(names).toContain('Nf3');
    expect(names).not.toContain('h4');
    expect(names.length).toBeLessThanOrEqual(6);
  });

  it('reads the ratings in between off the ones it knows', () => {
    const d4 = byName(choicesFrom(people, 600, ['d2d4']), 'd4');
    expect(shareAt(d4, 700)).toBeCloseTo(0.05, 5);
    expect(shareAt(d4, 100)).toBe(shareAt(d4, 400));
    expect(shareAt(d4, 3000)).toBe(shareAt(d4, 2200));
  });

  it('finds the rating from which a move is the usual one', () => {
    const choices = choicesFrom(views(INITIAL_FEN, { e4: () => 0.4, d4: (r) => (r < 1400 ? 0.1 : 0.5) }), 600, []);
    expect(usualFrom(choices, byName(choices, 'd4'))).toBe(1400);
    expect(usualFrom(choices, byName(choices, 'e4'))).toBeNull();
  });
});

describe('what a move is worth next to the best one', () => {
  it.each([
    [{ cp: 40 }, { cp: 40 }, 'best'],
    [{ cp: 40 }, { cp: 30 }, 'excellent'],
    [{ cp: 40 }, { cp: 5 }, 'good'],
    [{ cp: 40 }, { cp: -30 }, 'inaccuracy'],
    [{ cp: 40 }, { cp: -120 }, 'mistake'],
    [{ cp: 40 }, { cp: -500 }, 'blunder'],
    [{ mate: 2 }, { cp: 900 }, 'missed-mate'],
    [{ mate: 1 }, { mate: 3 }, 'excellent'],
    // Lost either way, but one of them loses at once.
    [{ cp: -900 }, { mate: -1 }, 'mistake'],
  ] as const)('%o against %o is %s', (best, score, label) => {
    expect(verdictOn(INITIAL_FEN, { score: best, line: ['e2e4'] }, { score, line: ['g1f3'] })).toBe(label);
    const turned = (s: { cp: number } | { mate: number }) => ('cp' in s ? { cp: -s.cp } : { mate: -s.mate });
    expect(verdictOn(fenAfter(INITIAL_FEN, ['e2e4']), { score: turned(best), line: ['e7e5'] }, { score: turned(score), line: ['g8f6'] })).toBe(label);
  });

  it('does not praise a move that loses the queen, even when it hardly matters any more', () => {
    // White has long lost, and gives the queen for a knight as well.
    const fen = 'r1b2rk1/1pp1npbp/5np1/p7/2BQ1P2/N1Pp1N1P/PP3K2/R1B4q w - - 4 16';
    const [best, made] = [{ score: { cp: -760 }, line: ['d4e3'] }, { score: { cp: -1100 }, line: ['d4f6', 'g7f6'] }];
    const verdict = verdictOn(fen, best, made);
    expect(verdict).toBe('inaccuracy');
    expect(words(aboutMove(fen, 'd4f6', made, verdict, best, null))).toBe('Black can answer Bxf6. Takes back on f6 and comes out ahead: the queen for a knight. It hardly changes who is winning, but it was avoidable.');
  });
});

/** After 1.e4 e5 2.Qh5: Nc6 is good, g6 loses the rook, Ke7 is checkmate. */
const WAYWARD = fenAfter(INITIAL_FEN, ['e2e4', 'e7e5', 'd1h5']);

describe('what there is to say', () => {
  it('says what a good move does, and what is wrong with a bad one', () => {
    const about = (uci: string, line: string[], score: { cp: number } | { mate: number }, verdict: Label) =>
      words(aboutMove(WAYWARD, uci, { score, line: [uci, ...line] }, verdict, null, null));
    expect(about('b8c6', ['f1c4'], { cp: 0 }, 'best')).toBe('Brings the knight into the game and protects the pawn on e5.');
    expect(about('g7g6', ['h5e5', 'f8e7', 'e5h8'], { cp: 500 }, 'blunder')).toBe('White can answer Qxe5+. Wins the pawn on e5 with check. It also attacks the rook on h8.');
    expect(about('e8e7', ['h5e5'], { mate: 1 }, 'blunder')).toBe('It allows Qxe5#, checkmate.');
  });

  it('announces a forced checkmate', () => {
    expect(words(aboutMove(WAYWARD, 'b8c6', { score: { mate: -3 }, line: ['b8c6'] }, 'best', null, null))).toBe('Forces checkmate in 3.');
  });

  const verdicts: Record<string, Label> = { b8c6: 'best', g7g6: 'blunder', e8e7: 'blunder' };
  const choices = choicesFrom(views(WAYWARD, { Nc6: (r) => (r < 1000 ? 0.3 : 0.8), g6: (r) => (r < 1000 ? 0.45 : 0.1), Ke7: () => 0.001 }), 600, ['e8e7', 'b8c6']);

  it('counts who falls for it and who finds the best move', () => {
    expect(words(storyOf(WAYWARD, choices, verdicts, { uci: 'g7g6', tag: 'you' }, 600))).toBe(
      'Of 100 players rated 600, 45 play g6, as you did, and 30 find Nc6, the best move. From about 1000 on, it is the usual move.',
    );
    expect(words(storyOf(WAYWARD, choices, verdicts, { uci: 'e8e7', tag: 'played' }, 1800))).toBe(
      'Of 100 players rated 1800, hardly any play Ke7, the move played, and 80 find Nc6, the best move. It is the usual move at this level.',
    );
    expect(words(storyOf(WAYWARD, choices, verdicts, { uci: 'b8c6', tag: 'Fischer' }, 600))).toMatch(/^Of 100 players rated 600, 30 find Nc6, the best move, as Fischer did\./);
  });

  it('does not call a move hard to see when many find it', () => {
    const story = (find: (rating: number) => number, at: number) => {
      const some = choicesFrom(views(WAYWARD, { Nc6: find, g6: () => 0.5 }), at, ['e8e7', 'b8c6']);
      return words(storyOf(WAYWARD, some, verdicts, null, at));
    };
    const slowly = (rating: number) => 0.05 + (rating / 2200) * 0.37;
    expect(story(slowly, 600)).toMatch(/find Nc6, the best move\. At 2200, 42 do\.$/);
    expect(story(slowly, 2200)).toBe('Of 100 players rated 2200, 42 find Nc6, the best move.');
    expect(story(() => 0.06, 600)).toMatch(/It is hard to see at any level\.$/);
  });

  it('takes good moves together when there is more than one', () => {
    const two: Record<string, Label> = { ...verdicts, g7g6: 'good' };
    expect(words(storyOf(WAYWARD, choices, two, { uci: 'e8e7', tag: 'you' }, 600))).toBe(
      '2 of these moves are good. Of 100 players rated 600, hardly any play Ke7, as you did, and 75 choose one of them.',
    );
  });

  it('does not count people when there is nothing to choose', () => {
    const check = 'R3k3/8/8/8/8/8/8/3RKR2 b - - 0 1';
    expect(words(storyOf(check, choicesFrom(views(check, {}), 600, ['e8e7']), { e8e7: 'best' }, null, 600))).toBe('Ke7 is the only legal move.');
  });

  it('draws what people play, thicker the more they are, and always the best move', () => {
    const shapes = arrowsFor(choices, verdicts, 600);
    expect(shapes.map(({ from, to, kind, label }) => [from + to, kind, label])).toEqual([
      ['b8c6', 'best', '30'],
      ['g7g6', 'played', '45'],
    ]);
    expect(shapes[1]!.width).toBeGreaterThan(shapes[0]!.width!);
  });
});
