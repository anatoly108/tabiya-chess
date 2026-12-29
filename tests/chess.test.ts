import { describe, expect, it } from 'vitest';
import { epdOfFen, inWords, legalMoves, parseSanLine, numberedLine, positionFromFen, INITIAL_FEN } from '../src/chess/core.ts';
import { endOf, epds, extend, lastFen, newLine } from '../src/chess/game.ts';
import { detectSide, exportPgn, importPgn, toNewGame } from '../src/chess/pgn.ts';
import { describe as sentence, describeLine } from '../src/chess/describe.ts';
import { describePlan } from '../src/chess/plans.ts';
import { isLoud, loosePieces, materialSwing, moveFacts, scan } from '../src/chess/tactics.ts';
import { bestTake, exchange } from '../src/chess/trades.ts';
import { LESSONS } from '../src/data/repertoire.ts';
import { lineFromSan, loadBook } from './helpers.ts';
import { parseSquare } from 'chessops/util';

const CHESS_COM = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.20"]
[Round "-"]
[White "SomePlayer"]
[Black "Rival_99"]
[Result "1-0"]
[CurrentPosition "r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq -"]
[ECO "C20"]
[UTCDate "2026.12.20"]
[UTCTime "18:03:12"]
[WhiteElo "412"]
[BlackElo "398"]
[TimeControl "600"]
[Termination "SomePlayer won by checkmate"]
[Link "https://www.chess.com/game/live/1"]

1. e4 {[%clk 0:09:58.1]} 1... e5 {[%clk 0:09:57.2]} 2. Qh5 {[%clk 0:09:55]} 2... Nc6 {[%clk 0:09:50]} 3. Bc4 {[%clk 0:09:50]} 3... Nf6 {[%clk 0:09:44]} 4. Qxf7# {[%clk 0:09:47]} 1-0`;

