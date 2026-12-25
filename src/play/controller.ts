// Drives a game: answers for the bot, checks lessons, raises the blunder alarm and stores
// finished games. It watches the store, so it works the same after a reload.
import { engineMove, type Style } from '../bot/bot.ts';
import { INITIAL_FEN, opposite, parseSanLine, turnOf, type Color } from '../chess/core.ts';
import { epds, fenAt, lastFen, resultOf, type GameLine } from '../chess/game.ts';
import { botEngine, liveEngine } from '../engine/browser.ts';
import { toWhite, winChance } from '../review/score.ts';
import { useLibrary } from '../state/library.ts';
import { useSettings } from '../state/settings.ts';
import { play, soundFor } from '../ui/sound.ts';
import { commitClocks, resetClocks, startClocks } from './clock.ts';
import { loadBook, nextInLine } from './openings.ts';
import { activeGame, botName, sessionPgn, usePlay, type LiveGame, type Session } from './store.ts';

/** What each style likes to steer for when the user did not pick an opening. */
const FAVOURITES: Record<Style, Record<Color, string[]>> = {
  balanced: { white: [], black: [] },
  attacking: {
    white: ["King's Gambit Accepted", 'Vienna Game', 'Danish Gambit', 'Scotch Game', 'Italian Game: Evans Gambit'],
    black: ['Sicilian Defense', "King's Indian Defense", 'Dutch Defense', 'Benoni Defense'],
  },
  solid: {
    white: ["Queen's Pawn Game: London System", 'Italian Game', 'Four Knights Game', "Queen's Gambit"],
    black: ['Caro-Kann Defense', 'French Defense', 'Slav Defense', "Queen's Gambit Declined"],
  },
};

/** Weaker bots leave the book earlier, the way weaker players do. */
const bookDepth = (elo: number) => (elo < 700 ? 4 : elo < 1300 ? 6 : elo < 2000 ? 10 : 16);

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });

async function chooseMove(session: Session, line: GameLine, signal: AbortSignal): Promise<string> {
  const { setup, target } = session;
  const side = turnOf(lastFen(line));
  if (line.startFen === INITIAL_FEN) {
    if (session.onLine) {
      const next = nextInLine(line, target);
      const move = next && parseSanLine(lastFen(line), [next.san])?.[0];
      if (move) return move.uci;
    }
    const path = epds(line);
    const book = await loadBook().catch(() => null);
    signal.throwIfAborted();
    if (book && target) {
      const move = book.pick(path, side, { families: target.families });
      if (move) return move;
    }
    if (book && line.plies.length < bookDepth(setup.elo)) {
      const liked = FAVOURITES[setup.style][side];
      const first = parseInt(session.order[0]!.slice(0, 8), 16);
      for (let i = 0; i < liked.length; i++) {
        const move = book.pick(path, side, { families: [liked[(first + i) % liked.length]!] });
        if (move) return move;
      }
      const move = book.pick(path, side);
      if (move) return move;
    }
  }
  return engineMove(botEngine as never, line, setup, { signal });
}

/** Moves the user has insisted on, so the alarm does not ring twice for the same one. */
const accepted = new Set<string>();
const keyOf = (game: LiveGame) => `${game.id}|${game.line.plies.map((p) => p.uci).join(' ')}`;

/** Returns the bot's answer when the user's last move threw the game away. */
async function findBlunder(line: GameLine, signal: AbortSignal): Promise<{ answer: string | null } | null> {
  const count = line.plies.length;
  const side = opposite(turnOf(lastFen(line)));
  const ucis = line.plies.map((p) => p.uci);
  const evaluate = async (ply: number) => {
    const { lines } = await liveEngine.search({
      fen: line.startFen,
      moves: ucis.slice(0, ply),
      limit: { nodes: 150_000 },
      signal,
    });
    const first = lines[0]!;
    return { chance: winChance(toWhite(first.score, turnOf(fenAt(line, ply))), side), first };
  };
  const before = await evaluate(count - 1);
  if (before.first.pv[0] === ucis.at(-1)) return null;
  const after = await evaluate(count);
  return before.chance - after.chance >= 18 && before.chance > 12
    ? { answer: after.first.pv[0] ?? null }
    : null;
}

let job: { key: string; abort: AbortController } | null = null;

async function answer(session: Session, game: LiveGame, signal: AbortSignal) {
  const store = usePlay.getState;
  const { line } = game;
  store().setThinking(true);
  try {
    const last = line.plies.at(-1);
    if (session.setup.alarm && !session.onLine && last && line.plies.length > game.fork && !accepted.has(keyOf(game))) {
      const blunder = await findBlunder(line, signal);
      if (blunder) {
        play('wrong');
        store().setPause({ kind: 'blunder', san: last.san, answer: blunder.answer });
        return;
      }
    }
    const started = performance.now();
    const uci = await chooseMove(session, line, signal);
    // A reply that comes back instantly feels like a machine. Leave a beat, less in fast games.
    const pace = game.clocks && Math.min(game.clocks.white, game.clocks.black) < 60_000 ? 0.4 : 1;
    const beat = (450 + Math.random() * 450) * pace;
    await wait(Math.max(0, beat - (performance.now() - started)), signal);
    commitClocks();
    if (store().move(uci)) afterMove();
  } catch (error) {
    if (signal.aborted) return;
    console.error(error);
    usePlay.setState({ engineError: true });
  } finally {
    if (!signal.aborted) store().setThinking(false);
  }
}

