// Types that cross the wire between the local server and the app.

export type ReasoningEffort = string;

export type CoachModel = {
  slug: string;
  name: string;
  description: string;
  efforts: ReasoningEffort[];
  defaultEffort: ReasoningEffort;
};

export type CoachStatus = {
  state: 'disconnected' | 'consent_required' | 'connected';
  email: string | null;
  model: string | null;
  effort: ReasoningEffort | null;
};

export type CoachErrorCode =
  | 'connect'
  | 'consent'
  | 'limit'
  | 'ineligible'
  | 'model'
  | 'unavailable';

export type CoachMessage = { role: 'user' | 'assistant'; text: string };

export type CoachRequest = {
  instructions: string;
  messages: CoachMessage[];
};

/** Server-sent events from POST /api/coach/ask. */
export type CoachEvent =
  | { type: 'thinking' }
  | { type: 'delta'; text: string }
  | { type: 'done' }
  | { type: 'error'; code: CoachErrorCode };

export type Color = 'white' | 'black';

export type GameSource = 'played' | 'imported';

/** What the games list needs, without the PGN or the full review. */
export type GameSummary = {
  id: string;
  source: GameSource;
  addedAt: number;
  white: string;
  black: string;
  result: string;
  playedOn: string | null;
  opening: string | null;
  plies: number;
  /** The side the user played, when known. */
  side: Color | null;
  reviewed: boolean;
  accuracy: { white: number; black: number } | null;
  /** Counts for the user's side, or both sides when the side is unknown. */
  counts: { missedMates: number; blunders: number; misses: number } | null;
};

export type StoredGame = GameSummary & {
  pgn: string;
  /** The saved review; its shape belongs to src/review. */
  review: unknown;
};

export type NewGame = Omit<GameSummary, 'id' | 'addedAt' | 'reviewed' | 'accuracy' | 'counts'> & {
  pgn: string;
  /** Players, date and moves. The same game imported twice is recognised by this. */
  identity: string;
};

/** A game from chess.com. `ended` is in seconds; there is no PGN for variants. */
export type FinishedGame = { ended: number; pgn: string | null };

export type ReviewUpdate = {
  review: unknown;
  accuracy: GameSummary['accuracy'];
  counts: GameSummary['counts'];
  mistakes: NewMistake[];
};

export type MistakeKind = 'missed-mate' | 'blunder' | 'missed-chance';

/** A moment from one of the user's own games, ready to be replayed as an exercise. */
export type NewMistake = {
  ply: number;
  kind: MistakeKind;
  fen: string;
  played: string;
  best: string;
  /** Best line in UCI. */
  line: string[];
  mateIn: number | null;
};

export type Mistake = NewMistake & {
  id: string;
  gameId: string;
  white: string;
  black: string;
  playedOn: string | null;
  /** Leitner box: 0 is new, 5 is well known. */
  box: number;
  dueAt: number;
};
