import { makeSquare, parseSquare } from 'chessops/util';
import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, legalMoves, opposite, positionFromFen, sanLine, turnOf } from '../src/chess/core.ts';
import { exchange } from '../src/chess/trades.ts';
import { extend, newLine } from '../src/chess/game.ts';
import { importPgn } from '../src/chess/pgn.ts';
import { CLASSICS } from '../src/data/classics.ts';
import {
  ROUNDS, attacked, baitIn, covers, deal, hop, inTheGame, plainDistance, reason, route, shortestRoute, shuffled, stepsOf, takeOrLeave, winnable,
  type Random, type Round, type Source,
} from '../src/practice/vision.ts';
import type { Said } from '../src/ui/MoveName.tsx';
import { linesOf, wordsOf } from './helpers.ts';

const words = (said: Said | null) => said && wordsOf(said);
/** The same numbers every time. */
const seeded = (seed: number): Random => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const sources: Source[] = CLASSICS.map(({ id, moves, hero, name }) => ({ line: importPgn(moves).games[0]!.line, side: hero, game: { id, opponent: `against ${name}` } }));
const of = <K extends Round['kind']>(rounds: Round[], kind: K) => rounds.filter((round) => round.kind === kind) as Extract<Round, { kind: K }>[];

describe('what can be won', () => {
  it('counts attackers, defenders and what they are worth', () => {
    // White: queen on h5 attacks the free pawn on e5 and the protected ones on f7 and h7.
    const fen = 'r1bqkbnr/pppp1ppp/8/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1';
    expect(winnable(positionFromFen(fen), 'black')).toEqual(['e5', 'f7']);
    expect(words(reason(fen, 'e5', 'white'))).toBe('Nothing protects the pawn on e5, and your queen on h5 can take it.');
    expect(words(reason(fen, 'f7', 'white'))).toBe('Only the king on e8 protects the pawn on f7, and a king may not step into check. Your bishop on c4 can take it.');
    expect(words(reason(fen, 'h7', 'white'))).toBe('The pawn on h7 is protected by the rook on h8. Taking it would cost more than it gives.');
    expect(words(reason(fen, 'a7', 'white'))).toBe('Nothing of yours attacks the pawn on a7.');
    expect(attacked(fen, 'black')).toEqual(['h7']);
  });

  it('knows that a protected queen is still lost to a pawn, and that a pinned piece takes nothing', () => {
    expect(words(reason('4k3/8/8/3p4/4Q3/5P2/8/4K3 b - - 0 1', 'e4', 'white'))).toBe('Your queen on e4 is protected, but the pawn on d5 is worth less.');
    // The knight on e4 is held by the rook on e8, so the pawn on c5 is safe from it.
    const pinned = 'k3r3/8/8/2p5/4N3/8/8/4K3 w - - 0 1';
    expect(exchange(positionFromFen(pinned), parseSquare('c5')!, 'white')).toBe(0);
    expect(words(reason(pinned, 'c5', 'white'))).toBe('Your knight on e4 looks at the pawn on c5, but cannot take it: it is pinned to the king.');
    // The knight on c6 would protect the pawn on e5, were it not for the bishop on b5.
    const held = '4k3/1p6/2n5/1B2p3/8/5N2/8/4K3 w - - 0 1';
    expect(winnable(positionFromFen(held), 'black')).toEqual(['e5']);
    expect(words(reason(held, 'e5', 'white'))).toBe('The pawn on e5 is not protected, and your knight on f3 can take it. The knight on c6 cannot protect it: it is pinned to the king.');
  });

  it('names what cannot take back, and counts who stands behind the others', () => {
    const behind = '3r2k1/3r4/8/3p4/8/8/3R4/3R2K1 w - - 0 1';
    expect(words(reason(behind, 'd5', 'white'))).toBe('The pawn on d5 is protected by the rook on d7. Taking it would cost more than it gives.');
    expect(words(reason('3r2k1/8/8/3p4/8/8/3R4/3R2K1 w - - 0 1', 'd5', 'white'))).toBe('The pawn on d5 is attacked twice and protected only once. Your rook on d2 starts the trade.');
  });

  it('sees what stands behind another piece, and what takes back when it is worth more', () => {
    // The pawn on e5 looks after the bishop on d4. The queens may trade: an even one.
    const queens = 'r5k1/pp3ppp/3pb3/4p3/2QbP3/1q6/2R2PPP/2R3K1 b - - 1 19';
    expect(words(reason(queens, 'd4', 'black'))).toBe('Your bishop on d4 is protected by the pawn on e5. Taking it would cost more than it gives.');
    expect(words(reason(queens, 'b3', 'black'))).toBe('Your queen on b3 is protected by the bishop on e6. Taking it would be an even trade.');
    expect(words(reason(queens, 'c4', 'black'))).toBe('The queen on c4 is protected, but your bishop on e6 is worth less.');
    // Both rooks and the pawn stand on one line or beside it. All of them count.
    expect(words(reason('5r1k/7p/p2p4/1p1BrRpP/3qP3/3P4/P5PK/5R2 w - - 0 29', 'f5', 'white'))).toBe('Your rook on f5 is protected by the rook on f1 and the pawn on e4. Taking it would be an even trade.');
    expect(words(reason('r4b1r/ppk1nBq1/n1p1QBp1/7b/3PN3/2P4P/PP3Pp1/R3R1K1 w - - 0 23', 'e7', 'white'))).toBe('The knight on e7 is attacked twice and protected only once. Your bishop on f6 starts the trade.');
  });

  it('names the piece that wins something, and what is wrong with the one that comes to mind first', () => {
    // The queen has to take the knight herself: when the other knight does it, the bishop on d2 sees her.
    const queen = 'r1b1kb1r/ppp2ppp/2n2n2/q2Np3/8/3P1N2/PPPB1PPP/R2QKB1R b KQkq - 0 1';
    expect(words(reason(queen, 'd5', 'black'))).toBe('Nothing protects the knight on d5, and your queen on a5 can take it. After Nxd5, they answer Bxa5 and take your queen on a5.');
    expect(words(reason(queen, 'd5', 'white'))).toBe('Nothing protects your knight on d5, and the queen on a5 can take it. After Nxd5, you answer Bxa5 and take their queen on a5.');
    expect(linesOf(reason(queen, 'd5', 'black'))).toEqual(['Qxd5']);
    // The knight on c6 is attacked by a pawn, and the one on f6 keeps it from being taken for nothing.
    const bishop = 'r1bqkb1r/2p2ppp/p1n2n2/1p1Pp3/6P1/1BP2Q2/PP1P1P1P/RNB1K1NR b KQkq - 0 1';
    expect(words(reason(bishop, 'g4', 'black'))).toBe('The pawn on g4 is attacked twice and protected only once. Your bishop on c8 starts the trade. After Nxg4, they answer dxc6 and take your knight on c6.');
    expect(linesOf(reason(bishop, 'g4', 'black'))).toEqual(['Bxg4']);
  });

  it('has nothing to say while a side is in check', () => {
    expect(winnable(positionFromFen('4k3/8/8/8/8/8/4q3/4K3 w - - 0 1'), 'white')).toBeNull();
  });
});

