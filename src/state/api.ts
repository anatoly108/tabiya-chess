import type { MemoryChange } from '../../shared/changes.ts';
import type {
  CoachErrorCode,
  CoachEvent,
  CoachModel,
  CoachRequest,
  CoachStatus,
  Color,
  DoneExercise,
  EngineStatus,
  FinishedGame,
  GameList,
  GameSummary,
  Mistake,
  NewGame,
  Outcome,
  PhoneStatus,
  ReviewUpdate,
  SavedGame,
  ServerStatus,
  StoredGame,
  StudiedPlayer,
  Tournament,
  TournamentLists,
  TournamentPage,
} from '../../shared/types.ts';
import { demoApi } from '../demo/api.ts';
import { DEMO } from '../demo/here.ts';
import { phoneApi } from '../phone/api.ts';
import { PHONE } from '../phone/here.ts';
import { ApiError } from './errors.ts';

export { ApiError };

/** What the local server says, with the headers of its answer. */
async function ask(method: string, path: string, body?: unknown, keepalive = false): Promise<{ data: unknown; headers: Headers }> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      keepalive,
      ...(body === undefined
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError('Tabiya’s local server is not running. Start it again with npm start.', 0);
  }
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new ApiError(data.error ?? 'The request failed.', response.status);
  return { data, headers: response.headers };
}

const call = async <T,>(...request: Parameters<typeof ask>) => (await ask(...request)).data as T;

const onThisMac = {
  games: () => call<GameSummary[]>('GET', '/api/games'),
  game: (id: string) => call<StoredGame>('GET', `/api/games/${id}`),
  addGame: (game: NewGame) => call<{ id: string; existed: boolean }>('POST', '/api/games', game),
  setSide: (id: string, side: Color | null) => call('PUT', `/api/games/${id}/side`, { side }),
  saveReview: (id: string, update: ReviewUpdate) => call('PUT', `/api/games/${id}/review`, update),
  deleteGame: (id: string) => call('DELETE', `/api/games/${id}`),
  chessComMonths: (name: string) => call<string[]>('GET', `/api/chesscom/${encodeURIComponent(name)}`),
  /** The games of a month such as "2026/12", or of a time control such as "live/600/5". */
  async chessComGames(name: string, which: string): Promise<GameList> {
    const { data, headers } = await ask('GET', `/api/chesscom/${encodeURIComponent(name)}/${which}`);
    return { games: data as FinishedGame[], made: Date.now() - Number(headers.get('age') ?? 0) * 1000 };
  },
  players: () => call<StudiedPlayer[]>('GET', '/api/players'),
  savePlayer: (name: string, study: unknown) => call<StudiedPlayer>('PUT', `/api/players/${encodeURIComponent(name)}`, study),
  tournaments: () => call<TournamentLists>('GET', '/api/tournaments'),
  findTournaments: (words: string) => call<Tournament[]>('GET', `/api/tournaments?q=${encodeURIComponent(words)}`),
  tournament: (id: string) => call<TournamentPage>('GET', `/api/tournaments/${id}`),
  round: (id: string) => call<{ pgn: string }>('GET', `/api/rounds/${id}`),
  maia: () => call<EngineStatus>('GET', '/api/maia'),
  fetchMaia: () => call<EngineStatus>('POST', '/api/maia'),
  mistakes: () => call<Mistake[]>('GET', '/api/mistakes'),
  attempt: (id: string, solved: boolean) =>
    call<{ box: number; dueAt: number }>('POST', `/api/mistakes/${id}/attempt`, { solved }),
  done: () => call<DoneExercise[]>('GET', '/api/done'),
  recordDone: (key: string, card: unknown, outcome: Outcome) =>
    call<DoneExercise>('POST', '/api/done', { key, card, outcome }),
  sessions: () => call<SavedGame[]>('GET', '/api/sessions'),
  session: (id: string) => call<{ savedAt: number; session: unknown }>('GET', `/api/sessions/${id}`),
  saveSession: (id: string, about: SavedGame['about'], session: unknown) =>
    call<{ savedAt: number }>('PUT', `/api/sessions/${id}`, { about, session }),
  deleteSession: (id: string) => call('DELETE', `/api/sessions/${id}`),
  memory: () => call<Record<string, unknown>>('GET', '/api/memory'),
  remember: (key: string, value: unknown) => call('PUT', `/api/memory/${key}`, value),
  /** `leaving` lets the request outlive the page. */
  changeMemory: (change: MemoryChange, leaving = false) => call('PATCH', '/api/memory', change, leaving),
  /** When a phone last brought something new. */
  brought: () => call<{ at: number }>('GET', '/api/brought'),
  coach: () => call<CoachStatus>('GET', '/api/coach'),
  coachModels: () =>
    call<{ models: CoachModel[]; model: string; effort: string }>('GET', '/api/coach/models'),
  chooseModel: (model: string, effort: string) => call('PUT', '/api/coach/model', { model, effort }),
  signIn: (returnTo: string, switchAccount = false) =>
    call<{ url: string }>('POST', '/api/chatgpt/sign-in', { returnTo, switchAccount }),
  disconnect: () => call<{ revoked: boolean }>('POST', '/api/chatgpt/disconnect', {}),
  /** The server itself, and whether macOS keeps it running. */
  server: () => call<ServerStatus>('GET', '/api/server'),
  keepRunning: (kept: boolean) => call<ServerStatus>('PUT', '/api/server', { kept }),
  /** `setup` is whether a phone is being connected right now. */
  phone: (setup: boolean) => call<PhoneStatus>('GET', `/api/phone${setup ? '?setup' : ''}`),
  changePhone: (on: boolean) => call<PhoneStatus>('PUT', '/api/phone', { on }),
  forgetPhone: (id: number) => call<PhoneStatus>('DELETE', `/api/phone/${id}`),
};

/** Everything the app asks for. On a phone the answers come from its own copy, and in the demo there is no server either. */
export type Api = typeof onThisMac;
export const api: Api = PHONE ? phoneApi : DEMO ? demoApi : onThisMac;

export class CoachFailure extends Error {
  readonly code: CoachErrorCode;
  constructor(code: CoachErrorCode) {
    super(code);
    this.code = code;
  }
}

/** Streams an answer, calling `onText` with everything received so far. */
export async function askCoach(
  request: CoachRequest,
  onText: (text: string) => void,
  signal: AbortSignal,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch('/api/coach/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new CoachFailure('unavailable');
  }
  if (!response.ok || !response.body) throw new CoachFailure('unavailable');
  let text = '';
  let buffer = '';
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += value;
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop()!;
    for (const block of blocks) {
      const data = block.split('\n').find((line) => line.startsWith('data:'));
      if (!data) continue;
      const event = JSON.parse(data.slice(5)) as CoachEvent;
      if (event.type === 'delta') onText((text += event.text));
      else if (event.type === 'error') throw new CoachFailure(event.code);
      else if (event.type === 'done') return text;
    }
  }
  throw new CoachFailure('unavailable');
}