describe('PGN', () => {
  it('reads a chess.com game with clocks', () => {
    const { games, skipped } = importPgn('\uFEFF' + CHESS_COM.replace('1. e4', '1.\u00A0e4'));
    expect(skipped).toEqual([]);
    expect(games).toHaveLength(1);
    const game = games[0]!;
    expect(game).toMatchObject({ white: 'SomePlayer', black: 'Rival_99', result: '1-0', playedOn: '2026-12-20', problem: null });
    expect(game.line.plies.map((p) => p.san)).toEqual(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']);
    expect(game.line.plies[0]!.clock).toBeCloseTo(598.1);
    expect(endOf(game.line)).toEqual({ winner: 'white', reason: 'checkmate' });
  });

  it('survives a round trip, castling and promotion included', () => {
    const line = lineFromSan('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6');
    expect(line.plies[6]!.uci).toBe('e1g1');
    const again = importPgn(exportPgn({ White: 'A', Black: 'B', Result: '*' }, line)).games[0]!;
    expect(again.line.plies).toEqual(line.plies);

    const start = '8/P6k/8/8/8/8/8/K7 w - - 0 1';
    const promoted = lineFromSan('a8=N', start);
    const back = importPgn(exportPgn({ White: 'A', Black: 'B', Result: '*' }, promoted)).games[0]!;
    expect(back.line).toEqual(promoted);
  });

  it('writes parallel games as variations without changing the main line', () => {
    const line = lineFromSan('e4 e5 Nf3 Nc6');
    const other = lineFromSan('e4 e5 f4 exf4');
    const pgn = exportPgn({ White: 'A', Black: 'B', Result: '*' }, line, [
      { plies: other.plies, label: 'Parallel 1' },
    ]);
    expect(pgn).toContain('( { Parallel 1 } 2. f4 exf4 )');
    expect(importPgn(pgn).games[0]!.line.plies.map((p) => p.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('never lets a parallel game run on from the end of the real one', () => {
    const line = lineFromSan('e4 e5');
    const pgn = (moves: string[]) =>
      exportPgn({}, line, moves.map((text, i) => ({ plies: lineFromSan(text).plies, label: `Parallel ${i + 1}` })));
    const main = (text: string) => importPgn(text).games[0]!.line.plies.map((p) => p.san).join(' ');
    expect(main(pgn(['e4 e5 Nf3 Nc6']))).toBe('e4 e5');
    // One that came from another parallel game hangs under it, and one from the start replaces nothing.
    const nested = pgn(['e4 c5 Nf3', 'e4 c5 Nf3 d6', 'd4 d5']);
    expect(main(nested)).toBe('e4 e5');
    expect(nested).toMatch(/1\. e4 \( \{ Parallel 3 \} 1\. d4 d5 \) 1\.\.\. e5 \( \{ Parallel 1 \} 1\.\.\. c5 2\. Nf3 d6 \)/);
  });

  it('keeps the comments and variations of an imported game, and only real dates', () => {
    const text = '[White "A"]\n[Black "B"]\n[Date "2024.05.??"]\n\n1. e4 { best by test } 1... e5 ( 1... c5 2. Nf3 ) 2. Nf3 *';
    const game = importPgn(text).games[0]!;
    expect(game.playedOn).toBe('2024-05');
    const { pgn } = toNewGame(game, null, null);
    expect(pgn).toContain('best by test');
    expect(pgn).toContain('( 1... c5 2. Nf3 )');
    expect(importPgn(pgn).games[0]!.line).toEqual(game.line);
    expect(importPgn(text.replace('2024.05.??', 'the day after my birthday')).games[0]!.playedOn).toBeNull();
  });

  it('keeps the legal part of a broken game and explains the rest', () => {
    const { games } = importPgn('1. e4 e5 2. Ke3 Nc6');
    expect(games[0]!.line.plies).toHaveLength(2);
    expect(games[0]!.problem).toContain('Ke3');
  });

  it('works out the result when the moves end the game', () => {
    const result = (text: string) => {
      const { result, pgn } = importPgn(text).games[0]!;
      return [result, /\[Result "([^"]+)"\]/.exec(pgn)?.[1]];
    };
    expect(result('1. f3 e5 2. g4 Qh4#')).toEqual(['0-1', '0-1']);
    expect(result('[White "a"]\n[Black "b"]\n[Result "*"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# *')).toEqual(['1-0', '1-0']);
    // What the players wrote down comes first: somebody may have run out of time.
    expect(result('[Result "1-0"]\n\n1. e4 e5 1-0')).toEqual(['1-0', '1-0']);
    expect(result('1. e4 e5')[0]).toBe('*');
  });

  it('refuses variants and empty text politely', () => {
    expect(importPgn('   ').games).toEqual([]);
    expect(importPgn('hello there').games).toEqual([]);
    const { games, skipped } = importPgn('[Variant "Chess960"]\n[White "A"]\n[Black "B"]\n\n1. e4 e5 *');
    expect(games).toEqual([]);
    expect(skipped[0]).toContain('Chess960');
  });

  it('works out which side the user played', () => {
    const one = importPgn(CHESS_COM).games;
    expect(detectSide(one, []).sideOf(one[0]!)).toBeNull();
    expect(detectSide(one, ['someplayer']).sideOf(one[0]!)).toBe('white');
    const swapped = CHESS_COM.replace('[White "SomePlayer"]', '[White "Third"]').replace('[Black "Rival_99"]', '[Black "SomePlayer"]');
    const two = importPgn(CHESS_COM + '\n\n' + swapped).games;
    const detected = detectSide(two, []);
    expect(detected.name).toBe('SomePlayer');
    expect(two.map(detected.sideOf)).toEqual(['white', 'black']);
    expect(toNewGame(two[0]!, 'white', null).identity).not.toBe(toNewGame(two[1]!, 'white', null).identity);
  });
});

describe('moves in words', () => {
  const words = (fen: string, san: string) => inWords(fen, parseSanLine(fen, [san])![0]!.uci);
  it.each([
    [INITIAL_FEN, 'Nf3', 'the knight from g1 to f3'],
    ['4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'exd5', 'the pawn from e4 taking the pawn on d5'],
    ['4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'exd6', 'the pawn from e5 taking the pawn on d6 in passing'],
    ['4k3/8/8/8/8/8/8/R3K3 w Q - 0 1', 'O-O-O', 'the king castling from e1 to c1'],
    ['1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'axb8=N', 'the pawn from a7 taking the knight on b8, becoming a knight'],
  ])('%s %s', (fen, san, expected) => expect(words(fen, san)).toBe(expected));
});

describe('game endings', () => {
  it('recognises stalemate, repetition and bare kings', () => {
    expect(endOf(newLine('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))).toEqual({ winner: null, reason: 'stalemate' });
    expect(endOf(newLine('7k/8/6K1/8/8/8/8/8 b - - 0 1'))?.reason).toBe('insufficient');
    expect(endOf(lineFromSan('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8'))?.reason).toBe('repetition');
    expect(endOf(newLine())).toBeNull();
  });

  it('numbers lines from either side', () => {
    expect(numberedLine(INITIAL_FEN, ['e4', 'e5', 'Nf3'])).toBe('1.e4 e5 2.Nf3');
    expect(numberedLine(lastFen(lineFromSan('e4')), ['e5', 'Nf3'])).toBe('1...e5 2.Nf3');
  });
});

describe('tactics', () => {
  it('values exchanges correctly', () => {
    // A pawn protected by a pawn is not worth a queen.
    const guarded = positionFromFen('4k3/8/3p4/4p3/8/8/4Q3/4K3 w - - 0 1');
    expect(exchange(guarded, parseSquare('e5')!, 'white')).toBe(0);
    const free = positionFromFen('4k3/8/8/4n3/8/8/4Q3/4K3 w - - 0 1');
    expect(exchange(free, parseSquare('e5')!, 'white')).toBe(3);
    // Two rooks behind each other beat one defender.
    const battery = positionFromFen('4k3/8/3p4/4r3/8/8/4R3/4RK2 w - - 0 1');
    expect(exchange(battery, parseSquare('e5')!, 'white')).toBe(1);
  });

  it('finds loose pieces for both sides', () => {
    const pos = positionFromFen('4k3/8/8/4n3/8/8/4Q3/4K3 w - - 0 1');
    expect(loosePieces(pos, 'black')).toEqual([{ square: 'e5', role: 'knight', gain: 3 }]);
    expect(loosePieces(pos, 'white')).toEqual([]);
  });

  it('describes mates, forks and pins in words', () => {
    expect(describeLine('6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1', ['d1d8'])).toBe('It is checkmate.');
    expect(describeLine('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', ['d5c7'])).toBe('A fork: check, and it attacks the rook on a8 at the same time.');
    expect(describeLine(lastFen(lineFromSan('e4 e5 Qh5 Nc6')), ['f1c4'])).toBe('Threatens checkmate with Qxf7#.');
  });

  it('does not call a king that steps out of check a fork, or a check a rescue', () => {
    // The rook gives check; the knight and bishop were loose all along.
    const inCheck = '4k3/8/8/2n1b3/3K4/8/8/3r4 w - - 0 1';
    expect(describeLine(inCheck, ['d4c5'])).toBe('Wins the knight on c5.');
    expect(describeLine('4k3/8/8/2n1b3/8/3K4/8/3r4 w - - 0 1', ['d3c2']) ?? '').not.toContain('fork');
    // White's bishop on c4 hangs before and after the check.
    expect(describeLine('4k3/8/8/1p6/2B5/8/8/R3K3 w - - 0 1', ['a1a8'])).toBe('Gives check.');
  });

  it('only calls it a fork when the piece can stay and attacks both itself', () => {
    // The knight lands where the c-pawn takes it.
    expect(describeLine('r3k3/2p5/1p6/8/2N5/8/8/4K3 w - - 0 1', ['c4b6']) ?? '').not.toContain('fork');
    expect(describeLine('r3k2r/8/8/3N4/8/8/8/4K3 w - - 0 1', ['d5c7'])).toContain('A fork: check');
  });

  it('tells a recapture from a win', () => {
    const before = lastFen(lineFromSan('e4 e5 Nf3 Nc6 d4 exd4'));
    const taken = { fen: lastFen(lineFromSan('e4 e5 Nf3 Nc6 d4')), uci: 'e5d4' };
    expect(describeLine(before, ['f3d4'], taken)).toBe('Takes back on d4.');
    const line = lineFromSan('e4 d5 exd5 Qxd5');
    expect(describeLine(lastFen(lineFromSan('e4 d5 exd5')), ['d8d5'], { fen: lastFen(lineFromSan('e4 d5')), uci: 'e4d5' })).toBe('Takes back on d5.');
    expect(line.plies).toHaveLength(4);
  });

  it('names what was won and what it cost', () => {
    const fen = '3qk3/8/8/8/8/8/8/3RK3 w - - 0 1';
    expect(describeLine(fen, ['d1d8'])).toBe('Wins the queen on d8 for a rook.');
    expect(describeLine('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1', ['a7b8q'])).toBe('Turns the pawn into a queen and takes the rook with check.');
    // Taken back at once: a rook and a queen for a pawn and that queen is still a rook for a pawn.
    expect(moveFacts(positionFromFen('1r1r2k1/P7/8/8/8/8/8/4K3 w - - 0 1'), 'a7b8q')?.gain).toBe(4);
  });

  it('counts the recapture that is still to come at the end of a line', () => {
    const fen = lastFen(lineFromSan('e4 e5 Nf3 Nc6 d4 exd4'));
    expect(materialSwing(fen, ['f3d4'])).toBe(1);
    expect(materialSwing(fen, ['f3d4', 'c6d4'])).toBe(1);
    expect(materialSwing(fen, ['f3d4', 'c6d4', 'd1d4'])).toBe(1);
  });

  it('only says a capture wins something when the line keeps it', () => {
    // 4.dxe5 in the Philidor: Black takes on f3 first and has the pawn back.
    const fen = lastFen(lineFromSan('e4 e5 Nf3 d6 d4 Bg4'));
    expect(describeLine(fen, ['d4e5'])).toBe('Takes the pawn on e5.');
    expect(sentence(fen, ['d4e5', 'g4f3', 'd1f3', 'd6e5'])).toBe('Takes the pawn on e5.');
  });

  it('says what a line wins when its first move does not show it', () => {
    // From a real game: the queen checks, the knight takes on g3, and the rook on h1 falls.
    const fen = 'r2qkb1r/ppp2ppp/2n1p1b1/1P1pP2n/3P4/P1N2P2/1BP3PP/R2QKBNR b KQkq - 0 9';
    expect(describeLine(fen, ['d8h4'])).toBe('Gives check.');
    expect(sentence(fen, ['d8h4', 'g2g3', 'h5g3', 'h2g3', 'h4h1'])).toBe('The check wins material worth a knight within a few moves.');
  });

  it('explains quiet moves by the rules of thumb', () => {
    expect(describePlan(INITIAL_FEN, 'g1f3')).toBe('Brings the knight into the game.');
    expect(describePlan(INITIAL_FEN, 'e2e4')).toBe('Takes space in the centre and opens the way for the queen on d1 and the bishop on f1.');
    expect(describePlan(INITIAL_FEN, 'a2a3')).toBeNull();
    expect(describePlan('4k3/8/8/2P5/8/8/8/4K3 w - - 0 40', 'c5c6')).toContain('passed pawn');
  });

  it('does not count every quiet move as an attack when there is a checkmate to play', () => {
    const { attacks } = scan(positionFromFen(lastFen(lineFromSan('e4 e5 Qh5 Nc6 Bc4 Nf6'))));
    expect(attacks.every((move) => move.attacks.length > 0)).toBe(true);
    expect(attacks.length).toBeLessThan(6);
  });

  it('looks at the whole board before it calls a capture good', () => {
    const answer = (fen: string, uci: string) => {
      const { checks, captures } = scan(positionFromFen(fen));
      const { net, but } = [...checks, ...captures].find((move) => move.uci === uci)!;
      return [net > 0 ? 'wins' : 'loses', but?.san ?? null];
    };
    // Each takes something, and a queen or the king falls somewhere else.
    expect(answer('rnbqkbnr/ppp1pp1p/6p1/3p3Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 0 3', 'e4d5')).toEqual(['loses', 'gxh5']);
    expect(answer('rn1qkbnr/ppp2ppp/8/3pp3/4P1b1/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 2 4', 'f3e5')).toEqual(['loses', 'Bxd1']);
    expect(answer('r1bqkb1r/pppp1Np1/2n2n1p/4p3/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 0 5', 'f6e4')).toEqual(['loses', 'Nxd8']);
    expect(answer('4r2k/p1p1q1pp/1Pp5/3P1p2/1P2R3/P1Q5/1B3PPP/5RK1 b - - 0 25', 'e7e4')).toEqual(['loses', 'Qxg7#']);
    // The pawn that seems to protect the knight is pinned.
    expect(answer('1k1r1b1r/p1p1pppp/Qp6/4N3/3P4/3KP3/3B3q/8 b - - 1 23', 'h2e5')).toEqual(['wins', null]);
    // Nothing to take: the king that takes the pawn leaves the queen alone.
    for (const fen of ['8/8/8/8/2krQ3/8/7p/7K w - - 0 48', '4r2k/p1p3pp/1Pp1q3/3P1p2/1P2r3/P1Q5/1B3PPP/4RRK1 b - - 0 24', 'r2qkb1r/ppp2Npp/3p1n2/8/2BnP1b1/3P4/PPP2PPP/RNBQK2R w KQkq - 1 7'])
      expect(bestTake(positionFromFen(fen))).toBeNull();
  });

  it('scans checks, captures and attacks', () => {
    const { checks, captures, attacks } = scan(positionFromFen(lastFen(lineFromSan('e4 e5 Qh5 Nc6 Bc4 Nf6'))));
    expect(checks[0]).toMatchObject({ san: 'Qxf7#', mate: true });
    expect(captures.map((c) => c.san)).toContain('Qxe5+');
    expect(attacks.length).toBeGreaterThan(0);
  });
});

it('knows which moves a look at checks, captures and attacks leads to', () => {
  const after = (moves: string) => positionFromFen(lastFen(lineFromSan(moves)));
  expect(isLoud(after('e4 e5 Qh5 Nc6 Bc4 Nf6'), 'h5f7')).toBe(true);
  expect(isLoud(after('e4 e5'), 'g1f3')).toBe(true);
  expect(isLoud(after('e4 e5'), 'f1c4')).toBe(false);
  expect(isLoud(after('e4 e5 Nf3 Nc6 Bc4 Bc5'), 'e1g1')).toBe(false);
});

describe('opening book', () => {
  const book = loadBook();
  it('names the opening on the board, through transpositions', () => {
    expect(book.nameOf(epds(lineFromSan('e4 e5 Nf3 Nc6 Bc4')))?.name).toBe('Italian Game');
    expect(book.nameOf(epds(lineFromSan('Nf3 Nc6 e4 e5 Bc4')))?.name).toBe('Italian Game');
  });

  it('steers to a chosen opening from either side', () => {
    const start = [epdOfFen(INITIAL_FEN)];
    for (let i = 0; i < 40; i++) {
      expect(book.pick(epds(lineFromSan('e4')), 'black', { families: ['Sicilian Defense'] })).toBe('c7c5');
      expect(book.pick(start, 'white', { families: ['Italian Game'] })).toBe('e2e4');
    }
    // 1.e4 e5 can never become a French Defense, which needs a pawn on e6.
    expect(book.pick(epds(lineFromSan('e4 e5')), 'white', { families: ['French Defense'] })).toBeNull();
  });

  it('gets every taught opening on the board when the student plays along', () => {
    for (const lesson of LESSONS) {
      const student = lesson.moves;
      for (let run = 0; run < 5; run++) {
        let line = lineFromSan('');
        for (let ply = 0; ply < 22 && !book.isInside(epds(line), lesson.book); ply++) {
          const side = ply % 2 === 0 ? 'white' : 'black';
          const uci =
            side === lesson.bot
              ? book.pick(epds(line), side, { families: lesson.book })
              : (parseSanLine(lastFen(line), student.slice(ply, ply + 1))?.[0]?.uci ??
                book.pick(epds(line), side, { families: lesson.book }));
          if (!uci) break;
          line = extend(line, [uci]);
        }
        expect(book.isInside(epds(line), lesson.book), `${lesson.id}: ${line.plies.map((p) => p.san).join(' ')}`).toBe(true);
      }
    }
  });

  it('knows more than one way through the opening', () => {
    const picks = new Set(Array.from({ length: 200 }, () => book.pick([epdOfFen(INITIAL_FEN)], 'white')));
    expect(picks.size).toBeGreaterThan(2);
    const legal = new Set(legalMoves(positionFromFen(INITIAL_FEN)).map((m) => m.uci));
    for (const uci of picks) expect(legal.has(uci!)).toBe(true);
  });
});
