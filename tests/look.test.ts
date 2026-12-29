import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, fenAfter } from '../src/chess/core.ts';
import { changePicture, controlPicture, kingPicture, loosePicture, pointAt, type Picture } from '../src/look/pictures.ts';
import { withSpots } from '../src/ui/MoveName.tsx';
import { linesOf, wordsOf as words } from './helpers.ts';

const lines = ({ rows }: Picture) => rows.map(({ said }) => words(said));
const marked = ({ squares }: Picture, mark: string) => Object.keys(squares).filter((s) => squares[s] === mark).sort();
const arrows = ({ shapes }: Picture, kind: string) => shapes.filter((s) => s.kind === kind).map((s) => `${s.from}${s.to}`).sort();

/** After 1.e4 e5 2.Nf3 Nc6 3.Bb5. */
const SPANISH = fenAfter(INITIAL_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5']);

describe('pointing at the board', () => {
  it('says who attacks and protects a piece, and where it can go', () => {
    const picture = pointAt(SPANISH, 'c6', 'white');
    expect(words(picture.title!)).toBe('Their knight on c6');
    expect(lines(picture).slice(0, 2)).toEqual(['Attacked by the bishop on b5.', 'Protected by the pawn on b7 and the pawn on d7.']);
    expect(arrows(picture, 'threat')).toEqual(['b5c6']);
    expect(arrows(picture, 'best')).toEqual(['b7c6', 'd7c6']);
    // On a5 or b8 nothing can touch it, but then nobody looks after the pawn on e5. That is the point of 3.Bb5.
    expect(marked(picture, 'go')).toEqual([]);
    expect(lines(picture).at(-1)).toBe('5 squares that leave the pawn on e5 to be taken.');
  });

  it('leaves it open during an exercise what is good and what is not', () => {
    // The knight can win the rook with a fork on e7, take a protected pawn, or be lost.
    const fen = '2r3k1/2p2ppp/1p6/3N4/8/8/5PPP/6K1 w - - 0 1';
    const picture = pointAt(fen, 'd5', 'white', true);
    expect(marked(picture, 'take')).toEqual(['b6', 'c7']);
    expect(marked(picture, 'go')).toEqual(['b4', 'c3', 'e3', 'e7', 'f4', 'f6']);
    expect(Object.values(picture.squares).filter((mark) => mark !== 'take' && mark !== 'go')).toEqual([]);
    expect(lines(picture).slice(-2)).toEqual(['Can take the pawn on b6 and the pawn on c7.', '6 squares to go to.']);
    expect(marked(pointAt(fen, 'd5', 'white'), 'take')).toEqual([]);
  });

  it('does not call it a trade when a pawn is taken for free and another one is left behind', () => {
    // 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5: the knight takes on f7, and Black takes on e4.
    const attack = fenAfter(INITIAL_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5']);
    expect(lines(pointAt(attack, 'g5', 'white'))).toContain('Can take the pawn on f7.');
    expect(lines(pointAt(attack, 'c4', 'white'))).toContain('Can win the pawn on f7.');
  });

  it('names the piece that wins something, and what is wrong with the one that comes to mind first', () => {
    const knight = pointAt('r1b1kb1r/ppp2ppp/2n2n2/q2Np3/8/3P1N2/PPPB1PPP/R2QKB1R b KQkq - 0 1', 'd5', 'black');
    expect(lines(knight)).toContain('It can be taken for free.');
    expect(linesOf(knight.rows.find(({ tone }) => tone === 'danger')!.said)).toEqual(['Qxd5']);
    expect(lines(knight)).toContain('After Nxd5, they answer Bxa5 and take your queen on a5.');
  });

  it('does not count on a pinned piece', () => {
    // The pawn on g2 stands between the rook on g8 and its king, so the queen can take on f3.
    const knight = pointAt('1r2k1r1/pbppnp1p/1bn2P2/7q/Q7/B1PB1N2/P4PPP/R3R1K1 w - - 1 19', 'f3', 'white');
    expect(lines(knight).slice(0, 4)).toEqual([
      'Attacked by the queen on h5.',
      'Nothing protects it.',
      'The pawn on g2 cannot protect it: it is pinned to the king.',
      'It can be taken for free.',
    ]);
    // The other way round: the knight on f6 cannot take on e4.
    const safe = pointAt('r5nr/4kpbp/b4np1/p2qp1B1/B1p1N3/P4Q2/1P3PPP/R3K2R w KQ - 2 18', 'e4', 'white');
    expect(lines(safe)).toContain('The knight on f6 cannot take it: it is pinned to the king.');
    expect(lines(safe).join(' ')).not.toContain('can be taken');
  });

  it('shows a pin to the queen, and what every move of the pinned piece gives up', () => {
    const picture = pointAt('r1bqkb1r/ppp2ppp/2np1n2/4p1B1/2B1P3/2NP1N2/PPP2PPP/R2QK2R b KQkq - 0 6', 'f6', 'black');
    expect(lines(picture)).toContain('Pinned: when it moves, the bishop on g5 can take the queen on d8.');
    expect(lines(picture)).toContain('4 squares that leave the queen on d8 to be taken.');
    expect(marked(picture, 'go')).toEqual([]);
    expect(arrows(picture, 'idea')).toEqual(['g5d8']);
  });

  it('warns of squares that allow checkmate', () => {
    // 1.e4 e5 2.Qh5 Nc6 3.Bc4: only h6 looks after f7.
    const picture = pointAt('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', 'g8', 'black');
    expect(marked(picture, 'go')).toEqual(['h6']);
    expect(lines(picture)).toContain('2 squares that allow checkmate.');
  });

  it('warns of a piece that can be taken, also when the taker is worth less than what protects it', () => {
    // The queen on h5 is attacked by the knight on f6 and protected by nothing.
    const free = pointAt('rnbqkb1r/pppp1ppp/5n2/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3', 'h5', 'white');
    expect(lines(free)).toContain('It can be taken for free.');
    // A rook attacked by a bishop: protected, but the trade costs two points.
    const trade = pointAt('4k3/8/8/4b3/8/8/8/R4RK1 b - - 0 1', 'a1', 'white');
    expect(lines(trade)).toContain('It is protected, but the bishop on e5 is worth less.');
  });

  it('lets the trade on a square be played', () => {
    // Two rooks against a rook: the pawn falls, and the last one to take is White.
    const { rows } = pointAt('3r2k1/8/8/3p4/8/8/3R4/3R2K1 w - - 0 1', 'd5', 'white');
    const said = rows.find(({ said }) => words(said).startsWith('It is attacked twice'))!.said;
    expect(linesOf(said)).toEqual(['Rxd5 Rxd5 Rxd5']);
    // Nobody has to go on at a loss.
    const free = pointAt('rnbqkb1r/pppp1ppp/5n2/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3', 'h5', 'white');
    expect(free.rows.flatMap(({ said }) => linesOf(said))).toEqual(['Nxh5']);
  });

  it('sees the check that makes a free piece expensive', () => {
    // Taking on a4 looks good, but the knight gives check on c6 and takes the queen on b4.
    const { rows } = pointAt('3k3r/2p3pp/pb2p3/1p1pN3/Pq1P4/4PQ2/1P3KPP/R1B4R b - - 0 20', 'a4', 'black');
    const said = rows.at(-1)!.said;
    const snag = rows.find(({ said }) => words(said).startsWith('But after'))!.said;
    expect(words(snag)).toBe('But after bxa4, they answer Nc6+, a check, and then take your queen on b4.');
    expect(linesOf(snag)).toEqual(['bxa4 Nc6+ Kd7 Nxb4']);
    expect(words(said)).not.toContain('for free');
  });

  it('tells good captures, even trades and losing squares apart', () => {
    // White knight e5: takes the free pawn on d7? No: queen protects. Takes f7: king protects.
    const picture = pointAt('rnbqkbnr/pppp1ppp/8/4N3/4P3/8/PPPP1PPP/RNBQKB1R b KQkq - 0 3', 'e5', 'white');
    expect(marked(picture, 'risk')).toEqual(expect.arrayContaining(['d7', 'f7', 'c6', 'g6']));
    expect(marked(picture, 'go')).toEqual(expect.arrayContaining(['f3', 'd3', 'c4', 'g4']));
    const hungry = pointAt('4k3/8/8/3r4/8/2N5/8/4K3 w - - 0 1', 'c3', 'white');
    expect(marked(hungry, 'win')).toEqual(['d5']);
    expect(lines(hungry)).toContain('Can win the rook on d5.');
  });

  it('says who controls an empty square', () => {
    const picture = pointAt(SPANISH, 'd4', 'black');
    expect(words(picture.title!)).toBe('D4, an empty square');
    expect(lines(picture)).toEqual(['You control it with the pawn on e5 and the knight on c6.', 'They control it with the knight on f3.']);
  });

  it('works for a piece that may not move now, and when nobody is "you"', () => {
    const checked = 'rnbqkbnr/ppppp1pp/8/5p1Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2';
    expect(lines(pointAt(checked, 'a7', null))).toContain('It has nowhere to go.');
    expect(words(pointAt(checked, 'h5', null).title!)).toBe('White’s queen on h5');
  });
});

describe('overviews', () => {
  it('finds pieces that can be won and pieces nothing protects', () => {
    // Black's bishop on g4 can be taken by the pawn. A knight or a pawn can go after the bishop on a5.
    const picture = loosePicture('rn1qkbnr/ppp2ppp/3p4/B3p3/4P1b1/3P1P2/PPP3PP/RN1QKBNR b KQkq - 0 4', 'white');
    expect(marked(picture, 'chance')).toEqual(['g4']);
    expect(marked(picture, 'danger')).toEqual([]);
    expect(marked(picture, 'bare')).toEqual(['a5']);
    expect(lines(picture)).toEqual([
      'Nothing of yours is there to be taken right now.',
      'They can lose the bishop on g4.',
      'Not protected, and one move from being attacked: your bishop on a5.',
    ]);
    // Taking the pawn on h2 leaves the queen to the rook.
    expect(lines(loosePicture('8/8/8/8/2krQ3/8/7p/7K w - - 0 48', 'white'))).toContain('But after Kxh2, they answer Rxe4 and take your queen on e4.');
    // Nothing can be taken, and still it is nearly over.
    expect(lines(loosePicture('r4rk1/ppp2pp1/3p3p/3Np3/1bB1P1n1/3P2Pq/PPP2P2/R1B2RK1 w - - 2 16', 'white'))).toEqual(
      expect.arrayContaining(['Nothing of yours is there to be taken right now.', 'They threaten Qh2#, checkmate.', expect.stringMatching(/^But N\w+ allows Qh2#, checkmate\.$/)]),
    );
    // Rooks at home have no protection either, but nothing is after them.
    expect(loosePicture(INITIAL_FEN, 'white').squares).toEqual({});
  });

  it('counts who controls the board', () => {
    const start = controlPicture(INITIAL_FEN, 'white');
    expect(lines(start)[0]).toBe('You control 22 squares.');
    expect(lines(start)[1]).toBe('They control 22 squares.');
    expect(lines(start).at(-1)).toBe('In the centre it is level.');
    const moved = controlPicture(fenAfter(INITIAL_FEN, ['e2e4']), 'white');
    expect(lines(moved).at(-1)).toBe('In the centre you lead 1 to 0.');
    expect(moved.squares['d5']).toBe('mine1');
    expect(lines(controlPicture(fenAfter(INITIAL_FEN, ['e2e4']), null)).at(-1)).toBe('In the centre White leads 1 to 0.');
  });

  it('says what a move changed', () => {
    const first = changePicture(INITIAL_FEN, 'e2e4', 'white');
    expect(words(first.title!)).toBe('e4, your last move');
    expect(lines(first)).toEqual(['Opens the way for the queen on d1 and the bishop on f1.']);
    // The knight attacks e5, which is protected by nothing.
    const attack = changePicture(fenAfter(INITIAL_FEN, ['e2e4', 'e7e5']), 'g1f3', 'white');
    expect(lines(attack)[0]).toBe('Now attacks the pawn on e5.');
    expect(marked(attack, 'chance')).toEqual(['e5']);
    const save = changePicture(fenAfter(INITIAL_FEN, ['e2e4', 'e7e5', 'g1f3']), 'b8c6', 'white');
    expect(lines(save)).toContain('Gets the pawn on e5 out of danger.');
    expect(lines(changePicture('4k2r/8/8/8/8/8/8/4K3 b k - 0 1', 'e8g8', 'black'))[0]).toContain('The king goes into hiding');
    expect(lines(changePicture('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'e4d5', 'white'))).toEqual(['Takes the pawn.', 'Gets the pawn on d5 out of danger.']);
    // The bishop on c4 is in as much danger after the check as before it.
    expect(lines(changePicture('4k3/8/8/1p6/2B5/8/8/R3K3 w - - 0 1', 'a1a8', 'white'))).toEqual(['Now attacks the king on e8.', 'The bishop on c4 could be taken before, and still can, after the check.']);
    // The queen looked at f7 from h5 already.
    expect(lines(changePicture(fenAfter(INITIAL_FEN, ['e2e4', 'e7e5', 'd1h5', 'b8c6']), 'h5f3', 'white')).join(' ')).not.toContain('Now attacks');
    // A knight that stops protecting its bishop leaves it to be taken.
    const leaves = changePicture('4k3/8/8/8/1q6/8/3N4/1B4K1 w - - 0 1', 'd2f3', 'black');
    expect(lines(leaves).join(' ')).toContain('Leaves the bishop on b1 to be taken.');
  });
});

describe('kings', () => {
  it('counts the ways out, and warns of the back rank', () => {
    const picture = kingPicture('6k1/5ppp/8/8/8/8/5PP1/3R2K1 b - - 0 1', 'black');
    expect(lines(picture)).toEqual([
      'Your king has 2 ways out.',
      'It cannot leave the back rank, so a check there from a rook or a queen can be checkmate.',
      'Their king has 3 ways out.',
    ]);
    expect(marked(picture, 'out')).toEqual(['f1', 'f8', 'h1', 'h2', 'h8']);
    expect(lines(kingPicture('6rk/6pp/8/8/8/8/8/4K3 b - - 0 1', null))[0]).toBe('White’s king has 5 ways out.');
    expect(lines(kingPicture('6rk/6pp/8/8/8/8/8/4K3 b - - 0 1', null))[1]).toContain('Black’s king has nowhere to go.');
  });

  it('explains the scholar’s mate', () => {
    const picture = kingPicture('r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4', 'white');
    expect(words(picture.title!)).toBe('Why it is checkmate');
    expect(lines(picture)).toEqual([
      'Check from the queen on f7.',
      'The king cannot take it: the bishop on c4 protects it.',
      'Nothing can take the queen.',
      'The square e7 is covered.',
      'Its own queen on d8 and bishop on f8 are in its way.',
    ].map((line) => (line.startsWith('Its own') ? expect.stringMatching(/^Its own .* are in its way\.$/) : line)));
  });

  it('explains a back-rank mate and a smothered one', () => {
    const back = lines(kingPicture('3R2k1/5ppp/8/8/8/8/8/4K3 b - - 0 1', null));
    expect(back[0]).toBe('Check from the rook on d8.');
    expect(back[1]).toBe('Nothing can take the rook, and nothing can step in between.');
    expect(back.at(-1)).toContain('in its way');
    const smothered = lines(kingPicture('6rk/5Npp/8/8/8/8/8/4K3 b - - 0 1', null));
    expect(smothered).toEqual(['Check from the knight on f7.', 'Nothing can take the knight.', expect.stringContaining('in its way')]);
  });

  it('explains a stalemate, and warns when one is near', () => {
    // Qf7 instead of a checkmate: the king is not in check and has no square left.
    const stuck = kingPicture(fenAfter('7k/8/4Q3/6K1/8/8/8/8 w - - 0 1', ['e6f7']), 'white');
    expect(words(stuck.title!)).toBe('Why it is stalemate');
    expect(lines(stuck)).toEqual(['Nothing gives check, but there is no legal move.', '3 squares next to the king are covered.']);
  });

  it('says why a pinned piece cannot help', () => {
    const picture = lines(kingPicture('4R1k1/5qpp/8/8/2B5/8/8/4K3 b - - 0 1', null));
    expect(picture).toEqual([
      'Check from the rook on e8.',
      'The queen on f7 cannot take it without giving up the king.',
      '2 squares next to the king are covered.',
      expect.stringMatching(/^Its own .*queen on f7.* are in its way\.$/),
    ]);
  });
});

describe('squares in a sentence', () => {
  it('finds them together with the piece, and leaves moves alone', () => {
    expect(withSpots('Attacks the knight on c6 and h7.')).toEqual(['Attacks the ', { text: 'knight on c6', squares: ['c6'] }, ' and ', { text: 'h7', squares: ['h7'] }, '.']);
    expect(withSpots('Nf3 exd5 O-O')).toEqual(['Nf3 exd5 O-O']);
  });
});
