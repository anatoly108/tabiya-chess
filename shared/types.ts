// Types that cross the wire between the local server and the app.
import type { Meeting } from './moved.ts';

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
  /** What the players were rated in the game's headers. */
  ratings: { white: number | null; black: number | null };
  /** The clock it was played with, as in the headers: "600+5". */
  control: string | null;
  reviewed: boolean;
  /** How hard Stockfish looked: positions per move, in thousands. 0 before the first analysis. */
  strength: number;
  accuracy: { white: number; black: number } | null;
  /** Counts for the user's side, or both sides when the side is unknown. */
  counts: { missedMates: number; blunders: number; misses: number } | null;
};

export type StoredGame = GameSummary & {
  pgn: string;
  /** The saved review; its shape belongs to src/review. */
  review: unknown;
};

export type NewGame = Omit<GameSummary, 'id' | 'addedAt' | 'reviewed' | 'strength' | 'accuracy' | 'counts' | 'ratings' | 'control'> & {
  pgn: string;
  /** Players, date and moves. The same game imported twice is recognised by this. */
  identity: string;
};

/** A game from chess.com. `ended` is in seconds; there is no PGN for variants. */
export type FinishedGame = { ended: number; pgn: string | null };
/** Finished games, the oldest first, and when chess.com made the list. It hands out the same one for half an hour. */
export type GameList = { made: number; games: FinishedGame[] };

export type ReviewUpdate = {
  review: unknown;
  strength: number;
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

/** How an exercise ended: at the first try, found after a slip or a hint, or by being shown the answer. */
export type Outcome = 'clean' | 'helped' | 'shown';

/** An exercise that was finished at least once. It outlives the game and the analysis it came from. */
export type DoneExercise = {
  key: string;
  /** Everything needed to play it again; its shape belongs to src/practice. */
  card: unknown;
  times: number;
  /** When it was last finished, and how that went. */
  at: number;
  outcome: Outcome;
};

/** The server itself: when it was started, from which folder, and whether macOS keeps it running. Null when it cannot. */
export type ServerStatus = { since: number; kept: boolean | null; folder: string };

/** A phone with its own copy of the exercises. */
export type ConnectedPhone = { id: number; name: string; since: number; /** When it last brought its results. */ synced: number | null };

/** Whether a phone has everything that is on the Mac. Null when it has not said so yet. */
export type Waiting = { waiting: { games: number; other: boolean } | null };

/** What the settings show about using the app on a phone. */
export type PhoneStatus = {
  /** Only a Mac can be found by name on the home network. */
  possible: boolean;
  on: boolean;
  problem: string | null;
  /** Where a new phone begins, while one is being set up. */
  start: { url: string; code: string } | null;
  /** How far it has come: it opened the page, and then it trusted this Mac. */
  step: 'none' | 'opened' | 'trusted';
  phones: (ConnectedPhone & Waiting)[];
  /** What went across lately, the latest first. */
  meetings: (Meeting & { phone: number })[];
};

/** A game played here, with its parallel games, that can be opened again at any time. */
export type SavedGame = {
  id: string;
  savedAt: number;
  /** The original or parallel game that was open last, for the list. */
  about: {
    opening: string | null;
    user: Color;
    elo: number;
    /** Who the opponent is, when it is not Stockfish. */
    opponent?: string | null | undefined;
    fen: string;
    plies: number;
    end: { winner: Color | null; reason: string } | null;
    /** How many parallel games there are besides the original. */
    parallels: number;
  };
};

/** An engine file that is fetched when it is first needed. Sizes are in bytes. */
export type EngineStatus = {
  state: 'missing' | 'downloading' | 'ready' | 'failed';
  done: number;
  total: number;
  error?: string;
};

/** A chess.com player whose games have been studied, for a rematch here. */
export type StudiedPlayer = {
  name: string;
  studiedAt: number;
  /** Its shape belongs to src/rivals. */
  study: unknown;
};

export type RoundState = 'live' | 'soon' | 'over';

export type TournamentRound = { id: string; name: string; state: RoundState; startsAt: number | null };

/** A tournament whose games can be followed move by move. */
export type Tournament = {
  id: string;
  name: string;
  /** Its page on Lichess. */
  url: string;
  /** 5 for the strongest events, 3 for ordinary ones. */
  tier: number;
  /** The first and the last day. */
  dates: [number, number] | null;
  place: string | null;
  /** Time for each player, as the organisers put it. */
  tempo: string | null;
  format: string | null;
  /** The best known ones who take part. */
  players: string | null;
  /** The round being played, or else the last one that was. */
  round: TournamentRound | null;
  /** The next one, when it is known. */
  next: TournamentRound | null;
};

export type TournamentLists = { now: Tournament[]; soon: Tournament[]; over: Tournament[] };

/** One tournament with all its rounds. `parts` are its sections, such as Rapid, Blitz or Women. */
export type TournamentPage = Omit<Tournament, 'round' | 'next'> & {
  rounds: TournamentRound[];
  parts: { id: string; name: string }[];
};
