// Opening lessons, written for someone new to chess. Each line is a sensible main line, and
// each move carries one plain sentence on what it does. A note is written once, the first time
// its move sequence appears, and shared by every opening that starts the same way.
// tests/repertoire.test.ts checks that all moves are legal, sound and explained.
import type { Color } from '../../shared/types.ts';

export type Lesson = {
  id: string;
  name: string;
  /** Names in the opening book that count as this opening. */
  book: string[];
  /** The side the bot plays. The user trains the other one. */
  bot: Color;
  group: string;
  /** How often a beginner meets it: 3 all the time, 1 now and then. */
  common: 1 | 2 | 3;
  about: string;
  /**
   * What the bot is trying to do. In all of these texts the moves in braces can be seen on the board.
   * They are moves of the side the text is about, or with three dots in front of the other one, and
   * they are made in the trap, in the line, or after it. What has to happen first stands in brackets:
   * {(…Bg5) h6} is h6 with the bishop on g5 already.
   */
  theirPlan: string;
  /** What the user should aim for. */
  yourPlan: string;
  watchOut?: string;
  /** How a typical mistake goes on, from where it leaves the line. It is played where a text has {▸}. */
  trap?: string;
  /** What to do after the last move. */
  next: string;
  moves: string[];
};

type Draft = Omit<Lesson, 'moves'> & {
  line: string;
  /** The same line for somebody who plays this opening, rather than against it. */
  own?: Pick<Lesson, 'about' | 'theirPlan' | 'yourPlan' | 'watchOut' | 'trap' | 'next'> & { group?: string };
};

const AS_WHITE = 'Other openings to try as White';