let scheduled = false;
function schedule() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    react();
  });
}

function react() {
  const { session, pause, thinking, setThinking, engineError } = usePlay.getState();
  const game = session ? activeGame(session) : null;
  const botToMove =
    session && game && !game.end && !game.both && !pause && !engineError && turnOf(lastFen(game.line)) !== session.user;
  const key = botToMove ? keyOf(game) : '';
  if ((job?.key ?? '') !== key) {
    job?.abort.abort();
    job = null;
    if (botToMove) {
      job = { key, abort: new AbortController() };
      void answer(session, game, job.abort.signal);
    } else if (thinking) setThinking(false);
  }
}

function afterMove() {
  resetClocks();
  const { session } = usePlay.getState();
  if (!session) return;
  const game = activeGame(session);
  const last = game.line.plies.at(-1);
  if (last) play(soundFor(last.san));
  finishLesson();
  if (game.end) finish();
}

/** Once the whole line has been played, the lesson is over and the game carries on. */
function finishLesson() {
  const { session, patch } = usePlay.getState();
  if (!session?.onLine || !session.target) return;
  const game = activeGame(session);
  if (game.parent) return;
  if (game.line.plies.length < session.target.moves.length || nextInLine(game.line, session.target)) return;
  useSettings.getState().recordOpening(session.target.key, session.setup.guide === 'test' && session.clean);
  patch({ onLine: false });
  usePlay.setState({ lessonDone: true });
  play('right');
}

function finish() {
  const { session } = usePlay.getState();
  if (!session) return;
  const game = activeGame(session);
  if (!game.end) return;
  if (!game.both)
    setTimeout(() => play(game.end!.winner === null ? 'draw' : game.end!.winner === session.user ? 'win' : 'lose'), 250);
  if (!game.parent) void store(game.id);
}

/** A game that stopped after its first move teaches nothing, unless that move was mate. */
export const worthKeeping = ({ line, end }: LiveGame) => line.plies.length >= 2 || end?.reason === 'checkmate';

/** Puts a game in the database, where it is analysed in the background. Returns its id. */
export async function store(id: string): Promise<string | null> {
  const { session, patchGame } = usePlay.getState();
  const game = session?.games[id];
  if (!session || !game || !worthKeeping(game)) return null;
  if (game.saved) return game.saved;
  const book = await loadBook().catch(() => null);
  const opening = book?.nameOf(epds(game.line)) ?? null;
  const you = useSettings.getState().settings.names[0] ?? 'You';
  const bot = botName(session.setup);
  const { id: saved } = await useLibrary.getState().add({
    source: 'played',
    white: session.user === 'white' ? you : bot,
    black: session.user === 'black' ? you : bot,
    result: resultOf(game.end),
    playedOn: session.startedOn.replaceAll('.', '-'),
    opening: opening?.name ?? null,
    plies: game.line.plies.length,
    side: session.user,
    pgn: sessionPgn(session, game, opening),
    identity: keyOf(game),
  });
  patchGame(id, { saved });
  return saved;
}

// ---- What the user can do ------------------------------------------------------------------

export function userMove(uci: string) {
  const { session, move, setPause, patch } = usePlay.getState();
  if (!session) return;
  const game = activeGame(session);
  const expected = session.onLine && !game.both ? nextInLine(game.line, session.target) : null;
  commitClocks();
  if (!move(uci)) return;
  usePlay.setState({ lessonDone: false });
  const played = activeGame(usePlay.getState().session!).line.plies.at(-1)!;
  if (expected && played.san !== expected.san) {
    play('wrong');
    resetClocks();
    setPause({ kind: 'left-line', expected: expected.san, played: played.san });
    patch({ clean: false });
    if (activeGame(usePlay.getState().session!).end) finish();
    return;
  }
  afterMove();
}

/** The user keeps the move the app warned about. */
export function keepMove() {
  const { session, pause, setPause, patch } = usePlay.getState();
  if (!session) return;
  accepted.add(keyOf(activeGame(session)));
  if (pause?.kind === 'left-line') patch({ onLine: false });
  setPause(null);
}

export function takeBack() {
  commitClocks();
  usePlay.getState().takeBack();
  usePlay.setState({ lessonDone: false });
  resetClocks();
}

export function endGame(end: { winner: Color | null; reason: 'resignation' | 'agreement' }) {
  commitClocks();
  usePlay.getState().end(end);
  finish();
}

/** The bot agrees to a draw when it is not better and the game has had a chance to develop. */
export async function offerDraw(): Promise<boolean> {
  const { session } = usePlay.getState();
  if (!session) return false;
  const game = activeGame(session);
  if (game.line.plies.length < 40) return false;
  const { lines } = await liveEngine.search({
    fen: game.line.startFen,
    moves: game.line.plies.map((p) => p.uci),
    limit: { nodes: 200_000 },
  });
  const score = toWhite(lines[0]!.score, turnOf(lastFen(game.line)));
  if (usePlay.getState().session?.games[game.id]?.line !== game.line) return false;
  if (winChance(score, opposite(session.user)) > 52) return false;
  endGame({ winner: null, reason: 'agreement' });
  return true;
}

export function switchGame(change: () => void) {
  commitClocks();
  change();
  resetClocks();
}

export function startController() {
  usePlay.subscribe(schedule);
  startClocks();
  schedule();
}
