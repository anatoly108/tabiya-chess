// Tournaments as they are played, from Lichess's open broadcasts: https://lichess.org/api#tag/broadcasts
// The games are shared under CC BY-SA 4.0. Lichess asks for one request at a time, and for a
// minute of silence after an answer of 429. The server asks for the app, and the demo asks by itself.
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { RoundState, Tournament, TournamentLists, TournamentPage, TournamentRound } from './types.ts';

const BROADCASTS = 'https://lichess.org/api/broadcast';
const MINUTE = 60_000;
const KEEP = 80;
/** A browser says by itself what it is, and asks for permission first when a page says it too. */
const headers: Record<string, string> = typeof window === 'undefined' ? { 'User-Agent': 'Tabiya (local chess trainer)' } : {};

const round = z.object({
  id: z.string(),
  name: z.string(),
  startsAt: z.number().optional(),
  ongoing: z.boolean().optional(),
  finished: z.boolean().optional(),
});
const tour = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  tier: z.number().optional(),
  dates: z.array(z.number()).optional(),
  info: z
    .object({ format: z.string(), tc: z.string(), location: z.string(), players: z.string() })
    .partial()
    .optional(),
});
const entry = z.object({ tour, round: round.optional(), roundToLink: round.optional() });
const top = z.object({
  active: z.array(entry),
  upcoming: z.array(entry).default([]),
  past: z.object({ currentPageResults: z.array(entry) }),
});
const found = z.object({ currentPageResults: z.array(entry) });
const page = z.object({
  tour,
  rounds: z.array(round),
  group: z.object({ name: z.string(), tours: z.array(z.object({ id: z.string(), name: z.string() })) }).nullish(),
});

type Entry = z.infer<typeof entry>;

const kept = new Map<string, { at: number; body: string }>();
/** Rounds that are finished, and since when that is known. */
const over = new Map<string, number>();
let queue: Promise<unknown> = Promise.resolve();
let quietUntil = 0;

async function fetchOne(path: string): Promise<string> {
  if (Date.now() < quietUntil)
    throw new HTTPException(503, { message: 'Lichess asks for a short break. Try again in a minute.' });
  let response: Response;
  try {
    response = await fetch(`${BROADCASTS}${path}`, { headers, signal: AbortSignal.timeout(20_000) });
    if (response.ok) return await response.text();
  } catch {
    throw new HTTPException(502, { message: 'Lichess could not be reached. Check your internet connection.' });
  }
  if (response.status === 404) throw new HTTPException(404, { message: 'Lichess does not have this tournament.' });
  if (response.status === 429) {
    quietUntil = Date.now() + MINUTE;
    throw new HTTPException(503, { message: 'Lichess asks for a short break. Try again in a minute.' });
  }
  throw new HTTPException(502, { message: 'Lichess did not answer. Try again in a few minutes.' });
}

/** An answer no older than `age` says, and an older one rather than none when Lichess is away. */
async function get(path: string, age: (body: string, at: number) => number): Promise<string> {
  const fresh = () => {
    const old = kept.get(path);
    return old && Date.now() - old.at < age(old.body, old.at) ? old.body : null;
  };
  const asked = queue.then(async () => {
    const known = fresh();
    if (known !== null) return known;
    const body = await fetchOne(path);
    kept.delete(path);
    kept.set(path, { at: Date.now(), body });
    if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
    return body;
  });
  queue = asked.catch(() => undefined);
  try {
    return fresh() ?? (await asked);
  } catch (error) {
    const old = kept.get(path);
    if (old && !(error instanceof HTTPException && error.status === 404)) return old.body;
    throw error;
  }
}

function read<S extends z.ZodType>(schema: S, body: string): z.infer<S> {
  try {
    return schema.parse(JSON.parse(body));
  } catch {
    throw new HTTPException(502, { message: 'Lichess sent something this app cannot read.' });
  }
}

const stateOf = ({ ongoing, finished }: z.infer<typeof round>): RoundState => (ongoing ? 'live' : finished ? 'over' : 'soon');

