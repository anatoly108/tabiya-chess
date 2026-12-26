import { describe, expect, test } from 'vitest';
import { fenAfter, sanOf, turnOf } from '../src/chess/core.ts';
import { clockAt } from '../src/chess/game.ts';
import { BIG_EVENTS } from '../src/data/events.ts';
import { inShort } from '../src/learn/show.ts';
import { daysOf, endingOf, momentCard, pickMoments, readRound, showGame, splitName, storyOf, thinking, turningPoint, whenIs } from '../src/learn/tournaments.ts';
import { gamePgn, roundPgn } from './round.ts';

const round = readRound(roundPgn());
const [trap, draw, givenUp, live] = round.games as [(typeof round.games)[0], (typeof round.games)[0], (typeof round.games)[0], (typeof round.games)[0]];
const one = (id: string, moves: string, result: string, more?: string) => readRound(gamePgn(id, moves, result, more)).games[0]!;
const sans = (game: typeof trap, plies: number[]) => plies.map((ply) => game.line.plies[ply]!.san);

describe('a round from Lichess', () => {
  test('is read with players, clocks, scores and remarks', () => {
    expect(round.games.map((g) => g.id)).toEqual(['gameTrap', 'gameDraw', 'gameLost', 'gameLive']);
    expect(trap.white).toEqual({ name: 'Anna Berg', short: 'Berg', title: 'GM', rating: 2510 });
    expect(draw.black).toEqual({ name: 'Pia Rossi', short: 'Rossi', title: null, rating: null });
    expect(clockAt(trap.line, 3, 'white')).toBe((14 * 60 + 51) * 1000);
    expect(trap.scores[1]).toEqual({ cp: 20 });
    expect(trap.scores[10]).toEqual({ mate: 2 });
    // Checkmate on the board has no score in the text.
    expect(trap.scores.at(-1)).toEqual({ over: 'white' });
    expect(trap.better[7]).toBe('Nc6');
  });

  test('knows a game that is still on from one that nobody finished writing down', () => {
    expect(round.games.map((g) => g.live)).toEqual([false, false, false, true]);
    const left = readRound(roundPgn(), true).games[3]!;
    expect(left.live).toBe(false);
    expect(storyOf(left)).toBe('2 moves, and nobody wrote down how it ended.');
    expect(endingOf(left)).toEqual({ text: 'The moves stop here, without a result.', gaveUp: false });
    expect(showGame(left, '').live).toBe(false);
  });

  test('leaves out games that follow other rules', () => {
    const mixed = gamePgn('gameMix1', '1. e4 e5', '1/2-1/2', '[Variant "Chess960"]\n[FEN "bqnbrnkr/pppppppp/8/8/8/8/PPPPPPPP/BQNBRNKR w HEhe - 0 1"]\n');
    expect(readRound(`${mixed}\n\n${roundPgn()}`)).toMatchObject({ others: 1, games: { length: 4 } });
  });

  test('has the moves that make a mistake pay', () => {
    // 5.Nxe5 wins no more than a pawn, unless Black goes wrong again.
    expect(sans(trap, trap.moments)).toEqual(['Bxf7+']);
    expect(draw.moments).toEqual([]);
    expect(pickMoments(round.games)).toEqual([{ game: trap, ply: 10 }]);
    expect(showGame(trap, '').effect(10)).toBe('Takes the pawn on f7 with check. Checkmate follows on the next move.');
  });

  test('takes no notice of taking back, or of a pawn', () => {
    // 4.Bxc6 was no good, but everybody takes back.
    const trade = '1. e4 { [%eval 0.2] } e5 { [%eval 0.2] } 2. Nf3 { [%eval 0.2] } Nc6 { [%eval 0.2] } 3. Bb5 { [%eval 0.2] } a6 { [%eval 0.2] } 4. Bxc6 { [%eval -3] } dxc6 { [%eval -3] } 5. Nxe5 { [%eval -5] } Qd4 { [%eval -5] }';
    expect(sans(one('gameTrad', trade, '0-1'), one('gameTrad', trade, '0-1').moments)).not.toContain('dxc6');
    const pawn = '1. e4 { [%eval 0.2] } f5 { [%eval 1.9] } 2. exf5 { [%eval 1.9] } Nf6 { [%eval 1.9] } 3. Nf3 { [%eval 1.9] } d5 { [%eval 1.9] }';
    expect(one('gamePawn', pawn, '1-0').moments).toEqual([]);
  });
});

