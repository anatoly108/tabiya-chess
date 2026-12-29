# Tabiya

**Learn chess from your own games, on your own computer.**

[**Try the demo**](https://anatoly108.github.io/tabiya-chess/) · [Set it up](#set-it-up) · [Everything it does](docs/guide.md)

![A review. The text says what a move lost, and each move it names is played on the board when the mouse points at it. Then the better move is found by hand.](docs/review.gif)

Tell Tabiya your name on chess.com. It brings in your games, finds the moves that cost you something, says in plain
words what went wrong, and turns them into exercises that come back until they stick. Around that is everything else
a beginner needs: openings that play themselves, Stockfish at your level, checkmates, endgames, famous games, and a
coach you can ask why.

It runs on your own computer and opens in your browser. Your games stay in a file on your disk, there is no account to
make and nothing to pay, and almost everything works without the internet.

*(A tabiya is the position where the known moves of an opening end and the real game begins.)*

## A look around

### Your mistakes become exercises

![Two checkmates that were missed in earlier games, solved on the board. The second one takes two moves.](docs/practice.gif)

Missed checkmates, blunders and missed chances from your own games come back, spaced out as you get them right. Another
way to checkmate counts too if it takes at most two moves longer, and you are told when there is a quicker one.

### Openings play themselves

![A list of openings. The board plays each one as the mouse points at it. A search finds the Sicilian Defense.](docs/openings.gif)

First the ones from your own games, the most frequent on top. Then 53 lines to learn by heart, with a reason for
nearly every move, and a book of more than three thousand names.

### Try an idea without losing the game

![A game against the bot is copied. An attack is tried in the copy, while the original waits.](docs/parallel.gif)

Copy a game at any point and play on in the copy, against the bot or for both sides. The original waits, unchanged.

### Ask the coach why

![The coach explains a checkmate that was overlooked. The moves in its answer are shown on the board as well.](docs/coach.gif)

Stockfish works out the facts, and a model on your own ChatGPT plan puts them into words. Point at a move in the
answer and the board shows it. This is the one part that needs an account; everything else works without it.

<img align="right" width="230" src="docs/phone.gif" alt="The same exercises on an iPhone.">

### Take it along

Exercises, openings, lessons and your reviewed games also live on your iPhone, so that you can practise on the train,
without the internet. The phone gets the app from your Mac and syncs with it at home. It needs no App Store, and no
server in between.

### And also

- **Play** Stockfish at any strength from 300 up, in the openings you want to meet
- **Rematch** somebody you lost to: a bot that plays their openings, at their level, with their habits
- **Choices**: which moves people of your rating play in a position, and which of them are good
- **Your chess**: which kind of mistake costs you the most, and whether it gets better
- **See the board**: short rounds that train the eye, on positions from your own games
- **Learn** 22 checkmates, 5 endgames, 30 famous games, and the tournaments being played right now
- **Any other game**: paste it as text (PGN) anywhere in the app, or drop a file

The [guide](docs/guide.md) has all of it.

<br clear="right">

## Set it up

You need a Mac or Linux, [Node.js](https://nodejs.org) 24.2 or newer, Git, and 600 MB of disk space. Two things only
work on a Mac: starting by itself at login, and the app for the iPhone.

### Let an agent do it

Give this to Claude Code, Codex or whichever agent works on your computer:

```text
Set up Tabiya on this computer: https://github.com/anatoly108/tabiya-chess
Follow AGENTS.md in that repository. My name on chess.com is YOUR-NAME.
This is a Mac, and Tabiya should start by itself when I log in.
```

### Or do it yourself

```sh
git clone https://github.com/anatoly108/tabiya-chess.git
cd tabiya-chess
npm install
npm run setup     # asks for your name on chess.com, and on a Mac whether to start at login
npm start         # opens http://127.0.0.1:4640
```

Tabiya runs in that window until you press Ctrl+C or close it. The next time, `npm start` in that folder is enough; if it
starts at login, there is nothing to do, and the page always opens. To get a new version, run `git pull`, `npm install`
and `npm start` in that folder.

## Make it yours

There is nothing to edit in the code. Everything about you is a setting, and you can change it at any time.

| What | Where |
| --- | --- |
| Your name on chess.com | `npm run setup`, or *Settings* |
| Your names in games from elsewhere | *Settings*, *Your player names* |
| ChatGPT account, model and effort of the coach | *Settings*, *Coach* |
| Openings, strength, style and clock of the bot | *Play*; it remembers them |
| How long Stockfish looks at your games | *Settings*, *Analysis* |
| Board, pieces, light or dark, sounds | *Settings* |
| Starts at login and always runs (macOS) | *Settings*, *Keep Tabiya running*, or `npm run setup -- --keep-running` |
| The app on your iPhone (macOS) | *Settings*, *On your iPhone* |
| Another port, another folder for the data | `PORT=4700 TABIYA_DATA_DIR=~/chess npm start` |

## Your data

Your games, the analyses and your progress are in one SQLite file in `~/.tabiya` on your computer. If you use the coach,
your ChatGPT sign-in is next to it, in a file that only you can read. The server answers this computer only, until you
connect an iPhone: then the phone gets its copy over your home network. Tabiya collects nothing about you.

It asks others only for what you use. What you ask the coach goes to OpenAI, with the position it is about and what
Stockfish found there. Names of players go to chess.com, to get their games. Tournaments come from Lichess, and videos
open on YouTube. [The guide](docs/guide.md#where-things-are-kept) has the details.

## Take part

Bug reports, ideas and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Agents find their way with
[AGENTS.md](AGENTS.md).

## Credits

Tabiya stands on the work of others:

- [Stockfish](https://stockfishchess.org) 19, through [stockfish.js](https://github.com/nmrugg/stockfish.js) (GPLv3)
- [Maia-3](https://github.com/CSSLab/maia3) by the CSSLab at the University of Toronto (GPLv3), run by
  [ONNX Runtime](https://onnxruntime.ai) (MIT)
- [Chessground](https://github.com/lichess-org/chessground) and [chessops](https://github.com/niklasf/chessops) (GPLv3)
- [Puzzles](https://database.lichess.org) and [names of openings](https://github.com/lichess-org/chess-openings) from
  Lichess (CC0), and [broadcasts](https://lichess.org/broadcast) of tournaments (CC BY-SA 4.0)
- Games from the [public data service](https://www.chess.com/news/view/published-data-api) of chess.com
- The five sets of pieces, whose makers and licences are in [public/pieces](public/pieces/README.md)
- The typeface [Archivo](https://github.com/Omnibus-Type/Archivo) (OFL), the icons of [Lucide](https://lucide.dev) (ISC),
  and the packages in [package.json](package.json)
- The ideas behind the training are what good teachers repeat: *checks, captures, attacks* before every move (Levy
  Rozman, *How to Win at Chess*), and the habits of chessbrah's *Building Chess Habits*

Sam, whose games are in the demo and in the pictures above, is made up, and so are Sam's opponents. Tabiya has
nothing to do with chess.com, Lichess or OpenAI, apart from using what they offer.

## Licence

[GPL-3.0-or-later](LICENSE). Use it, change it and pass it on; what you pass on stays open.
