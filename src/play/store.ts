// The game on the board and its parallel games. A parallel game is a copy of a position that
// is played on separately; the game it came from waits, untouched.
import { create } from 'zustand';
import { opposite, turnOf, type Color } from '../chess/core.ts';
import { endOf, lastFen, makePly, newLine, resultOf, type GameEnd, type GameLine } from '../chess/game.ts';
import { exportPgn, type Branch } from '../chess/pgn.ts';
import { levelFor, FULL_STRENGTH } from '../bot/bot.ts';
import { useSettings, type Setup } from '../state/settings.ts';
import type { Target } from './openings.ts';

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
};

/** Something that holds the bot's reply until the user decides. */
export type Pause =
  | { kind: 'left-line'; expected: string; played: string }
  | { kind: 'blunder'; san: string; answer: string | null };

export type Session = {
  setup: Setup;
  user: Color;
  target: Target | null;
  /** The user is following the target line; ends when they choose to leave it. */
  onLine: boolean;
  /** No slips or hints so far while playing the line from memory. */
  clean: boolean;
  startedOn: string;
  games: Record<string, LiveGame>;
  order: string[];
  active: string;
};

type PlayStore = {
  session: Session | null;
  /** How far back the user is looking, or null for the current position. */
  viewing: number | null;
  pause: Pause | null;
  thinking: boolean;
  /** The bot's engine failed; the user can ask it to try again. */
  engineError: boolean;
  /** The opening line has just been completed. */
  lessonDone: boolean;
  start: (setup: Setup, target: Target | null, line?: GameLine) => void;
  quit: () => void;
  move: (uci: string) => boolean;
  takeBack: () => void;
  end: (end: GameEnd) => void;
  look: (ply: number | null) => void;
  /** Copies the position on view into a new parallel game and switches to it. */
  split: () => void;
  switchTo: (id: string) => void;
  drop: (id: string) => void;
  setBoth: (both: boolean) => void;
  setPause: (pause: Pause | null) => void;
  patch: (patch: Partial<Session>) => void;
  patchGame: (id: string, patch: Partial<LiveGame>) => void;
  setThinking: (thinking: boolean) => void;
};

const STORAGE = 'tabiya-session';

export const activeGame = (session: Session): LiveGame => session.games[session.active]!;

export const botName = (setup: Setup) =>
  setup.elo >= FULL_STRENGTH ? 'Stockfish' : `Stockfish (${levelFor(setup.elo).name}, ${setup.elo})`;

const today = () => {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('.');
};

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
    pause: null,
    thinking: false,
    engineError: false,
    lessonDone: false,

    start(setup, target, line = newLine()) {
      const user: Color = setup.color === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : setup.color;
      const time = setup.clock ? setup.clock.initial * 1000 : 0;
      const id = crypto.randomUUID();
      set({
        session: {
          setup,
          user,
          target,
          onLine: target !== null && setup.guide !== 'off',
          clean: true,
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
            },
          },
          order: [id],
          active: id,
        },
        viewing: null,
        pause: null,
        thinking: false,
        engineError: false,
        lessonDone: false,
      });
    },

    quit: () =>
      set({ session: null, viewing: null, pause: null, thinking: false, engineError: false, lessonDone: false }),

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
      updateGame(game.id, { line, clocks, end: endOf(line) });
      set({ viewing: null, pause: null });
      return true;
    },

    takeBack() {
      const { session } = get();
      if (!session) return;
      const game = activeGame(session);
      const { plies } = game.line;
      // Back to the user's last decision: their own move, plus the bot's reply if there was one.
      const botReplied = !game.both && turnOf(lastFen(game.line)) === session.user;
      const floor = game.parent ? game.fork : 0;
      const keep = Math.max(floor, plies.length - (botReplied ? 2 : 1));
      updateGame(game.id, { line: { ...game.line, plies: plies.slice(0, keep) }, end: null, saved: null });
      set({ viewing: null, pause: null });
    },

    end(end) {
      const { session } = get();
      if (session) updateGame(session.active, { end });
      set({ pause: null, thinking: false });
    },

    look(ply) {
      const { session } = get();
      if (!session) return;
      const { length } = activeGame(session).line.plies;
      set({ viewing: ply === null || ply >= length ? null : Math.max(0, ply) });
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
      };
      set({
        session: { ...session, games: { ...session.games, [id]: game }, order: [...session.order, id], active: id },
        viewing: null,
        pause: null,
        thinking: false,
      });
    },

    switchTo(id) {
      update((s) => (s.games[id] ? { ...s, active: id } : s));
      set({ viewing: null, pause: null, thinking: false });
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
        pause: null,
        thinking: false,
      });
    },

    setBoth: (both) => {
      const { session } = get();
      if (session) updateGame(session.active, { both });
    },
    setPause: (pause) => set({ pause }),
    patch: (patch) => update((s) => ({ ...s, ...patch })),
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

export function sessionPgn(session: Session, game: LiveGame, opening: { eco: string; name: string } | null): string {
  const branches: Branch[] = session.order
    .map((id) => session.games[id]!)
    .filter((other) => other.parent === game.id && other.line.plies.length > other.fork)
    .map((other) => ({ fromPly: other.fork, plies: other.line.plies.slice(other.fork), label: other.name }));
  return exportPgn(headersFor(session, game, opening), game.line, branches);
}

export const botSide = (session: Session) => opposite(session.user);
