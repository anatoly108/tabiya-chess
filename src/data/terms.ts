// The words of chess. Wherever one of them is used, pointing at it explains it. Most have an example
// that plays itself on a small board; tests/terms.test.ts checks that it shows what it is meant to.

/** A position and the moves that are played in it. Arrows and squares belong to the position after move `at`. */
export type Example = { fen: string; moves?: string; at?: number; arrows?: string; lit?: string };

export type Term = {
  id: string;
  name: string;
  /** How it is written inside a sentence. Without this it is explained only where the app points to it. */
  find?: string;
  text: string;
  show?: Example;
  /** Where to practise it. */
  to?: string;
};

export const TERM_GROUPS: { name: string; terms: Term[] }[] = [
  {
    name: 'Winning a piece',
    terms: [
      {
        id: 'fork',
        name: 'Fork',
        find: 'fork(?:s|ed|ing)?',
        text: 'One piece attacks two things at once. Only one of them can get away, and the other one is yours.',
        show: { fen: 'r3k3/pp3ppp/8/3N4/8/8/PPP2PPP/2K5 w - - 0 1', moves: 'd5c7 e8d7 c7a8', arrows: 'c7e8 c7a8' },
        to: '/practice/fork',
      },
      {
        id: 'pin',
        name: 'Pin',
        find: 'pin(?:s|ned|ning)?',
        text: 'A piece cannot leave its place, because something more valuable stands behind it on the same line. If that is the king, stepping out of the line is not even allowed.',
        show: { fen: '4k3/pp3ppp/2n5/8/8/8/PPP2PPP/4KB2 w - - 0 1', moves: 'f1b5', arrows: 'b5e8' },
        to: '/practice/pin',
      },
      {
        id: 'skewer',
        name: 'Skewer',
        find: 'skewer(?:s|ed)?',
        text: 'A pin the other way round: the more valuable piece stands in front. It has to step aside, and the one behind it falls.',
        show: { fen: '4q3/8/8/4k3/8/8/PPP5/1K5R w - - 0 1', moves: 'h1e1 e5d6 e1e8', arrows: 'e1e8' },
        to: '/practice/skewer',
      },
      {
        id: 'discovered-attack',
        name: 'Discovered attack',
        find: 'discovered attacks?',
        text: 'One piece moves away and opens the line of another one behind it. One move, and two pieces attack.',
        show: { fen: '3q2k1/pp3ppp/8/8/8/3B4/PPP2PPP/3Q2K1 w - - 0 1', moves: 'd3h7 g8h7 d1d8', arrows: 'h7g8 d1d8' },
        to: '/practice/discoveredAttack',
      },
      {
        id: 'discovered-check',
        name: 'Discovered check',
        find: 'discovered checks?',
        text: 'One piece moves away, and the one behind it gives check. The king has to be saved first, so the piece that moved is free to take something.',
        show: { fen: '3qk3/pp3ppp/8/4N3/8/8/PPP2PPP/4R1K1 w - - 0 1', moves: 'e5c6 e8f8 c6d8', arrows: 'e1e8 c6d8' },
        to: '/practice/discoveredAttack',
      },
      {
        id: 'double-check',
        name: 'Double check',
        find: 'double checks?',
        text: 'Two pieces give check with one move. Nothing can be taken or put in between that stops both, so the king itself has to move.',
        show: { fen: 'rnbqk2r/ppp2p1p/8/8/4N3/8/PPP2PPP/4R1K1 w kq - 0 1', moves: 'e4f6 e8f8', arrows: 'e1e8 f6e8' },
      },
      {
        id: 'loose',
        name: 'Loose piece',
        find: 'loose pieces?',
        text: 'A piece that nobody protects. Look for a move that attacks it together with something else: most tricks work because a piece is loose.',
        show: { fen: '4k3/pp3ppp/8/8/7n/8/PP3PPP/3QK3 w - - 0 1', moves: 'd1a4 e8f8 a4h4', arrows: 'a4e8 a4h4' },
        to: '/practice/hangingPiece',
      },
      {
        id: 'sacrifice',
        name: 'Sacrifice',
        text: 'Giving up a piece on purpose, because more comes back for it. Here the queen pulls the rook next to its king, and the knight gives checkmate.',
        show: { fen: 'r6k/6pp/7N/8/8/1Q6/6PP/6K1 w - - 0 1', moves: 'b3g8 a8g8 h6f7' },
        to: '/learn/moves',
      },
      {
        id: 'exchange',
        name: 'The exchange',
        find: '(?<=\\b(?:wins?|winning|won|loses?|losing|lost|up|down) )the exchange(?! (?:of|on)\\b)',
        text: 'Winning the exchange means taking a rook and giving only a bishop or a knight for it.',
        show: { fen: '5rk1/5ppp/8/8/8/B7/5PPP/6K1 w - - 0 1', moves: 'a3f8 g8f8' },
      },
      {
        id: 'battery',
        name: 'Battery',
        find: 'battery',
        text: 'Two pieces on the same line, one behind the other. Here the bishop can take on h7 because the queen stands behind it.',
        show: { fen: '5rk1/5ppp/8/8/8/3B4/5PPP/3Q2K1 w - - 0 1', moves: 'd1c2', arrows: 'c2h7' },
      },
    ],
  },
  {
    name: 'The king',
    terms: [
      {
        id: 'back-rank',
        name: 'Back rank',
        find: 'back[- ]rank',
        text: 'The row at the edge where the king begins. Shut in there behind its own pawns, it has no way out, and a rook or a queen that gets to this row gives checkmate.',
        show: { fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', moves: 'e1e8', arrows: 'e8g8' },
        to: '/practice/backRankMate',
      },
      {
        id: 'smothered-mate',
        name: 'Smothered mate',
        find: 'smothered(?: mates?)?',
        text: 'The king’s own pieces stand all around it, and a knight jumps in with check. There is nowhere to go.',
        show: { fen: '6rk/6pp/7N/8/8/8/6PP/6K1 w - - 0 1', moves: 'h6f7', arrows: 'f7h8' },
        to: '/practice/smotheredMate',
      },
      {
        id: 'castling',
        name: 'Castling',
        text: 'The king goes two squares towards a rook, and the rook jumps over it. Neither may have moved before, nothing may stand between them, and the king may not be in check, pass through one or land in one.',
        show: { fen: '4k3/8/8/8/8/8/5PPP/4K2R w K - 0 1', moves: 'e1g1' },
      },
      {
        id: 'stalemate',
        name: 'Stalemate',
        find: 'stalemate',
        text: 'The side to move has no legal move left, and its king is not in check. That is a draw, even for a side that is a queen ahead.',
        show: { fen: 'k7/8/1K6/8/8/8/2Q5/8 w - - 0 1', moves: 'c2c7', lit: 'a7 b7 b8' },
        to: '/learn/endgames/queen',
      },
      {
        id: 'perpetual-check',
        name: 'Perpetual check',
        find: 'perpetual(?: checks?)?',
        text: 'One check after the other, and the king never gets away from them. The game ends in a draw, which is a good way out for the side that is losing.',
        show: { fen: '6k1/6p1/8/7Q/8/1q6/1r6/7K w - - 0 1', moves: 'h5e8 g8h7 e8h5 h7g8 h5e8 g8h7 e8h5', arrows: 'e8g8' },
      },
    ],
  },
  {
    name: 'Pawns',
    terms: [
      {
        id: 'en-passant',
        name: 'En passant',
        find: 'en passant',
        text: 'A pawn that has just gone two squares can be taken by a pawn next to it, as if it had gone only one. This is allowed with the very next move, and never later.',
        show: { fen: '4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1', moves: 'd7d5 e5d6' },
      },
      {
        id: 'promotion',
        name: 'Promotion',
        text: 'A pawn that reaches the last row turns into another piece, nearly always a queen.',
        show: { fen: '8/4P1k1/8/8/8/8/8/4K3 w - - 0 1', moves: 'e7e8q' },
        to: '/learn/endgames/pawn',
      },
      {
        id: 'passed-pawn',
        name: 'Passed pawn',
        find: 'passed pawns?',
        text: 'There is no enemy pawn in front of it, and none on the files next to it. Only pieces can stop it now, and that keeps them busy.',
        show: { fen: '6k1/pp3ppp/8/8/3P4/8/5PPP/6K1 w - - 0 1', arrows: 'd4d8' },
      },
      {
        id: 'doubled-pawns',
        name: 'Doubled pawns',
        find: 'doubled pawns?',
        text: 'Two pawns of one side on the same file. They cannot protect each other, and the one behind can only wait for the one in front.',
        show: { fen: '6k1/pp3ppp/8/8/1b6/2N5/PPP2PPP/6K1 b - - 0 1', moves: 'b4c3 b2c3', at: 2, lit: 'c2 c3' },
      },
      {
        id: 'isolated-pawn',
        name: 'Isolated pawn',
        find: 'isolated(?: pawns?)?',
        text: 'It has no pawn of its own side on the files next to it. So no pawn can ever protect it, and a piece has to do that.',
        show: { fen: '6k1/pp3ppp/4p3/8/3P4/8/PP3PPP/6K1 w - - 0 1', lit: 'd4' },
      },
    ],
  },
  {
    name: 'The opening',
    terms: [
      {
        id: 'development',
        name: 'Development',
        find: 'development',
        text: 'Getting your pieces off the first row, to squares where they do something. Knights and bishops first, then castle.',
        show: { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', moves: 'g1f3 b8c6 f1c4 f8c5 e1g1' },
      },
      {
        id: 'centre',
        name: 'Centre',
        text: 'The four squares in the middle. A piece near them reaches more of the board, so both sides fight for them from the first move.',
        show: { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', lit: 'd4 e4 d5 e5' },
      },
      {
        id: 'gambit',
        name: 'Gambit',
        find: 'gambits?',
        text: 'An opening that gives up a pawn on purpose, to get the other pieces out faster.',
        show: { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', moves: 'f2f4 e5f4 g1f3' },
      },
      {
        id: 'tempo',
        name: 'Tempo',
        find: 'temp(?:o|i)',
        text: 'The time it takes to make one move. A move that attacks something wins a tempo: the other side has to answer it, and you go on.',
        show: { fen: 'rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3', moves: 'b1c3 d5a5', arrows: 'c3d5' },
      },
      {
        id: 'fianchetto',
        name: 'Fianchetto',
        find: 'fianchett\\w+',
        text: 'A bishop on g2 or b2, or on g7 or b7 for Black, behind a pawn that made room for it. From there it looks along the longest diagonal.',
        show: { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: 'g2g3 d7d5 f1g2', at: 3, arrows: 'g2d5' },
      },
      {
        id: 'book',
        name: 'The book',
        text: 'The openings that have a name, with moves that people have played over and over. “Out of the book” means that this game has gone its own way.',
      },
    ],
  },
  {
    name: 'The board',
    terms: [
      {
        id: 'files-and-ranks',
        name: 'Files and ranks',
        text: 'A file is a column of the board, a to h. A rank is a row, 1 to 8. Together they name a square: e4 is where the e-file meets the fourth rank.',
        show: { fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1', lit: 'e1 e2 e3 e4 e5 e6 e7 e8 a4 b4 c4 d4 f4 g4 h4' },
        to: '/practice/see/square',
      },
      {
        id: 'open-file',
        name: 'Open file',
        find: 'open (?:[a-h]-)?files?',
        text: 'A file without any pawns. That is where rooks belong, because nothing stands in their way.',
        show: { fen: '6k1/pp3ppp/8/8/8/8/PP3PPP/R5K1 w - - 0 1', moves: 'a1d1', arrows: 'd1d8' },
      },
      {
        id: 'half-open-file',
        name: 'Half-open file',
        find: 'half-open (?:[a-h]-)?files?',
        text: 'A file where you have no pawn any more, but the other side still has one. A rook of yours that stands there attacks that pawn from far away.',
        show: { fen: '6k1/pp3ppp/3p4/8/8/8/PP3PPP/R5K1 w - - 0 1', moves: 'a1d1', arrows: 'd1d6' },
      },
      {
        id: 'outpost',
        name: 'Outpost',
        find: 'outposts?',
        text: 'A square that no enemy pawn can attack any more, held by a pawn of your own. A knight that sits there cannot be chased away easily.',
        show: { fen: '6k1/pp3ppp/3p4/8/4P3/2N5/PP3PPP/6K1 w - - 0 1', moves: 'c3d5', arrows: 'e4d5' },
      },
      {
        id: 'points',
        name: 'Points',
        text: 'What the pieces are worth: a pawn 1, a knight or a bishop 3, a rook 5, a queen 9. “+2” next to a name means that this side has two points more on the board.',
      },
      {
        id: 'minor-piece',
        name: 'Minor and major pieces',
        find: '(?:minor|major) pieces?',
        text: 'Knights and bishops are the minor pieces. Rooks and queens are the major ones.',
        show: { fen: '4k3/8/8/8/8/8/8/RNBQK3 w - - 0 1', lit: 'b1 c1' },
      },
    ],
  },
  {
    name: 'The endgame',
    terms: [
      {
        id: 'opposition',
        name: 'Opposition',
        find: 'opposition',
        text: 'The kings stand face to face with one square between them. Whoever has to move must step aside, and the other king gets through.',
        show: { fen: '8/8/4k3/8/8/4K3/4P3/8 w - - 0 1', moves: 'e3e4 e6d6 e4f5', lit: 'e5' },
        to: '/learn/endgames/pawn',
      },
      {
        id: 'zugzwang',
        name: 'Zugzwang',
        find: 'zugzwang',
        text: 'You have to move, and every move makes things worse. Here the black king has only one square left, and once it steps there, the pawn gets through.',
        show: { fen: '3k4/8/3K4/4P3/8/8/8/8 w - - 0 1', moves: 'e5e6 d8e8 e6e7 e8f7 d6d7', at: 3, lit: 'f7' },
        to: '/learn/endgames/pawn',
      },
    ],
  },
  {
    name: 'Signs and numbers',
    terms: [
      {
        id: 'notation',
        name: 'How moves are written',
        text: 'First the piece: K king, Q queen, R rook, B bishop, N knight, and nothing for a pawn. Then the square it goes to. x means that it takes, + is check, # is checkmate, and O-O is castling.',
      },
      {
        id: 'accuracy',
        name: 'Accuracy',
        text: 'How little the moves of a side gave away. 100% means that none of them made its chances worse. It says how well somebody played, not who won.',
      },
      {
        id: 'evaluation',
        name: 'Evaluation',
        text: 'How far ahead a side is, counted in pawns. +2 means that White is two pawns better, and -2 that Black is. M3 means checkmate in three moves.',
      },
      {
        id: 'rating',
        name: 'Rating',
        text: 'A number for how strong somebody plays. It goes up with every win and down with every loss. Against a player 200 points above you, expect about one point from four games.',
      },
      {
        id: 'result',
        name: 'Results',
        text: '1-0 means that White won, 0-1 that Black won, and 1/2-1/2 is a draw. A * stands for a game that is not finished.',
      },
      {
        id: 'titles',
        name: 'Titles',
        text: 'Players earn them for life. GM, grandmaster, is the highest. Then come IM, international master, FM and CM. A W in front, as in WGM, is a title only for women.',
      },
      {
        id: 'pgn',
        name: 'PGN',
        text: 'A whole game written down as text: who played, when, and every move. Chess sites can save a game like this, and Tabiya can read it.',
      },
      {
        id: 'fen',
        name: 'FEN',
        text: 'One position written down as a line of text: where the pieces stand, whose move it is, and who may still castle.',
      },
    ],
  },
];

const TERMS = TERM_GROUPS.flatMap((group) => group.terms);
export const termById = (id: string) => TERMS.find((term) => term.id === id);

/** A chess word in a sentence. */
export type TermRef = { term: string; text: string };

const FOUND = TERMS.filter((term) => term.find);
const WORDS = new RegExp(FOUND.map(({ find }) => `\\b(${find!})\\b`).join('|'), 'gi');

/** Finds the chess words in a sentence. Each is marked once; `seen` remembers them for the sentences that follow. */
export function withTerms(text: string, seen = new Set<string>()): (string | TermRef)[] {
  const out: (string | TermRef)[] = [];
  let done = 0;
  for (const match of text.matchAll(WORDS)) {
    const [found, ...groups] = match;
    const { id } = FOUND[groups.findIndex((group) => group !== undefined)]!;
    // A capital letter inside a sentence belongs to a name, such as the King's Gambit.
    const named = /^[A-Z]/.test(found) && /[^.!?:\s]\s*$/.test(text.slice(0, match.index));
    if (named || seen.has(id)) continue;
    seen.add(id);
    if (match.index > done) out.push(text.slice(done, match.index));
    out.push({ term: id, text: found });
    done = match.index + found.length;
  }
  if (done < text.length) out.push(text.slice(done));
  return out;
}

export const termsIn = (text: string) => withTerms(text).flatMap((part) => (typeof part === 'string' ? [] : [part.term]));
