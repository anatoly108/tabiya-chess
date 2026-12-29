import { afterAll, describe, expect, it } from 'vitest';
import { gatherFacts, questionFor, type CoachContext } from '../src/coach/facts.ts';
import { goesOn, moveReader, paragraphsOf, readQuestion, type Before, type LinkedMove, type Piece } from '../src/coach/links.ts';
import { INITIAL_FEN, fenAfter, legalMoves, positionFromFen, sanOf, turnOf, type Color } from '../src/chess/core.ts';
import { lastFen } from '../src/chess/game.ts';
import { nodeEngine } from '../src/engine/node.ts';
import { lineFromSan } from './helpers.ts';

const engine = nodeEngine();
afterAll(() => engine.dispose());
const mateThreat = lastFen(lineFromSan('e4 e5 Qh5 Nc6 Bc4 Nf6'));
const moves = (text: string, starts: string[]) =>
  text.split('\n').flatMap(moveReader(starts)).filter((p): p is LinkedMove => typeof p !== 'string');

describe('coach facts', () => {
  it('covers the best move, the move played and every alternative', { timeout: 120_000 }, async () => {
    const context: CoachContext = {
      fen: mateThreat,
      history: ['Bc4', 'Nf6'],
      user: 'white',
      opening: 'Wayward Queen Attack',
      played: 'd2d3',
      best: { line: ['h5f7'], score: { mate: 1 } },
    };
    const facts = await gatherFacts(context, engine, new AbortController().signal);
    expect(facts).toContain('Best move: Qxf7#');
    expect(facts).toContain('It is checkmate.');
    expect(facts).toContain('Move played instead: d3.');
    expect(facts).toContain('The student plays White.');
    // The queen on h5 is attacked by the knight.
    expect(facts).toMatch(/could lose if Black were to move: queen h5/);
    const listed = facts.split('legal moves, best first')[1]!.trim().split('\n').slice(1);
    expect(listed).toHaveLength(legalMoves(positionFromFen(mateThreat)).length);
    expect(questionFor(context)).toBe('Why is Qxf7# the best move, and what is wrong with d3?');
  });
});

