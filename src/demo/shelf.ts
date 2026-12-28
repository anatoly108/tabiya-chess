// What the demo remembers: the same things as the database of the app (server/db.ts), kept by the same rules.
import { afterAttempt, finishedToo, further, remembered, type DayOfTen, type MemoryChange } from '../../shared/changes.ts';
import type { Color, DoneExercise, GameSummary, Mistake, NewGame, Outcome, ReviewUpdate, SavedGame, StoredGame } from '../../shared/types.ts';

type Kept = StoredGame & { identity: string };
type Moment = Omit<Mistake, 'white' | 'black' | 'playedOn'>;
type Session = SavedGame & { session: unknown };

/** Everything there is, in parts that are stored one by one. The latest game comes first. */
export type Contents = { games: Kept[]; mistakes: Moment[]; done: DoneExercise[]; sessions: Session[]; memory: Record<string, unknown> };
export const EMPTY: Contents = { games: [], mistakes: [], done: [], sessions: [], memory: {} };

const header = (pgn: string, name: string) => new RegExp(`\\[${name} "([^"]*)"`).exec(pgn)?.[1] ?? null;

export class Shelf {
  private readonly all: Contents;
  private readonly store: (part: keyof Contents) => void;

  /** `store` is told which part is different now. */
  constructor(contents: Contents, store: (part: keyof Contents) => void = () => undefined) {
    this.all = contents;
    this.store = store;
  }

  private set<K extends keyof Contents>(part: K, value: Contents[K]) {
    this.all[part] = value;
    this.store(part);
  }
  private change(id: string, patch: Partial<Kept>) {
    this.set('games', this.all.games.map((game) => (game.id === id ? { ...game, ...patch } : game)));
  }

  games(): GameSummary[] {
    return this.all.games.map(({ pgn: _, review: __, identity: ___, ...summary }) => summary);
  }

  game(id: string): StoredGame | null {
    const { identity: _, ...game } = this.all.games.find((one) => one.id === id) ?? { identity: null };
    return 'id' in game ? game : null;
  }

  addGame(game: NewGame, addedAt = Date.now(), id: string = crypto.randomUUID()): { id: string; existed: boolean } {
    const known = this.all.games.find(({ identity }) => identity === game.identity);
    if (known) return { id: known.id, existed: true };
    const rating = (name: string) => Number(header(game.pgn, name)) || null;
    const added: Kept = {
      ...game, id, addedAt, ratings: { white: rating('WhiteElo'), black: rating('BlackElo') }, control: header(game.pgn, 'TimeControl'),
      reviewed: false, strength: 0, accuracy: null, counts: null, review: null,
    };
    this.set('games', [added, ...this.all.games]);
    return { id, existed: false };
  }

  setSide = (id: string, side: Color | null) => this.change(id, { side });

  saveReview(id: string, { review, strength, accuracy, counts, mistakes }: ReviewUpdate) {
    this.change(id, { review, strength, accuracy, counts, reviewed: true });
    // What is known about a moment stays when it is still a mistake after a new review, and games that were played on from one position share it.
    const { mistakes: before } = this.all;
    const own = (ply: number) => before.find((one) => one.gameId === id && one.ply === ply);
    const now = mistakes.map((mistake): Moment => {
      const old = own(mistake.ply);
      const { box, dueAt } = old ?? before.find(({ fen, kind }) => fen === mistake.fen && kind === mistake.kind) ?? { box: 0, dueAt: 0 };
      return { ...mistake, id: old?.id ?? crypto.randomUUID(), gameId: id, box, dueAt };
    });
    // Those that were there keep their place: the game that came to a position first is the one it is shown with.
    const still = before.flatMap((one) => (one.gameId === id ? now.filter(({ ply }) => ply === one.ply) : one));
    this.set('mistakes', [...still, ...now.filter(({ ply }) => !own(ply))]);
  }

  deleteGame(id: string) {
    this.set('games', this.all.games.filter((game) => game.id !== id));
    this.set('mistakes', this.all.mistakes.filter(({ gameId }) => gameId !== id));
  }

  /** Every position to practise, once, even when several games went through it. */
  mistakes(): Mistake[] {
    const order = new Map(this.all.games.map((game, i) => [game.id, { game, i }]));
    const seen = new Set<string>();
    return this.all.mistakes
      .filter(({ fen, kind }) => !seen.has(`${kind}|${fen}`) && seen.add(`${kind}|${fen}`))
      .map((mistake) => {
        const { white, black, playedOn } = order.get(mistake.gameId)!.game;
        return { ...mistake, white, black, playedOn };
      })
      .sort((a, b) => a.dueAt - b.dueAt || order.get(a.gameId)!.i - order.get(b.gameId)!.i || a.ply - b.ply);
  }

  attempt(id: string, solved: boolean, at = Date.now()): { box: number; dueAt: number } | null {
    const mistake = this.all.mistakes.find((one) => one.id === id);
    if (!mistake) return null;
    const next = afterAttempt(mistake, solved, at);
    this.set('mistakes', this.all.mistakes.map((one) => (one.fen === mistake.fen && one.kind === mistake.kind ? { ...one, ...next } : one)));
    return next;
  }

  done = () => this.all.done;

  recordDone(key: string, card: unknown, outcome: Outcome, at = Date.now()): DoneExercise {
    this.set('done', finishedToo(this.all.done, { type: 'done', key, card, outcome, at }));
    return this.all.done.find((one) => one.key === key)!;
  }

  sessions(): SavedGame[] {
    return this.all.sessions.map(({ session: _, ...about }) => about);
  }

  session(id: string): { savedAt: number; session: unknown } | null {
    const { savedAt, session } = this.all.sessions.find((one) => one.id === id) ?? {};
    return savedAt ? { savedAt, session } : null;
  }

  saveSession(id: string, about: SavedGame['about'], session: unknown, savedAt = Date.now()): number {
    this.set('sessions', [{ id, savedAt, about, session }, ...this.all.sessions.filter((one) => one.id !== id)]);
    return savedAt;
  }

  deleteSession(id: string) {
    this.set('sessions', this.all.sessions.filter((one) => one.id !== id));
  }

  memory = () => this.all.memory;

  remember(key: string, value: unknown) {
    const { memory } = this.all;
    this.set('memory', { ...memory, [key]: key === 'today' ? further(memory[key] as DayOfTen | undefined, value as DayOfTen) : value });
  }

  changeMemory(change: MemoryChange) {
    this.set('memory', remembered(this.all.memory, change));
  }
}
