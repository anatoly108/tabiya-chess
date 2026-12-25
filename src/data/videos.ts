// Videos by good teachers, picked for players below 1000, each with a place in the app to practise
// what it is about. They open on YouTube: nothing is loaded from there before the user clicks.

export type Video = {
  /** The id on YouTube, of the video or of the whole series. */
  id: string;
  title: string;
  by: string;
  /** How long it is, or null for a series. */
  minutes: number | null;
  about: string;
  /** Where to practise it here. */
  then: { to: string; name: string }[];
};
export type VideoGroup = { name: string; about: string; videos: Video[] };

export const urlOf = ({ id, minutes }: Video) => `https://www.youtube.com/${minutes === null ? 'playlist?list=' : 'watch?v='}${id}`;

export const VIDEO_GROUPS: VideoGroup[] = [
  {
    name: 'Fewer mistakes',
    about: 'What decides most games below 1000.',
    videos: [
      {
        id: '7vt5Lt5VUH4', title: 'The Secret to Stop Blundering Your Pieces', by: 'Anna Cramling', minutes: 17,
        about: 'One routine to go through before every move, shown in games against players rated 500.',
        then: [{ to: '/practice/see/safe', name: 'Is it safe there?' }, { to: '/practice/see/danger', name: 'What is in danger?' }],
      },
      {
        id: 'Ao9iOeK_jvU', title: 'Chess Fundamentals: Undefended Pieces', by: 'John Bartholomew', minutes: 55,
        about: 'How to look for pieces without protection, theirs and yours, on every single move.',
        then: [{ to: '/practice/see/free', name: 'What can I take?' }, { to: '/practice/hangingPiece', name: 'Free pieces' }],
      },
      {
        id: 'ScY7qXkmTwA', title: 'Chess Steps, 600 to 1000', by: 'GothamChess', minutes: 77,
        about: 'Five games against players rated 617 to 995, with every decision explained.',
        then: [{ to: '/you', name: 'Your chess' }],
      },
      {
        id: 'aavP_NnrXS8', title: '10 Chess Tips Every Beginner Should Know', by: 'BotezLive', minutes: 9,
        about: 'Andrea Botez goes through ten rules, from bringing the pieces out to using the king at the end.',
        then: [{ to: '/', name: 'Try them in a game' }],
      },
    ],
  },
  {
    name: 'Tactics and checkmates',
    about: 'The pictures to have in your head.',
    videos: [
      {
        id: 'MbMslp2WcI0', title: 'The Chess Tactics Guide for Beginners', by: 'Chess Vibes', minutes: 7,
        about: 'The three tricks that come up the most: forks, pins and skewers. The best one to start with.',
        then: [{ to: '/practice/fork', name: 'Fork' }, { to: '/practice/pin', name: 'Pin' }, { to: '/practice/skewer', name: 'Skewer' }],
      },
      {
        id: 'W1gWHIpQNVU', title: 'All the Chess Tactics You Need to Know', by: 'Chess.com', minutes: 16,
        about: 'Every kind of trick with a short example, from the hanging piece to the windmill.',
        then: [{ to: '/practice/discoveredAttack', name: 'Discovered attack' }, { to: '/practice/trappedPiece', name: 'Trapped piece' }],
      },
      {
        id: 'iBZLU1FXhcI', title: '6 Checkmate Patterns You Must Know', by: 'GothamChess', minutes: 22,
        about: 'Rooks together, the queen next to the king, and the smothered mate at the end.',
        then: [{ to: '/learn/mates', name: 'Checkmates to know by sight' }],
      },
      {
        id: 'cY9zitJFglc', title: 'How to Punish Early Queen Attacks', by: 'GothamChess', minutes: 30,
        about: 'What to do when their queen comes out early and looks at f7. No more checkmate in four.',
        then: [{ to: '/learn/mates/scholarsMate', name: 'The f7 square' }, { to: '/', name: 'Play against it' }],
      },
    ],
  },
  {
    name: 'Openings and endgames',
    about: 'A good start, and a won game that stays won.',
    videos: [
      {
        id: 'qFgl26E1BlQ', title: '5 Must-Know Openings for Every Beginner', by: 'Anna Cramling', minutes: 27,
        about: 'The Italian, the Sicilian, the Slav, the Caro-Kann and the London, a few minutes each.',
        then: [{ to: '/', name: 'Learn one against the bot' }],
      },
      {
        id: 'PLBRObSmbZluTpMdP-rUL3bQ5GA8v4dMbT', title: 'Gotham Chess Openings', by: 'GothamChess', minutes: null,
        about: 'One opening in every video. Watch the one you are learning here.',
        then: [{ to: '/', name: 'Learn one against the bot' }],
      },
      {
        id: '1cBb010-yo4', title: 'How to Checkmate With a King and a Queen', by: 'Chess Vibes', minutes: 5,
        about: 'Step by step, in a way that works every time.',
        then: [{ to: '/learn/endgames/queen', name: 'The queen' }],
      },
      {
        id: 'Qp_rB1fN3Gs', title: '5 Chess Endgames You Must Know', by: 'Anna Cramling', minutes: 26,
        about: 'Kings and pawns: the box, the opposition, and pawns that break through.',
        then: [{ to: '/learn/endgames/pawn', name: 'King and pawn' }, { to: '/learn/endgames/hold', name: 'Against the pawn' }],
      },
    ],
  },
  {
    name: 'Great games, and people thinking aloud',
    about: 'For an evening on the sofa.',
    videos: [
      {
        id: 'LzmSy2N5GaQ', title: '5 Chess Games You Must Know', by: 'GothamChess', minutes: 36,
        about: 'Morphy, Kasparov, the Immortal Game and the Evergreen Game. Then sit in the winner’s chair yourself.',
        then: [{ to: '/learn/games/immortal', name: 'The Immortal Game' }, { to: '/learn/games/evergreen', name: 'The Evergreen Game' }],
      },
      {
        id: 'PLUjxDD7HNNThftJtE0OIRFRMMFf6AV_69', title: 'Building Chess Habits', by: 'chessbrah', minutes: null,
        about: 'From the very bottom to the top with a handful of simple rules, and nothing clever.',
        then: [{ to: '/you', name: 'Your chess' }],
      },
      {
        id: 'PLT1F2nOxLHOfQ-eoJTpyvKkQFwYewDduj', title: 'Beginner to Master Speedrun', by: 'Daniel Naroditsky', minutes: null,
        about: 'A grandmaster starts among beginners and explains every thought on the way up, slowly and clearly.',
        then: [{ to: '/review', name: 'Go through a game of yours' }],
      },
      {
        id: 'PLBRObSmbZluRiGDWMKtOTJiLy3q0zIfd7', title: 'Guess the Elo', by: 'GothamChess', minutes: null,
        about: 'Games sent in by viewers. How strong are these two? Funny, and you learn what a mistake looks like.',
        then: [{ to: '/practice/today', name: 'Today’s ten' }],
      },
    ],
  },
];

export const VIDEOS: Video[] = VIDEO_GROUPS.flatMap(({ videos }) => videos);
export const videoById = (id: string): Video => VIDEOS.find((video) => video.id === id)!;
/** "17 minutes", or that there is more than one. */
export const lengthOf = ({ minutes }: Video) => (minutes === null ? 'a series' : `${minutes} minutes`);