describe('dealing the rounds', () => {
  it.each([1, 2, 3])('asks for pieces to take, and sometimes there are none (deal %i)', (seed) => {
    for (const id of ['free', 'danger'] as const) {
      const rounds = of(deal(id, sources, seeded(seed)), 'pick');
      expect(rounds).toHaveLength(ROUNDS);
      expect(new Set(rounds.map(({ fen }) => fen)).size).toBe(ROUNDS);
      expect(rounds.filter(({ answer }) => !answer.length)).toHaveLength(2);
      for (const { fen, side, whose, answer, lead, from } of rounds) {
        const pos = positionFromFen(fen);
        expect(turnOf(fen)).toBe(side);
        expect(whose).toBe(id === 'free' ? opposite(side) : side);
        expect(pos.isCheck()).toBe(false);
        for (const square of answer) expect(pos.board[whose].has(parseSquare(square)!)).toBe(true);
        expect(winnable(pos, whose)).toEqual(answer);
        expect(lead && from!.source.line.plies[from!.ply - 1]!.uci).toBe(lead!.uci);
      }
    }
  });

  it('asks about safe and unsafe moves in equal parts', () => {
    const rounds = of(deal('safe', sources, seeded(4)), 'judge');
    expect(rounds).toHaveLength(ROUNDS);
    expect(rounds.filter(({ safe }) => safe)).toHaveLength(ROUNDS / 2);
    for (const { fen, uci, safe } of rounds) {
      const pos = positionFromFen(fen);
      pos.play({ from: parseSquare(uci.slice(0, 2))!, to: parseSquare(uci.slice(2, 4))! });
      const to = parseSquare(uci.slice(2, 4))!;
      expect(exchange(pos, to, pos.turn) > 0).toBe(!safe);
      // An answer nobody could get wrong would teach nothing.
      expect(pos.kingAttackers(to, pos.turn, pos.board.occupied).nonEmpty()).toBe(true);
    }
  });

  it('asks whether to take something, and has a good reason either way', () => {
    for (const seed of [1, 2, 3]) {
      const rounds = of(deal('bait', sources, seeded(seed)), 'bait');
      expect(rounds).toHaveLength(ROUNDS);
      expect(rounds.filter(({ free }) => free)).toHaveLength(ROUNDS / 2);
      for (const round of rounds) {
        const { fen, side, square, free, line } = round;
        const pos = positionFromFen(fen);
        // It always looks as if it could be won.
        expect(exchange(pos, parseSquare(square)!, side)).toBeGreaterThan(0);
        expect(line[0]!.slice(2, 4)).toBe(square);
        expect(sanLine(fen, line)).toHaveLength(line.length);
        const said = takeOrLeave(round);
        expect(said).toHaveLength(free ? 1 : 2);
        expect(linesOf(said.at(-1)!)).toEqual([sanLine(fen, line).join(' ')]);
        if (!free) expect(words(said[1]!)).toMatch(/^But /);
      }
    }
  });

  it('knows when to leave a piece alone', () => {
    // After bxa4 the knight gives check on c6 and takes the queen.
    const fen = '3k3r/2p3pp/pb2p3/1p1pN3/Pq1P4/4PQ2/1P3KPP/R1B4R b - - 0 20';
    const { sure, ...bait } = baitIn(fen)!;
    expect(bait).toEqual({ square: 'a4', free: false, line: ['b5a4', 'e5c6', 'd8d7', 'c6b4'] });
    expect(sure()).toBe(true);
    // The engine would take it, so there must be more to it than the rules can see.
    expect(baitIn(fen, 'b5a4')?.free).not.toBe(false);
    // Nothing is said about a position with a checkmate to play, or without anything to take.
    expect(baitIn('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 2 4')).toBeNull();
    expect(baitIn(INITIAL_FEN)).toBeNull();
  });

  it('takes with the right piece, and has a word about the one that comes to mind first', () => {
    // The pawn could take the knight too, but it protects the queen on f6 from the one on f4.
    const fen = '2k3r1/ppp4p/1b3q2/5p2/N2P1QN1/8/PPP2PPP/4R1K1 b - - 0 23';
    const { sure: _, ...bait } = baitIn(fen, 'g8g4')!;
    expect(bait).toEqual({ square: 'g4', free: true, line: ['g8g4'] });
    const [said] = takeOrLeave({ kind: 'bait', fen, side: 'black', ...bait } as Parameters<typeof takeOrLeave>[0]);
    expect(words(said!)).toContain('Take it with Rxg4. After fxg4, they answer Qxf6 and take your queen on f6.');
  });

  it('counts to the end, over the whole board', () => {
    // Taking the pawn on d5 allows a fork on c2, and the rook falls.
    const fork = baitIn('r2k1r2/pp4pp/2p2n2/2bp2Bb/2BnPP2/2NP4/PPP3PP/R3QRK1 w - - 2 14')!;
    expect(fork).toMatchObject({ square: 'd5', free: false });
    expect(sanLine('r2k1r2/pp4pp/2p2n2/2bp2Bb/2BnPP2/2NP4/PPP3PP/R3QRK1 w - - 2 14', fork.line)).toEqual(['exd5', 'Nxc2+', 'Kh1', 'Nxe1', 'Raxe1']);
    // The rook does not take the bishop on h6: that would allow a checkmate on f8.
    expect(baitIn('2Q5/3rk3/3p3p/R2P4/4P1b1/1nP2p2/1P3K2/2B1R3 w - - 0 35')).toMatchObject({ square: 'h6', free: true, line: ['c1h6'] });
  });

  it('finds every check, and only checks', () => {
    const rounds = of(deal('checks', sources, seeded(5)), 'moves');
    expect(rounds).toHaveLength(ROUNDS);
    for (const { fen, answer } of rounds) {
      const moves = legalMoves(positionFromFen(fen));
      expect(answer.length).toBeGreaterThan(0);
      for (const { uci, san } of moves) expect(answer.includes(uci)).toBe(/[+#]$/.test(san));
    }
  });

  it('takes the user’s own games first, and what went wrong in them', () => {
    const line = extend(newLine(INITIAL_FEN), 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 g1f3 f6h5'.split(' '));
    const own: Source = { line, side: 'white', game: { id: 'mine', opponent: 'rival' } };
    const famous = sources.map(({ line, side }): Source => ({ line, side }));
    for (const seed of [1, 2, 3]) {
      const mine = deal('free', [...famous, own], seeded(seed)).filter(({ from }) => from?.source.game);
      expect(mine.map(({ from }) => from!.ply)).toEqual([6]);
    }
  });

  it('makes do with a single short game', () => {
    const line = extend(newLine(INITIAL_FEN), 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 g1f3 f6h5 b1c3 h5f4 d2d3 f4g2 e1f1'.split(' '));
    const rounds = deal('free', [{ line, side: 'white' }], seeded(6));
    expect(rounds.length).toBeGreaterThan(0);
    expect(deal('danger', [], seeded(6))).toEqual([]);
  });

  it('remembers what happened in the game', () => {
    // White could take on f7 with checkmate and played Nf3, and Black took the queen on h5.
    const line = extend(newLine(INITIAL_FEN), 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 g1f3 f6h5'.split(' '));
    const source: Source = { line, side: 'white', game: { id: 'x', opponent: 'rival' } };
    const at = { fen: line.plies[5]!.fen, side: 'white' as const, lead: null, from: { source, ply: 6 } };
    expect(words(inTheGame({ ...at, kind: 'pick', whose: 'black', answer: ['e5', 'f7'] }))).toBe('In the game you played Nf3, and left them there.');
    expect(words(inTheGame({ ...at, kind: 'pick', whose: 'white', answer: ['h5'] }))).toBe('In the game you played Nf3, and they took it.');
    expect(words(inTheGame({ ...at, kind: 'judge', uci: 'g1f3', safe: true }))).toBe('You played it in the game.');
    expect(inTheGame({ ...at, kind: 'judge', uci: 'b1c3', safe: true })).toBeNull();
    // Here the pawn only stepped to the square the bishop had left.
    const away = { line: extend(newLine('r3k2r/2p2ppp/p2qpn2/1p1pN3/1b1P4/PP2P3/1P1N1PPP/R1BQK2R b KQkq - 0 12'), ['b4a5', 'b3b4']), side: 'black' as const, game: { id: 'y', opponent: 'rival' } };
    expect(inTheGame({ fen: away.line.startFen, side: 'black', lead: null, from: { source: away, ply: 0 }, kind: 'pick', whose: 'black', answer: ['b4'] })).toBeNull();
    expect(words(inTheGame({ ...at, kind: 'bait', square: 'e5', free: true, line: ['h5e5'] }))).toBe('In the game you played Nf3, and left it there.');
    // It was taken, but with the piece that loses the queen.
    const queen = { line: extend(newLine('r1b1kb1r/ppp2ppp/2n2n2/q2Np3/8/3P1N2/PPPB1PPP/R2QKB1R b KQkq - 0 1'), ['f6d5', 'd2a5']), side: 'black' as const, game: { id: 'z', opponent: 'rival' } };
    const taken = (uci: string) => ({ fen: queen.line.startFen, side: 'black' as const, lead: null, from: { source: { ...queen, line: extend(newLine(queen.line.startFen), [uci]) }, ply: 0 }, kind: 'pick' as const, whose: 'white' as const, answer: ['d5'] });
    expect(words(inTheGame(taken('f6d5')))).toBe('In the game you played Nxd5, which takes it with the wrong piece.');
    expect(words(inTheGame(taken('a5d5')))).toBe('In the game you played Qxd5, so you saw it.');
    // A famous game is not the user's.
    expect(inTheGame({ ...at, from: { source: { line, side: 'white' }, ply: 6 }, kind: 'pick', whose: 'black', answer: ['f7'] })).toBeNull();
  });
});

describe('the knight’s way', () => {
  it('has a shortest way past everything that could take it', () => {
    const rounds = of(deal('knight', [], seeded(7)), 'route');
    expect(rounds.map(({ shortest }) => shortest.length)).toEqual([2, 2, 2, 3, 3, 3, 3, 4, 4, 4]);
    for (const { fen, target, shortest } of rounds) {
      let at = fen;
      for (const { fen: before, uci } of stepsOf(fen, shortest)) {
        expect(before).toBe(at);
        expect(covers(at, uci.slice(2, 4))).toEqual([]);
        at = hop(at, uci)!;
        expect(turnOf(at)).toBe('white');
      }
      expect(shortest.at(-1)!.slice(2, 4)).toBe(target);
      expect(shortestRoute(fen, parseSquare(shortest[0]!.slice(0, 2))!, parseSquare(target)!, shortest.length - 1)).toBeNull();
    }
  });

  it('is not the first one that comes to mind: at least half of the ways are closed', () => {
    const jumps = (square: number) => [...Array(64).keys()].filter((to) => Math.abs((to % 8) - (square % 8)) * Math.abs((to >> 3) - (square >> 3)) === 2);
    const ways = (at: number, to: number, moves: number): number[][] => (moves ? jumps(at).flatMap((next) => ways(next, to, moves - 1).map((way) => [next, ...way])) : at === to ? [[]] : []);
    for (let seed = 0; seed < 12; seed++) {
      const moves = 2 + (seed % 3);
      const { fen, target, shortest } = of([route(moves, seeded(seed))], 'route')[0]!;
      const [from, to] = [parseSquare(shortest[0]!.slice(0, 2))!, parseSquare(target)!];
      if (plainDistance(from, to) < moves) continue;
      const all = ways(from, to, moves);
      const safe = all.filter((way) => way.every((square) => !covers(fen, makeSquare(square)).length && !positionFromFen(fen).board.white.has(square)));
      expect(safe.length).toBeLessThanOrEqual(all.length / 2);
    }
  });

  it('refuses a move that gives check, because the king would have to answer', () => {
    expect(hop('4k3/8/8/8/8/2N5/8/K7 w - - 0 1', 'c3d5')).not.toBeNull();
    expect(hop('4k3/8/8/1N6/8/8/8/K7 w - - 0 1', 'b5d6')).toBeNull();
  });
});

it('shuffles without losing anything', () => {
  const items = Array.from({ length: 20 }, (_, i) => i);
  const mixed = shuffled(items, seeded(8));
  expect(mixed).not.toEqual(items);
  expect([...mixed].sort((a, b) => a - b)).toEqual(items);
});