describe('the story of a game', () => {
  test('names the move that decided it', () => {
    expect(turningPoint(trap)).toBe(9);
    expect(storyOf(trap)).toBe('Anna Berg won with White in 7 moves. Berg was better already, and 5...Bxd1 by Holm decided it.');
    expect(storyOf(givenUp)).toBe('Rui Silva won with Black in 2 moves. It was close until Novak played 2.g4.');
    expect(storyOf(draw)).toBe('A draw after 5 moves. Neither side was ever clearly better.');
    expect(storyOf(live)).toMatch(/^Elif Kaya and Sam Wood are playing this right now\./);
    expect(storyOf(one('gameWalk', '1. e4', '1-0'))).toMatch(/ got the point after 1 move\. There was no real game\.$/);
  });

  test('tells a game that turned around, and a win that was let go', () => {
    const turned = '1. e4 { [%eval 3.5] } e5 { [%eval 3.5] } 2. Qh5 { [%eval 3.5] } Nc6 { [%eval 3.5] } 3. Qxe5+ { [%eval -4] } Nxe5 { [%eval -4] }';
    expect(storyOf(one('gameTurn', turned, '0-1'))).toBe('B Black won with Black in 3 moves. Black was losing. Then White played 3.Qxe5+, and everything turned around.');
    const lucky = '1. e4 { [%eval 0.3] } e5 { [%eval 0.3] } 2. Qh5 { [%eval 0.1] } Ke7 { [%eval 9] } 3. a3 { [%eval 0] } Nf6 { [%eval 0] }';
    expect(storyOf(one('gameLuck', lucky, '1/2-1/2'))).toBe('A draw after 3 moves. After 2...Ke7 White was winning, and let it go.');
  });

  test('ends with the reason it ended', () => {
    expect(endingOf(trap)).toMatchObject({ gaveUp: false, text: expect.stringMatching(/^Checkmate on the board/) });
    expect(endingOf(givenUp)).toEqual({ gaveUp: true, text: 'Novak gave up here. There is a forced checkmate in 1.' });
    expect(endingOf(draw)).toEqual({ gaveUp: false, text: 'They agreed on a draw.' });
    expect(endingOf(live).text).toMatch(/^This is where the game stands now/);
    const late = '1. e4 { [%eval 0.3] [%clk 0:00:04] } e5 { [%eval 0.3] [%clk 0:01:00] } 2. Nf3 { [%eval 0.2] [%clk 0:00:01] }';
    expect(endingOf(one('gameLate', late, '0-1')).text).toBe('White ran out of time.');
    const far = '1. e4 { [%eval 0.3] } e5 { [%eval 0.3] } 2. Nf3 { [%eval 92] }';
    expect(endingOf(one('gameFarr', far, '1-0')).text).toBe('Black gave up here. Nothing can stop White any more.');
  });

  test('is shown from the winner’s side, with its mistakes marked', () => {
    const show = showGame(trap, 'Village Open, round 3');
    expect(show).toMatchObject({ hero: 'white', name: 'Berg', title: 'Berg vs Holm', guess: [10], live: false, ask: null });
    expect(show.labels.flatMap((label, ply) => (label ? [`${show.line.plies[ply]!.san} ${label}`] : []))).toEqual(['g6 mistake', 'Bxd1 blunder']);
    expect(show.notes[7]).toBe('A mistake. Nc6 was better.');
    expect(showGame(givenUp, '').ask).toBe('Why did Novak give up here, and how does Silva win?');
    expect(thinking(live).name).toBe('Sam Wood');
  });

  test('becomes an exercise that leads back to the game', () => {
    const card = momentCard({ game: trap, ply: 10 }, 'Village Open, round 3', '/learn/tournaments/abc?round=r&game=gameTrap');
    expect(card).toMatchObject({ from: 'event', moment: { lead: { uci: 'g4d1' }, white: 'Berg', black: 'Holm', to: '/learn/tournaments/abc?round=r&game=gameTrap&ply=11' } });
  });
});

describe('the big events', () => {
  test.each(BIG_EVENTS.map((event) => [event.name, event] as const))('%s has a move that can be played', (_, { fen, move, game, idea }) => {
    // A move that is not legal would leave the position as it was.
    expect(fenAfter(fen, [move])).not.toBe(fen);
    // The game this move comes from is known by its id, wherever in the round it is.
    const [found] = readRound(gamePgn(game, `${sanOf(fen, move)} { [%eval 0.0] }`, turnOf(fen) === 'white' ? '1-0' : '0-1', `[SetUp "1"]\n[FEN "${fen}"]\n`)).games;
    expect(found!.known).toEqual({ ply: 0, idea });
    expect(found!.moments).toEqual([0]);
    const show = showGame(found!, '');
    expect(show).toMatchObject({ key: 0, keyName: 'A move to remember', guess: [0] });
    expect(idea.startsWith(inShort(show, 0))).toBe(true);
  });

  test('are all different', () => {
    for (const key of ['id', 'round', 'game', 'name'] as const) expect(new Set(BIG_EVENTS.map((event) => event[key])).size).toBe(BIG_EVENTS.length);
  });
});

describe('names and times', () => {
  const now = new Date(2026, 11, 25, 22, 0).getTime();
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

  test('say when something starts', () => {
    expect(whenIs(at(25, 23, 5), now)).toBe('today at 23:05');
    expect(whenIs(at(26, 12, 5), now)).toBe('tomorrow at 12:05');
    expect(whenIs(at(28, 9), now)).toBe('on Monday at 9:00');
    expect(whenIs(at(40, 9), now)).toBe('on 9 January');
  });

  test('say how long it takes', () => {
    expect(daysOf([at(5, 9), at(6, 18)], now)).toBe('5 to 6 December');
    expect(daysOf([at(5, 9), at(5, 18)], now)).toBe('5 December');
    expect(daysOf([at(-6, 9), at(10, 18)], now)).toBe('24 November to 10 December');
    expect(daysOf([at(28, 9), at(33, 18)], now)).toBe('28 December to 2 January 2027');
  });

  test('take a long name apart', () => {
    expect(splitName('World Rapid 2026 | Open | Boards 1-30')).toEqual({ title: 'World Rapid 2026', section: 'Open, Boards 1-30' });
    expect(splitName('Village Open')).toEqual({ title: 'Village Open', section: '' });
  });
});
