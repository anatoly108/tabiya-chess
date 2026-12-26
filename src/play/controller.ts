// Drives a game: answers for the bot, checks lessons, raises the blunder alarm and stores
// finished games. It watches the store, so it works the same after a reload.
import { engineMove, type Style } from '../bot/bot.ts';
import { personMove, thinkingTime } from '../bot/person.ts';
import type { Book } from '../chess/book.ts';
import { INITIAL_FEN, opposite, parseSanLine, positionFromFen, turnOf, type Color } from '../chess/core.ts';
import { endOf, epds, fenAt, lastFen, lastMoveAt, resultOf, type GameEnd, type GameLine } from '../chess/game.ts';
import { exportPgn } from '../chess/pgn.ts';
import { material } from '../chess/trades.ts';
import { THREADS, botEngine, liveEngine } from '../engine/browser.ts';
import { askPeople } from '../engine/people.ts';
import { overlooked } from '../review/explain.ts';
import { leadOf, mateFor, toWhite, walksInto, winChance } from '../review/score.ts';
import { leanOf } from '../rivals/report.ts';
import { myRating, studyOf } from '../rivals/store.ts';
import { useLibrary } from '../state/library.ts';
import { useSettings } from '../state/settings.ts';
import { play, soundFor } from '../ui/sound.ts';
import { toast } from '../ui/bits.tsx';
import { commitClocks, resetClocks, startClocks } from './clock.ts';
import { loadBook, nextInLine, playedLine, targetFor, type Target } from './openings.ts';
import { keep, openSaved, startKeeping } from './saved.ts';
import { activeGame, botName, headersFor, ownPart, usePlay, type LiveGame, type Pause, type Session } from './store.ts';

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

/** The move, and how many milliseconds a player like this would think about it. */
type Reply = { uci: string; time: number };

const quick = (uci: string): Reply => ({ uci, time: 450 + Math.random() * 450 });

/** Maia as anybody of a rating, or as someone in particular. */
async function askMaia({ setup }: Session, line: GameLine, signal: AbortSignal): Promise<Reply> {
  const { rival } = setup;
  const study = rival ? await studyOf(rival.name) : null;
  const person = {
    rating: rival?.rating ?? setup.rating,
    against: myRating(),
    ...(study ? { book: study.book, lean: leanOf(study) } : {}),
  };
  const choice = await personMove(line, person, async (fen, rating, against) => (await askPeople(fen, [rating], against))[0]!);
  signal.throwIfAborted();
  return { uci: choice.uci, time: thinkingTime(choice, study?.pace ?? null) };
}

async function chooseMove(session: Session, game: LiveGame, signal: AbortSignal): Promise<Reply> {
  const { setup, target } = session;
  const person = setup.bot === 'person' || setup.rival !== undefined;
  const { line } = game;
  const side = turnOf(lastFen(line));
  if (line.startFen === INITIAL_FEN) {
    const path = epds(line);
    const book = await loadBook().catch(() => null);
    signal.throwIfAborted();
    // Without the lesson the bot still takes the main road into the opening, then goes its own way.
    if (target && (game.lesson === 'on' || !book?.isInside(path, target.families))) {
      const next = nextInLine(line, target);
      const move = next && parseSanLine(lastFen(line), [next.san])?.[0];
      if (move) return quick(move.uci);
    }
    if (book && target) {
      const move = book.pick(path, side, { families: target.families });
      if (move) return quick(move);
    }
    if (book && !person && line.plies.length < bookDepth(setup.elo)) {
      const liked = FAVOURITES[setup.style][side];
      const first = parseInt(session.order[0]!.slice(0, 8), 16);
      for (let i = 0; i < liked.length; i++) {
        const move = book.pick(path, side, { families: [liked[(first + i) % liked.length]!] });
        if (move) return quick(move);
      }
      const move = book.pick(path, side);
      if (move) return quick(move);
    }
  }
  return person ? askMaia(session, line, signal) : quick(await engineMove(botEngine, line, setup, { signal }));
}

