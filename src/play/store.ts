// The game on the board and its parallel games. A parallel game is a copy of a position that
// is played on separately; the game it came from waits, untouched.
import { create } from 'zustand';
import { opposite, turnOf, type Color } from '../chess/core.ts';
import { endOf, lastFen, makePly, newLine, resultOf, type GameEnd, type GameLine } from '../chess/game.ts';
import { exportPgn } from '../chess/pgn.ts';
import { levelFor, FULL_STRENGTH } from '../bot/bot.ts';
import { useSettings, type Setup } from '../state/settings.ts';
import { nextInLine, type Target } from './openings.ts';

export type LiveGame = {
  id: string;
  name: string;
  /** The game this one was split from, and after how many moves. */
  parent: string | null;
  fork: number;
  line: GameLine;
  end: GameEnd | null;
  /** Milliseconds left. */
  clocks: Record<Color, number> | null;
  /** In a parallel game the user may move both sides. */
  both: boolean;
  /** Id in the games database once stored. */
  saved: string | null;
  /** Where the opening lesson stands: being followed, left on purpose, or played to its end. */
  lesson: 'none' | 'on' | 'left' | 'done';
  /** No slips or hints so far while playing the line from memory. */
  clean: boolean;
  /** This game has counted towards knowing the opening. */
  counted: boolean;
  pause: Pause | null;
};

/** Something that holds the bot's reply until the user decides. */
export type Pause =
  | { kind: 'left-line'; expected: string; played: string }
  | {
      kind: 'blunder';
      /** The other side's best answer and what follows, and in how many moves it is checkmate. */
      reply?: string[];
      mateIn?: number | null;
      /** What was better, the user's move first. */
      better?: string[];
      /** How far ahead the user would be with that, and how far they are now, in pawns. */
      leads?: { better: number; now: number };
    }
  /** The user is ahead, and the move leaves the other side without any. */
  | { kind: 'stalemate' };

export type Session = {
  setup: Setup;
  user: Color;
  target: Target | null;
  /** Where the game began, when it was not the first move. */
  origin: GameLine | null;
  startedOn: string;
  games: Record<string, LiveGame>;
  order: string[];
  active: string;
};

type PlayStore = {
  session: Session | null;
  /** How far back the user is looking, or null for the current position. */
  viewing: number | null;
  thinking: boolean;
  /** The bot's engine failed; the user can ask it to try again. */
  engineError: boolean;
  start: (setup: Setup, target: Target | null, options?: { user?: Color; line?: GameLine | null }) => void;
  quit: () => void;
  /** Goes on with a game from the database. */
  open: (session: Session) => void;
  move: (uci: string) => boolean;
  takeBack: () => void;
  end: (end: GameEnd) => void;
  look: (ply: number | null) => void;
  /** Copies the position on view into a new parallel game and switches to it. */
  split: () => void;
  switchTo: (id: string) => void;
  drop: (id: string) => void;
  setBoth: (both: boolean) => void;
  patchGame: (id: string, patch: Partial<LiveGame>) => void;
  setThinking: (thinking: boolean) => void;
};

const STORAGE = 'tabiya-game';

/** How far back moves can be taken: a parallel game keeps the position it was copied from. */
export const floorOf = (session: Session, game: LiveGame) =>
  game.parent ? game.fork : (session.origin?.plies.length ?? 0);

/** The part of a game that was played here. What came before a takeover is somebody else's. */
export function ownPart({ origin }: Session, { line }: LiveGame): GameLine {
  return origin?.plies.length ? { startFen: lastFen(origin), plies: line.plies.slice(origin.plies.length) } : line;
}

/** How many moves two games share from the start. */
export function sharedMoves(a: GameLine, b: GameLine): number {
  let n = 0;
  while (n < a.plies.length && a.plies[n]!.uci === b.plies[n]?.uci) n++;
  return n;
}

export const activeGame = (session: Session): LiveGame => session.games[session.active]!;

/** Who sits on the other side, for the strip next to the board. */
export function opponentOf({ bot, elo, rating, rival }: Setup): { name: string; detail: string } {
  if (rival) return { name: rival.name, detail: `rematch, ${rival.rating}` };
  if (bot === 'person') return { name: 'Maia', detail: `like a ${rating} player` };
  return { name: 'Stockfish', detail: elo >= FULL_STRENGTH ? 'full strength' : `${levelFor(elo).name}, ${elo}` };
}