describe('move links', () => {
  it('keeps the text intact', () => {
    const text = 'Play Qxf7#. After 1.e4 e5 2.Nf3 Black defends, and h5 is a square. Not Qa9 or Nxz4!';
    expect(moveReader([mateThreat, INITIAL_FEN])(text).map((p) => (typeof p === 'string' ? p : p.text)).join('')).toBe(text);
  });

  it('follows a line of moves from the right position', () => {
    const [a, b, c] = moves('Try 1.e4 e5 2.Nf3 next.', [INITIAL_FEN]);
    expect([a!.uci, b!.uci, c!.uci]).toEqual(['e2e4', 'e7e5', 'g1f3']);
    expect(c!.before).toBe(b!.after);
  });

  it('keeps its place from one paragraph to the next', () => {
    // A real answer. The second paragraph goes on from 8...Bg4 in the first.
    const fen = 'r1bq1rk1/ppp2pp1/2np1n1p/2b1p1N1/2B1P3/2NP4/PPP2PPP/R1BQ1RK1 w - - 0 8';
    const after = (...line: string[]) => fenAfter(fen, line);
    const answer =
      'You can play 8.Nh3, but 8...Bg4 attacks both your queen on d1 and your knight on h3.\n' +
      'Your g2-pawn guards the knight. But after 9.Qd2 Nd4 10.Nb5 Nf3+ 11.gxf3 Bxh3, the bishop takes your knight. With 8.Nf3 instead, you have time.';
    const linked = moves(answer, [fen, after('g5h3'), after('g5f3')]);
    expect(linked.map((m) => m.text)).toEqual(['8.Nh3', '8...Bg4', '9.Qd2', 'Nd4', '10.Nb5', 'Nf3+', '11.gxf3', 'Bxh3', '8.Nf3']);
    expect(linked[7]!.line).toHaveLength(7);
    expect(linked[8]!.before).toBe(fen);
    // They are one line, until the move that would have been better.
    expect(linked.slice(1).map((move, i) => goesOn(move, linked[i]!))).toEqual([true, true, true, true, true, true, true, false]);
  });

  it('puts a reply after the move it answers', () => {
    const fen = 'r1bq1rk1/ppp2pp1/2np1n1p/2b1p1N1/2B1P3/2NP4/PPP2PPP/R1BQ1RK1 w - - 0 8';
    const [best, played] = [fenAfter(fen, ['g5f3']), fenAfter(fen, ['g5h3'])];
    const [, reply] = moves('After Nf3, if Black plays ...Bg4, you can chase the bishop.', [fen, played, best]);
    expect(reply!.before).toBe(best);
  });

  /** Whose move each one is, and after how many others. */
  const placed = (text: string, starts: string[], you: Color | null = null) =>
    text.split('\n').flatMap(moveReader(starts, you)).flatMap((p) => (typeof p === 'string' ? [] : [`${turnOf(p.before)} ${p.line.length} ${sanOf(p.before, p.uci)}`]));

  it('lets the side move that the words speak of', () => {
    // Both sides can castle here, so the move alone does not say whose it is.
    const fen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 6 5';
    const starts = [fen, fenAfter(fen, ['f3g5']), fenAfter(fen, ['e1g1'])];
    expect(placed('You played Ng5, and they could answer with O-O. Better was O-O.', starts, 'white')).toEqual(['white 1 Ng5', 'black 1 O-O', 'white 1 O-O']);
    expect(placed('Better was O-O. Their best answer is O-O too, and then you have Re1.', starts, 'white')).toEqual(['white 1 O-O', 'black 1 O-O', 'white 2 Re1']);
    expect(placed('After Ng5 Black’s best move is O-O. You could have played O-O first.', starts, 'white')).toEqual(['white 1 Ng5', 'black 1 O-O', 'white 1 O-O']);
    // The same words from the other side.
    expect(placed('They played Ng5, and you can answer with O-O.', starts, 'black')).toEqual(['white 1 Ng5', 'black 1 O-O']);
  });

  it('does not show a move that is no capture, check or mate as one', () => {
    const fen = lastFen(lineFromSan('e4 e5 Nf3 Nc6 Bc4 Nf6'));
    expect(placed('After Ng5 comes Bc5#.', [fen])).toEqual(['white 1 Ng5']);
    expect(placed('Nxe5 takes a pawn, Bxf7+ gives check.', [fen])).toEqual(['white 1 Nxe5', 'white 1 Bxf7+']);
    // Somebody may not have seen that the check is checkmate. The other way round it would be wrong.
    const mate = lastFen(lineFromSan('e4 e5 Qh5 Nc6 Bc4 Nf6'));
    expect(placed('After 4.Qxf7+ it is over.', [mate])).toEqual(['white 1 Qxf7#']);
    expect(placed('Then 4.Bxf7# wins.', [mate])).toEqual([]);
    expect(placed('Nxg5 is not there. Bf7 leaves out what it takes.', [fen])).toEqual(['white 1 Bxf7+']);
  });

  it('knows a pawn move by the words around it, and a square by others', () => {
    const fen = lastFen(lineFromSan('e4 e5 Nf3 Nc6'));
    expect(placed('You can play d4, and after exd4 the knight takes back with Nxd4.', [fen], 'white')).toEqual(['white 1 d4', 'black 2 exd4', 'white 3 Nxd4']);
    expect(placed('The pawn on e4 controls d5. Your d-pawn goes to d4, and a pawn on d4 attacks e5. The d4 pawn is protected.', [fen], 'white')).toEqual([]);
    // Nothing around it says so, but it is the move that the question is about.
    const starts = [fen, fenAfter(fen, ['d2d4']), fenAfter(fen, ['f1c4'])];
    expect(placed('d4 opens the way for the bishop. The move was Bc4, not d4.', starts, 'white')).toEqual(['white 1 d4', 'white 1 Bc4', 'white 1 d4']);
    expect(placed('c3 looks slow.', starts, 'white')).toEqual([]);
  });

  it('does not place a move that follows one it could not place', () => {
    expect(moves('Later 9.Qd2 Nd4 is annoying.', [lastFen(lineFromSan('e4 e5 Nf3 Nc6 Bc4'))])).toEqual([]);
  });

  it('links black moves by number and ignores plain squares and illegal moves', () => {
    const after = lastFen(lineFromSan('e4'));
    expect(moves('Black answers 1...e5 here.', [INITIAL_FEN, after]).map((m) => m.uci)).toEqual(['e7e5']);
    expect(moves('The pawn on e5 looks at d4.', [INITIAL_FEN])).toEqual([]);
    expect(moves('Qxf7# is not possible yet.', [INITIAL_FEN])).toEqual([]);
  });
});