/** Moves the user has insisted on, so the alarm does not ring twice for the same one. */
const accepted = new Set<string>();
const keyOf = (game: LiveGame) => `${game.id}|${game.line.plies.map((p) => p.uci).join(' ')}`;

/** What to stop the user for: a move that throws the game away, or leaves a piece or the king to be taken, however the game stands. */
async function findBlunder(line: GameLine, signal: AbortSignal): Promise<Pause | null> {
  const count = line.plies.length;
  const side = opposite(turnOf(lastFen(line)));
  const ucis = line.plies.map((p) => p.uci);
  const evaluate = async (ply: number) => {
    const { lines } = await liveEngine.search({
      fen: line.startFen,
      moves: ucis.slice(0, ply),
      limit: { nodes: 150_000 * THREADS },
      signal,
    });
    const { pv, score } = lines[0]!;
    const white = toWhite(score, turnOf(fenAt(line, ply)));
    return { score: white, chance: winChance(white, side), lead: leadOf(white, side), mateIn: mateFor(white, opposite(side)), line: pv };
  };
  const before = await evaluate(count - 1);
  if (before.line[0] === ucis.at(-1)) return null;
  const after = await evaluate(count);
  const mate = walksInto(before.score, after.score, side);
  const gift = overlooked(fenAt(line, count - 1), before, { score: after.score, line: [ucis.at(-1)!, ...after.line] }, lastMoveAt(line, count - 1));
  const rings = mate === 1 || (gift?.lost && gift.plain) || (before.chance > 12 && (before.chance - after.chance >= 18 || (mate !== null && mate <= 3)));
  return rings
    ? { kind: 'blunder', reply: after.line.slice(0, 12), mateIn: after.mateIn, better: before.line.slice(0, 12), leads: { better: before.lead, now: after.lead } }
    : null;
}

let job: { key: string; abort: AbortController } | null = null;

