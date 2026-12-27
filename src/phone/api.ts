// Answers on the phone what the server answers on the Mac, out of the phone's own copy.
import { SHARED, afterAttempt, attempted, finishedToo, remembered, type Change, type DayOfTen, type MemoryChange } from '../../shared/changes.ts';
import type { DoneExercise, GameSummary, Mistake, StoredGame } from '../../shared/types.ts';
import type { Api } from '../state/api.ts';
import { ApiError } from '../state/errors.ts';
import { add, current, readOwn, writeOwn } from './store.ts';

const onMac = () => Promise.reject(new ApiError('That works on your Mac.', 0));

type Memory = Record<string, unknown>;
const only = <T extends Change['type']>(changes: readonly Change[], type: T) => changes.filter((change): change is Extract<Change, { type: T }> => change.type === type);

async function mistakes(): Promise<Mistake[]> {
  const { value = [], changes } = await current<Mistake[]>('mistakes');
  return only(changes, 'attempt').reduce(attempted, value).toSorted((a, b) => a.dueAt - b.dueAt);
}

async function done(): Promise<DoneExercise[]> {
  const { value = [], changes } = await current<DoneExercise[]>('done');
  return only(changes, 'done').reduce(finishedToo, value);
}

/** What is remembered here, with the way the board looks on this phone. */
async function memory(): Promise<Memory> {
  const [{ value = {}, changes }, own] = await Promise.all([current<Memory>('memory'), readOwn('settings')]);
  const now = changes.reduce<Memory>(remembered, value);
  return { ...now, settings: { ...(now['settings'] as Memory | undefined), ...own } };
}

async function changeMemory(change: MemoryChange): Promise<void> {
  if (change.type === 'progress') return add(change);
  // Most settings are about this phone only.
  const [shared, own]: [Memory, Memory] = [{}, {}];
  for (const [name, value] of Object.entries(change.values)) ((SHARED as readonly string[]).includes(name) ? shared : own)[name] = value;
  if (Object.keys(shared).length) await add({ ...change, values: shared });
  if (Object.keys(own).length) await writeOwn('settings', { ...(await readOwn('settings')), ...own });
}

export const phoneApi: Api = {
  games: async () => (await current<GameSummary[]>('games')).value ?? [],
  game: async (id) => {
    const { value } = await current<StoredGame>(`game:${id}`);
    if (!value) throw new ApiError('This game is not on your phone yet. It comes the next time your Mac is near.', 404);
    return value;
  },
  mistakes,
  attempt: async (id, solved) => {
    const mistake = (await mistakes()).find((one) => one.id === id);
    if (!mistake) throw new ApiError('Exercise not found.', 404);
    const { kind, fen } = mistake;
    const at = Date.now();
    await add({ type: 'attempt', kind, fen, solved, at });
    return afterAttempt(mistake, solved, at);
  },
  done,
  recordDone: async (key, card, outcome) => {
    await add({ type: 'done', key, card, outcome, at: Date.now() });
    return (await done()).find((one) => one.key === key)!;
  },
  memory,
  remember: async (key, value) => {
    if (key === 'today') await add({ type: 'today', today: value as DayOfTen, at: Date.now() });
  },
  changeMemory,
  sessions: async () => [],
  players: async () => [],
  maia: async () => ({ state: 'missing', done: 0, total: 0 }),
  coach: async () => ({ state: 'disconnected', email: null, model: null, effort: null }),

  brought: onMac,
  addGame: onMac,
  setSide: onMac,
  saveReview: onMac,
  deleteGame: onMac,
  chessComMonths: onMac,
  chessComGames: onMac,
  savePlayer: onMac,
  tournaments: onMac,
  findTournaments: onMac,
  tournament: onMac,
  round: onMac,
  fetchMaia: onMac,
  session: onMac,
  saveSession: onMac,
  deleteSession: onMac,
  coachModels: onMac,
  chooseModel: onMac,
  signIn: onMac,
  disconnect: onMac,
  server: onMac,
  keepRunning: onMac,
  phone: onMac,
  changePhone: onMac,
  forgetPhone: onMac,
};
