import { create } from 'zustand';
import { differences } from '../../shared/changes.ts';
import type { Style } from '../bot/bot.ts';
import type { Lens } from '../look/LookCard.tsx';
import { PHONE } from '../phone/here.ts';
import { catchUpToday } from '../practice/today.ts';
import type { Depth } from '../review/analyse.ts';
import { toast } from '../ui/bits.tsx';
import { BOARDS, PIECE_SETS, oneOf } from '../ui/looks.ts';
import { api } from './api.ts';
import { wordsFor } from './errors.ts';
import { afterRun, type OpeningProgress } from './recall.ts';

export type Clock = { initial: number; increment: number } | null;
export type Guide = 'show' | 'test' | 'off';

/** Someone from chess.com, played by Maia. */
export type Rival = { name: string; /** How strong they play here, on the chess.com scale. */ rating: number };

export type Setup = {
  color: 'white' | 'black' | 'random';
  /** Lesson ids, or "book:<name>" for openings from the full book. Empty means any opening. */
  openings: string[];
  guide: Guide;
  /** Stockfish held back, or Maia, which plays like people do. */
  bot: 'stockfish' | 'person';
  /** Stockfish's level and style. */
  elo: number;
  style: Style;
  /** The players Maia is to play like, by their rating on chess.com. */
  rating: number;
  /** For this game only. */
  rival?: Rival | undefined;
  clock: Clock;
  alarm: boolean;
};

export type Settings = {
  theme: 'auto' | 'light' | 'dark';
  board: string;
  pieces: string;
  sound: boolean;
  coordinates: boolean;
  showMoves: boolean;
  depth: Depth;
  /** The longest checkmate that comes up in practice, in moves. */
  mateLimit: number;
  /** In practice only the first try counts, without a hint. */
  hardcore: boolean;
  /** The way of looking at the board that was used last. */
  lens: Lens;
  /** The user's player names on chess.com and elsewhere. */
  names: string[];
  /**
   * Whose games to bring in. Every one that ended by `since` is here (in seconds), and so are the
   * later ones that ended in `early`, which came from another list.
   */
  chessCom: { name: string; since: number; early?: number[] } | null;
  setup: Setup;
};

export type PatternProgress = { solved: string[]; tries: number };
/** The best result in a lesson, such as the moves found in a famous game, and when it was last done. */
export type LessonResult = { right: number; of: number; last: number; /** Where it goes on: how many were right in a row, up to now. */ streak?: number };

const DEFAULTS: Settings = {
  theme: 'auto',
  board: BOARDS[0]!.id,
  pieces: PIECE_SETS[0]!.id,
  sound: true,
  coordinates: true,
  showMoves: true,
  depth: 'normal',
  mateLimit: 3,
  hardcore: false,
  lens: 'scan',
  names: [],
  chessCom: null,
  setup: {
    color: 'white',
    openings: [],
    guide: 'show',
    bot: 'stockfish',
    elo: 500,
    style: 'balanced',
    rating: 600,
    // 10 minutes and 5 seconds a move: enough time to think.
    clock: { initial: 600, increment: 5 },
    alarm: true,
  },
};

type Memory = {
  settings: Settings;
  openings: Record<string, OpeningProgress>;
  patterns: Record<string, PatternProgress>;
  lessons: Record<string, LessonResult>;
};

type Store = Memory & {
  load: () => Promise<void>;
  change: (patch: Partial<Settings>) => void;
  changeSetup: (patch: Partial<Setup>) => void;
  addName: (name: string) => void;
  removeName: (name: string) => void;
  /** Every chess.com game of this player that ended by then is here. */
  reached: (name: string, time: number) => void;
  /** The games that ended at these times are here, but perhaps not all that came before them. */
  cameEarly: (name: string, times: number[]) => void;
  /** `clean` is whether the line was played from memory without a slip, or null with help on. */
  recordOpening: (key: string, clean: boolean | null) => void;
  /** Takes an opening off the list of those being learned. */
  forgetOpening: (key: string) => void;
  recordPattern: (theme: string, id: string, solved: boolean) => void;
  recordLesson: (key: string, right: number, of: number) => void;
  /** The same for something that has to go right several times in a row. */
  recordStreak: (key: string, streak: number, of: number) => void;
};