/** The same in one piece, for a game's headers. */
export function botName(setup: Setup): string {
  const { name, detail } = opponentOf(setup);
  if (setup.rival) return `${name} (rematch)`;
  return detail === 'full strength' ? name : `${name} (${detail})`;
}

/** The day a game begins, as PGN writes it. */
export const today = () => {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('.');
};

/** Time as it was after the last moves, for a game that goes on after a clock ran out. */
function clocksAt(line: GameLine, { setup, origin }: Session): Record<Color, number> {
  const start = (setup.clock?.initial ?? 0) * 1000;
  const clocks = { white: start, black: start };
  let turn = turnOf(line.startFen);
  line.plies.forEach((ply, i) => {
    if (ply.clock !== undefined && i >= (origin?.plies.length ?? 0)) clocks[turn] = Math.max(5000, ply.clock * 1000);
    turn = opposite(turn);
  });
  return clocks;
}

const restore = (): Session | null => {
  try {
    const session = JSON.parse(localStorage.getItem(STORAGE) ?? 'null') as Session | null;
    return session?.games[session.active] ? session : null;
  } catch {
    return null;
  }
};

export const usePlay = create<PlayStore>((set, get) => {
  const update = (change: (session: Session) => Session) => {
    const { session } = get();
    if (session) set({ session: change(session) });
  };
  const updateGame = (id: string, patch: Partial<LiveGame>) =>
    update((s) => ({ ...s, games: { ...s.games, [id]: { ...s.games[id]!, ...patch } } }));

  return {
    session: restore(),
    viewing: null,
    thinking: false,
    engineError: false,

    start(setup, target, { user: chosen, line: origin = null } = {}) {
      const user = chosen ?? (setup.color === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : setup.color);
      const line = origin ?? newLine();
      const time = setup.clock ? setup.clock.initial * 1000 : 0;
      const id = crypto.randomUUID();
      set({
        session: {
          setup,
          user,
          target,
          origin,
          startedOn: today(),
          games: {
            [id]: {
              id,
              name: 'Original',
              parent: null,
              fork: 0,
              line,
              end: endOf(line),
              clocks: setup.clock ? { white: time, black: time } : null,
              both: false,
              saved: null,
              lesson: setup.guide !== 'off' && nextInLine(line, target) ? 'on' : 'none',
              clean: true,
              counted: false,
              pause: null,
            },
          },
          order: [id],
          active: id,
        },
        viewing: null,
        thinking: false,
        engineError: false,
      });
    },

    quit: () => set({ session: null, viewing: null, thinking: false, engineError: false }),
    open: (session) => set({ session, viewing: null, thinking: false, engineError: false }),

    move(uci) {
      const { session } = get();
      if (!session) return false;
      const game = activeGame(session);
      if (game.end) return false;
      const fen = lastFen(game.line);
      const ply = makePly(fen, uci);
      if (!ply) return false;
      const mover = turnOf(fen);
      let { clocks } = game;
      if (clocks) {
        const left = clocks[mover] + (session.setup.clock?.increment ?? 0) * 1000;
        clocks = { ...clocks, [mover]: left };
        ply.clock = Math.round(left / 1000);
      }
      const line = { ...game.line, plies: [...game.line.plies, ply] };
      updateGame(game.id, { line, clocks, end: endOf(line), pause: null });
      set({ viewing: null });
      return true;
    },

    takeBack() {
      const { session } = get();
      if (!session) return;
      const game = activeGame(session);
      const { plies } = game.line;
      // Resigning, agreeing to a draw or running out of time is taken back without undoing a move.
      const onBoard = !game.end || endOf(game.line) !== null;
      // Otherwise back to the user's last decision: their own move, plus the bot's reply if any.
      const botReplied = !game.both && turnOf(lastFen(game.line)) === session.user;
      const keep = onBoard ? Math.max(floorOf(session, game), plies.length - (botReplied ? 2 : 1)) : plies.length;
      const line = { ...game.line, plies: plies.slice(0, keep) };
      const flagged = game.clocks && Math.min(game.clocks.white, game.clocks.black) <= 0;
      updateGame(game.id, {
        line,
        end: null,
        saved: null,
        pause: null,
        ...(flagged ? { clocks: clocksAt(line, session) } : {}),
        ...(game.lesson !== 'none' && nextInLine(line, session.target) ? { lesson: 'on' } : {}),
      });
      set({ viewing: null });
    },

    end(end) {
      const { session } = get();
      if (session) updateGame(session.active, { end, pause: null });
      set({ thinking: false });
    },

    look(ply) {
      const { session } = get();
      if (!session) return;
      const { length } = activeGame(session).line.plies;
      const to = Math.max(0, ply ?? length);
      set({ viewing: to >= length ? null : to });
    },

    split() {
      const { session, viewing } = get();
      if (!session) return;
      const from = activeGame(session);
      const fork = viewing ?? from.line.plies.length;
      const line = { ...from.line, plies: from.line.plies.slice(0, fork) };
      const id = crypto.randomUUID();
      const number = 1 + Math.max(0, ...session.order.map((key) => Number(/\d+$/.exec(session.games[key]!.name)?.[0] ?? 0)));
      const game: LiveGame = {
        id,
        name: `Parallel ${number}`,
        parent: from.id,
        fork,
        line,
        end: endOf(line),
        // Parallel games are for thinking, so they are never timed.
        clocks: null,
        both: from.both,
        saved: null,
        lesson: from.lesson !== 'none' && nextInLine(line, session.target) ? 'on' : 'none',
        clean: false,
        counted: true,
        pause: null,
      };
      set({
        session: { ...session, games: { ...session.games, [id]: game }, order: [...session.order, id], active: id },
        viewing: null,
        thinking: false,
      });
    },

    switchTo(id) {
      update((s) => (s.games[id] ? { ...s, active: id } : s));
      set({ viewing: null, thinking: false });
    },

    drop(id) {
      const { session } = get();
      const game = session?.games[id];
      if (!session || !game?.parent) return;
      const { [id]: _gone, ...games } = session.games;
      // Games split from this one now belong to its parent; they keep all their moves.
      for (const other of Object.values(games))
        if (other.parent === id)
          games[other.id] = { ...other, parent: game.parent, fork: Math.min(other.fork, game.fork) };
      set({
        session: {
          ...session,
          games,
          order: session.order.filter((key) => key !== id),
          active: session.active === id ? game.parent : session.active,
        },
        viewing: null,
        thinking: false,
      });
    },

    setBoth: (both) => {
      const { session } = get();
      // Playing both sides leaves nobody to stop the user.
      if (session) updateGame(session.active, { both, pause: null });
    },
    patchGame: updateGame,
    setThinking: (thinking) => set({ thinking }),
  };
});

