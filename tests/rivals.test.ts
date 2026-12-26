import { describe, expect, it } from 'vitest';
import type { GameSummary } from '../shared/types.ts';
import { candidates, leaningOf, personMove, thinkingTime } from '../src/bot/person.ts';
import { INITIAL_FEN, epdOfFen, positionFromFen } from '../src/chess/core.ts';
import { extend, lastFen, newLine } from '../src/chess/game.ts';
import { importPgn } from '../src/chess/pgn.ts';
import type { HumanView } from '../src/engine/maia.ts';
import { opponentsIn, ratingIn } from '../src/rivals/met.ts';
import { findings, leanOf, typical } from '../src/rivals/report.ts';
import { HABITS, VERSION, habitsIn, speedIn, speedOf, studyPlayer, type Study } from '../src/rivals/study.ts';
import { lineFromSan } from './helpers.ts';

const pgn = (white: string, black: string, result: string, moves: string, day = '20', extra = '') => `[Event "Live Chess"]
[White "${white}"]
[Black "${black}"]
[Result "${result}"]
[UTCDate "2026.12.${day}"]
[UTCTime "10:00:00"]
[WhiteElo "610"]
[BlackElo "590"]
[TimeControl "600+5"]
${extra}
${moves} ${result}`;

const study = async (name: string, ...games: string[]) => (await studyPlayer(name, games.flatMap((text) => importPgn(text).games)))!;