describe('move links in a conversation', () => {
  // Black is to move, and could have taken on f2.
  const fen = '3rr1k1/pb3ppp/1b2p3/8/1Bn3n1/5NPB/P3PP1P/RN3RK1 b - - 3 16';
  const known = ['g4f2', 'f1f2', 'd8d1', 'h3f1', 'e8c8', 'b4c3', 'c4e3', 'c3d4', 'd1d4'];
  const starts = [fen, fenAfter(fen, ['f7f5']), fenAfter(fen, ['g4f2'])];
  const MAIN = 'Why is Nxf2 the best move, and what is wrong with f5?';
  const FIRST = 'The knight gives itself up.\nAfter 16...Nxf2 17.Rxf2 Rd1+ 18.Bf1 White cannot move the bishop.\nRemember: look for checks.';
  const POINT = 'How does Black win the rook after 17...Rd1+ and what is the idea?';
  /** Each move with its number, and what stands in its way when it is not allowed. */
  const seen = (pieces: Piece[]) =>
    pieces.flatMap((p) => {
      if (typeof p === 'string') return [];
      const number = `${p.before.split(' ')[5]}${turnOf(p.before) === 'white' ? '.' : '...'}`;
      return [p.forbidden ? `${number}${p.uci} not because of ${p.forbidden.map((way) => way.from + way.to)}` : number + sanOf(p.before, p.uci)];
    });
  const answer = (text: string, before: Before) => seen(paragraphsOf(text).map((p) => p.text).flatMap(moveReader(starts, 'black', before)));
  const question = (text: string, before: Before) => seen(readQuestion(text, starts, 'black', before));

  it('goes on from what was said before', () => {
    const text = 'You’re right: right after **18.Bf1**, the king can take back. Instead, play 18...Ne3 19.Bc3 Ng4 20.Nbd2 Bxf2+.';
    const line = ['18.Bf1', '18...Ne3', '19.Bc3', '19...Ng4', '20.Nbd2', '20...Bxf2+'];
    expect(answer(text, {})).toEqual([]);
    expect(answer(text, { said: [MAIN, FIRST, POINT] })).toEqual(line);
    // Or from the line the engine gave the coach, when nobody has mentioned the way there.
    expect(answer(text, { known, said: [POINT] })).toEqual(line);
    const [first] = paragraphsOf(text).map((p) => p.text).flatMap(moveReader(starts, 'black', { known })).filter((p): p is LinkedMove => typeof p !== 'string');
    expect(first).toMatchObject({ from: fen, line: known.slice(0, 4) });
  });

  it('finds the moves in a question, and leaves one alone that has more than one place', () => {
    expect(question(MAIN, { known })).toEqual(['16...Nxf2', '16...f5']);
    expect(question(POINT, { said: [MAIN, FIRST] })).toEqual(['17...Rd1+']);
    expect(question(POINT, { known })).toEqual(['17...Rd1+']);
    expect(question('why not h5 or Bxf2+ instead?', {})).toEqual(['16...h5', '16...Bxf2+']);
    expect(question('what if they take back with Rxf2?', { said: [MAIN, FIRST] })).toEqual(['17.Rxf2']);
    // White could play it now, in two places.
    expect(question('what about Nc3?', { said: [MAIN, FIRST] })).toEqual([]);
    expect(question('what about 17.Nc3?', { said: ['Why is Nxf2 the best move here?', 'It takes a pawn.'] })).toEqual(['17.Nc3']);
  });

  it('answers a question about a line where that line ends', () => {
    const said = (asked: string) => ({ said: [MAIN, FIRST, asked] });
    // Black could play both of these at once, too.
    expect(answer('Then you have Bxf2+.', said('what if they play 17.Rxf2 Rd1+ 18.Bf1?'))).toEqual(['18...Bxf2+']);
    expect(answer('Rc8 is good.', said('and after 18.Bf1?'))).toEqual(['18...Rc8']);
    expect(answer('Rc8 is good.', said('what else is there?'))).toEqual(['16...Rc8']);
    // The move in question is named again, and something better goes back to the start.
    expect(answer('h5 is slow, because of Bg2. Better was Nxf2.', said('why not h5?'))).toEqual(['16...h5', '17.Bg2', '16...Nxf2']);
    expect(answer('f5 is not bad. Better was Nxf2.', said(MAIN))).toEqual(['16...f5', '16...Nxf2']);
  });

  it('shows what keeps a move from being played', () => {
    const before = { known, said: [MAIN, FIRST, POINT] };
    expect(answer('Go 18.Bf1 Ne3 19.Bc3 Ng4 20.Nbd2 Bxf2+. Your knight guards f2, so 21.Kxf2 would move the king into check.', before).at(-1)).toBe('21.g1f2 not because of g4f2');
    expect(answer('17.Kh1 is illegal because your knight attacks h1.', before)).toEqual(['17.g1h1 not because of f2h1']);
    // After the other move it would be one.
    expect(answer('After 16...f5 they have 17.Kh1.', before)).toEqual(['16...f5', '17.Kh1']);
    // A bishop that stands before its king, without a number.
    expect(answer('After 17...Rd1+ 18.Bf1 Rc8 the bishop is pinned: Bg2 is not possible.', before).at(-1)).toBe('19.f1g2 not because of d1g1');
  });
});
