import { describe, expect, it } from 'vitest';
import type { StoredGame } from '../shared/types.ts';
import { sanLine, sanOf } from '../src/chess/core.ts';
import { ADVICE, HABIT_NAMES, clockAdvice, lessonOf, openingAdvice, stageAdvice } from '../src/you/advice.ts';
import { addressOf, momentAt, momentsIn, notesOn, questionsOn, readAnswer, readPointers } from '../src/you/coach.ts';
import { CAUSES, type CauseId } from '../src/review/slips.ts';
import { readGame } from '../src/you/facts.ts';
import { examplesOf, familyOf, reportOf } from '../src/you/report.ts';
import { MISTAKES, reviewedGame } from './reviewed.ts';

const read = (...games: StoredGame[]) => games.map((game) => readGame(game)!);
const only = (game: StoredGame) => {
  const { slips } = readGame(game)!;
  expect(slips).toHaveLength(1);
  return slips[0]!;
};

describe('why a move went wrong', () => {
  it('tells the kinds of mistakes apart', () => {
    const kinds: [keyof typeof MISTAKES, CauseId][] = [
      ['hang', 'hang'], ['left', 'hang'], ['trick', 'trick'], ['mated', 'mated'], ['free', 'free'], ['chance', 'chance'], ['mate', 'mate'], ['other', 'other'],
    ];
    expect(kinds.map(([game]) => only(MISTAKES[game]()).cause)).toEqual(kinds.map(([, cause]) => cause));
    expect(new Set(kinds.map(([, cause]) => cause))).toEqual(new Set(CAUSES));
  });

  it('does not take a trade for a loss, nor for a chance', () => {
    // The bishop took a knight before the queen took it. There was a better move, but nothing was left behind.
    const italian = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Bxd5 Qxd5';
    expect(only(reviewedGame(italian, 'white', { 10: { cp: 150, line: 'Nxf7 Kxf7' }, 11: { cp: -40, line: 'Qxd5 O-O' } })).cause).toBe('other');
    const caro = 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Nxf6+ gxf6';
    expect(only(reviewedGame(caro, 'white', { 8: { cp: 150, line: 'Ng3 h5' }, 9: { cp: -40, line: 'gxf6 Nf3' } })).cause).toBe('other');
    // Another capture that wins as much was no chance either.
    const both = 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 gxf3';
    expect(only(reviewedGame(both, 'white', { 8: { cp: 250, line: 'Qxf3 dxe5' }, 9: { cp: 80, line: 'dxe5 Qxd8+' } })).cause).toBe('other');
    // Not taking back is one.
    expect(only(reviewedGame('e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 a3 Bxd1', 'white', { 8: { cp: 250, line: 'Qxf3 dxe5' }, 9: { cp: -700, line: 'Bxd1 Kxd1' } })).cause).toBe('hang');
    expect(only(reviewedGame('e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qd2 Bxe4', 'white', { 8: { cp: 250, line: 'Qxf3 dxe5' }, 9: { cp: -350, line: 'Bxe4 Nc3' } })).cause).toBe('free');
  });

  it('knows whether the piece went there itself, what was better and what they could do', () => {
    const hang = only(MISTAKES.hang());
    expect(hang).toMatchObject({ ply: 4, uci: 'f3e5', better: 'd2d4', moved: true, mateIn: null });
    expect(hang.reply[0]).toBe('d6e5');
    expect(hang.cost).toBeGreaterThan(20);
    expect(only(MISTAKES.left())).toMatchObject({ moved: false, uci: 'a2a3' });
    expect(only(MISTAKES.mated())).toMatchObject({ mateIn: 1, reply: ['d8h4'] });
    const mate = only(MISTAKES.mate());
    expect(mate.mateIn).toBe(1);
    expect(sanOf(mate.fen, mate.better!)).toBe('Qxf7#');
    const trick = only(MISTAKES.trick());
    expect(sanLine(readGame(MISTAKES.trick())!.slips[0]!.fen, [trick.uci, ...trick.reply]).slice(0, 4)).toEqual(['h6', 'Nxf7', 'Qe7', 'Nxh8']);
  });

  it('names what was lost, and not a checkmate that is far away', () => {
    const far = (mate: number) => only(reviewedGame('e4 e5 Nf3 d6 Nxe5 dxe5', 'white', { 4: { line: 'd4 exd4' }, 5: { mate: -mate, line: 'dxe5 Qh5' } }));
    expect(far(3)).toMatchObject({ cause: 'mated', mateIn: 3 });
    expect(far(12)).toMatchObject({ cause: 'hang', mateIn: null });
  });

  it('leaves out games without an analysis, or without a side', () => {
    expect(readGame({ ...MISTAKES.hang(), side: null })).toBeNull();
    expect(readGame({ ...MISTAKES.hang(), review: null })).toBeNull();
    // An analysis of other moves, as a test or an older version may leave behind.
    expect(readGame({ ...MISTAKES.hang(), review: { version: 1, positions: [], moves: [], accuracy: { white: 50, black: 50 } } })).toBeNull();
  });

  it('reads the clock, without the first moves', () => {
    // Quiet moves take ten seconds and the blunder on move 7 takes forty.
    const moves = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Nxe5 dxe5 Nd2 a6';
    let white = 600;
    const clocks = moves.split(' ').map((_, i) => (i % 2 ? 500 : (white -= i === 12 ? 40 : 10)));
    const facts = readGame(reviewedGame(moves, 'white', { 12: { line: 'Bb3 a6' }, 13: { cp: -330, line: 'dxe5 Nd2' } }, { clocks }))!;
    expect(facts.thought).toEqual({ good: [10, 10], bad: [40] });
    expect(facts.left).toBe(600 - 40 - 7 * 10);
    expect(facts.slips[0]).toMatchObject({ cause: 'hang', moved: true });
    expect(facts.stages).toEqual([{ moves: 8, slips: 1 }]);
    expect(facts.habits.castle).toEqual({ yes: 1, of: 1 });
  });
});