const drafts: Draft[] = [
  // ------------------------------------------------------------------ The bot plays Black ----
  {
    id: 'giuoco-piano',
    name: 'Italian Game: Giuoco Piano',
    book: ['Italian Game: Giuoco Piano', 'Italian Game: Classical Variation', 'Italian Game: Giuoco Pianissimo'],
    bot: 'black',
    group: 'After 1.e4 e5',
    common: 3,
    about: 'The classic beginner battleground. Both sides aim a bishop at the other king.',
    theirPlan: 'Castle quickly and hold the e5 pawn.',
    yourPlan: 'Castle, support the centre with {c3} and {d3}, then slowly push {d4}.',
    watchOut: 'Look at f7 and f2. Before castling, only the king protects those pawns.',
    next: 'Bring the rest out: {Re1} protects e4 once more, {h3} keeps the black bishop away from g4, and {Nbd2} wakes the last knight. When all of that is done, {d4} opens the centre.',
    line: `e4 ~ Takes space in the centre and opens the way for the bishop and queen.
      | e5 ~ Takes an equal share of the centre.
      | Nf3 ~ Develops a knight and attacks the e5 pawn.
      | Nc6 ~ Defends e5 and develops a knight.
      | Bc4 ~ Aims at f7, the weakest square near Black's king.
      | Bc5 ~ Does the same thing back, aiming at f2.
      | c3 ~ Prepares d4, which would build a strong pawn centre.
      | Nf6 ~ Develops and attacks the e4 pawn.
      | d3 ~ Protects e4 and lets the other bishop out.
      | d6 ~ Protects e5 and frees the light-squared bishop.
      | O-O ~ The king is safe and the rook joins the game.
      | O-O ~ The king is safe and the rook joins the game.`,
  },
  {
    id: 'two-knights',
    name: 'Two Knights Defense',
    book: ['Italian Game: Two Knights Defense'],
    bot: 'black',
    group: 'After 1.e4 e5',
    common: 3,
    about: 'Black skips the bishop move and attacks e4 right away.',
    theirPlan: 'Put pressure on e4 and win time by attacking your pieces.',
    yourPlan: 'Protect e4 with {d3}, castle, and build up without rushing.',
    next: 'Black would like to chase your bishop with {…Na5}. Play {c3} or {a3} first, so that it has a way back. Then {Nbd2} and {h3}, and {d4} when everything is ready.',
    line: `e4 | e5 | Nf3 | Nc6 | Bc4
      | Nf6 ~ Attacks e4 at once instead of copying the bishop move.
      | d3 ~ Protects e4. Simple and solid.
      | Be7 ~ Gets ready to castle.
      | O-O ~ The king is safe and the rook joins the game.
      | O-O ~ The king is safe and the rook joins the game.
      | Re1 ~ The rook backs up the e4 pawn.
      | d6 ~ Protects e5 and frees the light-squared bishop.`,
  },
  {
    id: 'petrov',
    name: "Petrov's Defense",
    book: ["Petrov's Defense"],
    bot: 'black',
    group: 'After 1.e4 e5',
    common: 2,
    about: 'Instead of defending e5, Black attacks your e4 pawn.',
    theirPlan: 'Trade the centre pawns and reach an equal, quiet game.',
    yourPlan: 'Take on e5, step back when chased, then gain space with {d4}.',
    watchOut: 'If Black takes back at once with {…Nxe4}, play {Qe2}. If the knight then steps back, {Nc6+} wins the queen. {▸}',
    trap: '3...Nxe4 4.Qe2 Nf6 5.Nc6+ Be7 6.Nxd8 Kxd8',
    next: 'Press on the black knight in the middle: {Re1} attacks it, and {c4} attacks the pawn that holds it there. Then {Nc3} joins in.',
    own: {
      group: 'You answer 1.e4 with e5',
      about: 'Do not defend e5. Attack the pawn on e4 instead.',
      theirPlan: 'Take on e5, step back, then gain space with {d4}.',
      yourPlan: 'Kick the knight with {d6} first, then take on e4 and hold your knight there with {d5}.',
      watchOut: 'Never take on e4 at once. After {Nxe4}, {…Qe2} attacks your knight, and if it moves away, {…Nc6+} wins your queen. {▸}',
      trap: '3...Nxe4 4.Qe2 Nf6 5.Nc6+ Be7 6.Nxd8 Kxd8',
      next: '{Be7} and castle, then {Bf5} or {Bg4}. When White attacks d5 with {(Be7) …c4}, {(Be7 …c4) Nb4} is a good answer: it hits the bishop on d3.',
    },
    line: `e4 | e5 | Nf3
      | Nf6 ~ Counter-attacks e4 instead of defending e5.
      | Nxe5 ~ Takes the free pawn.
      | d6 ~ Kicks the knight before taking back.
      | Nf3 ~ Steps back to a safe, useful square.
      | Nxe4 ~ Wins the pawn back.
      | d4 ~ Claims the centre and frees the bishop.
      | d5 ~ Supports the knight in the middle.
      | Bd3 ~ Develops and questions the knight on e4.
      | Nc6 ~ Develops and eyes the d4 pawn.
      | O-O ~ The king is safe and the rook joins the game.`,
  },
  {
    id: 'philidor',
    name: 'Philidor Defense',
    book: ['Philidor Defense'],
    bot: 'black',
    group: 'After 1.e4 e5',
    common: 2,
    about: 'Black defends e5 with a pawn. Solid, but a little cramped.',
    theirPlan: 'Keep everything protected and wait for you to overreach.',
    yourPlan: 'Play {d4} and use your extra space to develop faster.',
    next: 'You have more room than Black. {f4} takes even more of it, {Be3} brings the last piece out, and {h3} keeps everything away from g4.',
    line: `e4 | e5 | Nf3
      | d6 ~ Defends e5 with a pawn, but shuts in the dark-squared bishop.
      | d4 ~ Challenges the centre while Black is passive.
      | exd4 ~ Gives up the centre to free the position.
      | Nxd4 ~ The knight lands on a strong central square.
      | Nf6 ~ Develops and attacks e4.
      | Nc3 ~ Protects e4 and develops.
      | Be7 ~ Gets ready to castle.
      | Be2 ~ Develops and prepares castling.
      | O-O ~ The king is safe.
      | O-O ~ The king is safe. White has more space.`,
  },
  {
    id: 'damiano',
    name: 'Damiano Defense',
    book: ["King's Pawn Game: Damiano Defense"],
    bot: 'black',
    group: 'After 1.e4 e5',
    common: 2,
    about: 'A common beginner mistake: defending e5 with the f-pawn. You can punish it.',
    theirPlan: 'Hold on to e5, without noticing the king is now exposed.',
    yourPlan: 'Sacrifice the knight on e5 and hunt the king with your queen and bishop.',
    watchOut: 'This only works because f6 weakened the diagonal from h5 to e8.',
    next: 'You have four pawns for the knight, and the black king stands in the open. Look at every check: {Qf7+} is a strong threat, {h4} chases the queen that protects him, and the bishop on c8 is attacked too.',
    line: `e4 | e5 | Nf3
      | f6 ~ Looks natural but opens a path to the king.
      | Nxe5 ~ A real sacrifice. If Black takes, the queen comes in with check.
      | fxe5 ~ Takes the knight and walks into the attack.
      | Qh5+ ~ Check along the diagonal that f6 opened.
      | Ke7 ~ Blocking with g6 would lose the rook in the corner to Qxe5+.
      | Qxe5+ ~ Wins a pawn with another check.
      | Kf7 ~ The only square to run to.
      | Bc4+ ~ Another piece joins with check. Black never gets time to breathe.
      | d5 ~ Gives a pawn to open lines for the defence.
      | Bxd5+ ~ Keeps checking and keeps the king in the open.
      | Kg6 ~ The king is far from home.
      | Qg3+ ~ Steps back with yet another check.
      | Qg5 ~ Blocks the check and offers to trade queens.
      | Qxc7 ~ Grabs a pawn and keeps the queens on, because the black king is in danger.`,
  },
  {
    id: 'sicilian-najdorf',
    name: 'Sicilian Defense',
    book: ['Sicilian Defense'],
    bot: 'black',
    group: 'Other replies to 1.e4',
    common: 3,
    about: 'The most popular reply to 1.e4. Black fights for the centre from the side.',
    theirPlan: 'Trade a side pawn for your centre pawn and attack on the queenside.',
    yourPlan: 'Open the centre with {d4}, develop fast and castle.',
    next: 'No black pawn can attack d5 any more, so that is the place for your knight: {Nd5} comes when the time is right. First {Be3} and {f3}, which make e4 solid.',
    line: `e4
      | c5 ~ Controls d4 from the side, so the game is not symmetrical.
      | Nf3 ~ Develops and prepares d4.
      | d6 ~ Covers e5 and opens the bishop.
      | d4 ~ Opens the centre while White is ahead in development.
      | cxd4 ~ Trades a side pawn for a centre pawn.
      | Nxd4 ~ The knight takes a strong central square.
      | Nf6 ~ Develops and attacks e4.
      | Nc3 ~ Protects e4 and develops.
      | a6 ~ Stops pieces from landing on b5. This is the Najdorf.
      | Be2 ~ Quiet and solid. Prepares to castle.
      | e5 ~ Kicks the knight and grabs space.
      | Nb3 ~ The knight steps back to safety.
      | Be7 ~ Gets ready to castle.
      | O-O ~ The king is safe and the rook joins the game.`,
  },
  {
    id: 'sicilian-dragon',
    name: 'Sicilian: Dragon',
    book: ['Sicilian Defense: Dragon Variation'],
    bot: 'black',
    group: 'Other replies to 1.e4',
    common: 2,
    about: 'Black puts a bishop on g7, where it looks down the longest diagonal.',
    theirPlan: 'Use the g7 bishop and the c-file against your queenside.',
    yourPlan: 'Line up queen and bishop, castle queenside, then push the h-pawn at the king.',
    watchOut: 'The g7 bishop is the strongest black piece. Trade it with {(O-O-O) Bh6}, but castle first: then a rook protects the knight on d4 as well.',
    next: '{O-O-O} comes next. When a rook comes to c8, it looks at your bishop, so bring that to safety: {(…Bd7 O-O-O …Rc8) Bb3}. After that the attack runs almost by itself: {(…Bd7 O-O-O …Rc8 Bb3 …Ne5) h4} to open the h-file, and {(…Bd7 O-O-O …Rc8 Bb3 …Ne5 h4 …h5) Bh6} to trade the bishop that guards the black king.',
    line: `e4 | c5 | Nf3 | d6 | d4 | cxd4 | Nxd4 | Nf6 | Nc3
      | g6 ~ Makes room for the bishop on g7.
      | Be3 ~ Supports the knight on d4 and points at the kingside.
      | Bg7 ~ The "dragon" bishop takes the long diagonal.
      | f3 ~ Makes e4 rock solid and keeps the knight off g4.
      | O-O ~ The king is safe for now.
      | Qd2 ~ Lines up with the bishop to play Bh6 later.
      | Nc6 ~ Adds pressure on d4.
      | Bc4 ~ Aims at f7 and stops Black from pushing d5.`,
  },
  {
    id: 'french',
    name: 'French Defense',
    book: ['French Defense'],
    bot: 'black',
    group: 'Other replies to 1.e4',
    common: 3,
    about: 'Black builds a solid pawn wall, then hits your centre.',
    theirPlan: 'Attack your d4 pawn with {c5}, {Nc6} and {Qb6}.',
    yourPlan: 'Push {e5} for space and protect d4 with everything you have.',
    watchOut: "Black's light-squared bishop is stuck behind its own pawns. Keep it that way.",
    next: '{g4} chases the knight from f5, the piece that presses on d4. Then {(g4 …Nfe7) Nc3} brings a knight out, and from there it goes on to {(g4 …Nfe7 Nc3 …Ng6) Na4}: it attacks the queen, and the bishop on b2 protects d4 again. The black bishop on c8 is still locked in.',
    line: `e4
      | e6 ~ Prepares d5, but blocks the light-squared bishop.
      | d4 ~ Takes the full centre.
      | d5 ~ Challenges e4 straight away.
      | e5 ~ Gains space and takes f6 away from the knight.
      | c5 ~ Attacks the base of the pawn chain on d4.
      | c3 ~ Protects d4 with a pawn.
      | Nc6 ~ Adds another attacker to d4.
      | Nf3 ~ Adds another defender to d4.
      | Qb6 ~ A third attacker on d4, also looking at b2.
      | a3 ~ Prepares b4 to gain space and push Black back.
      | Nh6 ~ Heads for f5 to attack d4 again.
      | b4 ~ Gains space on the queenside.
      | cxd4 ~ Trades pawns before White closes everything.
      | cxd4 ~ Recaptures and keeps the pawn chain.
      | Nf5 ~ Both knights and the queen look at d4 now. It needs one more defender.
      | Bb2 ~ Protects d4 once more, and everything holds.`,
  },
  {
    id: 'caro-kann',
    name: 'Caro-Kann Defense',
    book: ['Caro-Kann Defense'],
    bot: 'black',
    group: 'Other replies to 1.e4',
    common: 3,
    about: 'Like the French, but Black keeps the light-squared bishop free.',
    theirPlan: 'Get the bishop out with {Bf5}, stay solid, then hit back with {c5}.',
    yourPlan: 'Push {e5}, develop calmly, and use your extra space.',
    next: 'If Black lets you, {dxc5} wins a pawn that is hard to win back. Otherwise {O-O}, and {c4} opens the game while the black king is still in the middle.',
    line: `e4
      | c6 ~ Prepares d5 without blocking the bishop.
      | d4 ~ Takes the full centre.
      | d5 ~ Challenges e4.
      | e5 ~ Gains space.
      | Bf5 ~ The bishop gets out before e6 locks the door.
      | Nf3 ~ Develops and prepares to castle.
      | e6 ~ Builds a solid wall now that the bishop is outside it.
      | Be2 ~ Calm development.
      | c5 ~ Attacks the d4 pawn, just like in the French.
      | Be3 ~ Defends d4 and develops.`,
  },
  {
    id: 'scandinavian',
    name: 'Scandinavian Defense',
    book: ['Scandinavian Defense'],
    bot: 'black',
    group: 'Other replies to 1.e4',
    common: 3,
    about: 'Black attacks e4 on move one and brings the queen out early.',
    theirPlan: 'Get active pieces quickly, with the queen on a5.',
    yourPlan: 'Attack the queen while you develop, first with {Nc3}. Every tempo counts.',
    next: 'If Black does nothing about it, {Nd5} wins the queen: the knight steps out of the way, and the bishop on d2 attacks her. Not after {…Bb4}, though, because then Black takes the bishop on d2 with check. {Qe2} comes next, and after that you can castle on either side.',
    own: {
      group: 'You answer 1.e4 with something else',
      about: 'Take on the centre at once and bring your queen out. Easy to learn, because White has little choice.',
      theirPlan: 'Gain time by attacking your queen while developing, first with {Nc3}.',
      yourPlan: '{Qa5}, then {Nf6}, {Bf5} and {e6}. Your bishop is outside the pawns, and your position is hard to break.',
      watchOut: 'When White plays {…Bd2}, the knight on c3 is about to jump away and let the bishop attack your queen. Answer with {c6}, and she can go back.',
      next: 'White threatens {…Nd5}, which opens an attack on your queen. {c6} gives her the way back to d8. Then {(c6 …Qe2) Bb4} and {(c6 …Qe2 Bb4 …O-O-O) Nbd7}, and castle.',
    },
    line: `e4
      | d5 ~ Attacks e4 at once.
      | exd5 ~ Takes, so the queen has to come out.
      | Qxd5 ~ Wins the pawn back, but the queen is out early.
      | Nc3 ~ Develops and attacks the queen. A free move.
      | Qa5 ~ A safe spot that still watches the kingside.
      | d4 ~ Takes the centre and opens the bishop.
      | Nf6 ~ Develops.
      | Nf3 ~ Develops and prepares castling.
      | Bf5 ~ The bishop gets out before e6.
      | Bc4 ~ Develops and aims at f7.
      | e6 ~ Blocks the bishop's view of f7.
      | Bd2 ~ Hides behind the knight, ready to surprise the queen on a5.`,
  },
  {
    id: 'pirc',
    name: 'Pirc Defense',
    book: ['Pirc Defense'],
    bot: 'black',
    group: 'Other replies to 1.e4',
    common: 2,
    about: 'Black lets you have the centre and plans to attack it later.',
    theirPlan: 'Castle quickly, then strike with {e5} or {c5}.',
    yourPlan: 'Take the centre, develop simply and castle.',
    next: '{Re1} and {Be3} hold the centre, and {h3} keeps the black bishop away from g4. Then look for {e5}: it chases the knight from f6.',
    line: `e4
      | d6 ~ Quiet. Black waits to see your centre first.
      | d4 ~ Takes the full centre since Black allows it.
      | Nf6 ~ Attacks e4.
      | Nc3 ~ Protects e4 and develops.
      | g6 ~ Makes room for the bishop on g7.
      | Nf3 ~ Develops and prepares castling.
      | Bg7 ~ The bishop looks at the centre from the corner.
      | Be2 ~ Simple development.
      | O-O ~ The king is safe.
      | O-O ~ The king is safe. White has the bigger centre.`,
  },
  {
    id: 'alekhine',
    name: 'Alekhine Defense',
    book: ['Alekhine Defense'],
    bot: 'black',
    group: 'Other replies to 1.e4',
    common: 1,
    about: 'Black teases your pawns forward with a knight.',
    theirPlan: 'Make you push too many pawns, then attack them.',
    yourPlan: 'Take the space, but stop pushing and develop pieces.',
    next: '{c4} chases the knight from d5, and {h3} asks the bishop on g4 what it wants. Then {Nc3}, and you have more room everywhere.',
    line: `e4
      | Nf6 ~ Attacks e4 and invites the pawn forward.
      | e5 ~ Accepts and chases the knight.
      | Nd5 ~ A central square, though it can be chased again.
      | d4 ~ Supports e5 and opens the bishop.
      | d6 ~ Attacks the front pawn.
      | Nf3 ~ Protects e5 and develops.
      | Bg4 ~ Pins the knight to the queen.
      | Be2 ~ Breaks the pin. The knight can move freely again.
      | e6 ~ Supports the knight and opens the bishop.
      | O-O ~ The king is safe and the rook joins the game.`,
  },
  {
    id: 'qgd-white',
    name: "Queen's Gambit Declined",
    book: ["Queen's Gambit Declined"],
    bot: 'black',
    group: 'After 1.d4',
    common: 3,
    about: 'You offer a pawn on c4. Black refuses it and stays solid.',
    theirPlan: 'Hold d5 firmly and free the position later.',
    yourPlan: 'Pin the knight with {Bg5}, develop everything and press on d5.',
    next: '{Rc1} puts the rook where the board will open. Then {Bd3}, castle, and keep up the pressure on d5.',
    line: `d4 ~ Takes the centre with a pawn the queen already protects.
      | d5 ~ Takes an equal share of the centre.
      | c4 ~ Offers a side pawn to pull Black's centre pawn away.
      | e6 ~ Refuses the offer and protects d5.
      | Nc3 ~ Adds pressure on d5.
      | Nf6 ~ Develops and defends d5.
      | Bg5 ~ Pins the knight to the queen, so d5 is harder to defend.
      | Be7 ~ Breaks the pin.
      | e3 ~ Protects d4 and opens the other bishop.
      | O-O ~ The king is safe.
      | Nf3 ~ Develops the last knight.
      | Nbd7 ~ Supports the other knight and prepares c5.`,
  },
  {
    id: 'qga',
    name: "Queen's Gambit Accepted",
    book: ["Queen's Gambit Accepted"],
    bot: 'black',
    group: 'After 1.d4',
    common: 2,
    about: 'Black takes the c4 pawn. You will win it back easily.',
    theirPlan: 'Give the pawn back, but gain time to develop.',
    yourPlan: 'Take the pawn back with {Bxc4} and enjoy the better centre.',
    watchOut: 'If Black defends the pawn with {…b5}, attack it with {a4}. The defence falls apart. {▸}',
    trap: '3...b5 4.a4 c6 5.axb5 cxb5 6.Qf3 Nc6 7.Qxc6+',
    next: 'Black wants to play {…b5} and chase your bishop. {a4} stops that. Then {Nc3} and {Qe2}, and you are ready for {e4}.',
    line: `d4 | d5 | c4
      | dxc4 ~ Takes the pawn but gives up the centre.
      | e3 ~ Opens the bishop so it can take back on c4.
      | Nf6 ~ Develops instead of clinging to the pawn.
      | Bxc4 ~ Wins the pawn back with a developing move.
      | e6 ~ Blunts the bishop and opens Black's own.
      | Nf3 ~ Develops and prepares castling.
      | c5 ~ Strikes at d4.
      | O-O ~ The king is safe.
      | a6 ~ Prepares b5 to chase the bishop.`,
  },
  {
    id: 'slav',
    name: 'Slav Defense',
    book: ['Slav Defense'],
    bot: 'black',
    group: 'After 1.d4',
    common: 2,
    about: 'Black guards d5 with the c-pawn, so the bishop on c8 stays free.',
    theirPlan: 'Take on c4 at the right time and bring the bishop out with {Bf5}.',
    yourPlan: 'Win the c4 pawn back and play for {(…Bb4 O-O …O-O Qe2 …Nbd7) e4}.',
    next: '{O-O}, then {(…Bb4 O-O …O-O) Qe2} and {(…Bb4 O-O …O-O Qe2 …Nbd7) e4}: that is the whole plan. When the pawn arrives, the bishop on f5 has to go back.',
    own: {
      group: 'White starts with 1.d4',
      about: 'Protect d5 with the c-pawn, so that your bishop on c8 is not shut in.',
      theirPlan: 'Win the pawn back on c4 and take the centre with {(…Bb4 O-O …O-O Qe2 …Nbd7) e4}.',
      yourPlan: 'When White has played {…Nc3}, take on c4. Then {Bf5}, {e6} and castle.',
      next: '{Bb4}, castle, and {(Bb4 …O-O O-O …Qe2) Nbd7}. White wants to push {(Bb4 …O-O O-O …Qe2 Nbd7) …e4}. When the pawn comes, {(Bb4 …O-O O-O …Qe2 Nbd7 …e4) Bg6}, and your bishop is still outside the pawns.',
    },
    line: `d4 | d5 | c4
      | c6 ~ Protects d5 without blocking the bishop.
      | Nf3 ~ Develops.
      | Nf6 ~ Develops.
      | Nc3 ~ Adds pressure on d5.
      | dxc4 ~ Takes the pawn now that b5 can protect it.
      | a4 ~ Stops b5, so the pawn can be won back.
      | Bf5 ~ The bishop gets out before e6.
      | e3 ~ Opens the bishop to take on c4.
      | e6 ~ Opens the other bishop.
      | Bxc4 ~ Wins the pawn back.`,
  },
  {
    id: 'kings-indian',
    name: "King's Indian Defense",
    book: ["King's Indian Defense"],
    bot: 'black',
    group: 'After 1.d4',
    common: 3,
    about: 'Black gives you the centre, castles, then attacks your king.',
    theirPlan: 'Push {e5}, then roll the f-pawn at your king.',
    yourPlan: 'Take the big centre and play on the queenside.',
    next: 'If Black attacks d4 with {…Nc6}, push past the knight with {(…Nc6) d5}. It has to move, and you have more room. From then on you play on the queenside, beginning with {(…Nc6 d5 …Ne7) b4}.',
    own: {
      group: 'White starts with 1.d4',
      about: 'Let White have the centre, castle behind the bishop on g7, and strike back.',
      theirPlan: 'Use the big centre and push on the queenside.',
      yourPlan: '{Nf6}, {g6}, {Bg7}, {d6} and castle against almost anything. Then hit the centre with {e5}.',
      watchOut: 'Do not wait too long with {e5}. Without it, White’s pawns slowly squeeze you.',
      next: '{Nc6} asks White what to do with the centre. When White pushes past it to d5, the knight goes to e7. Then move the other knight out of the way and push the f-pawn at the white king.',
    },
    line: `d4
      | Nf6 ~ Stops e4 for now and stays flexible.
      | c4 ~ Takes more of the centre.
      | g6 ~ Makes room for the bishop on g7.
      | Nc3 ~ Prepares e4.
      | Bg7 ~ The bishop looks at the centre from the corner.
      | e4 ~ Builds a big pawn centre.
      | d6 ~ Stops e5 and prepares a strike of its own.
      | Nf3 ~ Develops and guards d4 and e5.
      | O-O ~ The king is safe.
      | Be2 ~ Prepares to castle.
      | e5 ~ Finally challenges the centre.
      | O-O ~ The king is safe. The fight for the centre begins.`,
  },
  {
    id: 'nimzo-indian',
    name: 'Nimzo-Indian Defense',
    book: ['Nimzo-Indian Defense'],
    bot: 'black',
    group: 'After 1.d4',
    common: 1,
    about: 'Black pins your knight so you cannot play e4.',
    theirPlan: 'Control e4 and give you doubled pawns.',
    yourPlan: 'Develop with {e3} and {Bd3}, castle, and use the centre.',
    next: '{a3} asks the bishop on b4 what it wants: to take on c3, or to go back. {cxd5} opens the game for your own bishops. Then {Qe2} and a rook to d1.',
    line: `d4 | Nf6 | c4
      | e6 ~ Opens the bishop.
      | Nc3 ~ Prepares e4.
      | Bb4 ~ Pins the knight to the king, so e4 is stopped.
      | e3 ~ Opens the bishop and supports d4.
      | O-O ~ The king is safe.
      | Bd3 ~ Develops and looks at h7.
      | d5 ~ Takes a share of the centre.
      | Nf3 ~ Develops and prepares castling.
      | c5 ~ Adds pressure on d4.
      | O-O ~ The king is safe.`,
  },
  {
    id: 'gruenfeld',
    name: 'Grünfeld Defense',
    book: ['Grünfeld Defense'],
    bot: 'black',
    group: 'After 1.d4',
    common: 1,
    about: 'Black lets you build a huge centre, only to attack it.',
    theirPlan: 'Hit d4 with the g7 bishop, {c5} and the knight.',
    yourPlan: 'Take the centre and protect d4 with care.',
    next: 'Your centre is big, and Black attacks it with everything: {…Qa5} and {…Nc6} are next. {Qd2} and {Rc1} hold it together. Then {Be2} and castle.',
    line: `d4 | Nf6 | c4 | g6 | Nc3
      | d5 ~ Challenges the centre at once.
      | cxd5 ~ Takes the pawn.
      | Nxd5 ~ Wins it back with the knight.
      | e4 ~ Gains the centre and chases the knight.
      | Nxc3 ~ Trades before being chased.
      | bxc3 ~ Recaptures and strengthens d4.
      | Bg7 ~ Aims straight at d4.
      | Nf3 ~ Defends d4 and develops.
      | c5 ~ Attacks d4 again.
      | Be3 ~ Another defender for d4.`,
  },
  {
    id: 'dutch',
    name: 'Dutch Defense',
    book: ['Dutch Defense'],
    bot: 'black',
    group: 'After 1.d4',
    common: 2,
    about: 'Black grabs the e4 square with the f-pawn and plans a kingside attack.',
    theirPlan: 'Control e4 and attack your king.',
    yourPlan: '{Bg2}, castle, and play in the centre.',
    next: '{Nc3} and {(…d6 Nc3 …Qe8) Qc2} prepare the move you are working for: {(…d6 Nc3 …Qe8 Qc2 …Kh8) e4}. It opens the middle, and there Black is weaker, because the f-pawn has moved.',
    line: `d4
      | f5 ~ Controls e4, but loosens the king a little.
      | g3 ~ Prepares a bishop on the long diagonal.
      | Nf6 ~ Another guard for e4.
      | Bg2 ~ The bishop takes the long diagonal.
      | e6 ~ Opens the other bishop.
      | Nf3 ~ Develops and prepares castling.
      | Be7 ~ Gets ready to castle.
      | O-O ~ The king is safe.
      | O-O ~ The king is safe.
      | c4 ~ Takes space in the centre.`,
  },
  {
    id: 'benoni',
    name: 'Benoni Defense',
    book: ['Benoni Defense'],
    bot: 'black',
    group: 'After 1.d4',
    common: 1,
    about: 'A sharp fight: you get space, Black gets open lines.',
    theirPlan: 'Use the half-open e-file and the g7 bishop, and push queenside pawns.',
    yourPlan: 'Keep the d5 pawn strong and play for {e5}.',
    next: '{Be2} and castle. Then the knight goes to c4, by way of {Nd2}, and attacks the pawn on d6. The big plan is {e5}.',
    line: `d4 | Nf6 | c4
      | c5 ~ Attacks d4 from the side.
      | d5 ~ Gains space instead of trading.
      | e6 ~ Challenges the d5 pawn.
      | Nc3 ~ Supports d5.
      | exd5 ~ Gives the black rook the e-file later on.
      | cxd5 ~ Recaptures and keeps the space.
      | d6 ~ Stops the pawn from going further.
      | e4 ~ Builds a strong pawn duo.
      | g6 ~ Makes room for the bishop on g7.
      | Nf3 ~ Develops and prepares castling.`,
  },
  {
    id: 'englund',
    name: 'Englund Gambit',
    book: ['Englund Gambit'],
    bot: 'black',
    group: 'After 1.d4',
    common: 2,
    about: 'A trap that catches many beginners. If you know it, you are simply better.',
    theirPlan: 'Set a trap: a queen check on b4 that can end in checkmate.',
    yourPlan: 'Take the pawn, develop, and do not cling to it.',
    watchOut: 'Protecting the pawn with {Bf4} walks into {…Qb4+}: the queen attacks the king, b2 and the bishop at once. After {Bd2} and {…Qxb2} the natural {Bc3} even loses. {▸}',
    trap: '4.Bf4 Qb4+ 5.Bd2 Qxb2 6.Bc3 Bb4 7.Qd2 Bxc3 8.Qxc3 Qc1#',
    next: 'The black queen stands in the way of her own bishop, and you are ahead in development. {Nd5} is the threat: it attacks the queen and the pawn on c7. Then {Be3} and castle.',
    line: `d4
      | e5 ~ Gives away a pawn to set a trap.
      | dxe5 ~ Takes the free pawn.
      | Nc6 ~ Attacks the pawn on e5.
      | Nf3 ~ Defends it and develops.
      | Qe7 ~ Attacks e5 again and prepares the trap on b4.
      | Nc3 ~ Calmly develops and avoids the trap.
      | Nxe5 ~ Wins the pawn back.
      | e4 ~ Takes the centre. White is ahead in development.`,
  },

  // ------------------------------------------------------------------ The bot plays White ----
  {
    id: 'italian',
    name: 'Italian Game',
    book: ['Italian Game'],
    bot: 'white',
    group: 'You answer 1.e4 with e5',
    common: 3,
    about: 'The opening you will meet most often. White aims a bishop at f7.',
    theirPlan: 'Castle, build a centre with {c3} and {d4}, and attack f7.',
    yourPlan: 'Copy the healthy moves: knights, bishop, castle, then {d6}.',
    watchOut: 'Watch f7. A knight on g5 together with the c4 bishop is a real threat.',
    next: '{h6} keeps knights and bishops away from g5. {a6} gives your own bishop a hiding place on a7. Then {Be6} offers to trade the white bishop that looks at f7.',
    line: 'e4 | e5 | Nf3 | Nc6 | Bc4 | Bc5 | c3 | Nf6 | d3 | d6 | O-O | O-O',
  },
  {
    id: 'fried-liver',
    name: 'Knight Attack (Fried Liver)',
    book: ['Italian Game: Two Knights Defense, Knight Attack', 'Italian Game: Two Knights Defense, Fried Liver Attack'],
    bot: 'white',
    group: 'You answer 1.e4 with e5',
    common: 3,
    about: 'White jumps to g5 to attack f7 twice. Very common in beginner games.',
    theirPlan: 'Win the f7 pawn, or sacrifice a knight there to drag your king out.',
    yourPlan: 'Block with {d5}, give up a pawn, and chase the white pieces around.',
    watchOut: 'After {…exd5}, do not take back with the knight: {…Nxf7} starts a dangerous attack. {▸} White soon has the knight back, and your king stands in the middle of the board. Play {Na5} instead.',
    trap: '5...Nxd5 6.Nxf7 Kxf7 7.Qf3+ Ke6 8.Nc3 Be7 9.Bxd5+',
    next: 'The white knight has to move once more, and {…Ne5} is the usual way. Then {(…Ne5) Bc5} or {(…Ne5) Bd6} brings a piece out, and you castle. You are a pawn down, but White has hardly anything in the game.',
    own: {
      about: 'Jump to g5 on move four and attack f7 twice. Many beginners do not know the answer.',
      theirPlan: 'Block with {d5}, give up a pawn, and chase your pieces around.',
      yourPlan: 'If Black takes back on d5 with the knight, sacrifice yours: {Nxf7}, and {Qf3+} hunts the king. {▸} You soon have the knight back, and the black king stands in the middle of the board.',
      trap: '5...Nxd5 6.Nxf7 Kxf7 7.Qf3+ Ke6 8.Nc3 Be7 9.Bxd5+',
      watchOut: 'Against the best answer, {…Na5}, there is no quick win. You are a pawn up: bring your pieces home and castle.',
      next: 'Your knight is attacked, and {Ne5} is its best square. Then {(Ne5 …Bd6) d4} gives it support. Castle, bring the queenside pieces out, and you are simply a pawn ahead.',
    },
    line: `e4 | e5 | Nf3 | Nc6 | Bc4 | Nf6
      | Ng5 ~ Attacks f7 with both the knight and the bishop.
      | d5 ~ Blocks the bishop's path to f7.
      | exd5 ~ Takes and attacks the c6 knight.
      | Na5 ~ Moves the knight to safety and attacks the bishop.
      | Bb5+ ~ Escapes with check.
      | c6 ~ Blocks the check and attacks the bishop.
      | dxc6 ~ Takes the pawn.
      | bxc6 ~ Recaptures and hits the bishop again.
      | Be2 ~ The bishop retreats at last.
      | h6 ~ Chases the knight away from g5.
      | Nf3 ~ Back home. White has lost a lot of time.
      | e4 ~ Kicks the knight again. Black has active play for one pawn.`,
  },
  {
    id: 'wayward-queen',
    name: "Scholar's Mate attempt",
    book: ["King's Pawn Game: Wayward Queen Attack"],
    bot: 'white',
    group: 'You answer 1.e4 with e5',
    common: 3,
    about: 'White brings the queen out on move two and hopes for a four-move checkmate.',
    theirPlan: 'Checkmate on f7 with queen and bishop.',
    yourPlan: 'Defend calmly, then develop while attacking the queen.',
    watchOut: 'Never play {g6} at once: {…Qxe5+} would win your rook. {▸}',
    trap: '2...g6 3.Qxe5+ Qe7 4.Qxh8',
    next: '{O-O}, and {d6} opens the way for your last bishop. {Na5} goes after the bishop on c4. White has moved the queen twice and got nothing for it.',
    line: `e4 | e5
      | Qh5 ~ Attacks e5 and looks at f7. Too early for the queen, but tricky.
      | Nc6 ~ Defends e5 and develops.
      | Bc4 ~ Now White threatens checkmate on f7.
      | g6 ~ Blocks the queen from f7 and attacks her.
      | Qf3 ~ Threatens the same checkmate again.
      | Nf6 ~ Blocks the queen and develops.
      | Ne2 ~ White has to develop around the misplaced queen.
      | Bg7 ~ Gets ready to castle. Black is already comfortable.`,
  },
  {
    id: 'ruy-lopez',
    name: 'Ruy Lopez',
    book: ['Ruy Lopez'],
    bot: 'white',
    group: 'You answer 1.e4 with e5',
    common: 2,
    about: 'White attacks the knight that defends your e5 pawn.',
    theirPlan: 'Slowly build pressure on e5 and in the centre.',
    yourPlan: 'Chase the bishop with {a6} and {b5}, then castle.',
    next: '{Na5} attacks the strong bishop on b3. When it goes back, push the c-pawn two squares, and you have room on the queenside. After {…d4}, {Bg4} pins the knight that helps to hold that pawn.',
    own: {
      about: 'Put pressure on the knight that protects e5. World champions have played it for more than a century.',
      theirPlan: 'Chase your bishop with {a6} and {b5}, then castle.',
      yourPlan: 'Castle early, protect e4 with {Re1}, then build the centre with {c3} and {d4}.',
      watchOut: 'After {…a6}, taking the knight and then the pawn on e5 wins nothing: {…Qd4} attacks your knight and e4 at once. {▸}',
      trap: '4.Bxc6 dxc6 5.Nxe5 Qd4 6.Nf3 Qxe4+',
      next: 'First {h3}, so that no bishop comes to g4. Then {d4}: that is the centre you have prepared with c3. The knight on b1 goes to d2 afterwards, and on towards the king.',
    },
    line: `e4 | e5 | Nf3 | Nc6
      | Bb5 ~ Attacks the knight that protects e5.
      | a6 ~ Asks the bishop what it wants to do.
      | Ba4 ~ Steps back but keeps the pressure.
      | Nf6 ~ Develops and attacks e4.
      | O-O ~ The king is safe. The e4 pawn can wait.
      | Be7 ~ Gets ready to castle.
      | Re1 ~ Protects e4 with the rook.
      | b5 ~ Chases the bishop so e5 is safe.
      | Bb3 ~ The bishop now looks at f7.
      | d6 ~ Protects e5 and opens the other bishop.
      | c3 ~ Prepares d4 and gives the bishop a way back.
      | O-O ~ The king is safe.`,
  },
  {
    id: 'scotch',
    name: 'Scotch Game',
    book: ['Scotch Game'],
    bot: 'white',
    group: 'You answer 1.e4 with e5',
    common: 2,
    about: 'White opens the centre on move three.',
    theirPlan: 'Get open lines and quick development.',
    yourPlan: 'Attack e4 with {Nf6} and {Bb4}, then strike with {d5}.',
    next: '{c6} makes d5 solid. If White pins your knight with {…Bg5}, {(…Bg5 c6 …Qf3) Be7} ends that. Then {(…Bg5 c6 …Qf3 Be7 …Rae1) Rb8} puts a rook on the half-open b-file. All your pieces have work to do.',
    own: {
      about: 'Open the centre on move three, and get your pieces out along open lines.',
      theirPlan: 'Attack e4 with {Nf6} and {Bb4}, then strike with {d5}.',
      yourPlan: 'Take back on d4 with the knight, protect e4, and castle early.',
      watchOut: 'If Black trades knights with {…Nxd4}, take back with {Qxd4}. No knight is left on c6 to chase her away.',
      trap: '4...Nxd4 5.Qxd4',
      next: '{Bg5} pins the knight on f6 to the queen, and {Qf3} attacks it once more. If you want to keep the black bishop off g4, start with {h3}.',
    },
    line: `e4 | e5 | Nf3 | Nc6
      | d4 ~ Opens the centre right away.
      | exd4 ~ Takes, because the pawn was under attack.
      | Nxd4 ~ Recaptures with a strong central knight.
      | Nf6 ~ Develops and attacks e4.
      | Nc3 ~ Protects e4.
      | Bb4 ~ Pins the defender, so e4 is attacked again.
      | Nxc6 ~ Trades before protecting e4.
      | bxc6 ~ Recaptures towards the centre.
      | Bd3 ~ Protects e4 and prepares castling.
      | d5 ~ Challenges the centre and frees the bishop.
      | exd5 ~ Trades the centre pawn.
      | cxd5 ~ Recaptures and keeps a central pawn.
      | O-O ~ The king is safe.
      | O-O ~ The king is safe.`,
  },
  {
    id: 'vienna',
    name: 'Vienna Game',
    book: ['Vienna Game', 'Vienna Gambit'],
    bot: 'white',
    group: 'You answer 1.e4 with e5',
    common: 2,
    about: 'White delays the king knight so the f-pawn can attack.',
    theirPlan: 'Push {f4} and attack down the f-file.',
    yourPlan: 'Answer {…f4} with {d5}, hitting back in the centre.',
    watchOut: 'After {…f4}, taking the pawn lets White push {…e5} and chase your knight home. {▸} Play {d5} instead.',
    trap: '3...exf4 4.e5 Ng8',
    next: '{f5} holds the knight on e4. If White takes that pawn in passing, take back with the bishop. {c5} attacks the white centre from the other side.',
    own: {
      about: 'Protect e4 with the queen’s knight first, so that the f-pawn can attack.',
      theirPlan: 'Hit back in the centre with {d5}.',
      yourPlan: 'Push {f4}, open the f-file for your rook, then {Nf3}, {d4} and castle.',
      watchOut: 'If Black takes on f4, push {e5}. The knight has to go home, and you own the centre. {▸}',
      trap: '3...exf4 4.e5 Ng8',
      next: '{Bd3} attacks the knight on e4, and you can castle next. Then your rook stands on the half-open f-file.',
    },
    line: `e4 | e5
      | Nc3 ~ Protects e4 and keeps f4 possible.
      | Nf6 ~ Develops and attacks e4.
      | f4 ~ Attacks e5 with the f-pawn.
      | d5 ~ The key answer: strike back in the centre.
      | fxe5 ~ Takes the pawn and attacks the knight.
      | Nxe4 ~ The knight jumps to a strong square.
      | Nf3 ~ Develops and prevents a queen check on h4.
      | Be7 ~ Gets ready to castle.
      | d4 ~ Supports e5 and opens the bishop.
      | O-O ~ The king is safe.`,
  },
  {
    id: 'kings-gambit',
    name: "King's Gambit",
    book: ["King's Gambit", "King's Gambit Accepted", "King's Gambit Declined"],
    bot: 'white',
    group: 'You answer 1.e4 with e5',
    common: 2,
    about: 'White gives a pawn on move two to attack your king.',
    theirPlan: 'Open the f-file and attack f7.',
    yourPlan: 'Take the pawn, then give it back with {d5} for easy development.',
    next: 'The black pawn on f4 is an extra one. {O-O}, and {Be6} supports the knight on d5. Do not cling to the pawn: with one more, every fair trade is good for you.',
    line: `e4 | e5
      | f4 ~ Offers a pawn to pull e5 out of the centre.
      | exf4 ~ Takes the pawn.
      | Nf3 ~ Develops and stops a queen check on h4.
      | d5 ~ Gives a pawn back to free the pieces.
      | exd5 ~ Takes the pawn.
      | Nf6 ~ Develops and attacks d5.
      | Bc4 ~ Protects the pawn on d5.
      | Nxd5 ~ Wins the pawn back.
      | O-O ~ The king is safe, and the rook stands on the f-file.
      | Be7 ~ Gets ready to castle.`,
  },
  {
    id: 'four-knights',
    name: 'Four Knights Game',
    book: ['Four Knights Game'],
    bot: 'white',
    group: 'You answer 1.e4 with e5',
    common: 2,
    about: 'All four knights come out. Calm and symmetrical.',
    theirPlan: 'Develop simply and wait for a mistake.',
    yourPlan: 'Mirror the good moves and castle.',
    next: 'If White pins your knight with {…Bg5}, take on c3 first: {(…Bg5) Bxc3}. Otherwise the white knight jumps to d5. After that {(…Bg5 Bxc3 …bxc3) h6} asks the bishop to leave.',
    own: {
      about: 'All four knights come out. Calm, sound, and hard to go wrong with.',
      theirPlan: 'Mirror your moves and castle.',
      yourPlan: '{Bb5}, castle, then {d3} and bring the other bishop out.',
      next: '{Bg5} pins the knight on f6, and {(Bg5) Nd5} is the threat that follows. Or go round the other way: {Ne2}, and from there to g3, close to the black king.',
    },
    line: `e4 | e5 | Nf3 | Nc6
      | Nc3 ~ Protects e4 and develops.
      | Nf6 ~ Develops the fourth knight.
      | Bb5 ~ Attacks the knight that protects e5.
      | Bb4 ~ Does the same thing back.
      | O-O ~ The king is safe.
      | O-O ~ The king is safe.
      | d3 ~ Protects e4 and opens the bishop.
      | d6 ~ Protects e5 and opens the bishop.`,
  },
  {
    id: 'danish',
    name: 'Danish Gambit',
    book: ['Danish Gambit', 'Danish Gambit Accepted', 'Danish Gambit Declined'],
    bot: 'white',
    group: 'You answer 1.e4 with e5',
    common: 1,
    about: 'White offers one, two, even three pawns for fast development.',
    theirPlan: 'Get both bishops pointed at your king.',
    yourPlan: 'Do not be greedy. Strike with {d5} and develop.',
    next: 'White wants to castle, and then the knight on c3 really attacks your queen. This is the way to stop it: {Bxf3 …Bxf3 Qc4}. From c4 the queen looks at f1, so White cannot castle.',
    line: `e4 | e5
      | d4 ~ Opens the centre at once.
      | exd4 ~ Takes the pawn.
      | c3 ~ Offers another pawn to develop faster.
      | d5 ~ The calm answer: open the centre instead of grabbing more.
      | exd5 ~ Takes the pawn.
      | Qxd5 ~ Recaptures. No white knight can chase the queen yet.
      | cxd4 ~ Wins the pawn back.
      | Nc6 ~ Develops and attacks d4.
      | Nf3 ~ Protects d4.
      | Bg4 ~ Pins the knight that protects d4.
      | Be2 ~ Breaks the pin.
      | Bb4+ ~ Develops with check.
      | Nc3 ~ Blocks the check. As soon as White has castled, this knight attacks the queen.`,
  },
  {
    id: 'open-sicilian',
    name: 'Open Sicilian',
    book: ['Sicilian Defense: Najdorf Variation', 'Sicilian Defense: Classical Variation', 'Sicilian Defense: Scheveningen Variation', 'Sicilian Defense: Dragon Variation'],
    bot: 'white',
    group: 'You answer 1.e4 with something else',
    common: 3,
    about: "The main test of your Sicilian. White opens the centre with d4.",
    theirPlan: 'Develop fast and attack your king.',
    yourPlan: 'Trade the c-pawn for the d-pawn and use the c-file.',
    next: '{Be6} watches d5, the square White wants for a knight. Then {Nbd7}, and a rook on the half-open c-file. The move to dream of is {(…Be3 Be6 …Qd2 Nbd7 …f3 Nb6 …Rfd1) d5}, but count first: as long as White can take there more often than you, it only loses a pawn.',
    line: 'e4 | c5 | Nf3 | d6 | d4 | cxd4 | Nxd4 | Nf6 | Nc3 | a6 | Be2 | e5 | Nb3 | Be7 | O-O | O-O ~ The king is safe and the rook joins the game.',
  },
  {
    id: 'alapin',
    name: 'Sicilian: Alapin',
    book: ['Sicilian Defense: Alapin Variation'],
    bot: 'white',
    group: 'You answer 1.e4 with something else',
    common: 2,
    about: 'White prepares d4 with c3 to keep a pawn centre.',
    theirPlan: 'Build a pawn centre with {c3} and {d4}.',
    yourPlan: 'Attack e4 with {Nf6} before the centre is ready.',
    next: 'Look after the knight on d5 first. If White attacks it with {…Bc4}, {(…Bc4) Nb6} hits back at the bishop. If it is {…Nc3}, trade: {(…Nc3) Nxc3}. When nothing is attacked, {Bg4} pins the knight that protects e5 and d4.',
    own: {
      about: 'A simple way to meet the Sicilian: a pawn centre, and very little to learn by heart.',
      theirPlan: 'Attack e4 with {Nf6} before your centre stands.',
      yourPlan: 'Play {c3} and {d4}, take back with {cxd4}, and develop behind your centre.',
      next: '{Bc4} attacks the knight on d5. After {(Bc4) …Nb6} the bishop goes on: {(Bc4 …Nb6) Bb5} pins the other knight. Then castle, and your centre still stands.',
    },
    line: `e4 | c5
      | c3 ~ Prepares d4, but takes c3 from the knight.
      | Nf6 ~ Attacks e4, which no knight can protect.
      | e5 ~ Chases the knight.
      | Nd5 ~ Safe here, since no white knight can attack it.
      | d4 ~ Builds the centre.
      | cxd4 ~ Trades a pawn.
      | Nf3 ~ Develops before taking back.
      | Nc6 ~ Develops, attacks e5 and protects d4.
      | cxd4 ~ Recaptures and keeps the centre.
      | d6 ~ Attacks the e5 pawn.`,
  },
  {
    id: 'smith-morra',
    name: 'Sicilian: Smith-Morra Gambit',
    book: ['Sicilian Defense: Smith-Morra Gambit', 'Sicilian Defense: Smith-Morra Gambit Accepted', 'Sicilian Defense: Smith-Morra Gambit Declined'],
    bot: 'white',
    group: 'You answer 1.e4 with something else',
    common: 2,
    about: 'White gives a pawn for open lines and quick attacks.',
    theirPlan: 'Put rooks on the open c-file and the half-open d-file, and attack.',
    yourPlan: 'Take the pawn, then develop carefully and castle.',
    watchOut: 'The white rooks come to the c- and d-files, where your queen can get trapped. Give her a safe square early.',
    next: '{O-O} comes next. White will play {…Rd1}, opposite your queen: answer with {e5}, which stops the white pawn from coming. You are a pawn ahead, so every fair trade helps you.',
    line: `e4 | c5
      | d4 ~ Opens the centre at once.
      | cxd4 ~ Takes the pawn.
      | c3 ~ Offers a second pawn.
      | dxc3 ~ Accepts the gambit.
      | Nxc3 ~ Recaptures with a developed knight.
      | Nc6 ~ Develops and watches the centre.
      | Nf3 ~ Develops and prepares castling.
      | d6 ~ Stops e5.
      | Bc4 ~ Aims at f7.
      | e6 ~ Blocks the bishop's path.
      | O-O ~ The king is safe.
      | Nf6 ~ Develops.
      | Qe2 ~ Makes room for a rook on d1.
      | Be7 ~ Gets ready to castle.`,
  },
  {
    id: 'french-advance',
    name: 'French: Advance',
    book: ['French Defense: Advance Variation'],
    bot: 'white',
    group: 'You answer 1.e4 with something else',
    common: 3,
    about: 'White pushes past your pawn and grabs space.',
    theirPlan: 'Cramp you and attack on the kingside.',
    yourPlan: 'Attack the d4 pawn with {c5}, {Nc6} and {Qb6}.',
    next: 'Two knights and the queen attack d4. If White forgets about it, take it. If not, {Bd7} and {Be7} finish your development.',
    line: 'e4 | e6 | d4 | d5 | e5 | c5 | c3 | Nc6 | Nf3 | Qb6 | a3 | Nh6 | b4 | cxd4 | cxd4 | Nf5',
  },
  {
    id: 'french-exchange',
    name: 'French: Exchange',
    book: ['French Defense: Exchange Variation'],
    bot: 'white',
    group: 'You answer 1.e4 with something else',
    common: 3,
    about: 'White trades pawns early. The position is equal and open.',
    theirPlan: 'Keep it simple.',
    yourPlan: 'Your blocked bishop is free now. Develop and castle.',
    next: '{Bg4} pins the knight on f3, {c6} makes d5 solid, and {Re8} takes the only open file. The game is even, and you have a good place for every piece.',
    line: `e4 | e6 | d4 | d5
      | exd5 ~ Trades the centre pawns.
      | exd5 ~ Recaptures and frees the light-squared bishop.
      | Nf3 ~ Develops.
      | Nf6 ~ Develops.
      | Bd3 ~ Develops and looks at h7.
      | Bd6 ~ Develops and looks at h2.
      | O-O ~ The king is safe.
      | O-O ~ The king is safe.`,
  },
  {
    id: 'caro-advance',
    name: 'Caro-Kann: Advance',
    book: ['Caro-Kann Defense: Advance Variation'],
    bot: 'white',
    group: 'You answer 1.e4 with something else',
    common: 3,
    about: 'White gains space, and your bishop gets out in time.',
    theirPlan: 'Use the space to attack your bishop and king.',
    yourPlan: 'Play {Bf5}, {e6} and {c5}. Your position is hard to break.',
    next: 'Take now, before White does: {cxd4 …Nxd4 Ne7}. The other knight comes to c6, and your bishop on f5 stays outside the pawns.',
    line: 'e4 | c6 | d4 | d5 | e5 | Bf5 | Nf3 | e6 | Be2 | c5 | Be3',
  },
  {
    id: 'caro-exchange',
    name: 'Caro-Kann: Exchange',
    book: ['Caro-Kann Defense: Exchange Variation'],
    bot: 'white',
    group: 'You answer 1.e4 with something else',
    common: 2,
    about: 'White trades on d5 and develops the bishop to d3.',
    theirPlan: 'Develop comfortably and attack your king.',
    yourPlan: 'Develop with tempo and pin or trade the light-squared bishop.',
    next: '{e6}, and the bishop goes to d6, where it trades off White’s best one. Then castle. If White attacks your bishop with {…h3}, {Bh5} keeps it in the game.',
    line: `e4 | c6 | d4 | d5
      | exd5 ~ Trades the centre pawns.
      | cxd5 ~ Recaptures with the side pawn. Good for the centre.
      | Bd3 ~ Takes f5 away from the bishop.
      | Nc6 ~ Develops and attacks d4.
      | c3 ~ Protects d4.
      | Nf6 ~ Develops.
      | Bf4 ~ Develops to an open diagonal.
      | Bg4 ~ Develops and attacks the queen.
      | Qb3 ~ Steps away and attacks b7 and d5.
      | Qd7 ~ Protects both pawns at once.`,
  },
  {
    id: 'london',
    name: 'London System',
    book: ["Queen's Pawn Game: London System", "Queen's Pawn Game: Accelerated London System", 'Indian Defense: London System'],
    bot: 'white',
    group: 'White starts with 1.d4',
    common: 3,
    about: 'White plays the same setup against everything. You will see it a lot.',
    theirPlan: 'Build a pawn triangle, then attack with {Ne5} and {Bd3}.',
    yourPlan: 'Hit d4 with {c5}, develop, and trade the f4 bishop with {Bd6}.',
    next: '{b6} lets your last bishop out: it goes to b7. Then a rook comes to e8, and you strike: {(…Bd3 b6 …O-O Bb7 …Qe2 Re8 …Rad1) Bxg3 …hxg3 e5} frees your whole game.',
    own: {
      about: 'The same setup against almost everything Black plays. Little to remember.',
      theirPlan: 'Hit d4 with {c5}, and trade off your bishop with {Bd6}.',
      yourPlan: 'The same moves every time: {Bf4}, {e3}, {c3}, {Nd2}, {Ngf3} and {Bd3}, then castle. After that a knight jumps in with {Ne5}.',
      watchOut: 'Your bishop has left c1, so nothing guards b2. If Black attacks it with {…Qb6}, protect it with {Qb3}.',
      trap: '4...Qb6 5.Qb3',
      next: '{Bd3} and castle. Then {Ne5}: the knight stands in the middle of the board, and all your pieces look at the black king.',
    },
    line: `d4 | d5
      | Bf4 ~ Brings the bishop out before the pawns lock it in.
      | Nf6 ~ Develops.
      | e3 ~ Supports d4 and opens the other bishop.
      | c5 ~ Attacks d4 straight away.
      | c3 ~ Protects d4. The pawn triangle is complete.
      | Nc6 ~ Adds pressure on d4.
      | Nd2 ~ Develops and supports the centre.
      | e6 ~ Opens the bishop.
      | Ngf3 ~ Develops and looks at e5.
      | Bd6 ~ Offers to trade White's best bishop.
      | Bg3 ~ Keeps the bishop.
      | O-O ~ The king is safe.`,
  },
  {
    id: 'queens-gambit',
    name: "Queen's Gambit",
    book: ["Queen's Gambit", "Queen's Gambit Declined", "Queen's Gambit Accepted", 'Slav Defense'],
    bot: 'white',
    group: 'White starts with 1.d4',
    common: 3,
    about: 'White offers the c-pawn to win the centre. It is not a real sacrifice.',
    theirPlan: 'Remove your d5 pawn and take over the centre.',
    yourPlan: 'Protect d5 with {e6}, develop and castle.',
    watchOut: 'If you ever take on c4, do not try to keep the pawn with {b5}: {…a4} breaks it up, and it can cost you a piece. {▸}',
    trap: '2...dxc4 3.e3 b5 4.a4 c6 5.axb5 cxb5 6.Qf3 Nc6 7.Qxc6+',
    next: '{c6} makes d5 rock solid. When White has played {…Bd3}, take with {dxc4}: that bishop then has to move twice. After that {c5} opens the centre.',
    line: 'd4 | d5 | c4 | e6 | Nc3 | Nf6 | Bg5 | Be7 | e3 | O-O | Nf3 | Nbd7',
  },
  {
    id: 'catalan',
    name: 'Catalan Opening',
    book: ['Catalan Opening'],
    bot: 'white',
    group: 'White starts with 1.d4',
    common: 1,
    about: "A Queen's Gambit with White's bishop on g2.",
    theirPlan: 'Press on d5 and b7 along the long diagonal.',
    yourPlan: 'Castle, take with {dxc4} and gain time while White wins the pawn back.',
    next: 'White takes back with {…Qxc4}. Then {(…Qxc4) b5} attacks the queen, and your bishop goes to b7, opposite the white one. If White stops that with {…a4}, go {(…a4) Bd7}, and from there to c6.',
    line: `d4 | Nf6 | c4 | e6
      | g3 ~ Prepares a bishop on the long diagonal.
      | d5 ~ Takes a share of the centre.
      | Bg2 ~ Points at d5, and at b7 behind it.
      | Be7 ~ Gets ready to castle.
      | Nf3 ~ Develops and prepares castling.
      | O-O ~ The king is safe.
      | O-O ~ The king is safe.
      | dxc4 ~ Takes the pawn to gain time.
      | Qc2 ~ Goes to win the pawn back.
      | a6 ~ Prepares b5.`,
  },
  {
    id: 'english',
    name: 'English Opening',
    book: ['English Opening'],
    bot: 'white',
    group: 'White starts with something else',
    common: 2,
    about: 'White starts from the side with the c-pawn.',
    theirPlan: 'Control d5 with pawn, knight and the g2 bishop.',
    yourPlan: 'Take the centre with {e5} and {d5}, and develop.',
    next: '{O-O} and {Be6}, and all your pieces stand well behind the pawn on e5. {a5} stops White from gaining room with {…b4}.',
    line: `c4 ~ Controls d5 from the side.
      | e5 ~ Takes the centre White left open.
      | Nc3 ~ Controls d5 again.
      | Nf6 ~ Develops and fights for d5.
      | Nf3 ~ Attacks e5.
      | Nc6 ~ Defends e5.
      | g3 ~ Prepares the bishop for the long diagonal.
      | d5 ~ Opens the centre while White is still setting up.
      | cxd5 ~ Takes the pawn.
      | Nxd5 ~ Recaptures.
      | Bg2 ~ The bishop takes the long diagonal. As soon as the knight on f3 moves, it attacks d5.
      | Nb6 ~ Steps out of that line in good time.
      | O-O ~ The king is safe.
      | Be7 ~ Gets ready to castle.`,
  },
  {
    id: 'reti',
    name: 'Réti Opening',
    book: ['Réti Opening'],
    bot: 'white',
    group: 'White starts with something else',
    common: 1,
    about: 'White holds the centre pawns back and attacks yours with pieces.',
    theirPlan: 'Undermine d5 with {c4} and {Bg2}.',
    yourPlan: 'Hold d5 firmly, develop and castle.',
    next: '{c5} and {Nc6} take your share of the centre. If White answers slowly with {…b3}, {d4} gains room and shuts in the white pieces.',
    line: `Nf3 ~ Develops and stops e5.
      | d5 ~ Takes the centre.
      | c4 ~ Attacks d5 from the side.
      | e6 ~ Protects d5.
      | g3 ~ Prepares the bishop for the long diagonal.
      | Nf6 ~ Develops and protects d5.
      | Bg2 ~ Gets ready to castle. As soon as the knight on f3 moves, the bishop looks at d5.
      | Be7 ~ Gets ready to castle.
      | O-O ~ The king is safe.
      | O-O ~ The king is safe.`,
  },
];

const notes = new Map<string, string>();

export const LESSONS: Lesson[] = drafts.flatMap(({ line, own, ...lesson }): Lesson[] => {
  const moves: string[] = [];
  for (const entry of line.split('|')) {
    const [move, note] = entry.split('~').map((part) => part.trim());
    moves.push(move!);
    if (note) notes.set(moves.join(' '), note);
  }
  if (!own) return [{ ...lesson, moves }];
  const { watchOut: _, trap: __, ...same } = lesson;
  const mine: Lesson = { ...same, group: AS_WHITE, ...own, id: `play-${lesson.id}`, bot: lesson.bot === 'white' ? 'black' : 'white', moves };
  return [{ ...lesson, moves }, mine];
});

export const lessonById = (id: string) => LESSONS.find((lesson) => lesson.id === id);

/** What the last of these moves does, when a lesson explains it. */
export const noteFor = (moves: readonly string[]) => notes.get(moves.join(' '));
