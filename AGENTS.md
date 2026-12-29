# For agents

Tabiya is a chess trainer that runs on the computer of the person who uses it: a local web server (Node, TypeScript) and a
page (React) at <http://127.0.0.1:4640>. This file is about two things: [setting it up](#set-it-up-for-somebody) for
somebody, and [working on the code](#work-on-the-code).

## Set it up for somebody

It has to be on their own computer, with macOS or Linux: the page only answers there, so a container in the cloud is of no
use. You need Git and Node.js, but no administrator password, no account and no API key. If your shell runs in a sandbox,
get leave to use the network, to write to `~/.tabiya` (for `--keep-running` also to `~/Library/LaunchAgents`), and to open
ports on 127.0.0.1. `EPERM` means that something of that is missing.

1. **Ask what only the person knows**, both at once, unless they told you already. If you cannot ask, leave both out: they
   can be set at any time in *Settings*.
   - What is their username on chess.com? They may have none.
   - On a Mac: should Tabiya start by itself at every login, so that the page always opens?
2. **Check Node.js.** `node --version` has to say 24.2 or newer. If it is missing or older, install a current version in the
   way this computer gets its software (such as `brew install node` or `nvm install 24`), after asking the person. If it
   comes from nvm, every new shell has to load it first: `. ~/.nvm/nvm.sh && nvm use 24`.
3. **Clone it to a place where it can stay**, as it runs from there: `~/tabiya-chess`, or where the person keeps projects.
   npm downloads about 250 MB, and it all takes 600 MB of disk space.

   ```sh
   git clone https://github.com/anatoly108/tabiya-chess.git ~/tabiya-chess
   cd ~/tabiya-chess
   npm install
   ```

4. **Set it up.** Leave out what does not apply, but not the `--` in the middle.

   ```sh
   npm run setup -- --chess-com THEIR-NAME --keep-running
   ```

   It checks the name with chess.com, builds the app and stores the name. When something is wrong with what you gave it, it
   says so, ends with code 1 and has changed nothing. You can run it again at any time, and it asks no questions when there
   is no terminal.
5. **Start it**, unless you gave `--keep-running`, which has started it already:

   ```sh
   NO_OPEN=1 nohup npm start > tabiya.log 2>&1 < /dev/null &
   ```

   It runs on when you are gone, until the computer is restarted. Tell the person how to start it again then: `npm start` in
   that folder, which also opens the browser.
6. **Check that it runs.** It may take a few seconds.

   ```sh
   curl -s http://127.0.0.1:4640/api/server
   ```

   The answer is something like `{"since":1793000000000,"kept":true,"folder":"/Users/sam/tabiya-chess"}`: since when it has
   been running, whether macOS keeps it running (`null` where it cannot), and from which folder.
7. **Tell the person** to open <http://127.0.0.1:4640>. Their games come in when the page is open, and are analysed one
   after the other while it stays open: the first look takes a few seconds a game.

What only the person can do, and may skip:

- **The coach.** *Settings*, *Continue with ChatGPT*, and sign in. It uses their own ChatGPT plan. Never do that for them,
  and do not read `~/.tabiya/chatgpt.json`. Everything else in Tabiya works without the coach.
- **Tabiya on their iPhone** (needs a Mac). *Settings*, *On your iPhone*, *Set it up*, at home and not in a public Wi-Fi; the
  phone then shows every step.

If something is in the way:

| What it says | What to do |
| --- | --- |
| Another program uses port 4640 | Start Tabiya as the message says, with another `PORT` |
| Another copy of Tabiya is running | Ask the person which of the two folders they want, and stop the other one |
| An older version of Tabiya is running | Stop it (see below), and start it again |
| chess.com has no player called … | Ask for the username, which is not always the name that is shown |
| chess.com could not be reached, or did not answer | Leave out `--chess-com`; the name can be given in *Settings* later |
| Tabiya needs its packages first | `npm install` in its folder |

**Another port, or another folder for the data.** Put `PORT=…` and `TABIYA_DATA_DIR=…` in front of every command: setup,
start and update. macOS keeps Tabiya running with the usual ones only, so `--keep-running` does not go together with them.

**At every login on Linux.** A user service does what `--keep-running` does on a Mac. Write this to
`~/.config/systemd/user/tabiya.service`, with the path that `command -v node` gives, and run
`systemctl --user enable --now tabiya`:

```ini
[Unit]
Description=Tabiya

[Service]
WorkingDirectory=%h/tabiya-chess
Environment=NO_OPEN=1
ExecStart=/usr/bin/node server/start.ts
Restart=on-failure

[Install]
WantedBy=default.target
```

**Update.** `git pull && npm install` in its folder, and then start it as in step 5. If Tabiya is running, it begins again
with the new version, however it was started, and the command ends.

**Stop.** `kill $(lsof -nP -tiTCP:4640 -sTCP:LISTEN)`. If macOS keeps it running, that only lets it begin again: use
`launchctl bootout gui/$(id -u)/local.tabiya` instead.

**Remove.** Stop it, and delete its folder. On a Mac also
`rm -f ~/Library/LaunchAgents/local.tabiya.plist ~/Library/Logs/tabiya.log`. The person's games and progress are in
`~/.tabiya`: ask before you delete that.

## Work on the code

```sh
npm run dev          # the app from its sources, reloads as you edit
npm run typecheck
npm test             # rules, analysis, bot, lessons, server
npm run test:e2e     # clicks and plays in Google Chrome, with a folder of its own for the data
npm run demo         # builds the demo and serves it at http://localhost:4173/tabiya-chess/
```

- **Keep away from the person's games.** Tabiya may be running on this computer, with real data in `~/.tabiya`. Whatever you
  start to try something out gets a port, a data folder and a name of its own:
  `PORT=4700 TABIYA_DATA_DIR=/tmp/tabiya TABIYA_PHONE_NAME=localhost npm run dev`.
  `node scripts/sample-app.ts` starts the app with made-up games, on port 4650, and forgets them when it ends.
- **The demo is the same app** with `src/demo/api.ts` in place of the server. Whatever new the page asks the server for needs
  an answer there too. `DEMO` in `src/demo/here.ts` tells the two apart.
- **The iPhone gets the same page**, narrower and without the server. `PHONE` in `src/phone/here.ts` tells it apart. A phone
  that was connected before keeps the version it has until it syncs, so what the two say to each other
  (`shared/changes.ts`) has to be understood by older ones. On a narrow screen the board stays in sight while the page
  goes by under it: `showTask` and `useTask` in `src/ui/touch.ts` bring what is said about it to where it can be read.
- **Reuse what is there** before you write something new. Links, dialogs, switches and tabs are in `src/ui/bits.tsx`; words
  that show themselves on the board in `src/ui/MoveName.tsx`; small boards in `src/ui/MiniBoard.tsx`; the looks of buttons
  and cards in `src/styles/app.css`.
- **Words in the app are for beginners**: short, plain, and true. No engine numbers where a sentence will do.
- **When moves are judged differently**, raise `RULES` in `src/review/analyse.ts`: games that are stored get their verdicts
  again, without a new analysis. Those of the demo get them with `node scripts/sample-games.ts --judge`.
- **Style:** TypeScript that Node runs as it is (no enums, no parameter properties), imports with their `.ts` ending, small
  functions, a comment only where the code cannot say why. `npm run typecheck` is strict about what is not used.
- **Tests:** a change in what the app does comes with a test. For clicks and boards that is one in `tests/e2e`; have a look
  at `tests/e2e/board.ts` for moving pieces.

| Folder | What is in it |
| --- | --- |
| `server/` | The local server (Hono): database, chess.com, sign-in with ChatGPT and streaming |
| `server/phone/`, `src/phone/`, `shared/changes.ts`, `shared/moved.ts` | The app on the phone: certificate, pairing, its own copy, and syncing |
| `src/chess/`, `src/engine/`, `src/review/`, `src/bot/` | Rules, Stockfish and Maia, analysis, the bot |
| `src/look/` | Ways to look at a position |
| `src/rivals/` | Studying an opponent, and the rematch |
| `src/you/` | What somebody's own games have in common |
| `src/openings/` | All openings: the list, the search and a page about each |
| `src/learn/` | Famous games, checkmates, endgames, tournaments, chess words |
| `src/data/` | Opening lessons, opening book, puzzles, famous games, checkmates, tournaments, videos, chess words |
| `src/play/`, `src/board/`, `src/practice/`, `src/games/`, `src/coach/`, `src/settings/` | Screens (React) |
| `src/state/` | What the page knows: games, settings and progress, the address, and what it asks the server for |
| `src/ui/`, `src/styles/` | What the screens share: the board, buttons, dialogs, moves in a text, sounds, colours |
| `src/demo/` | The demo: made-up games, recorded answers of the coach, and what stands in for the server |
| `scripts/` | Set-up, the opening book and the puzzles, the made-up games, the pictures in the README |

Some things are made by scripts, and only need to be made again when their sources change: the opening book
(`npm run openings`, from `data/openings-src`), the puzzles (`scripts/build-puzzles.ts`, from the Lichess collection), the
games of the demo (`scripts/sample-games.ts`), the recorded coach (`scripts/record-coach.ts`, on your own ChatGPT plan) and
the pictures in the README (`scripts/pictures.ts`, with ffmpeg and gifsicle). The last two and `scripts/sample-app.ts`
need Google Chrome.
