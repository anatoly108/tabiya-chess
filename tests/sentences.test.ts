// Positions in which the app once said something that was not true.
import { describe, expect, it } from 'vitest';
import { freeBoard, walked } from '../src/board/lines.ts';
import { positionFromFen, turnOf } from '../src/chess/core.ts';
import { describe as sentence, describeLine } from '../src/chess/describe.ts';
import { describePlan } from '../src/chess/plans.ts';
import { scan } from '../src/chess/tactics.ts';
import { resultOf } from '../src/games/outcome.ts';
import { comesTo, loosePicture } from '../src/look/pictures.ts';
import { trickIn } from '../src/practice/trick.ts';
import { verdictOn } from '../src/review/choices.ts';
import { uciOf, wordsOf } from './helpers.ts';

const about = (fen: string, san: string) => sentence(fen, [uciOf(fen, san)], null);

describe('sentences that have to be true', () => {
  it('does not call it a rescue when the king only steps out of check', () => {
    for (const [fen, san] of [
      ['rn3r2/pbppq1p1/1p2pN2/8/3P1kNP/3B2P1/PPP2P2/R3K2R b KQ - 0 15', 'Kf3'],
      ['r4rkb/1pp1np2/6pp/pN6/4bP2/2P4P/PP2B1K1/R1B5 w - - 3 22', 'Kf2'],
    ] as const) expect(about(fen, san)).toBe('Gets out of check.');
    // The knight that gave check takes something now, and that is what matters.
    expect(about('r4rk1/pppq1pp1/3p1n1p/3Np3/1bB1P3/3P2QP/PPP1nP1P/R1B2RK1 w - - 7 13', 'Kh1')).toBe('It leaves the queen on g3 to be taken.');
  });

  it('knows that the owner of a piece can take back, even with its king in check', () => {
    const { rows } = loosePicture('r1bqk2r/pppp1ppp/2n2n2/8/1bBPP3/5N2/PP3PPP/RNBQK2R w KQkq - 1 7', 'white');
    expect(rows.map(({ said }) => wordsOf(said))[0]).toBe('You can lose the pawn on e4.');
  });

  it('tells a pawn that becomes a queen from a pawn that can be taken', () => {
    for (const [fen, san] of [['8/8/8/8/8/1k6/p7/2K5 w - - 0 1', 'Kd2'], ['6k1/8/8/8/8/8/p3R3/4K3 w - - 0 1', 'Re3']] as const)
      expect(about(fen, san)).toBe('The pawn on a2 is about to become a queen.');
  });

  it('remembers that a pawn can be taken in passing', () => {
    expect(about('4k3/8/8/8/1p6/8/P7/4K3 w - - 0 1', 'a4')).toBe('It leaves the pawn on a4 to be taken.');
    const fen = '4k3/8/8/8/3p4/8/4PP2/4K3 w - - 0 1';
    expect(describePlan(fen, uciOf(fen, 'e4'))).not.toMatch(/passed/);
  });

  it('does not count what is still being traded', () => {
    const fen = 'r1bqkbnr/pppp1p1p/2n3p1/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 1 4';
    expect(describeLine(fen, [uciOf(fen, 'Nf6')], null, 0) ?? '').not.toMatch(/wins/);
  });

  it('says what a capture costs, and which piece opens a line for another', () => {
    const comes = (fen: string, san: string) => {
      const { checks, captures, attacks } = scan(positionFromFen(fen));
      const option = [...checks, ...captures, ...attacks].find(({ uci }) => uci === uciOf(fen, san))!;
      return wordsOf(comesTo(fen, option, turnOf(fen)));
    };
    expect(comes('2r1r1k1/1pQ2ppp/3p1b2/pq1P4/P7/5N2/1P2RPPP/4R1K1 b - - 0 1', 'Qxe2')).toBe('takes the rook, but it costs more in the end');
    expect(comes('r2qr1k1/pp2bppp/3p1n2/3P2B1/3Q4/5N2/PP3PPP/R3R1K1 b - - 0 1', 'Nh5')).toBe('uncovers an attack on the bishop on g5');
  });

  it('never blames a move that gives checkmate', () => {
    const fen = '6k1/5ppp/8/8/8/8/5PPP/3QR1K1 w - - 0 1';
    expect(verdictOn(fen, { score: { mate: 1 }, line: ['d1d8'] }, { score: { over: 'white' }, line: ['e1e8'] })).toBe('best');
  });

  it('names the trick of an exercise, and draws it', () => {
    const queen = trickIn('pin', '8/p2r1k2/1p1r1p2/5P2/6P1/2P1Q1K1/PP6/8 b - - 3 44', ['d6d3', 'e3d3', 'd7d3'])!;
    expect(wordsOf(queen.said)).toBe('Rd3 pins the queen on e3 to the king. It may not step out of the line.');
    expect(queen.shapes).toEqual([{ from: 'd3', to: 'g3', kind: 'idea' }]);
    const pawn = trickIn('pin', '4k3/pp1r3p/4Bp2/2p2p2/2Pb4/1P6/P4PPP/3R2K1 b - - 1 26', ['d4f2', 'g1f2', 'd7d1'])!;
    expect(wordsOf(pawn.said)).toBe('Bxf2+ takes the pawn on f2, which was pinned to the king.');
  });

  it('puts results into words', () => {
    expect([
      resultOf({ result: '1-0', side: 'white' }),
      resultOf({ result: '1-0', side: 'black' }),
      resultOf({ result: '1/2-1/2', side: 'black' }),
      resultOf({ result: '0-1', side: null }),
      resultOf({ result: '*', side: 'white' }),
    ]).toEqual(['Won', 'Lost', 'Draw', 'Black won', 'Not finished']);
  });

  it('walks a line on the free board without losing what was tried before', () => {
    const first = walked(freeBoard(), ['e2e4', 'e7e5', 'g1f3']);
    const second = walked(first, ['e2e4', 'c7c5']);
    expect(second.line.plies.map((ply) => ply.san)).toEqual(['e4', 'c5']);
    expect(second.others.map((plies) => plies.map((ply) => ply.san))).toEqual([['e4', 'e5', 'Nf3']]);
    // A move that is not legal there is left out, and nothing breaks.
    expect(walked(freeBoard(), ['e2e4', 'e2e4', 'e7e5']).ply).toBe(2);
  });
});