async function answer(session: Session, game: LiveGame, signal: AbortSignal) {
  const store = usePlay.getState;
  const { line } = game;
  store().setThinking(true);
  try {
    const last = line.plies.at(-1);
    if (session.setup.alarm && game.lesson !== 'on' && last && line.plies.length > game.fork && !accepted.has(keyOf(game))) {
      const blunder = await findBlunder(line, signal);
      if (blunder) {
        play('wrong');
        store().patchGame(game.id, { pause: blunder });
        return;
      }
    }
    const started = performance.now();
    const { uci, time } = await chooseMove(session, game, signal);
    // A reply that comes back instantly feels like a machine. Leave a beat, less in fast games.
    const pace = game.clocks && Math.min(game.clocks.white, game.clocks.black) < 60_000 ? 0.4 : 1;
    await wait(Math.max(0, time * pace - (performance.now() - started)), signal);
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
  const { session, thinking, setThinking, engineError } = usePlay.getState();
  const game = session ? activeGame(session) : null;
  const botToMove =
    session && game && !game.end && !game.both && !game.pause && !engineError && turnOf(lastFen(game.line)) !== session.user;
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
  const { session, patchGame } = usePlay.getState();
  if (!session?.target) return;
  const game = activeGame(session);
  if (game.lesson !== 'on' || !playedLine(game.line, session.target)) return;
  // Parallel games and second goes at the same game do not count towards knowing the opening.
  if (!game.counted) useSettings.getState().recordOpening(session.target.key, session.setup.guide === 'test' ? game.clean : null);
  patchGame(game.id, { lesson: 'done', counted: true });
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
export const worthKeeping = (session: Session, game: LiveGame) => ownPart(session, game).plies.length >= 2 || game.end?.reason === 'checkmate';

/** Puts a game in the database, where it is analysed in the background. Returns its id. */
export async function store(id: string): Promise<string | null> {
  const { session, patchGame } = usePlay.getState();
  const game = session?.games[id];
  if (!session || !game || !worthKeeping(session, game)) return null;
  if (game.saved && useLibrary.getState().games.some((g) => g.id === game.saved)) return game.saved;
  const book = await loadBook().catch(() => null);
  const line = ownPart(session, game);
  const opening = line === game.line ? (book?.nameOf(epds(line)) ?? null) : null;
  const you = useSettings.getState().settings.names[0] ?? 'You';
  const bot = botName(session.setup);
  const { id: saved } = await useLibrary.getState().add({
    source: 'played',
    white: session.user === 'white' ? you : bot,
    black: session.user === 'black' ? you : bot,
    result: resultOf(game.end),
    playedOn: session.startedOn.replaceAll('.', '-'),
    opening: opening?.name ?? null,
    plies: line.plies.length,
    side: session.user,
    // Parallel games stay out: the library holds what was really played.
    pgn: exportPgn(headersFor(session, game, opening), line),
    identity: keyOf(game),
  });
  patchGame(id, { saved });
  return saved;
}

// ---- What the user can do ------------------------------------------------------------------

let book: Book | null = null;

/** Another of the chosen openings that has the same moves so far. With several of them nobody told the user which one it is. */
function sameSoFar({ setup, target, user }: Session, { plies }: GameLine): Target | null {
  for (const key of setup.openings) {
    const other = key === target?.key ? null : targetFor(key, book);
    if (other && other.lesson?.bot !== user && plies.every(({ san }, i) => san === other.moves[i])) return other;
  }
  return null;
}

export function userMove(uci: string) {
  const { session, move, patchGame } = usePlay.getState();
  if (!session) return;
  const game = activeGame(session);
  const expected = game.lesson === 'on' && !game.both ? nextInLine(game.line, session.target) : null;
  commitClocks();
  if (!move(uci)) return;
  const now = activeGame(usePlay.getState().session!);
  const played = now.line.plies.at(-1)!;
  const other = expected && played.san !== expected.san ? sameSoFar(session, now.line) : null;
  if (other) usePlay.setState(({ session }) => ({ session: { ...session!, target: other } }));
  else if (expected && played.san !== expected.san) {
    play('wrong');
    resetClocks();
    const over = now.end !== null;
    patchGame(game.id, {
      clean: false,
      ...(over ? { lesson: 'left' } : { pause: { kind: 'left-line', expected: expected.san, played: played.san } }),
    });
    if (over) finish();
    return;
  }
  const pos = positionFromFen(lastFen(now.line));
  if (now.end?.reason === 'stalemate' && session.setup.alarm && !game.both && material(pos, session.user) > material(pos, opposite(session.user))) {
    play('wrong');
    resetClocks();
    patchGame(game.id, { end: null, pause: { kind: 'stalemate' } });
    return;
  }
  afterMove();
}

/** The user keeps the move the app warned about. */
export function keepMove() {
  const { session, patchGame } = usePlay.getState();
  if (!session) return;
  const game = activeGame(session);
  accepted.add(keyOf(game));
  const end = endOf(game.line);
  patchGame(game.id, { pause: null, end, ...(game.pause?.kind === 'left-line' ? { lesson: 'left' } : {}) });
  if (end) finish();
}

export function takeBack() {
  commitClocks();
  usePlay.getState().takeBack();
  resetClocks();
}

export function endGame(end: GameEnd) {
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
    limit: { nodes: 200_000 * THREADS },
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

/** Puts the game on the board away, to be continued later. False when it could not be saved. */
export async function leaveGame(): Promise<boolean> {
  commitClocks();
  try {
    await keep();
    return true;
  } catch (error) {
    toast((error as Error).message, true);
    return false;
  }
}

/** Puts the game on the board away and goes on with another one. */
export async function continueGame(id: string): Promise<boolean> {
  if (!(await leaveGame())) return false;
  try {
    await openSaved(id);
  } catch (error) {
    toast((error as Error).message, true);
    return false;
  }
  resetClocks();
  return true;
}

export function startController() {
  void startKeeping();
  void loadBook().then((loaded) => (book = loaded)).catch(() => undefined);
  usePlay.subscribe(schedule);
  startClocks((winner) => endGame({ winner, reason: 'timeout' }));
  schedule();
}