describe('studying a player', () => {
  it('counts what they do and what they overlook', async () => {
    const s = await study(
      'Queenie',
      // The queen at once, a free pawn left, then the mate on f7 missed for a pawn.
      pgn('Queenie', 'a', '0-1', '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxe5+ Nxe5 5. Bb3 d5 6. exd5 Bg4', '21', '[Termination "a won by resignation"]'),
      pgn('b', 'Queenie', '0-1', '1. f3 e5 2. g4 Qh4# ', '22', '[Termination "Queenie won by checkmate"]'),
      pgn('nobody', 'else', '1-0', '1. e4 e5'),
    );
    expect(s).toMatchObject({ name: 'Queenie', games: 2, rating: 590, speed: 'rapid', record: { won: 1, drawn: 0, lost: 1 }, from: '2026-12-21', to: '2026-12-22' });
    expect(s.habits.queen).toEqual({ yes: 1, of: 1 });
    expect(s.habits.mate).toEqual({ yes: 1, of: 2 });
    // Both mates are there to be looked at, and so is the move that takes the queen.
    expect(s.examples.mate).toEqual({
      did: [{ fen: expect.stringContaining('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2'), uci: 'd8h4' }],
      didNot: [{ fen: expect.stringContaining('r1bqkb1r/pppp1ppp/2n2n2/4p2Q'), uci: 'h5f7' }],
    });
    expect(s.examples.hang.did[0]).toEqual({ fen: expect.stringContaining('r1bqkb1r/pppp1ppp/2n2n2/4Q3'), uci: 'c6e5' });
    expect(s.wins.mate).toBe(1);
    expect(s.losses.resign).toBe(1);
    expect(s.book[epdOfFen(INITIAL_FEN)]).toEqual({ e2e4: 1 });
  });

  it('does not call taking back a free piece, and tells trades from losing captures', async () => {
    const s = await study('T', pgn('T', 'x', '1-0', '1. e4 e5 2. Nf3 Nc6 3. Nxe5 Nxe5 4. d4 Nc6 5. Bb5 a6 6. Bxc6 dxc6 7. d5 cxd5 8. exd5'));
    // Bxc6 is an even trade that was possible twice: the first time the bishop could take, it did.
    expect(s.habits.trade.yes).toBe(1);
    expect(s.habits.free.of).toBe(0);
  });

  it('does not call a trade a piece left behind', () => {
    const hangs = (moves: string, side: 'white' | 'black') => habitsIn(lineFromSan(moves), side, false).filter(({ id, yes }) => id === 'hang' && yes);
    // The bishop takes a knight and is taken back, and the queens go the same way.
    expect(hangs('e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5', 'black')).toEqual([]);
    expect(hangs('e4 e5 Nf3 d6 d4 exd4 Qxd4 Nc6 Bb5 Bd7 Bxc6 Bxc6 Nc3 Nf6 e5 dxe5 Qxd8+ Rxd8', 'white')).toEqual([]);
    expect(hangs('e4 e5 Nf3 d6 Nxe5 dxe5', 'white')).toEqual([{ id: 'hang', yes: true, example: { fen: expect.any(String), uci: 'd6e5' } }]);
  });

  it('groups their openings and reads the clock', async () => {
    const clocked = (left: number[]) => left.map((n) => `{[%clk 0:0${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}]}`);
    const [a, b, c] = clocked([595, 590, 560]);
    const italian = (day: string) => pgn('I', 'x', '1-0', `1. e4 ${a} e5 2. Nf3 ${b} Nc6 3. Bc4 ${c} Bc5`, day);
    const s = await study('I', italian('01'), italian('02'), italian('03'), pgn('I', 'x', '0-1', '1. d4 d5 2. c4 e6', '04'));
    expect(s.lines.white[0]).toEqual({ moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5'], games: 3, score: 3 });
    expect(s.lines.white[1]).toMatchObject({ games: 1, score: 0 });
    expect(s.lines.black).toEqual([]);
    // 10, 10 and 35 seconds with the 5 seconds that come back after each move.
    expect(s.pace).toBe(10);
  });

  it('knows chess.com’s kinds of games', () => {
    expect([speedOf('600+5'), speedOf('600'), speedOf('180+2'), speedOf('60'), speedOf('1/86400'), speedOf(undefined)]).toEqual(['rapid', 'rapid', 'blitz', 'bullet', 'daily', 'bullet']);
    expect([speedIn('600+5'), speedIn('-'), speedIn(null)]).toEqual(['rapid', null, null]);
  });
});

const base: Study = {
  version: VERSION, name: 'x', games: 40, speed: 'rapid', from: null, to: null, rating: 600, record: { won: 20, drawn: 0, lost: 20 }, book: {},
  lines: { white: [], black: [] }, pace: 9, wins: { mate: 5, resign: 10, time: 5, other: 0 }, losses: { mate: 10, resign: 10, time: 0, other: 0 },
  habits: Object.fromEntries((['queen', 'castle', 'trade', 'check', 'free', 'hang', 'mate'] as const).map((id) => [id, { yes: Math.round(typical(id, 600) * 200), of: 200 }])) as Study['habits'],
  examples: Object.fromEntries(HABITS.map((id) => [id, { did: [{ fen: `did ${id}`, uci: 'e2e4' }], didNot: [{ fen: `did not ${id}`, uci: 'e2e4' }] }])) as Study['examples'],
};

describe('the scouting report', () => {
  it('has nothing to say about somebody ordinary', () => {
    expect(findings(base)).toEqual([]);
    const lean = leanOf(base);
    for (const value of Object.values(lean)) expect(value).toBeCloseTo(1, 1);
  });

  it('names what stands out, the clearest first, and changes the bot to match', () => {
    const odd: Study = { ...base, pace: 3, losses: { ...base.losses, time: 9 }, habits: { ...base.habits, queen: { yes: 30, of: 40 }, castle: { yes: 3, of: 38 }, trade: { yes: 60, of: 150 } } };
    const found = findings(odd);
    expect(found.map((f) => f.id)).toEqual(expect.arrayContaining(['queen', 'castle', 'trade', 'time', 'ends']));
    expect(found[0]!.id).toBe('queen');
    expect(found.find((f) => f.id === 'castle')!.title).toBe('King in the middle');
    const lean = leanOf(odd);
    expect(lean.queen).toBeGreaterThan(2);
    expect(lean.castle).toBeLessThan(0.5);
    expect(lean.trade).toBeGreaterThan(1.5);
  });

  it('does not jump to conclusions from a single game', () => {
    const once: Study = { ...base, habits: { ...base.habits, queen: { yes: 1, of: 1 }, castle: { yes: 0, of: 1 } } };
    expect(findings(once).map((f) => f.id)).toEqual([]);
    expect(leanOf(once).queen).toBeLessThan(2.2);
  });
});

describe('the bot that plays like them', () => {
  const view = (moves: [string, number][], chance = 0.5): HumanView => ({ chance, moves: moves.map(([uci, share]) => ({ uci, san: uci, share })) });
  const person = { rating: 600, against: 600 };

  it('plays what they know from their own games, and thinks for itself when they never got there', async () => {
    const book = { [epdOfFen(INITIAL_FEN)]: { f2f4: 30 } };
    const look = async () => view([['e2e4', 0.9], ['d2d4', 0.1]]);
    expect(await personMove(newLine(), { ...person, book }, look, () => 0.3)).toEqual({ uci: 'f2f4', doubt: 0 });
    expect((await personMove(newLine(), person, look, () => 0.3)).uci).toBe('e2e4');
    // Once in a while even an old habit is broken.
    expect((await personMove(newLine(), { ...person, book }, look, () => 0.99)).uci).toBe('d2d4');
  });

  it('leaves out what nobody plays on purpose, and keeps real mistakes', () => {
    const shares: [string, number][] = [['e2e4', 0.7], ['d2d4', 0.2], ['g2g4', 0.07], ['a2a4', 0.02], ['h2h3', 0.008], ['f2f3', 0.002]];
    expect(candidates(newLine(), view(shares)).map((m) => m.uci)).toEqual(['e2e4', 'd2d4', 'g2g4']);
  });

  it('leans towards their habits', () => {
    // White can check, trade knights for knights, castle or bring the queen out.
    const fen = 'r1bqkb1r/ppp2ppp/2n2n2/3pp3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5';
    const pos = positionFromFen(fen);
    expect(leaningOf(pos, 'e1g1')).toBe('castle');
    expect(leaningOf(pos, 'd1e2')).toBe('queen');
    expect(leaningOf(pos, 'c4b5')).toBeNull();
    const line = newLine(fen);
    const lean = { queen: 3, castle: 0.3, trade: 1, check: 1 };
    const [castle, queen] = candidates(line, view([['e1g1', 0.6], ['d1e2', 0.4]]), lean).map((m) => m.share);
    expect(castle).toBeCloseTo(0.18);
    expect(queen).toBeCloseTo(1.2);
  });

  it('does not repeat moves when it is winning', () => {
    const line = extend(newLine('4k3/8/8/8/8/8/8/Q3K3 w - - 0 1'), ['a1a2', 'e8d8', 'a2a1', 'd8e8', 'a1a2', 'e8d8', 'a2a1', 'd8e8']);
    expect(lastFen(line)).toContain('4k3/8/8/8/8/8/8/Q3K3 w');
    const back = extend(line, ['a1a2']);
    expect(back.plies).toHaveLength(9);
    const [again, other] = candidates(line, view([['a1a2', 0.6], ['a1a5', 0.4]], 0.98));
    expect(again!.uci).toBe('a1a2');
    expect(again!.share).toBeLessThan(other!.share);
  });

  it('answers quickly when the move is clear and slower when it is not', () => {
    const middle = () => 0.5;
    const clear = thinkingTime({ uci: 'e2e4', doubt: 0 }, 9, middle);
    const hard = thinkingTime({ uci: 'e2e4', doubt: 0.9 }, 9, middle);
    expect(clear).toBeLessThan(1000);
    expect(hard).toBeGreaterThan(2000);
    expect(thinkingTime({ uci: 'e2e4', doubt: 0.9 }, 20, middle)).toBeGreaterThan(hard);
    expect(thinkingTime({ uci: 'e2e4', doubt: 1 }, 30, () => 1)).toBeLessThan(7000);
  });
});

describe('who the user has met', () => {
  const game = (white: string, black: string, side: GameSummary['side'], playedOn: string, ratings = { white: 500, black: 600 }, source: GameSummary['source'] = 'imported', control: string | null = '600') =>
    ({ id: white + black + playedOn, white, black, side, playedOn, ratings, source, control, result: '1-0' }) as GameSummary;

  it('lists opponents once, whoever came last first, and leaves bots out', () => {
    const met = opponentsIn([
      game('me', 'Old', 'white', '2026-12-01'),
      game('New', 'me', 'black', '2026-12-20'),
      game('me', 'old', 'white', '2026-12-10', { white: 510, black: 650 }),
      game('me', 'Stockfish (Beginner, 800)', 'white', '2026-12-21', { white: 0, black: 0 }, 'played'),
      game('White', 'me', 'black', '2026-12-22'),
    ]);
    expect(met.map((o) => [o.name, o.rating, o.games.length])).toEqual([['New', 500, 1], ['old', 650, 2]]);
  });

  it('knows the user’s latest rating', () => {
    expect(ratingIn([game('me', 'a', 'white', '2026-12-01'), game('b', 'me', 'black', '2026-12-20')])).toBe(600);
    expect(ratingIn([])).toBeNull();
    // Each speed has its own rating, and one quick game does not change how strong they are.
    const at = (day: string, white: number, control: string) => game('me', 'a', 'white', day, { white, black: 600 }, 'imported', control);
    expect(ratingIn([at('2026-12-20', 300, '60'), at('2026-12-18', 610, '600+5'), at('2026-12-17', 590, '600')])).toBe(610);
  });
});