let stored: Session | null = null;
usePlay.subscribe(({ session }) => {
  if (session === stored) return;
  stored = session;
  if (session) localStorage.setItem(STORAGE, JSON.stringify(session));
  else localStorage.removeItem(STORAGE);
});

/** Headers for a finished or running game. */
export function headersFor(session: Session, game: LiveGame, opening: { eco: string; name: string } | null) {
  const { setup, user, startedOn } = session;
  const you = useSettings.getState().settings.names[0] ?? 'You';
  const bot = botName(setup);
  const reason: Partial<Record<GameEnd['reason'], string>> = {
    checkmate: 'Checkmate',
    resignation: 'Resignation',
    timeout: 'Time forfeit',
    agreement: 'Draw agreed',
    stalemate: 'Stalemate',
    repetition: 'Threefold repetition',
    'fifty-moves': 'Fifty-move rule',
    insufficient: 'Insufficient material',
  };
  return {
    Event: game.parent ? `Tabiya training, ${game.name.toLowerCase()}` : 'Tabiya training',
    Site: 'Tabiya',
    Date: startedOn,
    Round: '-',
    White: user === 'white' ? you : bot,
    Black: user === 'black' ? you : bot,
    Result: resultOf(game.end),
    ...(opening ? { ECO: opening.eco, Opening: opening.name } : {}),
    TimeControl: setup.clock && !game.parent ? `${setup.clock.initial}+${setup.clock.increment}` : '-',
    ...(game.end ? { Termination: reason[game.end.reason]! } : {}),
  };
}

const descendsFrom = (session: Session, game: LiveGame, id: string): boolean =>
  game.parent !== null && (game.parent === id || descendsFrom(session, session.games[game.parent]!, id));

/** A game with the parallel games that came out of it, as variations. */
export function sessionPgn(session: Session, game: LiveGame, opening: { eco: string; name: string } | null): string {
  const branches = session.order
    .map((id) => session.games[id]!)
    .filter((other) => descendsFrom(session, other, game.id))
    .map((other) => ({ plies: other.line.plies, label: other.name }));
  return exportPgn(headersFor(session, game, opening), game.line, branches);
}
