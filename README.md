# Tabiya

A chess training app that runs on your own computer. Choose the opening your opponent plays, learn
the replies, play the game out against Stockfish, and turn the mistakes in your own games into
practice.

(A *tabiya* is the position where the known opening moves end and the real game begins.)

## Start

Needs [Node.js](https://nodejs.org) 25 or newer.

```sh
npm install
npm start
```

The app opens at <http://127.0.0.1:4640>. Another port: `PORT=5000 npm start`. If Tabiya is running
already, `npm start` only opens it, and lets it begin again first when its files have changed.

**Always there.** Settings, *Keep Tabiya running* hands it to macOS, which starts it when you log in
and again whenever it stops. The page then always opens, in any network or none. For an icon in the
Dock, use *Add to Dock* in Safari or install the page in Chrome; it stays the same page.

**Without the internet** you can play, analyse, review and practise as always. Only the coach, new
games from chess.com, tournaments and videos need it.

## What it does

- **Play.** Pick a side, one or more openings for the bot, its strength (300 to full Stockfish),
  its style and a clock. *Show me* explains each move of the line, *Test me* asks for it from
  memory, *Just play* leaves you alone. Move by clicking or dragging. Blunder alarm, hints, a
  take back, premoves.
- **Words that show themselves.** Point at a move, a piece or a square in any text and the board
  shows it. *Play it* plays a whole line, one move a second, with a count of what has been won.
- **Look.** Six ways to see a position, during a game, in a review and after an exercise: every
  check and capture, what they threaten, pieces that are not protected, who controls which squares,
  what the last move changed, and how safe the kings are. Point at any piece or square to read
  what it does; a click keeps it there. Where pieces can be traded, the trade plays itself. After a
  checkmate, *Why is it checkmate?* shows it on the board.
- **Parallel games.** Copy the position at any point and try something else, against the bot or
  moving both sides. The original waits, unchanged. Make as many as you like.
- **Games that wait for you.** *New game* starts another one at any time. The game you leave is
  kept with its parallel games, moves and clocks; *Your games* takes you back to it.
- **Your chess.com games.** Give your username once. Every finished game comes in, and new ones
  follow by themselves when you come back to the app. chess.com hands out the same list for up to
  half an hour: when a game is not in it yet, Tabiya says from when the list is, and looks again.
  No password: chess.com publishes finished games.
- **Rematch.** Pick someone you played on chess.com. Tabiya goes through their recent games, tells
  you how they play and what they get wrong, and plays on as they do: their openings, their level,
  their habits. The moves come from [Maia-3](https://github.com/CSSLab/maia3), a network that
  learned from millions of games by people. *Play on* in a review does the same from any position.
- **The opening of each game.** Every review names it in full and says how to play against it: the
  ideas of both sides, the best answer where it began, and the coach for everything else.
- **All openings.** Learn, *Openings*. First every opening from your own games, with White and with
  Black, the most frequent on top; then those with a lesson, and a book with three thousand names.
  Search for a name, or type the first moves. Point at an opening, or tap it on a phone: it plays
  itself once and stands where it ends, until you point at it again or press *Replay*. Its page has a
  reason for every move, the ideas of both sides, what it branches into and your games with it.
- **Review.** Open any of your games, paste a PGN anywhere in the app (Cmd+V), or drop files.
  Stockfish finds missed checkmates, blunders and missed chances. You get to find the better move
  before you see it. At the end stand the pictures to take with you and the one question that would
  have helped most. A quick look comes first, then a longer one in the background (Settings,
  Analysis).
- **Choices.** In a review and in every famous game: the moves people play in this position, as
  arrows on the board. The thicker the arrow, the more people play it; green is good, red is bad.
  Drag the slider to see the board as a 1000, an 1800 or a 2200 sees it. People come from Maia,
  the verdicts from Stockfish, which looks further than in a review and as far as you like.
- **Your chess.** What your own games say about you: which kind of mistake costs you the most, with
  the moments to look at and the question to ask before a move; whether it gets better; what players
  of the next level do differently; when in a game it goes wrong, and whether that is haste; and how
  you come out of each opening. Then practise exactly that, or turn the board round and find what they
  could have done to you. *Ask the coach* knows all of it and makes a plan, with exercises to open and
  the moments it speaks of.
- **Practice.** Those moments come back as exercises, spaced out as you get them right, next to
  990 puzzles on eleven basic patterns. One is solved once you have found the move, however many
  tries it took. Switch on *Hardcore*, and only the first try counts, without a hint. Any move that
  forces checkmate is right, and you are told when there is a quicker one. Choose how long the
  checkmates may be (3 moves to start with). *Done before* keeps every exercise you finished, to
  replay as often as you like.
- **Openings by heart.** Fifty-three lines for both sides, with a reason for every move. See a line
  once, play it from memory, and it comes back a little before you would forget it. At the end of
  each line: how to go on from there, the typical mistake, played out on the board, where your own
  games left it, and *Play on from here*.
- **See the board.** Short rounds that train the eye, on positions from your own games: click every
  piece you can take, spot what is in danger, say whether a square is safe and whether something
  that looks free is bait, find every check, bring a knight past everything that could take it, and
  find squares by name against the clock. Every click is answered at once with the reason, and with
  what happened in the game.
- **Learn.** Thirty famous games, told for beginners: watch them, or sit in the winner's chair and
  find the moves, or go from one beautiful move to the next. Twenty-two checkmates to know by
  sight, each with a bare example and forty positions from real games. Five endgames that beginners
  let slip (two rooks, the queen, one rook, king and pawn, holding the draw), dealt anew every time
  against a defender who makes no mistakes, with the method, hints and a *Show me*. And the
  positions from your own games that were as good as won, to play out once more. Sixteen videos by
  good teachers, each with a place to practise what it is about.
- **Chess words.** Point at a word like *fork*, *pin* or *accuracy* anywhere in the app: a card
  explains it, and a small board plays an example. Learn has all of them on the big board.
- **Free board.** Move for both sides, as you like, with what every move does next to it. All the
  lines you try are kept. Set up any position by hand or paste one, look at it, or play it out.
- **Tournaments.** The games of the best players, from the world championship to what is being
  played right now, move by move with their clocks. Each game comes with its story: who slipped,
  how it was punished, and why somebody gave up. Then find those moves yourself, round by round, or
  take over a won position and win it.
- **Coach.** Ask why a move is good or bad in your own words. It uses your ChatGPT plan,
  with GPT-6.2 Sol at high effort where the account has it; change both in Settings. Stockfish
  works out the facts, the model explains them.

- **On your iPhone.** Blunders, checkmates, patterns, all openings and openings by heart, *See the
  board*, the lessons and your reviewed games, on the way and without the internet. The phone has its
  own copy of everything and a small Stockfish; whenever you open the app at home, what you did comes
  back here, and what is new goes there. See below.

PGN export (copy or file) is on every game. Parallel games are saved in it as variations.

## On your iPhone

No App Store and no hosting: the phone gets the app from your Mac. In Tabiya on the Mac, open
Settings, *On your iPhone*, *Set it up*, and point the camera of the phone at the code. Each step is
shown on the phone, and ticked off on the Mac:

1. The phone gets to know your Mac: download a certificate, install it, and switch it on under
   General, About, Certificate Trust Settings. Safari only keeps an app that comes over a connection
   it trusts. The certificate is made on your Mac, is good for the name `tabiya.local` only, and can
   be removed at any time under General, VPN & Device Management.
2. Add Tabiya to the Home Screen, and open it there once while you are still at home.

They sync when you open the app on the phone, or tap *Sync now* there, while the Mac is awake, runs
Tabiya and is in the same Wi-Fi, or on the hotspot of that phone. An iPhone does not let web apps
sync in the background. The settings on both show the same two lists: what there is, with a tick
when the other one has just the same, and what went across each time. macOS may ask once whether
`node` may find devices on your network; that is how the phone finds the Mac. If you use the firewall
of macOS, let `node` accept incoming connections when it asks.

A new version of Tabiya reaches the phone the same way: it comes along when the two sync, and is there
the next time you open the app. Settings, *This app*, says whether it is up to date.

Playing against the bot, analysing, importing games and the coach stay on the Mac. Needs iOS 17.4 or
newer.

## Where things are kept

Everything is in `~/.tabiya` (or `TABIYA_DATA_DIR`):

- `tabiya.db`: a SQLite database with every game you played or imported, games you have not
  finished, the analyses, your practice progress and history, and settings. Copy this file to back
  everything up.
- `chatgpt.json`: the ChatGPT sign-in, readable only by you. Settings, Disconnect removes it.
- `engines/maia3.onnx`: Maia, downloaded once (46 MB) when you first play against a person or look
  at the choices in a position.
- `phone/`: the certificate your iPhone trusts, and its keys, readable only by you.

The server listens on this computer only. If you turn on *On your iPhone*, a second one answers on
your home network, on port 4641. It hands out the app and the copy for phones that you connected with
a code, and nothing else: the coach and your ChatGPT sign-in are out of its reach. While you set up a
phone, port 4642 shows it what to do.

What leaves your home: what you ask the coach (your question and the position it is about, or on
*Your chess* the numbers on that page and the moments shown there, sent to OpenAI), usernames when it
looks for games on chess.com, yours and those of the opponents you ask for a rematch, and the
tournaments you open or search for on Lichess.

## Development

```sh
npm run dev         # reloads as you edit
npm run typecheck
npm test            # rules, analysis, bot, lessons, server
npm run test:e2e    # plays in Chrome with a temporary data folder
```

| Folder | What is in it |
| --- | --- |
| `server/` | Local server (Hono): database, chess.com games, Lichess tournaments, ChatGPT sign-in and streaming |
| `server/phone/`, `src/phone/`, `shared/changes.ts`, `shared/moved.ts` | The app on the phone: certificate, pairing, its own copy, what both sides count with, and what went across |
| `src/chess/`, `src/engine/`, `src/review/`, `src/bot/` | Rules, Stockfish and Maia, analysis, the bot |
| `src/look/` | Ways to look at a position |
| `src/rivals/` | Studying an opponent, and the rematch |
| `src/you/` | What the user's own games have in common |
| `src/openings/` | All openings: the list, the search and a page about each |
| `src/learn/` | Famous games, checkmates, endgames, tournaments, chess words |
| `src/data/` | Opening lessons, opening book, puzzles, famous games, checkmates, big tournaments, chess words |
| `src/play/`, `src/board/`, `src/review/`, `src/practice/`, `src/games/`, `src/coach/`, `src/settings/` | Screens (React) |

`npm run openings` rebuilds the opening book from `data/openings-src`. `scripts/build-puzzles.ts`
picks the puzzles out of the Lichess collection.

## Credits

- [Stockfish](https://stockfishchess.org) 19 through
  [stockfish.js](https://github.com/nmrugg/stockfish.js), GPLv3
- [Maia-3](https://github.com/CSSLab/maia3) by the CSSLab at the University of Toronto, GPLv3, run by
  [ONNX Runtime](https://onnxruntime.ai), MIT
- [Chessground](https://github.com/lichess-org/chessground) and
  [chessops](https://github.com/niklasf/chessops), GPLv3
- [Lichess](https://database.lichess.org) puzzles and
  [opening names](https://github.com/lichess-org/chess-openings), CC0
- The moves of the famous games were checked against the collections of
  [PGN Mentor](https://www.pgnmentor.com) and Wikipedia; the texts are our own
- Tournament games, with their clocks and scores, come from
  [Lichess broadcasts](https://lichess.org/broadcast), CC BY-SA 4.0
- Games come from chess.com's
  [public data service](https://www.chess.com/news/view/published-data-api). Tabiya is not affiliated
  with chess.com.
- [uqr](https://github.com/unjs/uqr) draws the code for the camera, MIT
- Pieces: Classic by Colin M.L. Burnett and Merida by Armando Hernandez Marroquin, GPLv2+
- The training ideas follow what popular teachers repeat: *checks, captures, attacks* before each
  move (Levy Rozman, *How to Win at Chess*) and the basic habits from chessbrah's *Building
  Habits*