const darkMode = matchMedia('(prefers-color-scheme: dark)');
function applyTheme(theme: Settings['theme']) {
  if (theme === 'auto') localStorage.removeItem('theme');
  else localStorage.setItem('theme', theme);
  const now = theme === 'auto' ? (darkMode.matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset['theme'] = now;
  // The bar with the time, above the app on a phone.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', now === 'dark' ? '#0f1f1f' : '#dbe6e1');
}

async function stored(): Promise<Memory & { today: unknown }> {
  const memory = await api.memory();
  const saved = (memory['settings'] ?? {}) as Partial<Settings>;
  return {
    settings: { ...DEFAULTS, ...saved, board: oneOf(BOARDS, saved.board), pieces: oneOf(PIECE_SETS, saved.pieces), setup: { ...DEFAULTS.setup, ...saved.setup } },
    openings: (memory['openings'] ?? {}) as Memory['openings'],
    patterns: (memory['patterns'] ?? {}) as Memory['patterns'],
    lessons: (memory['lessons'] ?? {}) as Memory['lessons'],
    today: memory['today'],
  };
}

type Change = (memory: Memory) => Partial<Memory>;
const apply = (memory: Memory, changes: readonly Change[]) =>
  changes.reduce<Memory>((now, change) => ({ ...now, ...change(now) }), memory);

export const useSettings = create<Store>((set, get) => {
  // Changes not on disk yet. They are made again on top of whatever is stored by then, so two
  // open windows never undo each other's.
  let waiting: Change[] = [];
  let timer: number | undefined;
  /** What is on disk, as far as this window knows. */
  let disk: Memory | null = null;
  // Loading and saving take turns: a load in the middle of a save would bring back the old values.
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = (job: () => Promise<void>): Promise<void> => {
    const result = last.then(job);
    last = result.catch(() => undefined);
    return result;
  };

  async function save() {
    const changes = waiting;
    waiting = [];
    try {
      const { today: _, ...before } = await stored();
      const after = apply(before, changes);
      for (const change of differences(before, after, Date.now())) await api.changeMemory(change);
      disk = after;
      set(apply(after, waiting));
      applyTheme(get().settings.theme);
    } catch (error) {
      // The local server is away; try again together with the next change.
      waiting = [...changes, ...waiting];
      // A phone keeps things itself, so there it is something else.
      if (PHONE) toast(`This was not kept. ${wordsFor(error as Error)}`, true);
    }
  }

  // Closing the page cuts a save short, so what may not be on disk yet is sent on the way out.
  addEventListener('pagehide', () => {
    for (const change of disk ? differences(disk, get(), Date.now()) : []) void api.changeMemory(change, true).catch(() => undefined);
  });

  const make = (change: Change) => {
    set(change(get()));
    waiting.push(change);
    clearTimeout(timer);
    timer = window.setTimeout(() => void inTurn(save), 200);
  };

  return {
    settings: DEFAULTS,
    openings: {},
    patterns: {},
    lessons: {},

    load: () =>
      inTurn(async () => {
        const { today, ...memory } = await stored();
        disk = memory;
        set(apply(disk, waiting));
        applyTheme(get().settings.theme);
        catchUpToday(today);
      }),

    change(patch) {
      make(({ settings }) => ({ settings: { ...settings, ...patch } }));
      if (patch.theme) applyTheme(patch.theme);
    },

    changeSetup: (patch) =>
      make(({ settings }) => ({ settings: { ...settings, setup: { ...settings.setup, ...patch } } })),

    addName(name) {
      if (!name) return;
      make(({ settings }) =>
        settings.names.some((n) => n.toLowerCase() === name.toLowerCase())
          ? {}
          : { settings: { ...settings, names: [...settings.names, name] } },
      );
    },

    removeName: (name) =>
      make(({ settings }) => ({ settings: { ...settings, names: settings.names.filter((n) => n !== name) } })),

    reached: (name, time) => {
      const { chessCom } = get().settings;
      if (chessCom?.name !== name || chessCom.since >= time) return;
      make(({ settings }) => {
        if (settings.chessCom?.name !== name || settings.chessCom.since >= time) return {};
        const early = settings.chessCom.early?.filter((ended) => ended > time);
        return { settings: { ...settings, chessCom: { name, since: time, ...(early?.length ? { early } : {}) } } };
      });
    },

    cameEarly(name, times) {
      if (!times.length) return;
      make(({ settings }) =>
        settings.chessCom?.name === name
          ? { settings: { ...settings, chessCom: { ...settings.chessCom, early: [...new Set([...(settings.chessCom.early ?? []), ...times])] } } }
          : {},
      );
    },

    recordOpening: (key, clean) =>
      make(({ openings }) => ({ openings: { ...openings, [key]: afterRun(openings[key], clean, Date.now()) } })),

    forgetOpening: (key) =>
      make(({ openings: { [key]: _, ...openings } }) => ({ openings })),

    recordPattern: (theme, id, solved) =>
      make(({ patterns }) => {
        const old = patterns[theme] ?? { solved: [], tries: 0 };
        return {
          patterns: {
            ...patterns,
            [theme]: {
              solved: solved && !old.solved.includes(id) ? [...old.solved, id] : old.solved,
              tries: old.tries + 1,
            },
          },
        };
      }),

    recordLesson: (key, right, of) =>
      make(({ lessons }) => {
        const old = lessons[key];
        const best = old && old.right / old.of > right / of ? old : { right, of };
        return { lessons: { ...lessons, [key]: { ...best, last: Date.now() } } };
      }),
    recordStreak: (key, streak, of) =>
      make(({ lessons }) => ({ lessons: { ...lessons, [key]: { right: Math.max(lessons[key]?.right ?? 0, Math.min(streak, of)), of, streak, last: Date.now() } } })),
  };
});

darkMode.addEventListener('change', () => applyTheme(useSettings.getState().settings.theme));
