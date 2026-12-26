// The tournaments everybody talked about, each with one move that shows what it was like. This row
// is chosen by hand; the games themselves come from Lichess when an event is opened.

export type BigEvent = {
  /** The tournament on Lichess, and the round and the game where the move was played. */
  id: string;
  round: string;
  game: string;
  name: string;
  /** Where and when. */
  place: string;
  about: string;
  players: string;
  fen: string;
  move: string;
  /** What the move does, for somebody who sees it for the first time. */
  idea: string;
};

export const BIG_EVENTS: BigEvent[] = [
  {
    id: 'qfkdt8mn',
    round: 'b0ACq4LF',
    game: 'q6Dz7E8d',
    name: 'World Championship 2026',
    place: 'Geneva, December 2026',
    about: 'Two players, thirteen games, one title.',
    players: 'Gukesh vs Sindarov',
    fen: '2r3k1/pp2p1bp/1nq3p1/3b4/2npNBQ1/P2B4/1PP2PPP/2K1R2R b - - 12 23',
    move: 'b6a4',
    idea: 'Both knights now aim at b2, right next to the king.',
  },
  {
    id: 'n3yHJI5Y',
    round: 'LtsCRK9D',
    game: 'YaARFAYu',
    name: 'World Championship 2024',
    place: 'Singapore, December 2024',
    about: 'The title was decided by one move, in the very last game.',
    players: 'Ding vs Gukesh',
    fen: 'B7/8/4b3/4kp2/6p1/6P1/1r3R2/6K1 b - - 17 55',
    move: 'b2f2',
    idea: 'Rooks go, then bishops go with Bd5, and the extra pawn wins.',
  },
  {
    id: 'BLA70Vds',
    round: 'liBI9Brw',
    game: 'IDNHChak',
    name: 'Candidates 2026',
    place: 'Cyprus, spring 2026',
    about: 'Eight players. The winner plays for the world title.',
    players: 'Nakamura vs Sindarov',
    fen: 'r3r1k1/pB3p1p/3Bb1p1/q1p2p2/2Pn1Q1P/8/P4P2/3R2RK b - - 0 23',
    move: 'd4e2',
    idea: 'A fork: the knight attacks the queen and the rook at once.',
  },
  {
    id: 'xj4qM8Nw',
    round: 'hmGcNp3P',
    game: 'mQIqS0Bk',
    name: 'Women’s Candidates 2026',
    place: 'Cyprus, spring 2026',
    about: 'Eight players. The winner plays for the women’s world title.',
    players: 'Zhu vs Muzychuk',
    fen: '5r2/1p4kp/p1p3p1/4p2q/2Q1P1N1/1P1P4/1P5N/7K b - - 3 34',
    move: 'h5h3',
    idea: 'The knight on h2 cannot move now, so Rf1 comes with checkmate.',
  },
  {
    id: 'kDQUxYbE',
    round: 'u2arHCtq',
    game: 'YLliAjJ9',
    name: 'Norway Chess 2026',
    place: 'Oslo, spring 2026',
    about: 'Six of the best. After a draw they play a fast game at once.',
    players: 'So vs Carlsen',
    fen: '2Q5/8/1qpr1nkp/p3p1p1/P3P1P1/1BP5/1P6/1K5R w - - 0 34',
    move: 'c8f8',
    idea: 'Queen and rook both look at h6: Rxh6 comes with checkmate.',
  },
  {
    id: '3COxSfdj',
    round: 'K16r93jO',
    game: 'YtkUWv91',
    name: 'Tata Steel 2026',
    place: 'Wijk aan Zee, January 2026',
    about: 'Fourteen players, everybody against everybody, in a village by the sea.',
    players: 'Giri vs Erdogmus',
    fen: 'r4rk1/pp3ppp/b7/q2BN3/8/P3P3/Q4PPP/3R2K1 w - - 1 24',
    move: 'e5f7',
    idea: 'The bishop waits behind the knight. Wherever it jumps, it is check.',
  },
  {
    id: 'UodVgLup',
    round: 'Kk9HdQr1',
    game: 'PLKn4p9h',
    name: 'Esports World Cup 2026',
    place: 'Paris, August 2026',
    about: 'Ten minutes for the whole game, on a big stage.',
    players: 'Carlsen vs Firouzja',
    fen: '4b3/Q5pk/5p2/4p2p/2P1P2P/4NP2/3q2PK/8 w - - 1 60',
    move: 'e3f5',
    idea: 'Queen and knight both aim at g7. That threatens checkmate.',
  },
  {
    id: 'mWEaMJtD',
    round: 'g8U8mf3G',
    game: 'T8SX8zVH',
    name: 'Speed Chess Championship',
    place: 'London, February 2026',
    about: 'Five, three, then one minute for a game. Everybody slips here.',
    players: 'Nakamura vs Lazavik',
    fen: '1r5k/Rrp3p1/3p3p/4n3/8/1P6/2B2PPP/4R1K1 w - - 5 30',
    move: 'a7b7',
    idea: 'If the rook takes back, the knight is stuck: it guards the back row.',
  },
];
