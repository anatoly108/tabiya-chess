import { create } from 'zustand';
import type { Style } from '../bot/bot.ts';
import type { Depth } from '../review/analyse.ts';
import { api } from './api.ts';

export type Clock = { initial: number; increment: number } | null;
export type Guide = 'show' | 'test' | 'off';

export type Setup = {
  color: 'white' | 'black' | 'random';
  /** Lesson ids, or "book:<name>" for openings from the full book. Empty means any opening. */
  openings: string[];
  guide: Guide;
  elo: number;
  style: Style;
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
  /** The user's player names on chess.com and elsewhere. */
  names: string[];
  setup: Setup;
};

/** How well an opening is known: clean runs from memory, and when it was last practised. */
export type OpeningProgress = { runs: number; clean: number; last: number };
export type PatternProgress = { solved: string[]; tries: number };

const DEFAULTS: Settings = {
  theme: 'auto',
  board: 'vinyl',
  pieces: 'cburnett',
  sound: true,
  coordinates: true,
  showMoves: true,
  depth: 'normal',
  names: [],
  setup: {
    color: 'white',
    openings: [],
    guide: 'show',
    elo: 500,
    style: 'balanced',
    clock: null,
    alarm: true,
  },
};

type Store = {
  settings: Settings;
  openings: Record<string, OpeningProgress>;
  patterns: Record<string, PatternProgress>;
  load: () => Promise<void>;
  change: (patch: Partial<Settings>) => void;
  changeSetup: (patch: Partial<Setup>) => void;
  addName: (name: string) => void;
  recordOpening: (key: string, clean: boolean) => void;
  recordPattern: (theme: string, id: string, solved: boolean) => void;
};

const timers = new Map<string, number>();
const save = (key: string, value: unknown) => {
  clearTimeout(timers.get(key));
  timers.set(
    key,
    window.setTimeout(() => void api.remember(key, value).catch(() => undefined), 250),
  );
};

const darkMode = matchMedia('(prefers-color-scheme: dark)');
export function applyTheme(theme: Settings['theme']) {
  if (theme === 'auto') localStorage.removeItem('theme');
  else localStorage.setItem('theme', theme);
  document.documentElement.dataset['theme'] =
    theme === 'auto' ? (darkMode.matches ? 'dark' : 'light') : theme;
}

export const useSettings = create<Store>((set, get) => ({
  settings: DEFAULTS,
  openings: {},
  patterns: {},

  async load() {
    const memory = await api.memory();
    const saved = (memory['settings'] ?? {}) as Partial<Settings>;
    const settings = { ...DEFAULTS, ...saved, setup: { ...DEFAULTS.setup, ...saved.setup } };
    set({
      settings,
      openings: (memory['openings'] ?? {}) as Store['openings'],
      patterns: (memory['patterns'] ?? {}) as Store['patterns'],
    });
    applyTheme(settings.theme);
  },

  change(patch) {
    const settings = { ...get().settings, ...patch };
    set({ settings });
    if (patch.theme) applyTheme(patch.theme);
    save('settings', settings);
  },

  changeSetup(patch) {
    get().change({ setup: { ...get().settings.setup, ...patch } });
  },

  addName(name) {
    const { names } = get().settings;
    if (name && !names.some((n) => n.toLowerCase() === name.toLowerCase()))
      get().change({ names: [...names, name] });
  },

  recordOpening(key, clean) {
    const old = get().openings[key] ?? { runs: 0, clean: 0, last: 0 };
    const openings = {
      ...get().openings,
      [key]: { runs: old.runs + 1, clean: clean ? old.clean + 1 : 0, last: Date.now() },
    };
    set({ openings });
    save('openings', openings);
  },

  recordPattern(theme, id, solved) {
    const old = get().patterns[theme] ?? { solved: [], tries: 0 };
    const patterns = {
      ...get().patterns,
      [theme]: {
        solved: solved && !old.solved.includes(id) ? [...old.solved, id] : old.solved,
        tries: old.tries + 1,
      },
    };
    set({ patterns });
    save('patterns', patterns);
  },
}));

darkMode.addEventListener('change', () => applyTheme(useSettings.getState().settings.theme));