describe('the report', () => {
  const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}`;

  it('needs a few games', () => {
    expect(reportOf(read(MISTAKES.hang(), MISTAKES.mate()))).toBeNull();
    expect(reportOf(read(MISTAKES.hang(), MISTAKES.mate(), MISTAKES.other()))).not.toBeNull();
  });

  it('puts games in order, also within a day', () => {
    const games = read(
      MISTAKES.other({ day: day(2), time: '20:00:00', rating: 640 }),
      MISTAKES.other({ day: day(2), time: '08:00:00', rating: 610 }),
      MISTAKES.other({ day: day(1), time: '23:00:00', rating: 600 }),
    );
    expect(reportOf(games)!.games.map(({ rating }) => rating)).toEqual([600, 610, 640]);
    expect(reportOf(games)!.rating).toEqual({ now: 640, change: 40, since: day(1), speed: 'rapid' });
    // Without a time of day the last one in the list is the oldest: that is the order they are read in.
    const undated = [640, 610, 600].map((rating) => ({ ...games[0]!, at: day(2), rating }));
    expect(reportOf(undated)!.games.map(({ rating }) => rating)).toEqual([600, 610, 640]);
  });

  it('does not compare the ratings of different speeds', () => {
    const games = read(
      ...[600, 620, 640].map((rating, i) => MISTAKES.other({ day: day(i + 2), rating })),
      MISTAKES.other({ day: day(1), rating: 350, control: '60' }),
      MISTAKES.other({ day: day(9), rating: 400, control: '180+2' }),
    );
    expect(reportOf(games)!.rating).toEqual({ now: 640, change: 40, since: day(2), speed: 'rapid' });
  });

  it('ranks what costs the most, says whether it gets better and keeps the rest last', () => {
    // Four older games with a hanging piece in each, then four in which it happens once.
    const games = read(
      ...[1, 2, 3, 4].map((n) => MISTAKES.hang({ day: day(n), result: '0-1' })),
      MISTAKES.hang({ day: day(5), result: '1/2-1/2' }),
      MISTAKES.free({ day: day(6) }),
      MISTAKES.other({ day: day(7) }),
      MISTAKES.other({ day: day(8) }),
    );
    const report = reportOf(games)!;
    expect(report.causes.map(({ id }) => id)).toEqual(['hang', 'free', 'other']);
    expect(report.focus).toBe('hang');
    expect(report.causes[0]!.trend).toEqual({ games: 4, now: 1, before: 4 });
    expect(report.causes.reduce((sum, { share }) => sum + share, 0)).toBeCloseTo(1);
    expect(report.theirs).toBeCloseTo(report.causes[0]!.share);
    expect(report.record).toEqual({ won: 3, drawn: 1, lost: 4 });
    // The same mistake again is one example, from the latest game.
    expect(examplesOf(report.causes[0]!).map(({ game }) => game.playedOn)).toEqual([day(5)]);
    expect(lessonOf(report)).toMatch(/^\d\d% of what your mistakes cost you is something they could do/);
  });

  it('picks the most expensive moments, and shows the latest first', () => {
    const slip = (n: number, cost: number) => ({ ...only(MISTAKES.hang({ day: day(n) })), fen: `${n} w - -`, cost });
    const game = (n: number) => readGame(MISTAKES.hang({ day: day(n) }))!;
    const cause = { id: 'hang' as const, share: 1, trend: null, slips: [9, 8, 7, 6, 5].map((n) => ({ ...slip(n, n === 9 ? 11 : n * 10), game: game(n) })) };
    expect(examplesOf(cause).map(({ game: { playedOn } }) => playedOn)).toEqual([day(8), day(7), day(6)]);
  });

  it('compares with players of the next level, the widest gap first', () => {
    const report = reportOf(read(...Array.from({ length: 6 }, (_, i) => MISTAKES.hang({ day: day(i + 1) }))))!;
    expect(report.next.rating).toBe(1000);
    const [first] = report.next.steps;
    expect(first).toMatchObject({ id: 'hang', more: false, there: false });
    expect(first!.you).toBeGreaterThan(first!.next);
    expect(reportOf(read(...[1, 2, 3].map((n) => MISTAKES.hang({ day: day(n), rating: 950 }))))!.next.rating).toBe(1400);
    for (const { id } of report.next.steps) expect(HABIT_NAMES[id]).toBeDefined();
  });

  it('groups openings by colour, and tells whether the opening is the problem', () => {
    const games = read(
      MISTAKES.hang({ opening: 'Italian Game: Giuoco Piano', result: '0-1' }),
      MISTAKES.hang({ opening: 'Italian Game: Two Knights Defense', result: '1-0' }),
      MISTAKES.trick({ opening: 'Italian Game, Anti-Fried Liver', result: '1-0' }),
      MISTAKES.other({ opening: null }),
    );
    expect(reportOf(games)!.openings).toEqual([
      { name: 'Italian Game', side: 'white', games: 2, won: 1, drawn: 0, lost: 1, afterTen: null, early: 1 },
      { name: 'Italian Game', side: 'black', games: 1, won: 0, drawn: 0, lost: 1, afterTen: null, early: 1 },
    ]);
    expect(familyOf('Queen\'s Gambit Declined: Exchange Variation, Positional Variation')).toBe('Queen\'s Gambit Declined');
    expect(openingAdvice({ games: 7, won: 1, drawn: 0, afterTen: 64, early: 0 })).toMatch(/not the problem/);
    expect(openingAdvice({ games: 5, won: 2, drawn: 0, afterTen: 35, early: 0 })).toMatch(/one to learn/);
    expect(openingAdvice({ games: 1, won: 0, drawn: 0, afterTen: 5, early: 1 })).toBeNull();
    expect(openingAdvice({ games: 9, won: 0, drawn: 9, afterTen: null, early: 0 })).toBeNull();
    // Games that never got to move ten do not show up in the average.
    expect(openingAdvice({ games: 7, won: 1, drawn: 0, afterTen: 64, early: 1 })).toBeNull();
    expect(openingAdvice({ games: 7, won: 1, drawn: 0, afterTen: 64, early: 4 })).toBe('4 of them were lost before move ten. This is one to learn.');
  });
});

describe('the advice', () => {
  it('has words for every kind of mistake', () => {
    for (const id of CAUSES) {
      const { name, about, ask, train } = ADVICE[id];
      expect(name && about).toBeTruthy();
      expect(ask).toMatch(/\?$/);
      expect(train.length).toBeGreaterThan(0);
    }
  });

  it('names the part of the game that goes wrong', () => {
    const stages = [{ from: 1, to: 10, moves: 90, rate: 9 }, { from: 11, to: 20, moves: 80, rate: 22 }, { from: 41, to: null, moves: 30, rate: 12 }];
    expect(stageAdvice(stages)).toMatchObject({ worst: { from: 11 }, text: expect.stringContaining('right after the opening') });
    expect(stageAdvice(stages.slice(0, 1))).toBeNull();
    expect(stageAdvice(stages.map((stage) => ({ ...stage, rate: 0 })))).toBeNull();
    expect(stageAdvice([stages[0]!, { ...stages[2]!, rate: 40 }])!.text).toContain('late in the game');
  });

  it('tells haste from looking the wrong way', () => {
    const facts = (good: number, bad: number, left: number | null = 185) => ({ thought: { good, bad }, left, theirs: 0.5 });
    expect(clockAdvice(facts(12, 4))).toContain('moving too fast');
    expect(clockAdvice(facts(12, 24))).toBe('Your big mistakes took 24 seconds, your good moves 12 seconds. So it is not haste. Spend part of that time on their next move. You usually finish with about 3 minutes on the clock, so there is time for it.');
    expect(clockAdvice(facts(12, 24, 20))).not.toContain('on the clock');
    expect(clockAdvice(facts(4, 1))).toMatch(/^Your big mistakes took 1 second, your good moves 4 seconds\./);
    expect(clockAdvice(facts(12, 13))).toBeNull();
    expect(clockAdvice({ thought: null, left: 100, theirs: 1 })).toBeNull();
  });

  it('says it the other way round when the chances were the user’s own', () => {
    const cause = (id: CauseId, share: number) => ({ id, share, slips: [], trend: null });
    expect(lessonOf({ theirs: 0.2, causes: [cause('free', 0.4), cause('mate', 0.2), cause('hang', 0.2)] })).toMatch(/^60% .* chances of your own/);
    expect(lessonOf({ theirs: 0.3, causes: [cause('free', 0.3), cause('hang', 0.3), cause('other', 0.4)] })).toBeNull();
  });
});

describe('what the coach is told', () => {
  const report = reportOf(
    read(
      MISTAKES.hang({ day: '2026-12-01', opening: 'Italian Game: Two Knights', result: '0-1' }),
      MISTAKES.trick({ day: '2026-12-02' }),
      MISTAKES.mated({ day: '2026-12-03', opening: 'Italian Game', result: '0-1' }),
      MISTAKES.mate({ day: '2026-12-04', opening: 'Italian Game', result: '0-1' }),
    ),
  )!;
  const own = [{ name: 'Find their answer', about: 'Two moments.', to: '/practice/answer-hang', cause: 'hang' as const }];
  const notes = notesOn(report, own, 'Practice so far: none.');

  it('says every kind of mistake with moments and exercises that exist', () => {
    const lines = notes.split('\n');
    const line = (name: string) => lines.find((text) => text.startsWith(`- ${name}`))!;
    for (const { id } of report.causes) expect(line(ADVICE[id].name)).toContain(ADVICE[id].ask);
    expect(line('Pieces left to be taken')).toContain('Exercises: /practice/answer-hang, /practice/see/danger, /practice/see/safe.');
    // Every address in the text is explained in the lists at the end.
    const listed = new Set(lines.flatMap((text) => /^(\/\S+|game:\S+) /.exec(text)?.[1] ?? []));
    for (const [address] of notes.matchAll(/(?<![\w/])(?:\/(?:practice|learn)\/[\w/-]*\w|game:[\w-]+)/g)) expect(listed).toContain(address);
    expect(notes).toContain('White, Italian Game: 0 won, 0 drawn, 3 lost');
    expect(notes).not.toMatch(/undefined|null|NaN/);
  });

  it('says what happened in a moment', () => {
    const slip = (id: CauseId) => report.causes.find((cause) => cause.id === id)!.slips[0]!;
    const said = (id: CauseId) => notes.split('\n').find((text) => text.startsWith(`${addressOf(slip(id))} `))!;
    expect(said('hang')).toContain('1 December, playing White, move 3, a game the student lost. Played Nxe5. The opponent could answer dxe5. Takes back on e5 and comes out ahead: a knight for a pawn. Better was d4.');
    expect(said('mated')).toContain('The opponent could answer Qh4#. It forces checkmate in 1. Better was e4.');
    expect(said('mate')).toContain('Played d3. Better was Qxf7#. It forces checkmate in 1.');
    expect(said('trick')).toContain('The opponent could answer Nxf7. Wins the pawn on f7. It also attacks the queen on d8 and the rook on h8. Better was d5.');
    expect(momentAt(addressOf(slip('hang')), report)).toEqual({ slip: slip('hang'), path: `/review/${slip('hang').game.id}?ply=5` });
    expect(momentAt('game:nobody-3', report)).toBeNull();
    expect(momentAt('/practice/fork', report)).toBeNull();
  });

  it('offers questions about the opening that goes wrong', () => {
    expect(questionsOn(report)[1]).toBe('Why do I lose so often with the Italian Game as White?');
    expect(questionsOn({ ...report, openings: [] })).toHaveLength(3);
  });

  it('finds links in an answer, also while it is being written', () => {
    expect(readPointers('Do [Fork](/practice/fork) and [this](game:abc-3).')).toEqual(['Do ', { text: 'Fork', to: '/practice/fork' }, ' and ', { text: 'this', to: 'game:abc-3' }, '.']);
    for (const cut of ['Do [Fork', 'Do [Fork]', 'Do [Fork](', 'Do [Fork](/prac']) expect(readPointers(cut)).toEqual(['Do Fork']);
    expect(readPointers('No links, but a list [1, 2] of them.')).toEqual(['No links, but a list [1, 2] of them.']);
  });

  it('finds the moves of a moment in the words around its link, and no others', () => {
    const [hang, mated] = (['hang', 'mated'] as const).map((id) => report.causes.find((cause) => cause.id === id)!.slips[0]!);
    /** Every move with the one that led to it, if it was the user's. */
    const moves = (text: string) =>
      readAnswer(text, report).flatMap((part) => (typeof part === 'string' || !('uci' in part) ? [] : [`${part.before === hang!.fen || part.before === mated!.fen ? '' : '… '}${part.text}`]));
    expect(moves(`[Here](${addressOf(hang!)}) you played Nxe5, but dxe5 takes the knight. d4 was better, and so was Nc3. The pawn on d4 is safe.`)).toEqual(['Nxe5', '… dxe5', 'd4', 'Nc3']);
    // The moment may come after its moves, and there may be two of them.
    expect(moves(`You played Nxe5 in [this one](${addressOf(hang!)}), and in [that one](${addressOf(mated!)}) g4, and Qh4# was there, but not Nxe5.`)).toEqual(['Nxe5', 'g4', '… Qh4#']);
    expect(moves('Nf3 and Nc3 are good moves in any opening.')).toEqual([]);
    expect(moves('Look at [Fork](/practice/fork): Nxe5.')).toEqual([]);
    // Every move of a line is found on the small board of its moment, however far it goes.
    const answer = `[Here](${addressOf(hang!)}): Nxe5 dxe5 Qh5 loses a knight.\n[There](${addressOf(mated!)}) it was checkmate.\nRemember: Nxe5.`;
    expect([...momentsIn(answer, report)].map(([slip, positions]) => [slip, positions.size])).toEqual([[hang, 3], [mated, 0]]);
  });
});
