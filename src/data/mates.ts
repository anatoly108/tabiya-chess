// The checkmates worth knowing by sight. Each has a bare example, in which only the pieces that
// matter are on the board; tests/mates.test.ts checks that it is the only quickest checkmate.
// The puzzles for them come from data/puzzles.json, under the same id.

export type MatePattern = {
  id: string;
  name: string;
  idea: string;
  /** The idea as it looks in real games, where the example's own words would not always fit. */
  anywhere?: string;
  /** When to think of it in a real game. */
  remember: string;
  fen: string;
  /** The moves of the example, in UCI. */
  solution: string[];
};

export const MATE_GROUPS: { name: string; about: string; mates: MatePattern[] }[] = [
  {
    name: 'Know these first',
    about: 'You will meet these five all the time.',
    mates: [
      {
        id: 'backRankMate',
        name: 'Back rank',
        idea: 'A rook or a queen gives check on the last rank, and the king is locked in behind its own pawns.',
        remember: 'Three pawns in front of the king and no rook at home: look for a check on the back rank. Give your own king a way out in time, with h3 or h6.',
        fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
        solution: ['d1d8'],
      },
      {
        id: 'ladderMate',
        name: 'The ladder',
        idea: 'Two rooks, or a rook and the queen, climb like feet on a ladder. One guards a rank, the other gives check on the next one.',
        anywhere: 'Two rooks, or a rook and the queen, work side by side. One guards the line next to the king, the other gives check on the king’s own line.',
        remember: 'You do not need your king for this. When their king comes close to a rook, take that rook to the far side of the board and go on.',
        fen: '7k/R7/1R6/8/8/8/8/6K1 w - - 0 1',
        solution: ['b6b8'],
      },
      {
        id: 'helperMate',
        name: 'The protected queen',
        idea: 'The queen lands right next to the king, and a friend protects her. The king cannot take her, and she covers everything around.',
        remember: 'Your queen is near their king: find a square next to the king that a second piece of yours protects.',
        fen: '6k1/5p1p/5PpQ/8/8/8/5PPP/6K1 w - - 0 1',
        solution: ['h6g7'],
      },
      {
        id: 'scholarsMate',
        name: 'The f7 square',
        idea: 'Before Black castles, only the king protects f7. Queen and bishop meet there.',
        anywhere: 'The king has not castled, and only the king protects the square next to it: f7 against Black, f2 against White. The queen lands there, and a friend protects her.',
        remember: 'Count who attacks f7 and who protects it. Your own weak square is f2. Castling ends the danger.',
        fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
        solution: ['h5f7'],
      },
      {
        id: 'smotheredMate',
        name: 'Smothered mate',
        idea: 'A knight gives check to a king that is boxed in by its own pieces. Nothing can step in front of a knight.',
        remember: 'A king in the corner with its own rook and pawns around it: giving up the queen next to it may close the last door.',
        fen: '5r1k/6pp/7N/8/2Q5/8/5PPP/6K1 w - - 0 1',
        solution: ['c4g8', 'f8g8', 'h6f7'],
      },
    ],
  },
  {
    name: 'With the queen',
    about: 'She does most of the work. Learn which squares she cannot cover.',
    mates: [
      {
        id: 'epauletteMate',
        name: 'Epaulettes',
        idea: 'The king stands between two of its own pieces, like the shoulders of a uniform. The queen checks from two squares away.',
        anywhere: 'The king stands between two of its own pieces, like the shoulders of a uniform. One check by the queen from the open side is enough.',
        remember: 'A king with its own pieces on both sides needs only one check from the front.',
        fen: '3rkr2/p6p/8/8/8/7Q/5PPP/6K1 w - - 0 1',
        solution: ['h3e6'],
      },
      {
        id: 'dovetailMate',
        name: 'Dovetail',
        idea: 'The queen checks from right next to the king, on a diagonal. She misses only two squares, and the king’s own pieces stand on them.',
        remember: 'The queen covers all around a king except a knight’s jump away from her. Look whether those squares are taken.',
        fen: '8/8/4p3/4kp2/8/2P5/5PPP/3Q2K1 w - - 0 1',
        solution: ['d1d4'],
      },
      {
        id: 'swallowstailMate',
        name: 'Swallow’s tail',
        idea: 'The queen stands straight in front of the king. The two squares behind it, left and right, are taken by its own pieces.',
        remember: 'The same two blind spots as in the dovetail, seen from the front.',
        fen: '8/3p1p2/4k3/7Q/3P4/8/5PPP/6K1 w - - 0 1',
        solution: ['h5e5'],
      },
      {
        id: 'killBoxMate',
        name: 'The box',
        idea: 'The rook checks from right beside the king. The queen protects the rook and closes the rest of the box.',
        anywhere: 'Rook and queen close a box around the king. One gives check, the other protects it and takes the ways out.',
        remember: 'Your queen is two squares from their king: look for a rook check right beside the king, on a square she protects.',
        fen: '4k3/8/5Q2/8/8/8/5PPP/3R2K1 w - - 0 1',
        solution: ['d1d8'],
      },
      {
        id: 'triangleMate',
        name: 'The triangle',
        idea: 'Queen and rook stand next to the king with one square between them. Each protects the other.',
        remember: 'A rook next to their king looks loose. With the queen on the other side it is untouchable.',
        fen: '4k3/3R4/8/8/8/1Q6/5PPP/6K1 w - - 0 1',
        solution: ['b3f7'],
      },
      {
        id: 'balestraMate',
        name: 'The crossbow',
        idea: 'The queen covers the squares around the king from a distance, and the bishop shoots.',
        remember: 'The queen does not have to give the check. Often she is better at closing the exits.',
        fen: '4k3/8/5Q2/8/8/8/4BPPP/6K1 w - - 0 1',
        solution: ['e2b5'],
      },
    ],
  },
  {
    name: 'With a rook and a friend',
    about: 'The rook gives the check, a smaller piece holds the door.',
    mates: [
      {
        id: 'operaMate',
        name: 'Opera mate',
        idea: 'The rook gives check on the back rank, and a bishop protects it from far away. This is how Morphy’s game at the opera ended.',
        anywhere: 'The rook gives check from right beside the king, and a bishop protects it from far away.',
        remember: 'A king in the middle, an open file and a bishop that looks at d8 or e8: that is all it takes.',
        fen: '4k3/5p2/8/6B1/8/8/5PPP/3R2K1 w - - 0 1',
        solution: ['d1d8'],
      },
      {
        id: 'anastasiaMate',
        name: 'Anastasia’s mate',
        idea: 'The knight on e7 covers g8 and g6. The rook gives check on the edge of the board.',
        anywhere: 'A knight takes two squares away from a king on the edge. A rook or the queen gives check along that edge.',
        remember: 'A knight on e7 with check pushes the king to h8 or h7. Then open the h-file, even if it costs a piece.',
        fen: '5r2/4Nppk/8/3R4/8/8/5PPP/6K1 w - - 0 1',
        solution: ['d5h5'],
      },
      {
        id: 'arabianMate',
        name: 'Arabian mate',
        idea: 'The knight protects the rook next to the king, and covers the last free square as well.',
        remember: 'A knight on f6 and a king in the corner: bring a rook to the seventh rank.',
        fen: '7k/R7/5N2/8/8/8/5PPP/6K1 w - - 0 1',
        solution: ['a7h7'],
      },
      {
        id: 'hookMate',
        name: 'The hook',
        idea: 'A chain of three. The pawn protects the knight, the knight protects the rook, and the rook gives check.',
        remember: 'A knight that a pawn protects is a strong helper. Look where it could protect a rook.',
        fen: '1R6/4kp2/5N2/4P3/8/8/5PPP/6K1 w - - 0 1',
        solution: ['b8e8'],
      },
      {
        id: 'vukovicMate',
        name: 'Vukovic’s mate',
        idea: 'The rook stands right in front of a king on the edge, and something protects it. The knight covers the squares left and right.',
        anywhere: 'The rook gives check from right beside the king, and something protects it. A knight takes the ways out.',
        remember: 'A knight two squares in front of a king on the edge covers both squares beside it.',
        fen: '4k3/R7/3PN3/8/8/8/5PPP/6K1 w - - 0 1',
        solution: ['a7e7'],
      },
      {
        id: 'morphysMate',
        name: 'Morphy’s mate',
        idea: 'The rook owns the g-file, so the king cannot leave the corner. The bishop gives check on the long diagonal.',
        anywhere: 'A rook or the queen owns the line next to the king, so the king cannot cross it. The bishop gives check.',
        remember: 'When the g-file opens in front of their king, a rook there and a bishop on the long diagonal work together.',
        fen: 'r6k/pp5p/8/8/8/8/5P1P/2B2KR1 w - - 0 1',
        solution: ['c1b2'],
      },
      {
        id: 'pillsburysMate',
        name: 'Pillsbury’s mate',
        idea: 'The same two pieces the other way round. The bishop covers the corner, and the rook gives check on the g-file.',
        anywhere: 'A bishop takes the way out, and the rook gives check.',
        remember: 'With a bishop on f6 in front of a castled king, any check on the g-file may be mate.',
        fen: '5rk1/5p1p/5B2/8/8/R7/5P1P/6K1 w - - 0 1',
        solution: ['a3g3'],
      },
      {
        id: 'cornerMate',
        name: 'Corner mate',
        idea: 'The rook owns the g-file, and the king sits in the corner behind its pawn. The knight hops in with check.',
        anywhere: 'A rook or the queen owns the line next to the king, so the king cannot cross it. The knight hops in with check.',
        remember: 'The king is in the corner and cannot move, so look at every check. Look at your knights first.',
        fen: '7k/7p/8/4N3/8/8/5P1P/5KR1 w - - 0 1',
        solution: ['e5f7'],
      },
      {
        id: 'blindSwineMate',
        name: 'Two rooks on the seventh',
        idea: 'Both rooks stand right in front of the king and protect each other. Its own rook takes the last square.',
        anywhere: 'Two rooks stand side by side and protect each other. One of them gives check from right beside the king.',
        remember: 'Two rooks on the seventh rank eat everything on it. If they find the king there too, it is mate.',
        fen: '5rk1/1R5R/8/8/8/8/5PPP/6K1 w - - 0 1',
        solution: ['b7g7'],
      },
    ],
  },
  {
    name: 'With two bishops',
    about: 'They cut the board like scissors.',
    mates: [
      {
        id: 'bodenMate',
        name: 'Boden’s mate',
        idea: 'The diagonals of the two bishops cross in front of the king. Its own pieces close the rest.',
        remember: 'It happens to kings that castled long. The square c6 or c3 is often opened with a queen sacrifice.',
        fen: '2kr4/3p4/2p5/8/5B2/3B4/5PPP/6K1 w - - 0 1',
        solution: ['d3a6'],
      },
      {
        id: 'doubleBishopMate',
        name: 'Two bishops side by side',
        idea: 'Two diagonals next to each other, and a king in the corner with its own pawn in the way.',
        anywhere: 'Two bishops on diagonals next to each other. One takes the way out, the other gives check.',
        remember: 'Both bishops point at their castled king: look at every way to open those diagonals.',
        fen: '7k/7p/8/8/2B5/8/5PPP/2B3K1 w - - 0 1',
        solution: ['c1b2'],
      },
    ],
  },
];

export const MATES = MATE_GROUPS.flatMap(({ mates }) => mates);