function roundOf(r: z.infer<typeof round>): TournamentRound {
  const state = stateOf(r);
  if (state !== 'over') over.delete(r.id);
  else if (!over.has(r.id)) over.set(r.id, Date.now());
  return { id: r.id, name: plain(r.name), state, startsAt: r.startsAt ?? null };
}

const ROUND = 'ronda|rodada|runde|ronde|runda|rond|turno|kolo|tur|тур|раунд';
/** Names come from organisers all over the world: "Ronda 5" is round 5, and bars between the parts become commas. */
const plain = (name: string): string =>
  name
    .trim()
    .replace(/\s*\|\s*/g, ', ')
    .replace(new RegExp(`^(?:${ROUND})\\s*(\\d+)`, 'i'), 'Round $1')
    .replace(new RegExp(`^(\\d+)\\.?\\s*(?:${ROUND})(?![\\p{L}])`, 'iu'), 'Round $1');

const describe = (t: z.infer<typeof tour>): Omit<Tournament, 'round' | 'next'> => ({
  id: t.id,
  name: t.name.trim(),
  url: t.url,
  tier: t.tier ?? 3,
  dates: t.dates?.length ? [t.dates[0]!, t.dates.at(-1)!] : null,
  place: t.info?.location ?? null,
  tempo: t.info?.tc ?? null,
  format: t.info?.format ?? null,
  players: t.info?.players ?? null,
});

/** The round to open is the one being played, or the last one that was; the next one is told apart. */
function tournamentOf({ tour: t, round: r, roundToLink }: Entry): Tournament {
  const current = r && roundOf(r);
  const played = roundToLink && roundOf(roundToLink);
  const waiting = current?.state === 'soon' ? current : null;
  return { ...describe(t), round: waiting && played ? played : (current ?? played ?? null), next: waiting };
}

const byStrength = (a: Tournament, b: Tournament) => b.tier - a.tier;

/** What is being played, what comes next and what has just finished, the strongest first. */
export async function tournaments(): Promise<TournamentLists> {
  const { active, upcoming, past } = read(top, await get('/top', () => 5 * MINUTE));
  // Computers playing each other are no help to somebody who learns how people think.
  const listed = (entries: Entry[]) => entries.map(tournamentOf).filter((t) => !/engine/i.test(t.format ?? ''));
  const all = listed([...active, ...upcoming]);
  const live = (t: Tournament) => (t.round?.state === 'live' ? 0 : 1);
  const starts = (t: Tournament) => t.round?.startsAt ?? Infinity;
  return {
    now: all.filter((t) => t.round && t.round.state !== 'soon' && (t.next || t.round.state === 'live')).sort((a, b) => byStrength(a, b) || live(a) - live(b)),
    soon: all.filter((t) => !t.round || t.round.state === 'soon').sort((a, b) => byStrength(a, b) || starts(a) - starts(b)),
    over: [...all.filter((t) => t.round?.state === 'over' && !t.next), ...listed(past.currentPageResults)].sort(byStrength),
  };
}

/** Tournaments by their name, or by the name of a strong player who took part. */
export async function findTournaments(words: string): Promise<Tournament[]> {
  return read(found, await get(`/search?q=${encodeURIComponent(words)}`, () => 60 * MINUTE)).currentPageResults.map(tournamentOf);
}

const id = z.string().regex(/^[A-Za-z0-9]{8}$/);

export async function tournament(name: string): Promise<TournamentPage> {
  const body = await get(`/${id.parse(name)}`, (said) => (said.includes('"ongoing":true') ? MINUTE : 5 * MINUTE));
  const { tour: t, rounds, group } = read(page, body);
  return { ...describe(t), rounds: rounds.map(roundOf), parts: group?.tours.map(({ id, name }) => ({ id, name: plain(name) })) ?? [] };
}

/** Every game of a round as PGN, with clocks and what Stockfish thought of each position. */
export const roundPgn = (name: string): Promise<string> =>
  // Boards can be added as long as the round is on, even when every game there is has a result.
  get(`/round/${id.parse(name)}.pgn`, (_, at) => (at > (over.get(name) ?? Infinity) ? 24 * 60 * MINUTE : 15_000));
